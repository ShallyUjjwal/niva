// Marketplace commission + settlement ledger regression tests.
//
// Verifies the real API and database together:
//   • commission is computed on merchandise after discount
//   • order financial snapshots and ledger entries agree
//   • a vendor sees only its own earnings
//   • cancellation voids unpaid money; COD completion makes it available
//   • admin payout reservation and paid transition update the ledger
import 'dotenv/config';
import pg from 'pg';
import { assertIsolation } from './isolation-guard.mjs';
import { requireAdminCredentials, requireDemoPassword } from './demoCredentials.mjs';

assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
const DEMO_PASSWORD = requireDemoPassword('commerce-finance');
const ADMIN = requireAdminCredentials('commerce-finance');
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};
const j = (r) => r.json();
const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const stamp = Date.now();

const signup = async (tag) => j(await req('/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ email: `finance.${tag}.${stamp}@example.com`, password: 'password123', fullName: `Finance ${tag}` }),
}));
const customer = await signup('customer');
const other = await signup('other');
ok('customer signup', !!customer.token);
ok('second customer signup', !!other.token);

const adminLogin = await j(await req('/api/auth/login', {
  method: 'POST', body: JSON.stringify({ email: ADMIN.email, password: ADMIN.password }),
}));
const vendorLogin = await j(await req('/api/auth/login', {
  method: 'POST', body: JSON.stringify({ email: 'greenleaf@niva.com', password: DEMO_PASSWORD }),
}));
ok('admin login', !!adminLogin.token);
ok('demo vendor login', !!vendorLogin.token);

const vendor = (await db.query(
  `select v.* from vendors v join users u on u.id = v.user_id where u.email = $1`,
  ['greenleaf@niva.com'],
)).rows[0];
ok('demo vendor row exists', !!vendor);
const plantSlug = `finance-test-${stamp}`;
const price = 1234;
const plant = (await db.query(
  `insert into plants (vendor_id, name, slug, description, price, quantity, availability, rating, reviews_count, attributes)
   values ($1,$2,$3,'Test listing for commerce finance', $4, 8, 'in_stock', 4.5, 1, '{}')
   returning id`,
  [vendor.id, `Finance Test Plant ${stamp}`, plantSlug, price],
)).rows[0];

const place = async (clientReference) => {
  const res = await req('/api/orders', {
    method: 'POST', token: customer.token,
    body: JSON.stringify({
      items: [{ plantId: plant.id, quantity: 1 }],
      deliveryType: 'pickup',
      paymentMethod: 'cod',
      clientReference,
    }),
  });
  const body = await j(res);
  return { res, order: body.orders?.[0] };
};

const first = await place(`finance-cancel-${stamp}`);
ok('COD order created', first.res.status === 201 && !!first.order?.id, JSON.stringify(first.order).slice(0, 160));
const financial = (await db.query('select * from order_financials where order_id = $1', [first.order.id])).rows[0];
const rate = Number(vendor.commission_rate);
const expectedCommission = Math.round(price * rate) / 100; // price is rupees; rate is percent
// The service works in paise and rounds to two decimals.
const expectedCommission2 = Math.round((price * 100 * rate) / 100) / 100;
ok('financial snapshot exists', !!financial);
ok('commission base is merchandise after discount', Number(financial.commission_base) === price, financial?.commission_base);
ok('commission uses the vendor rate', Number(financial.commission_amount) === expectedCommission2, `${financial?.commission_amount} vs ${expectedCommission2}`);
ok('vendor payable = base - commission', Number(financial.vendor_payable) === Math.round((price - expectedCommission2) * 100) / 100, financial?.vendor_payable);
const ledger = (await db.query(
  `select entry_type, amount, status from vendor_ledger_entries where order_id = $1 order by entry_type`,
  [first.order.id],
)).rows;
ok('two immutable ledger entries created', ledger.length === 2, JSON.stringify(ledger));
ok('ledger sale + commission equals payable', Math.abs(ledger.reduce((s, e) => s + Number(e.amount), 0) - Number(financial.vendor_payable)) < 0.009);
ok('unpaid COD ledger is pending', ledger.every(e => e.status === 'pending'), JSON.stringify(ledger));

const earnings = await j(await req('/api/vendors/me/earnings', { token: vendorLogin.token }));
ok('vendor earnings endpoint is scoped and returns balances', earnings.vendorId === vendor.id && typeof earnings.available === 'number');
ok('vendor sees its pending ledger entry', (earnings.entries || []).some(e => e.orderId === first.order.id && e.status === 'pending'));
const customerEarnings = await req('/api/vendors/me/earnings', { token: customer.token });
ok('customer cannot read vendor earnings (403)', customerEarnings.status === 403, `got ${customerEarnings.status}`);

// A newly onboarded vendor cannot see the first vendor's entries.
const newVendorSignup = await signup('newvendor');
const becomeVendor = await req('/api/vendors', {
  method: 'POST', token: newVendorSignup.token,
  body: JSON.stringify({ businessName: `Finance Test Store ${stamp}`, phone: '9812345678', city: 'Noida' }),
});
const becomeBody = await j(becomeVendor);
ok('second vendor created', becomeVendor.status === 201 && !!becomeBody.token, JSON.stringify(becomeBody).slice(0, 120));
const ownEarnings = await j(await req('/api/vendors/me/earnings', { token: becomeBody.token }));
ok('second vendor has its own empty ledger', (ownEarnings.entries || []).every(e => e.orderId !== first.order.id));
ok('second vendor id differs from first', ownEarnings.vendorId !== vendor.id);

const cancel = await req(`/api/orders/${first.order.id}/status`, {
  method: 'PATCH', token: customer.token, body: JSON.stringify({ status: 'cancelled' }),
});
ok('customer can cancel pending COD order', cancel.status === 200);
const cancelledLedger = (await db.query(
  `select status from vendor_ledger_entries where order_id = $1`,
  [first.order.id],
)).rows;
ok('cancellation voids unpaid ledger entries', cancelledLedger.every(r => r.status === 'void'), JSON.stringify(cancelledLedger));
const cancelledFinancial = (await db.query('select payout_status, payment_status from order_financials where order_id = $1', [first.order.id])).rows[0];
ok('cancellation does not fabricate a refund', cancelledFinancial.payment_status === 'pending' && cancelledFinancial.payout_status === 'void', JSON.stringify(cancelledFinancial));

const second = await place(`finance-complete-${stamp}`);
ok('second COD order created', second.res.status === 201 && !!second.order?.id);
for (const status of ['accepted', 'preparing', 'ready', 'completed']) {
  const r = await req(`/api/orders/${second.order.id}/status`, {
    method: 'PATCH', token: vendorLogin.token, body: JSON.stringify({ status }),
  });
  ok(`vendor transition ${status}`, r.status === 200, `got ${r.status}`);
}
const completed = (await db.query(
  `select o.payment_status, f.payment_status as financial_payment, f.payout_status,
          (select array_agg(status order by entry_type) from vendor_ledger_entries where order_id = o.id) as ledger_statuses
     from orders o join order_financials f on f.order_id = o.id where o.id = $1`,
  [second.order.id],
)).rows[0];
ok('completed COD order is marked paid', completed.payment_status === 'paid');
ok('completed COD financials are available', completed.financial_payment === 'paid' && completed.payout_status === 'available');
ok('completed COD ledger is available', Array.isArray(completed.ledger_statuses) && completed.ledger_statuses.every(s => s === 'available'), JSON.stringify(completed.ledger_statuses));

const settlement = await j(await req('/api/admin/settlements', { token: adminLogin.token }));
ok('admin settlement view lists the vendor', (settlement.vendors || []).some(v => v.id === vendor.id));
ok('admin reconciliation has no discrepancies for this data', settlement.reconciliation?.ok === true, JSON.stringify(settlement.reconciliation?.discrepancies?.slice(0, 2)));
const beforeAvailable = settlement.vendors.find(v => v.id === vendor.id)?.available || 0;
ok('vendor has available balance after completion', beforeAvailable > 0, String(beforeAvailable));

const payoutRes = await req('/api/admin/settlements/payouts', {
  method: 'POST', token: adminLogin.token, body: JSON.stringify({ vendorId: vendor.id, notes: 'Finance regression payout' }),
});
const payout = await j(payoutRes);
ok('admin can create a payout record', payoutRes.status === 201 && !!payout.id, JSON.stringify(payout));
ok('payout amount is positive', Number(payout.amount) > 0);
const reserved = (await db.query(
  `select status, payout_id from vendor_ledger_entries where order_id = $1`,
  [second.order.id],
)).rows;
ok('payout reserves available ledger entries', reserved.every(e => e.status === 'payout_pending' && e.payout_id === payout.id), JSON.stringify(reserved));

const paidRes = await req(`/api/admin/settlements/payouts/${payout.id}`, {
  method: 'PATCH', token: adminLogin.token, body: JSON.stringify({ status: 'paid' }),
});
ok('admin can mark a payout paid', paidRes.status === 200);
const paidLedger = (await db.query(
  `select status from vendor_ledger_entries where order_id = $1`,
  [second.order.id],
)).rows;
ok('paid payout moves ledger to paid', paidLedger.every(e => e.status === 'paid'), JSON.stringify(paidLedger));
const afterEarnings = await j(await req('/api/vendors/me/earnings', { token: vendorLogin.token }));
ok('vendor earnings reflect paid balance', Number(afterEarnings.paid) > 0);
ok('payout history is visible to vendor', (afterEarnings.payouts || []).some(p => p.id === payout.id && p.status === 'paid'));

// Clean up the dedicated listing so the shared catalog is not polluted for
// later suites (the orders/ledger remain as a useful audit trail in the
// disposable database).
await db.query('update plants set quantity = 0, availability = $1 where id = $2', ['out_of_stock', plant.id]);
await db.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
