// Razorpay adapter — server-side only.
//
// No SDK is used: a tiny fetch wrapper keeps the provider boundary obvious and
// ensures keys, raw webhook bodies and signatures never leave this module.
// This adapter never marks a payment successful; only a verified webhook (or a
// server-to-server fetch that the service explicitly trusts) can do that.
import { createHmac, timingSafeEqual } from 'node:crypto';

const API_BASE = 'https://api.razorpay.com/v1';
const REQUEST_TIMEOUT_MS = 12_000;

export class PaymentProviderError extends Error {
  constructor(message, { status = 502, code = 'PAYMENT_PROVIDER_ERROR', retryable = true } = {}) {
    super(message);
    this.name = 'PaymentProviderError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function authHeader(keyId, keySecret) {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

async function request(provider, path, { method = 'GET', body, idempotencyKey } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers = {
      Authorization: authHeader(provider.keyId, provider.keySecret),
      Accept: 'application/json',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['X-Razorpay-Idempotency-Key'] = idempotencyKey;
    const res = await fetch(`${provider.apiBase || API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    let payload = null;
    try { payload = await res.json(); } catch { /* provider returned no JSON */ }
    if (!res.ok) {
      // Never propagate provider response bodies to clients: they can contain
      // internal identifiers. The service records only a safe status/code.
      throw new PaymentProviderError('The payment provider rejected the request.', {
        status: res.status === 401 ? 503 : 502,
        code: `PROVIDER_HTTP_${res.status}`,
        retryable: res.status >= 500 || res.status === 429,
      });
    }
    return payload;
  } catch (err) {
    if (err instanceof PaymentProviderError) throw err;
    if (err?.name === 'AbortError') {
      throw new PaymentProviderError('The payment provider timed out.', { code: 'PROVIDER_TIMEOUT' });
    }
    throw new PaymentProviderError('The payment provider is unreachable.', { code: 'PROVIDER_UNREACHABLE' });
  } finally {
    clearTimeout(timer);
  }
}

function signatureFor(rawBody, secret) {
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8');
  return createHmac('sha256', secret).update(body).digest('hex');
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function createRazorpayProvider({
  keyId = process.env.RAZORPAY_KEY_ID,
  keySecret = process.env.RAZORPAY_KEY_SECRET,
  webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET,
  apiBase = process.env.PAYMENT_API_BASE || API_BASE,
} = {}) {
  return {
    name: 'razorpay',
    configured: Boolean(keyId && keySecret && webhookSecret),
    apiBase,

    async createPayment({ order, amount, currency, customer, callbackUrl, receipt }) {
      const payload = {
        // Razorpay expects the smallest currency unit (paise for INR).
        amount: Math.round(Number(amount) * 100),
        currency,
        description: `NIVA order ${String(order.id).slice(0, 8).toUpperCase()}`,
        reference_id: order.id,
        callback_url: callbackUrl,
        callback_method: 'get',
        notes: {
          niva_order_id: order.id,
          niva_vendor_id: order.vendor_id,
        },
      };
      if (customer?.email) payload.customer = { email: customer.email, name: customer.name || undefined };
      // The model's payment-link API does not accept a receipt field; the
      // provider reference is the order id, which is safely idempotent.
      void receipt;
      const result = await request({ keyId, keySecret, apiBase }, '/payment_links', {
        method: 'POST', body: payload,
      });
      if (!result?.id || !result?.short_url) {
        throw new PaymentProviderError('The payment provider returned an invalid payment link.', {
          code: 'PROVIDER_INVALID_RESPONSE',
        });
      }
      return {
        providerOrderId: result.id,
        providerPaymentId: null,
        providerReference: result.reference_id || order.id,
        checkoutUrl: result.short_url,
        status: result.status || 'created',
      };
    },

    async fetchPayment(providerPaymentId) {
      const result = await request({ keyId, keySecret, apiBase }, `/payments/${encodeURIComponent(providerPaymentId)}`);
      return {
        providerPaymentId: result.id,
        status: result.status,
        amount: Number(result.amount || 0) / 100,
        currency: result.currency,
        errorCode: result.error_code || null,
        errorDescription: result.error_description || null,
      };
    },

    async createRefund({ providerPaymentId, amount, currency, reason, idempotencyKey }) {
      const result = await request({ keyId, keySecret, apiBase }, `/payments/${encodeURIComponent(providerPaymentId)}/refund`, {
        method: 'POST',
        idempotencyKey,
        body: {
          amount: Math.round(Number(amount) * 100),
          speed: 'normal',
          notes: { reason: String(reason || 'NIVA order refund').slice(0, 200), currency },
        },
      });
      return {
        providerRefundId: result.id,
        status: result.status === 'processed' ? 'succeeded' : (result.status || 'pending'),
        amount: Number(result.amount || 0) / 100,
      };
    },

    verifyWebhook(rawBody, signature) {
      if (!webhookSecret) return false;
      return safeEqualHex(signature, signatureFor(rawBody, webhookSecret));
    },

    parseWebhook(rawBody) {
      let payload;
      try { payload = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)); }
      catch { throw new PaymentProviderError('Malformed webhook payload.', { status: 400, code: 'WEBHOOK_INVALID' }); }
      const eventType = String(payload?.event || '');
      const eventId = String(payload?.id || payload?.event_id || '');
      const entity = payload?.payload || {};
      return { eventType, eventId, entity, payload };
    },
  };
}

/** Test seam: sign a raw body exactly as the provider would. */
export function signRazorpayWebhook(rawBody, secret) {
  return signatureFor(rawBody, secret);
}

export function createDisabledProvider() {
  return {
    name: 'disabled',
    configured: false,
    async createPayment() { throw new PaymentProviderError('Online payments are not configured.', { status: 503, code: 'PAYMENTS_NOT_CONFIGURED', retryable: false }); },
    async fetchPayment() { throw new PaymentProviderError('Online payments are not configured.', { status: 503, code: 'PAYMENTS_NOT_CONFIGURED', retryable: false }); },
    async createRefund() { throw new PaymentProviderError('Online payments are not configured.', { status: 503, code: 'PAYMENTS_NOT_CONFIGURED', retryable: false }); },
    verifyWebhook() { return false; },
    parseWebhook() { throw new PaymentProviderError('Webhooks are not configured.', { status: 503, code: 'PAYMENTS_NOT_CONFIGURED' }); },
  };
}
