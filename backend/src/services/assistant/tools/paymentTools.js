// get_payment_options — what the checkout really offers on this deployment.
// Mirrors GET /api/payments/config (public, non-sensitive); no user data.
import { isPaymentDemoModeEnabled, paymentsConfigured } from '../../payments/index.js';

export function getPaymentOptions(env = process.env) {
  let online = false;
  try { online = paymentsConfigured(env) && env.PAYMENTS_LIVE === 'true'; } catch { online = false; }
  const demo = !online && isPaymentDemoModeEnabled(env);
  return {
    cashOnDelivery: true,
    onlinePayment: online ? 'available' : demo ? 'test mode only (no real money is charged)' : 'not available right now',
    note: online
      ? 'Online payment (UPI, cards, net banking) can be chosen at checkout.'
      : 'Customers can currently pay only with Cash on Delivery.',
  };
}
