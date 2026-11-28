import pg from 'pg';
import { assertIsolation } from './isolation-guard.mjs';

assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
const stamp = Date.now();
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let passed = 0;
let failed = 0;
const ok = (name, condition, detail = '') => {
  if (condition) { passed += 1; console.log(`  ✓ ${name}`); }
  else { failed += 1; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
};
const req = (path, { token, ...options } = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  ...options,
});
const json = (response) => response.json();

const locationRows = await req('/api/locations/societies?q=ATS%20Village').then(json);
const society = Array.isArray(locationRows) ? locationRows[0] : null;
const listing = (await db.query(
  `select p.id, p.quantity, v.city
     from plants p join vendors v on v.id = p.vendor_id
    where p.quantity >= 20 and v.verification_status = 'approved'
      and v.city ilike '%noida%'
    order by p.quantity desc, p.id limit 1`,
)).rows[0];
ok('found test location and approved in-stock Noida listing', !!society?.id && !!listing, JSON.stringify({ society: !!society?.id, listing: !!listing }));

const signup = async (who) => json(await req('/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({
    email: `mockpay.${who}.${stamp}@example.com`, password: 'password123', fullName: `Mock Pay ${who}`,
  }),
}));
const customerA = await signup('a');
const customerB = await signup('b');
ok('created two isolated customers', !!customerA.token && !!customerB.token);

const makeOrder = async (token, tag, paymentMethod = 'upi') => {
  const response = await req('/api/orders', {
    method: 'POST', token,
    body: JSON.stringify({
      items: [{ plantId: listing.id, quantity: 1 }],
      deliveryType: 'delivery',
      deliveryAddress: `Mock payment ${tag}, Noida`,
      deliverySocietyId: society.id,
      paymentMethod,
      clientReference: `mock-${tag}-${stamp}`,
    }),
  });
  const body = await json(response);
  return { response, body, order: body.orders?.[0] };
};

const config = await req('/api/orders/config').then(json);
ok('demo mode is disclosed separately from real online payments', config.demoPaymentsEnabled === true && config.onlinePaymentsEnabled === false, JSON.stringify(config));

const legacyOnline = await makeOrder(customerA.token, 'legacy-online');
const foreignLegacyAttempt = await req(`/api/orders/${legacyOnline.order?.id}/pay`, {
  method: 'POST', token: customerB.token, body: JSON.stringify({}),
});
ok('retired legacy endpoint preserves order ownership checks', foreignLegacyAttempt.status === 403, `status=${foreignLegacyAttempt.status}`);
const legacyOnlineAttempt = await req(`/api/orders/${legacyOnline.order?.id}/pay`, {
  method: 'POST', token: customerA.token, body: JSON.stringify({}),
});
const legacyOnlineState = (await db.query(
  'select payment_status, payment_method, payment_reference from orders where id = $1', [legacyOnline.order?.id],
)).rows[0];
const legacyOnlineFinance = (await db.query(
  'select payment_status, payout_status from order_financials where order_id = $1', [legacyOnline.order?.id],
)).rows[0];
ok('legacy /pay cannot bypass the configured mock provider', legacyOnlineAttempt.status === 410
  && legacyOnlineState?.payment_status === 'pending'
  && legacyOnlineState?.payment_method === 'upi'
  && !legacyOnlineState?.payment_reference,
JSON.stringify({ status: legacyOnlineAttempt.status, legacyOnlineState }));
ok('legacy /pay leaves online finance and ledger untouched', legacyOnlineFinance?.payment_status === 'pending'
  && legacyOnlineFinance?.payout_status === 'pending'
  && (await db.query('select count(*)::int n from vendor_ledger_entries where order_id = $1 and status = $2', [legacyOnline.order?.id, 'pending'])).rows[0].n > 0,
JSON.stringify(legacyOnlineFinance));

for (const outcome of ['success', 'failure', 'pending']) {
  const placed = await makeOrder(customerA.token, outcome);
  ok(`${outcome}: order is created as pending for the mock endpoint`, placed.response.status === 201 && placed.order?.paymentStatus === 'pending', JSON.stringify(placed.body).slice(0, 220));
  const response = await req(`/api/orders/${placed.order?.id}/payment/demo`, {
    method: 'POST', token: customerA.token, body: JSON.stringify({ outcome }),
  });
  const body = await json(response);
  ok(`${outcome}: demo outcome is returned`, response.status === 200 && body.payment?.status === `demo_${outcome}` && body.payment.moneyMoved === false, JSON.stringify(body));
  ok(`${outcome}: reference is clearly simulated`, String(body.payment?.providerReference).startsWith(`demo_${outcome}_`), body.payment?.providerReference);

  const order = (await db.query('select payment_status, payment_reference from orders where id = $1', [placed.order?.id])).rows[0];
  const finance = (await db.query('select payment_status, payout_status from order_financials where order_id = $1', [placed.order?.id])).rows[0];
  const ledger = (await db.query('select status from vendor_ledger_entries where order_id = $1', [placed.order?.id])).rows;
  const realPayments = (await db.query('select count(*)::int n from payments where order_id = $1', [placed.order?.id])).rows[0].n;
  const demoAudit = (await db.query(
    "select action, detail from payment_audit_events where order_id = $1 and action = $2 order by created_at desc limit 1",
    [placed.order?.id, `payment.demo.${outcome}`],
  )).rows[0];
  ok(`${outcome}: order and finance use isolated test states`, order?.payment_status === 'test' && finance?.payment_status === 'test' && demoAudit?.detail?.outcome === outcome, JSON.stringify({ order, finance, outcome: demoAudit?.detail?.outcome }));
  ok(`${outcome}: finance is not payout eligible`, finance?.payout_status === 'void' && ledger.length > 0 && ledger.every((x) => x.status === 'void'), JSON.stringify({ finance, ledger }));
  ok(`${outcome}: no real payment record was created`, realPayments === 0, `records=${realPayments}`);

  if (['failure', 'pending'].includes(outcome)) {
    const otherCustomerRetry = await req(`/api/orders/${placed.order?.id}/payment/demo`, {
      method: 'POST', token: customerB.token, body: JSON.stringify({ outcome: 'success' }),
    });
    const afterOtherCustomerRetry = (await db.query(
      'select payment_status, payment_reference from orders where id = $1', [placed.order?.id],
    )).rows[0];
    ok(`${outcome}: another customer cannot retry the failed/pending demo order`, otherCustomerRetry.status === 403
      && afterOtherCustomerRetry?.payment_status === 'test'
      && afterOtherCustomerRetry?.payment_reference === body.payment?.providerReference,
    JSON.stringify({ status: otherCustomerRetry.status, state: afterOtherCustomerRetry }));

    const retry = await req(`/api/orders/${placed.order?.id}/payment/demo`, {
      method: 'POST', token: customerA.token, body: JSON.stringify({ outcome: 'success' }),
    });
    const retryBody = await json(retry);
    const retryOrder = (await db.query(
      'select payment_status, payment_reference from orders where id = $1', [placed.order?.id],
    )).rows[0];
    const retryFinance = (await db.query(
      'select payment_status, payout_status from order_financials where order_id = $1', [placed.order?.id],
    )).rows[0];
    ok(`${outcome}: retry can record a new successful demo attempt`, retry.status === 200
      && retryBody.payment?.status === 'demo_success'
      && retryOrder?.payment_status === 'test'
      && retryOrder?.payment_reference === retryBody.payment?.providerReference,
    JSON.stringify({ status: retry.status, paymentStatus: retryOrder?.payment_status }));
    ok(`${outcome}: retry still cannot create paid or payout-eligible finance`, retryFinance?.payment_status === 'test'
      && retryFinance?.payout_status === 'void'
      && (await db.query("select count(*)::int n from payments where order_id = $1", [placed.order?.id])).rows[0].n === 0,
    JSON.stringify(retryFinance));
  }
}

const owned = await makeOrder(customerA.token, 'ownership');
const crossAccount = await req(`/api/orders/${owned.order?.id}/payment/demo`, {
  method: 'POST', token: customerB.token, body: JSON.stringify({ outcome: 'success' }),
});
ok('cross-account mock payment is denied', crossAccount.status === 403, `status=${crossAccount.status}`);
const afterDenied = (await db.query('select payment_status, payment_reference from orders where id = $1', [owned.order?.id])).rows[0];
ok('denied cross-account attempt does not mutate order', afterDenied?.payment_status === 'pending' && !afterDenied.payment_reference, JSON.stringify(afterDenied));

const unauthenticated = await req(`/api/orders/${owned.order?.id}/payment/demo`, {
  method: 'POST', body: JSON.stringify({ outcome: 'success' }),
});
ok('unauthenticated mock payment is denied', unauthenticated.status === 401, `status=${unauthenticated.status}`);

const cod = await makeOrder(customerA.token, 'cod', 'cod');
const codAttempt = await req(`/api/orders/${cod.order?.id}/payment/demo`, {
  method: 'POST', token: customerA.token, body: JSON.stringify({ outcome: 'success' }),
});
ok('COD order cannot use mock payment', codAttempt.status === 409, `status=${codAttempt.status}`);
const legacyCodAttempt = await req(`/api/orders/${cod.order?.id}/pay`, {
  method: 'POST', token: customerA.token, body: JSON.stringify({}),
});
ok('legacy /pay cannot rewrite a COD order', legacyCodAttempt.status === 410, `status=${legacyCodAttempt.status}`);
const codState = (await db.query('select payment_status, payment_method from orders where id = $1', [cod.order?.id])).rows[0];
ok('COD order state remains unchanged', codState?.payment_status === 'pending' && codState.payment_method === 'cod', JSON.stringify(codState));
const codFinance = (await db.query(
  'select payment_status, payout_status from order_financials where order_id = $1', [cod.order?.id],
)).rows[0];
const codLedger = (await db.query(
  'select status from vendor_ledger_entries where order_id = $1', [cod.order?.id],
)).rows;
ok('COD finance and ledger remain pending after rejected payment attempts', codFinance?.payment_status === 'pending'
  && codFinance?.payout_status === 'pending' && codLedger.length > 0 && codLedger.every((entry) => entry.status === 'pending'),
JSON.stringify({ codFinance, codLedger }));
const customerHistory = await req('/api/orders/mine', { token: customerA.token }).then(json);
const codHistoryOrder = customerHistory.find((entry) => entry.id === cod.order?.id);
ok('COD remains unchanged in customer order history', codHistoryOrder?.paymentStatus === 'pending'
  && codHistoryOrder?.paymentMethod === 'cod' && !codHistoryOrder?.paymentReference,
JSON.stringify(codHistoryOrder && { paymentStatus: codHistoryOrder.paymentStatus, paymentMethod: codHistoryOrder.paymentMethod, paymentReference: codHistoryOrder.paymentReference }));

const realVerify = await req(`/api/orders/${owned.order?.id}/payment/verify`, {
  method: 'POST', token: customerA.token, body: JSON.stringify({}),
});
ok('provider verification cannot use mock provider', realVerify.status === 409, `status=${realVerify.status}`);
const mockWebhook = await req('/api/webhooks/payments/mock', {
  method: 'POST', body: JSON.stringify({ event: 'payment.captured', id: 'fake-event' }),
});
ok('mock provider cannot use webhook route', mockWebhook.status === 404, `status=${mockWebhook.status}`);

await db.end();
console.log(`MOCK PAYMENT API: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
