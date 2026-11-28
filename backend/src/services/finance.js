// =====================================================================
// Marketplace money — commission snapshots, immutable ledger and payouts.
//
// Every write in this module accepts a checked-out Postgres client so the
// caller can make the business mutation and its financial consequence commit
// or roll back together. Amounts are integer paise internally; numeric(…) is
// written back to PostgreSQL as rupees with exactly two decimals.
// =====================================================================
import { randomUUID } from 'node:crypto';

const toPaise = (value) => Math.round(Number(value || 0) * 100);
const toRupees = (paise) => (paise / 100).toFixed(2);

export const LEDGER_AVAILABLE = 'available';

export function commissionFor({ commissionBasePaise, commissionRate }) {
  const rate = Number(commissionRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw Object.assign(new Error('Commission rate must be between 0 and 100.'), { status: 400, expose: true });
  }
  const base = Math.max(0, Math.round(Number(commissionBasePaise) || 0));
  const commissionPaise = Math.min(base, Math.round((base * rate) / 100));
  return { commissionBasePaise: base, commissionPaise, vendorPayablePaise: base - commissionPaise };
}

/**
 * Record the order-level snapshot and its two initial ledger entries.
 * Must run inside the order-creation transaction. The ledger rows are
 * immutable afterwards.
 */
export async function recordOrderFinancials(client, {
  orderId, vendorId, customerId, orderTotal, commissionBase, commissionRate,
  paymentStatus, payoutStatus, ledgerStatus, currency = 'INR',
}) {
  const totals = commissionFor({
    commissionBasePaise: toPaise(commissionBase),
    commissionRate,
  });
  const totalPaise = Math.max(0, toPaise(orderTotal));
  const financial = {
    orderTotal: toRupees(totalPaise),
    commissionBase: toRupees(totals.commissionBasePaise),
    commissionRate: Number(commissionRate).toFixed(2),
    commissionAmount: toRupees(totals.commissionPaise),
    vendorPayable: toRupees(totals.vendorPayablePaise),
  };

  await client.query(
    `insert into order_financials
       (order_id, vendor_id, customer_id, currency, order_total, commission_base,
        commission_rate, commission_amount, vendor_payable, payment_status, payout_status)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     on conflict (order_id) do nothing`,
    [orderId, vendorId, customerId, currency, financial.orderTotal, financial.commissionBase,
      financial.commissionRate, financial.commissionAmount, financial.vendorPayable,
      paymentStatus, payoutStatus],
  );

  const status = ledgerStatus || 'pending';
  await client.query(
    `insert into vendor_ledger_entries
       (vendor_id, order_id, reference, entry_type, amount, currency, status, description)
     values ($1,$2,$3,'sale',$4,$5,$6,$7)
     on conflict (reference) do nothing`,
    [vendorId, orderId, `order:${orderId}:sale`, financial.commissionBase, currency, status,
      'Gross merchandise value for order (net of discount; before NIVA commission)'],
  );
  await client.query(
    `insert into vendor_ledger_entries
       (vendor_id, order_id, reference, entry_type, amount, currency, status, description)
     values ($1,$2,$3,'commission',$4,$5,$6,$7)
     on conflict (reference) do nothing`,
    [vendorId, orderId, `order:${orderId}:commission`, `-${financial.commissionAmount}`, currency, status,
      'NIVA commission retained on this order'],
  );

  return { ...financial, currency };
}

/** Mark a paid order's financial records available. Idempotent. */
export async function markOrderPaid(client, { orderId, paymentReference = null, action = 'payment.settled', paymentId = null, actorId = null }) {
  const { rows } = await client.query(
    `update orders
        set payment_status = 'paid',
            payment_reference = coalesce(payment_reference, $2)
      where id = $1 and payment_status <> 'paid'
      returning id`,
    [orderId, paymentReference],
  );
  await client.query(
    `update order_financials
        set payment_status = 'paid', payout_status = 'available'
      where order_id = $1 and payout_status <> 'void'`,
    [orderId],
  );
  await client.query(
    `update vendor_ledger_entries
        set status = 'available'
      where order_id = $1 and status = 'pending'`,
    [orderId],
  );
  await client.query(
    `insert into payment_audit_events (payment_id, order_id, actor_id, action, detail)
     values ($1,$2,$3,$4,$5::jsonb)`,
    [paymentId, orderId, actorId, action, JSON.stringify({ settled: rows.length > 0 })],
  );
  return rows.length > 0;
}

/**
 * Void unpaid financial records when an order is cancelled/declined. Paid
 * orders are left untouched until a real refund is recorded — a cancellation
 * alone must never pretend money was returned.
 */
export async function voidUnpaidOrderFinancials(client, { orderId, action = 'order.voided' }) {
  const { rows } = await client.query(
    `select payment_status, payout_status from order_financials where order_id = $1 for update`,
    [orderId],
  );
  if (!rows[0] || rows[0].payment_status === 'paid') return false;

  await client.query(
    `update order_financials
        set payout_status = 'void'
      where order_id = $1 and payment_status <> 'paid'`,
    [orderId],
  );
  await client.query(
    `update vendor_ledger_entries
        set status = 'void'
      where order_id = $1 and status in ('pending', 'available')`,
    [orderId],
  );
  await client.query(
    `insert into payment_audit_events (order_id, action, detail)
     values ($1,$2,$3::jsonb)`,
    [orderId, action, JSON.stringify({ voided: true })],
  );
  return true;
}

/**
 * Apply a recorded refund to the vendor ledger. The customer paid NIVA, so
 * both the vendor's payable and NIVA's commission are reversed proportionally
 * to the refunded order total. Idempotency comes from unique reference keys.
 */
export async function recordRefundLedger(client, { refundId, orderId, amount }) {
  const { rows } = await client.query(
    `select * from order_financials where order_id = $1 for update`,
    [orderId],
  );
  const f = rows[0];
  if (!f) return null;

  const orderTotal = toPaise(f.order_total);
  const refundPaise = Math.min(toPaise(amount), orderTotal);
  if (orderTotal <= 0 || refundPaise <= 0) return null;

  const commission = toPaise(f.commission_amount);
  const commissionBase = toPaise(f.commission_base);
  const oldRefundedPaise = toPaise(f.refunded_amount);
  const newRefundedPaise = Math.min(orderTotal, oldRefundedPaise + refundPaise);
  // Reversal is based on the cumulative refunded ratio, not each event's
  // ratio. Otherwise a partial refund followed by the remaining balance would
  // reverse the gross sale twice and drive the ledger negative.
  const cumulativeClawback = Math.round((commissionBase * newRefundedPaise) / orderTotal);
  const priorClawback = Math.round((commissionBase * oldRefundedPaise) / orderTotal);
  const cumulativeCommissionReversal = Math.round((commission * newRefundedPaise) / orderTotal);
  const priorCommissionReversal = Math.round((commission * oldRefundedPaise) / orderTotal);
  const vendorClawback = Math.max(0, Math.min(commissionBase, cumulativeClawback - priorClawback));
  const commissionReversal = Math.max(0, Math.min(commission, cumulativeCommissionReversal - priorCommissionReversal));

  const paid = f.payment_status === 'paid';
  const status = paid ? 'available' : 'pending';
  await client.query(
    `update order_financials
        set refunded_amount = $1,
            payout_status = case when $1 >= order_total then 'void' else payout_status end
      where order_id = $2`,
    [toRupees(newRefundedPaise), orderId],
  );
  await client.query(
    `insert into vendor_ledger_entries
       (vendor_id, order_id, reference, entry_type, amount, currency, status, description)
     values ($1,$2,$3,'refund',$4,$5,$6,$7)
     on conflict (reference) do nothing`,
    [f.vendor_id, orderId, `refund:${refundId}:vendor`, `-${toRupees(vendorClawback)}`, f.currency, status,
      'Vendor payable reversed by an order refund'],
  );
  await client.query(
    `insert into vendor_ledger_entries
       (vendor_id, order_id, reference, entry_type, amount, currency, status, description)
     values ($1,$2,$3,'commission_refund',$4,$5,$6,$7)
     on conflict (reference) do nothing`,
    [f.vendor_id, orderId, `refund:${refundId}:commission`, toRupees(commissionReversal), f.currency, status,
      'NIVA commission reversed by an order refund'],
  );
  return { vendorClawbackPaise: vendorClawback, commissionReversalPaise: commissionReversal };
}

export async function vendorForUser(client, userId) {
  const { rows } = await client.query('select * from vendors where user_id = $1', [userId]);
  return rows[0] || null;
}

export async function vendorEarnings(client, vendorId) {
  const { rows: totals } = await client.query(
    `select
       coalesce(sum(amount) filter (where status = 'pending'), 0)::float as pending,
       coalesce(sum(amount) filter (where status = 'available'), 0)::float as available,
       coalesce(sum(amount) filter (where status = 'payout_pending'), 0)::float as payout_pending,
       coalesce(sum(amount) filter (where status = 'paid'), 0)::float as paid,
       coalesce(sum(amount) filter (where status = 'void'), 0)::float as void
     from vendor_ledger_entries where vendor_id = $1`,
    [vendorId],
  );
  const { rows: entries } = await client.query(
    `select id, order_id, reference, entry_type, amount, currency, status, payout_id,
            description, created_at
       from vendor_ledger_entries
      where vendor_id = $1
      order by created_at desc
      limit 200`,
    [vendorId],
  );
  const { rows: payouts } = await client.query(
    `select id, amount, currency, status, reference, notes, period_start, period_end,
            created_at, paid_at
       from vendor_payouts
      where vendor_id = $1
      order by created_at desc
      limit 100`,
    [vendorId],
  );
  const t = totals[0] || {};
  return {
    pending: Number(t.pending || 0),
    available: Number(t.available || 0),
    payoutPending: Number(t.payout_pending || 0),
    paid: Number(t.paid || 0),
    void: Number(t.void || 0),
    entries: entries.map((e) => ({
      id: e.id, orderId: e.order_id, reference: e.reference, entryType: e.entry_type,
      amount: Number(e.amount), currency: e.currency, status: e.status,
      payoutId: e.payout_id, description: e.description, createdAt: e.created_at,
    })),
    payouts: payouts.map((p) => ({
      id: p.id, amount: Number(p.amount), currency: p.currency, status: p.status,
      reference: p.reference, notes: p.notes, periodStart: p.period_start,
      periodEnd: p.period_end, createdAt: p.created_at, paidAt: p.paid_at,
    })),
  };
}

/**
 * Create a payout record and reserve the vendor's available entries. No bank
 * transfer is performed. An operator marks it paid after transferring money
 * outside NIVA.
 */
export async function createPayout(client, { vendorId, createdBy, notes, periodStart, periodEnd }) {
  const { rows: vendorRows } = await client.query(
    'select id from vendors where id = $1 for update',
    [vendorId],
  );
  if (!vendorRows[0]) throw Object.assign(new Error('Vendor not found.'), { status: 404, expose: true });

  const { rows: entries } = await client.query(
    `select id, amount from vendor_ledger_entries
      where vendor_id = $1 and status = 'available'
      order by created_at, id
      for update`,
    [vendorId],
  );
  const totalPaise = entries.reduce((sum, e) => sum + toPaise(e.amount), 0);
  if (totalPaise <= 0) {
    throw Object.assign(new Error('This vendor has no available balance to settle.'), { status: 409, expose: true });
  }

  const reference = `payout_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
  const { rows: payoutRows } = await client.query(
    `insert into vendor_payouts
       (vendor_id, amount, status, reference, notes, period_start, period_end, created_by)
     values ($1,$2,'pending',$3,$4,$5,$6,$7)
     returning *`,
    [vendorId, toRupees(totalPaise), reference,
      typeof notes === 'string' ? notes.slice(0, 500) : null,
      periodStart || null, periodEnd || null, createdBy],
  );
  const payout = payoutRows[0];
  await client.query(
    `update vendor_ledger_entries
        set status = 'payout_pending', payout_id = $1
      where vendor_id = $2 and status = 'available'`,
    [payout.id, vendorId],
  );
  await client.query(
    `update order_financials
        set payout_status = 'payout_pending'
      where vendor_id = $1 and payout_status = 'available'
        and order_id in (select order_id from vendor_ledger_entries where payout_id = $2)`,
    [vendorId, payout.id],
  );
  return payout;
}

/** Advance a payout. Paid and failed are both operator-confirmed states. */
export async function transitionPayout(client, { payoutId, status, actorId }) {
  if (!['processing', 'paid', 'failed', 'cancelled'].includes(status)) {
    throw Object.assign(new Error('Invalid payout status.'), { status: 400, expose: true });
  }
  const { rows } = await client.query('select * from vendor_payouts where id = $1 for update', [payoutId]);
  const payout = rows[0];
  if (!payout) throw Object.assign(new Error('Payout not found.'), { status: 404, expose: true });
  if (payout.status === 'paid' && status !== 'paid') {
    throw Object.assign(new Error('A paid payout cannot be reopened.'), { status: 409, expose: true });
  }

  // A failed/cancelled payout releases its ledger reservation; the vendor's
  // money remains available for a later retry.
  if (['failed', 'cancelled'].includes(status) && payout.status !== 'paid') {
    await client.query(
      `update vendor_ledger_entries
          set status = 'available', payout_id = null
        where payout_id = $1 and status = 'payout_pending'`,
      [payout.id],
    );
    await client.query(
      `update order_financials
          set payout_status = 'available'
        where order_id in (
          select order_id from vendor_ledger_entries
           where payout_id is null and vendor_id = $1
        ) and payout_status = 'payout_pending'`,
      [payout.vendor_id],
    );
  }

  if (status === 'paid') {
    await client.query(
      `update vendor_ledger_entries
          set status = 'paid'
        where payout_id = $1 and status in ('payout_pending', 'available')`,
      [payout.id],
    );
    await client.query(
      `update order_financials
          set payout_status = 'paid'
        where order_id in (select order_id from vendor_ledger_entries where payout_id = $1)`,
      [payout.id],
    );
  }

  const { rows: updated } = await client.query(
    `update vendor_payouts
        set status = $1,
            paid_at = case when $1 = 'paid' then coalesce(paid_at, now()) else paid_at end
      where id = $2
      returning *`,
    [status, payout.id],
  );
  await client.query(
    `insert into payment_audit_events (actor_id, action, detail)
     values ($1, 'vendor.payout.status', $2::jsonb)`,
    [actorId, JSON.stringify({ payoutId: payout.id, from: payout.status, to: status })],
  );
  return updated[0];
}

export async function reconciliationReport(client) {
  const { rows } = await client.query(
    `select
       f.order_id,
       f.vendor_id,
       f.vendor_payable,
       f.commission_base,
       f.order_total,
       f.refunded_amount,
       coalesce(sum(l.amount) filter (where l.status <> 'void'), 0)::float as ledger_net,
       coalesce(sum(l.amount) filter (where l.status = 'available'), 0)::float as available_net
     from order_financials f
     left join vendor_ledger_entries l on l.order_id = f.order_id
     where f.payout_status <> 'void'
     group by f.order_id, f.vendor_id, f.vendor_payable, f.commission_base, f.order_total, f.refunded_amount
     having abs(
       (f.vendor_payable * (1 - (f.refunded_amount / nullif(f.order_total, 0))))
       - coalesce(sum(l.amount) filter (where l.status <> 'void'), 0)
     ) > 0.009
     order by f.order_id
     limit 200`,
  );
  const { rows: totals } = await client.query(
    `select
       coalesce(sum(commission_amount), 0)::float as commission,
       coalesce(sum(vendor_payable), 0)::float as vendor_payable,
       count(*)::int as orders
     from order_financials`,
  );
  return {
    checkedAt: new Date().toISOString(),
    totals: {
      commission: Number(totals[0]?.commission || 0),
      vendorPayable: Number(totals[0]?.vendor_payable || 0),
      orders: Number(totals[0]?.orders || 0),
    },
    discrepancies: rows.map((r) => ({
      orderId: r.order_id,
      vendorId: r.vendor_id,
      vendorPayable: Number(r.vendor_payable),
      ledgerNet: Number(r.ledger_net),
      availableNet: Number(r.available_net),
    })),
    ok: rows.length === 0,
  };
}
