import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';
import { paymentLimiter } from '../middleware/rateLimit.js';
import { adminAction } from '../services/adminAudit.js';
import {
  createPayout, reconciliationReport, transitionPayout, vendorEarnings,
} from '../services/finance.js';
import { refundPayment } from '../services/payments/service.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

// GET /api/admin/settlements — vendor balances, recent payouts and reconciliation.
router.get('/settlements', ah(async (req, res) => {
  const { rows: vendors } = await pool.query(
    `select v.id, v.slug, v.business_name, v.commission_rate,
            coalesce(sum(l.amount) filter (where l.status = 'available'), 0)::float as available,
            coalesce(sum(l.amount) filter (where l.status = 'pending'), 0)::float as pending,
            coalesce(sum(l.amount) filter (where l.status = 'payout_pending'), 0)::float as payout_pending,
            coalesce(sum(l.amount) filter (where l.status = 'paid'), 0)::float as paid
       from vendors v
       left join vendor_ledger_entries l on l.vendor_id = v.id
      group by v.id
      order by available desc, v.business_name`,
  );
  const { rows: payouts } = await pool.query(
    `select p.*, v.business_name, v.slug
       from vendor_payouts p join vendors v on v.id = p.vendor_id
      order by p.created_at desc limit 200`,
  );
  const report = await reconciliationReport(pool);
  res.json({
    vendors: vendors.map((v) => ({
      id: v.id, slug: v.slug, businessName: v.business_name,
      commissionRate: Number(v.commission_rate),
      available: Number(v.available), pending: Number(v.pending),
      payoutPending: Number(v.payout_pending), paid: Number(v.paid),
    })),
    payouts: payouts.map((p) => ({
      id: p.id, vendorId: p.vendor_id, businessName: p.business_name, vendorSlug: p.slug,
      amount: Number(p.amount), currency: p.currency, status: p.status,
      reference: p.reference, notes: p.notes, createdAt: p.created_at, paidAt: p.paid_at,
    })),
    reconciliation: report,
  });
}));

router.get('/settlements/reconciliation', ah(async (req, res) => {
  res.json(await reconciliationReport(pool));
}));

// Create a payout record. This reserves available ledger entries but does not
// transfer money; an operator performs the bank/UPI transfer and then marks it
// paid after confirmation.
router.post('/settlements/payouts', adminAction('vendor.payout.create', 'vendor_payout', async (req, client) => {
  const vendorId = req.body?.vendorId;
  if (typeof vendorId !== 'string') {
    return { abort: { status: 400, body: { error: 'vendorId is required.' } } };
  }
  let payout;
  try {
    payout = await createPayout(client, {
      vendorId,
      createdBy: req.user.sub,
      notes: req.body?.notes,
      periodStart: req.body?.periodStart || null,
      periodEnd: req.body?.periodEnd || null,
    });
  } catch (err) {
    if (err.status) return { abort: { status: err.status, body: { error: err.message } } };
    throw err;
  }
  return {
    status: 201,
    entityId: payout.id,
    after: { status: payout.status, amount: Number(payout.amount) },
    body: {
      id: payout.id, vendorId: payout.vendor_id, amount: Number(payout.amount),
      currency: payout.currency, status: payout.status, reference: payout.reference,
    },
  };
}));

router.patch('/settlements/payouts/:id', adminAction('vendor.payout.status', 'vendor_payout', async (req, client) => {
  const status = req.body?.status;
  if (!['processing', 'paid', 'failed', 'cancelled'].includes(status)) {
    return { abort: { status: 400, body: { error: 'status must be processing, paid, failed, or cancelled.' } } };
  }
  const { rows: beforeRows } = await client.query('select status from vendor_payouts where id = $1', [req.params.id]);
  if (!beforeRows[0]) return { abort: { status: 404, body: { error: 'Payout not found.' } } };
  let payout;
  try {
    payout = await transitionPayout(client, { payoutId: req.params.id, status, actorId: req.user.sub });
  } catch (err) {
    if (err.status) return { abort: { status: err.status, body: { error: err.message } } };
    throw err;
  }
  return {
    entityId: payout.id,
    before: { status: beforeRows[0].status },
    after: { status: payout.status },
    body: {
      id: payout.id, status: payout.status,
      amount: Number(payout.amount), paidAt: payout.paid_at,
    },
  };
}));

router.get('/payments', ah(async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 300);
  const { rows } = await pool.query(
    `select p.id, p.order_id, p.provider, p.status, p.amount, p.currency,
            p.provider_reference, p.failure_code, p.created_at, p.paid_at,
            u.email as customer_email, o.payment_status as order_payment_status,
            coalesce((select sum(r.amount) from refunds r where r.payment_id = p.id and r.status = 'succeeded'), 0)::float as refunded
       from payments p
       join orders o on o.id = p.order_id
       join users u on u.id = p.customer_id
      order by p.created_at desc limit $1`,
    [limit],
  );
  res.json(rows.map((p) => ({
    id: p.id, orderId: p.order_id, provider: p.provider, status: p.status,
    amount: Number(p.amount), currency: p.currency, providerReference: p.provider_reference,
    failureCode: p.failure_code, createdAt: p.created_at, paidAt: p.paid_at,
    customerEmail: p.customer_email, orderPaymentStatus: p.order_payment_status,
    refunded: Number(p.refunded),
  })));
}));

router.post('/payments/:id/refund', paymentLimiter, ah(async (req, res) => {
  const refund = await refundPayment({
    paymentId: req.params.id,
    adminId: req.user.sub,
    amount: req.body?.amount,
    reason: req.body?.reason,
  });
  res.status(201).json({
    refund: {
      id: refund.id, paymentId: refund.payment_id, orderId: refund.order_id,
      amount: Number(refund.amount), status: refund.status,
      providerRefundId: refund.provider_refund_id,
    },
  });
}));

// GET /api/admin/vendors/:slug/earnings — support/ops view, same math as vendor.
router.get('/vendors/:slug/earnings', ah(async (req, res) => {
  const { rows } = await pool.query('select id from vendors where slug = $1', [req.params.slug]);
  if (!rows[0]) return res.status(404).json({ error: 'Vendor not found.' });
  res.json(await vendorEarnings(pool, rows[0].id));
}));

router.patch('/vendors/:slug/commission', adminAction('vendor.commission.change', 'vendor', async (req, client) => {
  const rate = Number(req.body?.commissionRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return { abort: { status: 400, body: { error: 'commissionRate must be between 0 and 100.' } } };
  }
  const { rows: beforeRows } = await client.query(
    'select commission_rate from vendors where slug = $1 for update', [req.params.slug],
  );
  if (!beforeRows[0]) return { abort: { status: 404, body: { error: 'Vendor not found.' } } };
  await client.query(
    'update vendors set commission_rate = $1 where slug = $2',
    [rate.toFixed(2), req.params.slug],
  );
  return {
    entityId: req.params.slug,
    before: { commissionRate: Number(beforeRows[0].commission_rate) },
    after: { commissionRate: rate },
    body: { ok: true, slug: req.params.slug, commissionRate: rate },
  };
}));

export default router;
