// Provider webhook verification, idempotency and refund reconciliation.
//
// No provider network call is made. The real Razorpay adapter is used for HMAC
// verification; the suite signs the exact raw bytes itself and calls the same
// service the HTTP route calls. This proves signature checking and database
// idempotency without pretending a live payment succeeded.
import 'dotenv/config';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { assertIsolation } from './isolation-guard.mjs';
import { processWebhook } from '../src/services/payments/service.js';
import { signRazorpayWebhook } from '../src/services/payments/razorpay.js';

assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
const SECRET = process.env.RAZORPAY_WEBHOOK_SECRET;
if (!SECRET) {
  console.error('RAZORPAY_WEBHOOK_SECRET is required for the webhook suite.');
  process.exit(1);
}
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};
const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});
const j = (r) => r.json();
const stamp = Date.now();
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

const signup = await j(await req('/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ email: `webhook.${stamp}@example.com`, password: 'password123', fullName: 'Webhook Tester' }),
}));
ok('customer signup', !!signup.token);

const plant = (await db.query(
  `select p.id, p.slug, p.price from plants p join vendors v on v.id = p.vendor_id
    where v.verification_status = 'approved' and p.quantity >= 3 and p.archived_at is null
    order by p.quantity desc limit 1`,
)).rows[0];
ok('found an in-stock approved plant', !!plant);

async function placeOnlineOrder(tag) {
  const res = await req('/api/orders', {
    method: 'POST', token: signup.token,
    body: JSON.stringify({
      items: [{ plantId: plant.id, quantity: 1 }],
      deliveryType: 'pickup',
      paymentMethod: 'upi',
      clientReference: `webhook-${tag}-${stamp}`,
    }),
  });
  return { res, body: await j(res) };
}

const placed = await placeOnlineOrder('paid');
ok('online order created in test mode', placed.res.status === 201 && placed.body.orders?.[0]?.id, JSON.stringify(placed.body).slice(0, 160));
const order = placed.body.orders[0];
const amount = Number(order.totalAmount);
// Convert this attempt into the provider-pending shape a live deployment uses.
// The webhook — not the order endpoint — is the only thing that marks it paid.
await db.query(`update orders set payment_status = 'pending', payment_method = 'upi', payment_reference = $1 where id = $2`, [`plink_${stamp}`, order.id]);
await db.query(
  `update order_financials set payment_status = 'pending', payout_status = 'pending' where order_id = $1`,
  [order.id],
);
await db.query(`update vendor_ledger_entries set status = 'pending' where order_id = $1`, [order.id]);
const payment = (await db.query(
  `insert into payments (order_id, customer_id, provider, provider_order_id, provider_payment_id,
                         amount, currency, status, checkout_url, idempotency_key)
   values ($1,$2,'razorpay',$3,null,$4,'INR','requires_action','https://checkout.test/pay',$5)
   returning *`,
  [order.id, signup.user.id, `plink_${stamp}`, amount, `webhook-init-${stamp}`],
)).rows[0];
ok('provider attempt recorded', !!payment.id);

const eventId = `evt_paid_${stamp}`;
const raw = JSON.stringify({
  event: 'payment_link.paid',
  id: eventId,
  payload: {
    payment_link: { entity: { id: `plink_${stamp}`, reference_id: order.id, status: 'paid' } },
    payment: { entity: { id: `pay_test_${stamp}`, amount: Math.round(amount * 100), currency: 'INR', status: 'captured' } },
  },
});
const signature = signRazorpayWebhook(Buffer.from(raw), SECRET);
const first = await processWebhook({ rawBody: Buffer.from(raw), signature, eventIdHeader: eventId });
ok('valid signature accepted', first.statusCode === 200 && first.body.processed === true, JSON.stringify(first));
const paidOrder = (await db.query('select payment_status from orders where id = $1', [order.id])).rows[0];
const paidAttempt = (await db.query('select status, provider_payment_id from payments where id = $1', [payment.id])).rows[0];
const paidFinancial = (await db.query('select payment_status, payout_status from order_financials where order_id = $1', [order.id])).rows[0];
const paidLedger = (await db.query('select status from vendor_ledger_entries where order_id = $1', [order.id])).rows;
ok('order is paid after verified webhook', paidOrder.payment_status === 'paid', paidOrder.payment_status);
ok('payment attempt is paid with provider payment id', paidAttempt.status === 'paid' && paidAttempt.provider_payment_id === `pay_test_${stamp}`, JSON.stringify(paidAttempt));
ok('financials become available', paidFinancial.payment_status === 'paid' && paidFinancial.payout_status === 'available', JSON.stringify(paidFinancial));
ok('ledger entries become available', paidLedger.every(e => e.status === 'available'), JSON.stringify(paidLedger));

const replay = await processWebhook({ rawBody: Buffer.from(raw), signature, eventIdHeader: eventId });
ok('duplicate event is acknowledged without reprocessing', replay.statusCode === 200 && replay.body.duplicate === true);
const paidAuditCount = (await db.query(
  `select count(*)::int n from payment_audit_events where payment_id = $1 and action = 'payment.webhook.paid'`,
  [payment.id],
)).rows[0].n;
ok('duplicate event did not duplicate the audit entry', paidAuditCount === 1, `n=${paidAuditCount}`);

let invalidError = null;
try {
  await processWebhook({ rawBody: Buffer.from(raw), signature: '0'.repeat(64), eventIdHeader: `bad_${stamp}` });
} catch (err) { invalidError = err; }
ok('invalid webhook signature is rejected', invalidError?.status === 400, invalidError?.message);

const second = await placeOnlineOrder('mismatch');
const secondOrder = second.body.orders[0];
await db.query(`update orders set payment_status = 'pending', payment_method = 'upi' where id = $1`, [secondOrder.id]);
await db.query(`update order_financials set payment_status = 'pending', payout_status = 'pending' where order_id = $1`, [secondOrder.id]);
await db.query(`update vendor_ledger_entries set status = 'pending' where order_id = $1`, [secondOrder.id]);
const secondPayment = (await db.query(
  `insert into payments (order_id, customer_id, provider, provider_order_id, amount, currency, status, idempotency_key)
   values ($1,$2,'razorpay',$3,$4,'INR','requires_action',$5) returning *`,
  [secondOrder.id, signup.user.id, `plink_bad_${stamp}`, Number(secondOrder.totalAmount), `webhook-bad-${stamp}`],
)).rows[0];
const badEvent = `evt_bad_${stamp}`;
const badRaw = JSON.stringify({
  event: 'payment_link.paid', id: badEvent,
  payload: {
    payment_link: { entity: { id: `plink_bad_${stamp}`, reference_id: secondOrder.id } },
    payment: { entity: { id: `pay_bad_${stamp}`, amount: Math.round(Number(secondOrder.totalAmount) * 100) + 100, currency: 'INR' } },
  },
});
const badResult = await processWebhook({
  rawBody: Buffer.from(badRaw), signature: signRazorpayWebhook(Buffer.from(badRaw), SECRET), eventIdHeader: badEvent,
});
const badAttempt = (await db.query('select status, failure_code from payments where id = $1', [secondPayment.id])).rows[0];
const badOrder = (await db.query('select payment_status from orders where id = $1', [secondOrder.id])).rows[0];
ok('amount mismatch is not accepted as payment', badResult.body.processed === false && badOrder.payment_status === 'pending', JSON.stringify({ badResult, badOrder }));
ok('amount mismatch records a failed attempt', badAttempt.status === 'failed' && badAttempt.failure_code === 'AMOUNT_MISMATCH', JSON.stringify(badAttempt));

// Refund webhook. The refund row would be created by the admin refund API
// before the provider emits this event; insert that state directly here so the
// suite tests reconciliation, not a network call.
const refundId = randomUUID();
await db.query(
  `insert into refunds (id, payment_id, order_id, amount, currency, status, provider_refund_id, idempotency_key, reason)
   values ($1,$2,$3,$4,'INR','processing',$5,$6,'Webhook regression refund')`,
  [refundId, payment.id, order.id, amount, `rfnd_test_${stamp}`, `refund-init-${stamp}`],
);
const refundEvent = `evt_refund_${stamp}`;
const refundRaw = JSON.stringify({
  event: 'refund.processed', id: refundEvent,
  payload: {
    refund: { entity: { id: `rfnd_test_${stamp}`, payment_id: `pay_test_${stamp}`, amount: Math.round(amount * 100), status: 'processed', notes: { niva_order_id: order.id } } },
  },
});
const refundResult = await processWebhook({
  rawBody: Buffer.from(refundRaw), signature: signRazorpayWebhook(Buffer.from(refundRaw), SECRET), eventIdHeader: refundEvent,
});
const refundRow = (await db.query('select status from refunds where id = $1', [refundId])).rows[0];
const refundedOrder = (await db.query('select payment_status from orders where id = $1', [order.id])).rows[0];
const refundedPayment = (await db.query('select status from payments where id = $1', [payment.id])).rows[0];
const refundLedger = (await db.query(
  `select entry_type, amount, status from vendor_ledger_entries where order_id = $1 order by entry_type`,
  [order.id],
)).rows;
const refundFinancial = (await db.query('select refunded_amount, payout_status from order_financials where order_id = $1', [order.id])).rows[0];
ok('refund webhook processed', refundResult.body.processed === true, JSON.stringify(refundResult));
ok('refund is marked succeeded', refundRow.status === 'succeeded', JSON.stringify(refundRow));
ok('order is marked refunded', refundedOrder.payment_status === 'refunded', refundedOrder.payment_status);
ok('payment is marked refunded', refundedPayment.status === 'refunded', refundedPayment.status);
ok('refund ledger reverses the vendor payable net to zero',
  Math.abs(refundLedger.reduce((s, e) => s + Number(e.amount), 0)) < 0.009,
  JSON.stringify(refundLedger));
ok('financial snapshot records the refunded amount', Number(refundFinancial.refunded_amount) === amount, JSON.stringify(refundFinancial));
ok('fully refunded payout state is void', refundFinancial.payout_status === 'void', refundFinancial.payout_status);

// Partial refund: the vendor keeps the unrefunded share of payable, and the
// order remains payout-eligible. This is the case that would silently
// over-credit a vendor if the refund reversal used the wrong base.
const partial = await placeOnlineOrder('partial');
const partialOrder = partial.body.orders[0];
const partialAmount = Number(partialOrder.totalAmount);
await db.query(`update orders set payment_status = 'pending', payment_method = 'upi' where id = $1`, [partialOrder.id]);
await db.query(`update order_financials set payment_status = 'pending', payout_status = 'pending' where order_id = $1`, [partialOrder.id]);
await db.query(`update vendor_ledger_entries set status = 'pending' where order_id = $1`, [partialOrder.id]);
const partialPayment = (await db.query(
  `insert into payments (order_id, customer_id, provider, provider_order_id, amount, currency, status, idempotency_key)
   values ($1,$2,'razorpay',$3,$4,'INR','requires_action',$5) returning *`,
  [partialOrder.id, signup.user.id, `plink_partial_${stamp}`, partialAmount, `webhook-partial-${stamp}`],
)).rows[0];
const partialPaidRaw = JSON.stringify({
  event: 'payment_link.paid', id: `evt_partial_paid_${stamp}`,
  payload: {
    payment_link: { entity: { id: `plink_partial_${stamp}`, reference_id: partialOrder.id } },
    payment: { entity: { id: `pay_partial_${stamp}`, amount: Math.round(partialAmount * 100), currency: 'INR', status: 'captured' } },
  },
});
await processWebhook({
  rawBody: Buffer.from(partialPaidRaw), signature: signRazorpayWebhook(Buffer.from(partialPaidRaw), SECRET),
  eventIdHeader: `evt_partial_paid_${stamp}`,
});
const partialRefundAmount = Math.round((partialAmount / 2) * 100) / 100;
const partialRefundId = randomUUID();
await db.query(
  `insert into refunds (id, payment_id, order_id, amount, currency, status, provider_refund_id, idempotency_key, reason)
   values ($1,$2,$3,$4,'INR','processing',$5,$6,'Partial webhook regression refund')`,
  [partialRefundId, partialPayment.id, partialOrder.id, partialRefundAmount, `rfnd_partial_${stamp}`, `refund-partial-${stamp}`],
);
const partialRefundRaw = JSON.stringify({
  event: 'refund.processed', id: `evt_partial_refund_${stamp}`,
  payload: {
    refund: { entity: { id: `rfnd_partial_${stamp}`, payment_id: `pay_partial_${stamp}`, amount: Math.round(partialRefundAmount * 100), status: 'processed', notes: { niva_order_id: partialOrder.id } } },
  },
});
await processWebhook({
  rawBody: Buffer.from(partialRefundRaw), signature: signRazorpayWebhook(Buffer.from(partialRefundRaw), SECRET),
  eventIdHeader: `evt_partial_refund_${stamp}`,
});
const partialFinancial = (await db.query(
  'select vendor_payable, refunded_amount, payout_status from order_financials where order_id = $1', [partialOrder.id],
)).rows[0];
const partialLedger = (await db.query(
  'select amount from vendor_ledger_entries where order_id = $1', [partialOrder.id],
)).rows;
const partialPaymentState = (await db.query('select status from payments where id = $1', [partialPayment.id])).rows[0];
const partialNet = partialLedger.reduce((s, e) => s + Number(e.amount), 0);
ok('partial refund leaves the vendor payable at the unrefunded share',
  Math.abs(partialNet - Number(partialFinancial.vendor_payable) * 0.5) < 0.009,
  JSON.stringify({ partialNet, partialFinancial, partialLedger }));
ok('partial refund stays payout-eligible', partialFinancial.payout_status === 'available', partialFinancial.payout_status);
ok('partial refund marks the payment partially_refunded', partialPaymentState.status === 'partially_refunded', partialPaymentState.status);

// Refund the remaining balance. Reversal must use the cumulative refunded
// ratio, so the ledger lands at exactly zero instead of reversing the base
// twice.
const remainingRefundAmount = Math.round((partialAmount - partialRefundAmount) * 100) / 100;
const remainingRefundId = randomUUID();
await db.query(
  `insert into refunds (id, payment_id, order_id, amount, currency, status, provider_refund_id, idempotency_key, reason)
   values ($1,$2,$3,$4,'INR','processing',$5,$6,'Remaining webhook regression refund')`,
  [remainingRefundId, partialPayment.id, partialOrder.id, remainingRefundAmount, `rfnd_remaining_${stamp}`, `refund-remaining-${stamp}`],
);
const remainingRefundRaw = JSON.stringify({
  event: 'refund.processed', id: `evt_remaining_refund_${stamp}`,
  payload: {
    refund: { entity: { id: `rfnd_remaining_${stamp}`, payment_id: `pay_partial_${stamp}`, amount: Math.round(remainingRefundAmount * 100), status: 'processed', notes: { niva_order_id: partialOrder.id } } },
  },
});
await processWebhook({
  rawBody: Buffer.from(remainingRefundRaw), signature: signRazorpayWebhook(Buffer.from(remainingRefundRaw), SECRET),
  eventIdHeader: `evt_remaining_refund_${stamp}`,
});
const finalFinancial = (await db.query(
  'select refunded_amount, payout_status from order_financials where order_id = $1', [partialOrder.id],
)).rows[0];
const finalLedger = (await db.query('select amount from vendor_ledger_entries where order_id = $1', [partialOrder.id])).rows;
const finalPaymentState = (await db.query('select status from payments where id = $1', [partialPayment.id])).rows[0];
const finalOrderState = (await db.query('select payment_status from orders where id = $1', [partialOrder.id])).rows[0];
ok('remaining refund reaches a zero ledger without double reversal',
  Math.abs(finalLedger.reduce((s, e) => s + Number(e.amount), 0)) < 0.009,
  JSON.stringify(finalLedger));
ok('remaining refund records the full refunded amount', Number(finalFinancial.refunded_amount) === partialAmount, JSON.stringify(finalFinancial));
ok('remaining refund voids the payout', finalFinancial.payout_status === 'void', finalFinancial.payout_status);
ok('remaining refund marks payment refunded', finalPaymentState.status === 'refunded', finalPaymentState.status);
ok('remaining refund marks order refunded', finalOrderState.payment_status === 'refunded', finalOrderState.payment_status);

await db.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
