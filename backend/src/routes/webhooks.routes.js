import { Router } from 'express';
import express from 'express';
import { processWebhook } from '../services/payments/service.js';
import { webhookLimiter } from '../middleware/rateLimit.js';

const router = Router();

// This router MUST be mounted before the global express.json() middleware so
// the provider signature is checked against the exact raw bytes. Re-serialising
// parsed JSON would change whitespace and break the HMAC.
router.post(
  '/payments/:provider',
  webhookLimiter,
  express.raw({ type: 'application/json', limit: '256kb' }),
  async (req, res, next) => {
    try {
      const requested = String(req.params.provider || '').toLowerCase();
      const configured = String(process.env.PAYMENT_PROVIDER || 'disabled').toLowerCase();
      if (requested !== configured) {
        return res.status(404).json({ error: 'Not found.' });
      }
      if (configured === 'mock' || process.env.PAYMENTS_DEMO_MODE === 'true') {
        return res.status(404).json({ error: 'Not found.' });
      }
      const signature = req.get('x-razorpay-signature') || req.get('x-payment-signature') || '';
      const eventId = req.get('x-razorpay-event-id') || null;
      const result = await processWebhook({
        rawBody: Buffer.isBuffer(req.body) ? req.body : Buffer.from(''),
        signature,
        eventIdHeader: eventId,
      });
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
