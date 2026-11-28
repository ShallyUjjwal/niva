import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';
import { orderLimiter, paymentLimiter } from '../middleware/rateLimit.js';
import {
  initiateOrderPayment, latestPaymentForOrder, simulateDemoPayment, verifyPaymentWithProvider,
} from '../services/payments/service.js';
import { isPaymentDemoModeEnabled, paymentsConfigured } from '../services/payments/index.js';

const router = Router();

// Public, non-sensitive provider availability. The checkout uses this to avoid
// claiming "test mode" on a deployment with a live provider configured.
router.get('/config', (req, res) => {
  res.json({
    onlinePaymentsEnabled: paymentsConfigured() && process.env.PAYMENTS_LIVE === 'true',
    demoPaymentsEnabled: isPaymentDemoModeEnabled(),
    provider: paymentsConfigured() ? String(process.env.PAYMENT_PROVIDER || '') : null,
  });
});

// POST /api/orders/:id/payment — create (or resume) a provider checkout.
router.post('/:id/payment', requireAuth, orderLimiter, ah(async (req, res) => {
  const payment = await initiateOrderPayment({
    orderId: req.params.id,
    userId: req.user.sub,
    callbackUrl: typeof req.body?.callbackUrl === 'string' ? req.body.callbackUrl : null,
  });
  res.status(201).json({ payment });
}));

// POST /api/orders/:id/payment/demo — explicit no-money outcome for a
// development/test portfolio demo. This path never creates a real payment
// record and never invokes the real verification/refund/webhook flow.
router.post('/:id/payment/demo', requireAuth, paymentLimiter, ah(async (req, res) => {
  const payment = await simulateDemoPayment({
    orderId: req.params.id,
    userId: req.user.sub,
    outcome: req.body?.outcome,
  });
  res.json({ payment });
}));

// GET /api/orders/:id/payment — current attempt, visible to customer, vendor
// owner and admin. It never returns provider credentials or raw payloads.
router.get('/:id/payment', requireAuth, ah(async (req, res) => {
  const payment = await latestPaymentForOrder({
    orderId: req.params.id, userId: req.user.sub, role: req.user.role,
  });
  res.json({ payment });
}));

// POST /api/orders/:id/payment/verify — explicit server-to-server check. The
// browser cannot mark an order paid; only provider-confirmed status can.
router.post('/:id/payment/verify', requireAuth, paymentLimiter, ah(async (req, res) => {
  const order = (await pool.query(
    `select o.customer_id, v.user_id as vendor_user_id, o.vendor_id
       from orders o join vendors v on v.id = o.vendor_id where o.id = $1`,
    [req.params.id],
  )).rows[0];
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (req.user.role !== 'admin' && order.customer_id !== req.user.sub && order.vendor_user_id !== req.user.sub) {
    return res.status(403).json({ error: 'You do not have access to this order.' });
  }
  const payment = await verifyPaymentWithProvider({ orderId: req.params.id, actorId: req.user.sub });
  res.json({ payment });
}));

export default router;
