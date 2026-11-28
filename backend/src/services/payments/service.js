// =====================================================================
// Payment orchestration.
//
// Provider adapters only talk to the provider; this service owns NIVA's
// database state and the invariants that make money safe:
//   • an order can have only one live payment attempt
//   • a payment becomes paid only after signature-verified webhook data or a
//     server-to-server provider status check with an exact amount match
//   • webhook event ids are unique, so retries are harmless
//   • refunds are recorded before/after the provider call and reconciled
// =====================================================================
import { createHash, randomUUID } from 'node:crypto';
import { pool } from '../../db.js';
import { getPaymentProvider, isPaymentDemoModeEnabled, paymentsConfigured } from './index.js';
import { PaymentProviderError } from './razorpay.js';
import { markOrderPaid, recordRefundLedger, voidUnpaidOrderFinancials } from '../finance.js';
import { reportError, reportSecurityEvent } from '../observability.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const safeError = (err) => ({
  code: err?.code && String(err.code).startsWith('PROVIDER_') ? String(err.code).slice(0, 60) : 'PAYMENT_PROVIDER_ERROR',
  message: 'The payment provider could not complete the request.',
});

async function audit(client, { paymentId = null, orderId = null, actorId = null, action, detail = {} }) {
  await client.query(
    `insert into payment_audit_events (payment_id, order_id, actor_id, action, detail)
     values ($1,$2,$3,$4,$5::jsonb)`,
    [paymentId, orderId, actorId, action, JSON.stringify(detail)],
  );
}

export function paymentToJson(p) {
  if (!p) return null;
  return {
    id: p.id,
    orderId: p.order_id,
    provider: p.provider,
    status: p.status,
    amount: Number(p.amount),
    currency: p.currency,
    checkoutUrl: p.status === 'requires_action' || p.status === 'pending' ? p.checkout_url : null,
    providerReference: p.provider_reference,
    failureCode: p.failure_code,
    createdAt: p.created_at,
    paidAt: p.paid_at,
  };
}

/**
 * Record an explicit no-money demo outcome. This deliberately does not create
 * a `payments` row, call markOrderPaid(), or invoke provider verification.
 * Existing `test` order status and the demo reference prefix keep the result
 * distinct from collected money without requiring a schema migration.
 */
export async function simulateDemoPayment({ orderId, userId, outcome }) {
  if (!isPaymentDemoModeEnabled()) {
    throw Object.assign(new Error('Demo payments are disabled.'), {
      status: 404, expose: true, code: 'PAYMENTS_DEMO_DISABLED',
    });
  }
  if (!UUID_RE.test(String(orderId))) {
    throw Object.assign(new Error('Invalid order id.'), { status: 400, expose: true });
  }

  const provider = getPaymentProvider();
  if (provider.name !== 'mock' || typeof provider.simulateOutcome !== 'function') {
    throw Object.assign(new Error('Mock payment provider is unavailable.'), {
      status: 404, expose: true, code: 'PAYMENTS_DEMO_DISABLED',
    });
  }

  // Validate before opening a DB transaction; provider simulation is pure and
  // does not make network calls.
  const simulated = provider.simulateOutcome({ orderId, outcome });
  // Keep all demo attempts in the dedicated non-money `test` state. The
  // simulated outcome lives in the audit event and demo_* reference, never in
  // real provider states such as `paid`, `failed`, or `pending`.
  const orderPaymentStatus = 'test';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: orderRows } = await client.query(
      `select id, customer_id, payment_method, payment_status, payment_reference, status, total_amount
         from orders where id = $1 for update`,
      [orderId],
    );
    const order = orderRows[0];
    if (!order) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Order not found.'), { status: 404, expose: true });
    }
    if (order.customer_id !== userId) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Only the customer can simulate payment for this order.'), {
        status: 403, expose: true,
      });
    }
    if (String(order.payment_method || '').toLowerCase() === 'cod') {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Cash-on-delivery orders cannot use demo payment.'), {
        status: 409, expose: true,
      });
    }
    if (['cancelled', 'declined'].includes(order.status)) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('This order is no longer active.'), { status: 409, expose: true });
    }
    const priorDemoMatch = typeof order.payment_reference === 'string'
      ? /^demo_(success|failure|pending)_[a-z0-9]+$/i.exec(order.payment_reference)
      : null;
    const priorDemoOutcome = priorDemoMatch?.[1]?.toLowerCase() || null;
    const isRetryableDemo = order.payment_status === 'test'
      && ['failure', 'pending'].includes(priorDemoOutcome);
    const isSuccessfulDemoReplay = order.payment_status === 'test'
      && priorDemoOutcome === 'success'
      && outcome === 'success';
    if (isSuccessfulDemoReplay) {
      await client.query('COMMIT');
      return {
        provider: 'mock', outcome: 'success', status: 'demo_success',
        orderPaymentStatus: 'test', providerReference: order.payment_reference,
        amount: Number(order.total_amount), currency: 'INR',
        moneyMoved: false, payoutEligible: false, replayed: true,
      };
    }
    if ((!isRetryableDemo && order.payment_status !== 'pending')
      || (order.payment_status === 'pending' && order.payment_reference)
      || (order.payment_status === 'test' && !priorDemoOutcome)) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('This order is not eligible for a demo payment attempt.'), {
        status: 409, expose: true,
      });
    }

    const { rows: financialRows } = await client.query(
      `select payment_status, payout_status from order_financials where order_id = $1 for update`,
      [orderId],
    );
    const financial = financialRows[0];
    const financeEligible = isRetryableDemo
      ? financial?.payment_status === 'test' && financial?.payout_status === 'void'
      : financial?.payment_status === 'pending' && ['pending', 'void'].includes(financial?.payout_status);
    if (!financial || !financeEligible) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Order finance state is not eligible for demo payment.'), {
        status: 409, expose: true,
      });
    }

    const { rows: ledgerRows } = await client.query(
      `select status from vendor_ledger_entries where order_id = $1 for update`,
      [orderId],
    );
    if (ledgerRows.some((entry) => !['pending', 'void'].includes(entry.status))) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Order ledger state is not eligible for demo payment.'), {
        status: 409, expose: true,
      });
    }

    await client.query(
      `update orders set payment_status = $1, payment_reference = $2 where id = $3`,
      [orderPaymentStatus, simulated.providerReference, orderId],
    );
    await client.query(
      `update order_financials
        set payment_status = 'test', payout_status = 'void'
        where order_id = $1 and payment_status in ('pending', 'test')`,
      [orderId],
    );
    await client.query(
      `update vendor_ledger_entries
          set status = 'void'
        where order_id = $1 and status = 'pending'`,
      [orderId],
    );
    await audit(client, {
      orderId, actorId: userId, action: `payment.demo.${outcome}`,
      detail: {
        provider: 'mock', outcome, reference: simulated.providerReference,
        amount: Number(order.total_amount), currency: 'INR', moneyMoved: false,
        orderPaymentStatus, payoutEligible: false,
      },
    });
    await client.query('COMMIT');
    return {
      provider: 'mock',
      outcome,
      status: simulated.status,
      orderPaymentStatus,
      providerReference: simulated.providerReference,
      amount: Number(order.total_amount),
      currency: 'INR',
      moneyMoved: false,
      payoutEligible: false,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function initiateOrderPayment({ orderId, userId, callbackUrl }) {
  if (!UUID_RE.test(String(orderId))) {
    throw Object.assign(new Error('Invalid order id.'), { status: 400, expose: true });
  }
  const provider = getPaymentProvider();
  if (provider.name === 'mock') {
    throw Object.assign(new Error('Use the explicit demo payment endpoint for simulated outcomes.'), {
      status: 409, expose: true, code: 'MOCK_PAYMENT_REAL_PATH_BLOCKED',
    });
  }
  if (!provider.configured) {
    throw Object.assign(new Error('Online payments are not available. Please choose cash on delivery.'), {
      status: 503, expose: true, code: 'PAYMENTS_NOT_CONFIGURED',
    });
  }

  // Reserve the attempt and lock the order. No network call while holding the
  // transaction, so a slow provider cannot pin a database connection.
  const client = await pool.connect();
  let payment;
  let order;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `select o.*, u.email as customer_email, u.full_name as customer_name
         from orders o join users u on u.id = o.customer_id
        where o.id = $1 for update`,
      [orderId],
    );
    order = rows[0];
    if (!order) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Order not found.'), { status: 404, expose: true });
    }
    if (order.customer_id !== userId) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('Only the customer can pay for this order.'), { status: 403, expose: true });
    }
    if (String(order.payment_method || '').toLowerCase() === 'cod') {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('This order is cash on delivery.'), { status: 409, expose: true });
    }
    if (['cancelled', 'declined'].includes(order.status)) {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('This order is no longer active.'), { status: 409, expose: true });
    }
    if (order.payment_status === 'paid') {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('This order is already paid.'), { status: 409, expose: true });
    }
    if (order.payment_status === 'test') {
      await client.query('ROLLBACK');
      throw Object.assign(new Error('This deployment has not enabled live online payments.'), { status: 409, expose: true });
    }

    const { rows: existing } = await client.query(
      `select * from payments
        where order_id = $1 and status in ('pending', 'requires_action', 'processing')
        order by created_at desc limit 1
        for update`,
      [order.id],
    );
    if (existing[0]) {
      await client.query('COMMIT');
      return paymentToJson(existing[0]);
    }

    const { rows: paid } = await client.query(
      `select * from payments where order_id = $1 and status = 'paid' order by paid_at desc limit 1`,
      [order.id],
    );
    if (paid[0]) {
      await client.query('COMMIT');
      throw Object.assign(new Error('This order is already paid.'), { status: 409, expose: true });
    }

    const idempotencyKey = `order:${order.id}:${Date.now().toString(36)}:${randomUUID().slice(0, 8)}`;
    const inserted = await client.query(
      `insert into payments
         (order_id, customer_id, provider, amount, currency, status, idempotency_key)
       values ($1,$2,$3,$4,$5,'pending',$6)
       returning *`,
      [order.id, userId, provider.name, order.total_amount, 'INR', idempotencyKey],
    );
    payment = inserted.rows[0];
    await audit(client, {
      paymentId: payment.id, orderId: order.id, actorId: userId,
      action: 'payment.initiate', detail: { provider: provider.name, amount: Number(order.total_amount) },
    });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      throw Object.assign(new Error('A payment attempt is already open for this order.'), { status: 409, expose: true });
    }
    throw err;
  } finally {
    client.release();
  }

  try {
    const result = await provider.createPayment({
      order,
      amount: Number(order.total_amount),
      currency: 'INR',
      customer: { email: order.customer_email, name: order.customer_name },
      callbackUrl: callbackUrl || `${process.env.APP_PUBLIC_URL || 'http://localhost:5173'}/#/orders`,
      receipt: order.id,
    });
    const updated = await pool.query(
      `update payments
          set provider_order_id = $1, provider_payment_id = $2,
              provider_reference = $3, checkout_url = $4,
              status = 'requires_action'
        where id = $5 and status = 'pending'
        returning *`,
      [result.providerOrderId, result.providerPaymentId, result.providerReference, result.checkoutUrl, payment.id],
    );
    await pool.query(
      `update orders
          set payment_reference = coalesce(payment_reference, $1)
        where id = $2`,
      [result.providerOrderId, order.id],
    );
    return paymentToJson(updated.rows[0] || { ...payment, ...result });
  } catch (err) {
    const safe = safeError(err);
    await pool.query(
      `update payments
          set status = 'failed', failure_code = $1, failure_message = $2, failed_at = now()
        where id = $3 and status = 'pending'`,
      [safe.code, safe.message, payment.id],
    ).catch(() => {});
    await pool.query(
      `update orders set payment_status = 'failed' where id = $1 and payment_status = 'pending'`,
      [order.id],
    ).catch(() => {});
    await pool.query(
      `insert into payment_audit_events (payment_id, order_id, actor_id, action, detail)
       values ($1,$2,$3,'payment.initiate.failed',$4::jsonb)`,
      [payment.id, order.id, userId, JSON.stringify({ code: safe.code })],
    ).catch(() => {});
    await reportError('payment.initiation_failed', err, { orderId: order.id, provider: provider.name });
    throw new PaymentProviderError('Could not start an online payment. Your order is saved; try again or choose cash on delivery.', {
      status: 502, code: safe.code,
    });
  }
}

export async function latestPaymentForOrder({ orderId, userId, role }) {
  const { rows: orderRows } = await pool.query(
    `select o.id, o.customer_id, o.vendor_id, v.user_id as vendor_user_id
       from orders o join vendors v on v.id = o.vendor_id where o.id = $1`,
    [orderId],
  );
  const order = orderRows[0];
  if (!order) throw Object.assign(new Error('Order not found.'), { status: 404, expose: true });
  const allowed = role === 'admin' || order.customer_id === userId || order.vendor_user_id === userId;
  if (!allowed) throw Object.assign(new Error('You do not have access to this order.'), { status: 403, expose: true });
  const { rows } = await pool.query(
    `select * from payments where order_id = $1 order by created_at desc limit 1`,
    [orderId],
  );
  return paymentToJson(rows[0] || null);
}

/**
 * Server-to-server status verification. Used by the order screen and by an
 * operator reconciliation job. A provider "captured" status is only accepted
 * when the amount and currency match the stored attempt exactly.
 */
export async function verifyPaymentWithProvider({ orderId, actorId = null }) {
  const provider = getPaymentProvider();
  if (provider.isDemo) {
    throw Object.assign(new Error('Demo payments cannot use provider verification.'), {
      status: 409, expose: true, code: 'MOCK_PAYMENT_REAL_PATH_BLOCKED',
    });
  }
  if (!provider.configured) {
    throw Object.assign(new Error('Online payments are not configured.'), { status: 503, expose: true });
  }
  const { rows } = await pool.query(
    `select * from payments where order_id = $1 order by created_at desc limit 1`,
    [orderId],
  );
  const payment = rows[0];
  if (!payment) throw Object.assign(new Error('No payment attempt exists for this order.'), { status: 404, expose: true });
  if (!payment.provider_payment_id) {
    return paymentToJson(payment); // payment link has not produced a payment yet
  }
  const remote = await provider.fetchPayment(payment.provider_payment_id);
  const expectedPaise = Math.round(Number(payment.amount) * 100);
  const remotePaise = Math.round(Number(remote.amount || 0) * 100);
  if (remotePaise !== expectedPaise || String(remote.currency || '').toUpperCase() !== payment.currency) {
    await reportSecurityEvent('payment.amount_mismatch', {
      paymentId: payment.id, orderId, expectedPaise, remotePaise,
    });
    throw Object.assign(new Error('Payment verification failed: amount mismatch.'), { status: 409, expose: true });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (['captured', 'paid'].includes(String(remote.status))) {
      await client.query(
        `update payments set status = 'paid', paid_at = coalesce(paid_at, now()), failure_code = null, failure_message = null
          where id = $1 and status <> 'paid'`,
        [payment.id],
      );
      await markOrderPaid(client, {
        orderId, paymentReference: payment.provider_payment_id,
        action: 'payment.verified', paymentId: payment.id, actorId,
      });
    } else if (['failed', 'cancelled', 'expired'].includes(String(remote.status))) {
      await client.query(
        `update payments set status = $1, failure_code = $2, failure_message = $3, failed_at = now()
          where id = $4 and status not in ('paid','refunded','partially_refunded')`,
        [remote.status, remote.errorCode, remote.errorDescription, payment.id],
      );
      await client.query(`update orders set payment_status = 'failed' where id = $1 and payment_status = 'pending'`, [orderId]);
      await client.query(`update order_financials set payment_status = 'failed', payout_status = 'void' where order_id = $1 and payment_status <> 'paid'`, [orderId]);
      await client.query(`update vendor_ledger_entries set status = 'void' where order_id = $1 and status = 'pending'`, [orderId]);
    }
    await audit(client, { paymentId: payment.id, orderId, actorId, action: 'payment.verify', detail: { status: remote.status } });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return paymentToJson((await pool.query('select * from payments where id = $1', [payment.id])).rows[0]);
}

function webhookEventId(parsed, rawBody) {
  if (parsed.eventId) return parsed.eventId.slice(0, 200);
  return `sha256:${createHash('sha256').update(rawBody).digest('hex')}`;
}

async function resolveWebhookPayment(client, parsed) {
  const entity = parsed.entity || {};
  const link = entity.payment_link?.entity || null;
  const paymentEntity = entity.payment?.entity || null;
  const refundEntity = entity.refund?.entity || null;
  const orderRef = link?.reference_id || paymentEntity?.notes?.niva_order_id || refundEntity?.notes?.niva_order_id || null;
  const providerPaymentId = paymentEntity?.id || refundEntity?.payment_id || null;
  let payment = null;

  if (link?.id) {
    const result = await client.query('select * from payments where provider = $1 and provider_order_id = $2 for update', ['razorpay', link.id]);
    payment = result.rows[0] || null;
  }
  if (!payment && providerPaymentId) {
    const result = await client.query('select * from payments where provider = $1 and provider_payment_id = $2 for update', ['razorpay', providerPaymentId]);
    payment = result.rows[0] || null;
  }
  if (!payment && orderRef && UUID_RE.test(orderRef)) {
    const result = await client.query(
      `select * from payments where order_id = $1 order by created_at desc limit 1 for update`,
      [orderRef],
    );
    payment = result.rows[0] || null;
  }
  return { payment, link, paymentEntity, refundEntity };
}

async function handlePaymentSuccess(client, { payment, paymentEntity, eventId }) {
  if (!payment) return { handled: false, reason: 'no matching payment attempt' };
  const expectedPaise = Math.round(Number(payment.amount) * 100);
  const receivedPaise = paymentEntity?.amount ? Math.round(Number(paymentEntity.amount)) : expectedPaise;
  const currency = String(paymentEntity?.currency || payment.currency || '').toUpperCase();
  if (receivedPaise !== expectedPaise || currency !== payment.currency) {
    await client.query(
      `update payments set status = 'failed', failure_code = 'AMOUNT_MISMATCH',
              failure_message = 'Provider amount did not match the stored payment amount', failed_at = now()
        where id = $1 and status <> 'paid'`,
      [payment.id],
    );
    await audit(client, {
      paymentId: payment.id, orderId: payment.order_id, action: 'payment.webhook.amount_mismatch',
      detail: { expectedPaise, receivedPaise, currency },
    });
    await reportSecurityEvent('payment.webhook_amount_mismatch', { paymentId: payment.id, expectedPaise, receivedPaise });
    return { handled: false, reason: 'amount mismatch' };
  }

  await client.query(
    `update payments
        set status = 'paid', provider_payment_id = coalesce(provider_payment_id, $1),
            provider_reference = coalesce(provider_reference, $2),
            paid_at = coalesce(paid_at, now()), failure_code = null, failure_message = null
      where id = $3 and status <> 'paid'`,
    [paymentEntity?.id || payment.provider_payment_id, eventId, payment.id],
  );
  await markOrderPaid(client, {
    orderId: payment.order_id,
    paymentReference: paymentEntity?.id || payment.provider_payment_id || payment.provider_order_id,
    action: 'payment.webhook.paid',
    paymentId: payment.id,
  });
  return { handled: true };
}

async function handlePaymentFailure(client, { payment, paymentEntity, eventId, reason }) {
  if (!payment) return { handled: false, reason: 'no matching payment attempt' };
  await client.query(
    `update payments
        set status = case when $1 = 'cancelled' then 'cancelled' else 'failed' end,
            failure_code = $2, failure_message = $3, failed_at = now()
      where id = $4 and status not in ('paid','refunded','partially_refunded')`,
    [reason === 'cancelled' ? 'cancelled' : 'failed', paymentEntity?.error_code || reason,
      paymentEntity?.error_description || 'The payment was not completed.', payment.id],
  );
  await client.query(
    `update orders set payment_status = 'failed' where id = $1 and payment_status = 'pending'`,
    [payment.order_id],
  );
  await client.query(
    `update order_financials set payment_status = 'failed', payout_status = 'void'
      where order_id = $1 and payment_status <> 'paid'`,
    [payment.order_id],
  );
  await client.query(
    `update vendor_ledger_entries set status = 'void' where order_id = $1 and status = 'pending'`,
    [payment.order_id],
  );
  await audit(client, { paymentId: payment.id, orderId: payment.order_id, action: 'payment.webhook.failed', detail: { eventId, reason } });
  return { handled: true };
}

async function handleRefundEvent(client, { payment, refundEntity, eventId }) {
  if (!refundEntity?.id) return { handled: false, reason: 'refund event has no refund id' };
  const { rows: byProvider } = await client.query(
    `select * from refunds where provider_refund_id = $1 for update`,
    [refundEntity.id],
  );
  let refund = byProvider[0] || null;
  if (!refund && payment) {
    const { rows } = await client.query(
      `select * from refunds where payment_id = $1 order by created_at desc limit 1 for update`,
      [payment.id],
    );
    refund = rows[0] || null;
  }
  if (!refund && payment) {
    // A provider-side refund created outside NIVA. Record it, but never
    // invent a vendor reversal until the amount is known.
    const { rows } = await client.query(
      `insert into refunds (payment_id, order_id, amount, currency, status, provider_refund_id, idempotency_key, reason)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [payment.id, payment.order_id, Number(refundEntity.amount || 0) / 100, payment.currency,
        'succeeded', refundEntity.id, `provider:${eventId}`, 'Provider-initiated refund'],
    );
    refund = rows[0];
  }
  if (!refund) return { handled: false, reason: 'no matching refund' };

  const status = refundEntity.status === 'processed' || refundEntity.status === 'succeeded' ? 'succeeded'
    : refundEntity.status === 'failed' ? 'failed' : 'processing';
  const wasSucceeded = refund.status === 'succeeded';
  await client.query(
    `update refunds
        set provider_refund_id = coalesce(provider_refund_id, $1), status = $2,
            processed_at = case when $2 = 'succeeded' then coalesce(processed_at, now()) else processed_at end
      where id = $3`,
    [refundEntity.id, status, refund.id],
  );
  if (status === 'succeeded' && !wasSucceeded) {
    await recordRefundLedger(client, { refundId: refund.id, orderId: refund.order_id, amount: refund.amount });
    const { rows: sumRows } = await client.query(
      `select coalesce(sum(amount),0)::float as refunded from refunds
        where payment_id = $1 and status = 'succeeded'`,
      [refund.payment_id],
    );
    const paymentRow = (await client.query('select amount from payments where id = $1', [refund.payment_id])).rows[0];
    const refunded = Number(sumRows[0]?.refunded || 0);
    const total = Number(paymentRow?.amount || 0);
    const paymentStatus = refunded + 0.009 >= total ? 'refunded' : 'partially_refunded';
    await client.query('update payments set status = $1 where id = $2', [paymentStatus, refund.payment_id]);
    await client.query(
      `update orders set payment_status = 'refunded' where id = $1 and $2 = 'refunded'`,
      [refund.order_id, paymentStatus],
    );
    await audit(client, {
      paymentId: refund.payment_id, orderId: refund.order_id,
      action: 'payment.refund.succeeded', detail: { refundId: refund.id, amount: Number(refund.amount), eventId },
    });
  }
  return { handled: true };
}

/**
 * Verify, deduplicate and process one provider webhook. Returns an HTTP status
 * and a small body; never echoes provider payloads or signature details.
 */
export async function processWebhook({ rawBody, signature, eventIdHeader = null }) {
  const provider = getPaymentProvider();
  if (provider.isDemo) {
    throw Object.assign(new Error('Demo payments do not accept provider webhooks.'), {
      status: 404, expose: true, code: 'MOCK_PAYMENT_WEBHOOK_BLOCKED',
    });
  }
  if (!provider.configured) {
    throw Object.assign(new Error('Webhooks are not configured.'), { status: 503, expose: true });
  }
  if (!provider.verifyWebhook(rawBody, signature)) {
    await reportSecurityEvent('payment.webhook_invalid_signature', {});
    throw Object.assign(new Error('Invalid webhook signature.'), { status: 400, expose: true });
  }
  const parsed = provider.parseWebhook(rawBody);
  const eventId = String(eventIdHeader || webhookEventId(parsed, rawBody)).slice(0, 200);
  const payloadHash = createHash('sha256').update(rawBody).digest('hex');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `insert into payment_webhook_events (provider, event_id, event_type, payload_hash, status)
       values ($1,$2,$3,$4,'processing')
       on conflict (provider, event_id) do nothing
       returning *`,
      [provider.name, eventId, parsed.eventType || 'unknown', payloadHash],
    );
    if (!inserted.rows[0]) {
      const { rows } = await client.query(
        `select status from payment_webhook_events where provider = $1 and event_id = $2`,
        [provider.name, eventId],
      );
      await client.query('COMMIT');
      return { statusCode: 200, body: { received: true, duplicate: true, state: rows[0]?.status || 'unknown' } };
    }

    const resolved = await resolveWebhookPayment(client, parsed);
    const event = parsed.eventType;
    let result = { handled: false, reason: 'event ignored' };
    if (['payment_link.paid', 'payment.captured', 'order.paid'].includes(event)) {
      result = await handlePaymentSuccess(client, { ...resolved, eventId });
    } else if (['payment.failed', 'payment_link.cancelled', 'payment_link.expired'].includes(event)) {
      result = await handlePaymentFailure(client, {
        ...resolved, eventId,
        reason: event === 'payment.failed' ? 'failed' : 'cancelled',
      });
    } else if (event.startsWith('refund.')) {
      result = await handleRefundEvent(client, { ...resolved, eventId });
    }

    await client.query(
      `update payment_webhook_events
          set status = $1, processed_at = now(), error_message = $2
        where provider = $3 and event_id = $4`,
      [result.handled ? 'processed' : 'ignored', result.handled ? null : String(result.reason || '').slice(0, 300), provider.name, eventId],
    );
    await client.query('COMMIT');
    return { statusCode: 200, body: { received: true, duplicate: false, processed: result.handled } };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    // Record the failed attempt outside the rolled-back transaction so the
    // provider's retry is visible to an operator.
    await pool.query(
      `insert into payment_webhook_events (provider, event_id, event_type, payload_hash, status, error_message)
       values ($1,$2,$3,$4,'failed',$5)
       on conflict (provider, event_id) do update
         set attempts = payment_webhook_events.attempts + 1,
             status = 'failed',
             error_message = excluded.error_message,
             processed_at = now()`,
      [provider.name, eventId, parsed?.eventType || 'unknown', payloadHash, String(err?.code || 'PROCESSING_ERROR').slice(0, 300)],
    ).catch(() => {});
    await reportError('payment.webhook_failed', err, { eventId, eventType: parsed?.eventType });
    throw err;
  } finally {
    client.release();
  }
}

/** Admin-initiated refund. The provider call happens outside the DB transaction. */
export async function refundPayment({ paymentId, adminId, amount, reason }) {
  if (!UUID_RE.test(String(paymentId))) {
    throw Object.assign(new Error('Invalid payment id.'), { status: 400, expose: true });
  }
  const provider = getPaymentProvider();
  if (provider.isDemo) {
    throw Object.assign(new Error('Demo payments cannot be refunded.'), {
      status: 409, expose: true, code: 'MOCK_PAYMENT_REAL_PATH_BLOCKED',
    });
  }
  if (!provider.configured) {
    throw Object.assign(new Error('Online payments are not configured.'), { status: 503, expose: true });
  }
  const { rows } = await pool.query(
    `select p.*, o.total_amount, o.payment_status as order_payment_status
       from payments p join orders o on o.id = p.order_id where p.id = $1`,
    [paymentId],
  );
  const payment = rows[0];
  if (!payment) throw Object.assign(new Error('Payment not found.'), { status: 404, expose: true });
  if (!payment.provider_payment_id || !['paid', 'partially_refunded'].includes(payment.status)) {
    throw Object.assign(new Error('Only a captured online payment can be refunded.'), { status: 409, expose: true });
  }

  const requested = Math.round(Number(amount) * 100);
  if (!Number.isFinite(requested) || requested <= 0) {
    throw Object.assign(new Error('Refund amount must be greater than zero.'), { status: 400, expose: true });
  }
  const { rows: refundedRows } = await pool.query(
    `select coalesce(sum(amount),0)::float as total from refunds
      where payment_id = $1 and status in ('pending','processing','succeeded')`,
    [payment.id],
  );
  const remaining = Math.round((Number(payment.amount) - Number(refundedRows[0].total)) * 100);
  if (requested > remaining) {
    throw Object.assign(new Error('Refund amount exceeds the remaining refundable balance.'), { status: 409, expose: true, code: 'REFUND_EXCEEDS_BALANCE' });
  }

  const idempotencyKey = `refund:${payment.id}:${requested}:${Date.now().toString(36)}`;
  const { rows: createdRows } = await pool.query(
    `insert into refunds
       (payment_id, order_id, amount, currency, status, idempotency_key, reason, created_by)
     values ($1,$2,$3,$4,'pending',$5,$6,$7)
     returning *`,
    [payment.id, payment.order_id, (requested / 100).toFixed(2), payment.currency, idempotencyKey,
      typeof reason === 'string' ? reason.slice(0, 500) : null, adminId],
  );
  const refund = createdRows[0];
  await pool.query(
    `insert into payment_audit_events (payment_id, order_id, actor_id, action, detail)
     values ($1,$2,$3,'payment.refund.requested',$4::jsonb)`,
    [payment.id, payment.order_id, adminId, JSON.stringify({ refundId: refund.id, amount: Number(refund.amount) })],
  );

  try {
    const result = await provider.createRefund({
      providerPaymentId: payment.provider_payment_id,
      amount: Number(refund.amount),
      currency: payment.currency,
      reason,
      idempotencyKey,
    });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `update refunds
            set provider_refund_id = $1,
                status = case when $2 = 'succeeded' then 'succeeded'
                              when $2 = 'failed' then 'failed' else 'processing' end,
                processed_at = case when $2 = 'succeeded' then now() else null end
          where id = $3`,
        [result.providerRefundId, result.status, refund.id],
      );
      if (result.status === 'succeeded') {
        await recordRefundLedger(client, { refundId: refund.id, orderId: refund.order_id, amount: refund.amount });
        const { rows: sumRows } = await client.query(
          `select coalesce(sum(amount),0)::float as refunded from refunds
            where payment_id = $1 and status = 'succeeded'`,
          [payment.id],
        );
        const refunded = Number(sumRows[0].refunded || 0);
        const paymentStatus = refunded + 0.009 >= Number(payment.amount) ? 'refunded' : 'partially_refunded';
        await client.query('update payments set status = $1 where id = $2', [paymentStatus, payment.id]);
        if (paymentStatus === 'refunded') {
          await client.query(`update orders set payment_status = 'refunded' where id = $1`, [payment.order_id]);
        }
      }
      await audit(client, {
        paymentId: payment.id, orderId: payment.order_id, actorId: adminId,
        action: 'payment.refund.provider_result',
        detail: { refundId: refund.id, status: result.status, providerRefundId: result.providerRefundId },
      });
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return { ...refund, provider_refund_id: result.providerRefundId, status: result.status };
  } catch (err) {
    await pool.query(
      `update refunds set status = 'failed' where id = $1 and status in ('pending','processing')`,
      [refund.id],
    ).catch(() => {});
    await pool.query(
      `insert into payment_audit_events (payment_id, order_id, actor_id, action, detail)
       values ($1,$2,$3,'payment.refund.failed',$4::jsonb)`,
      [payment.id, payment.order_id, adminId, JSON.stringify({ refundId: refund.id, code: safeError(err).code })],
    ).catch(() => {});
    await reportError('payment.refund_failed', err, { paymentId: payment.id, orderId: payment.order_id });
    throw new PaymentProviderError('The refund could not be completed. No money was moved by NIVA.', {
      status: 502, code: safeError(err).code,
    });
  }
}

export async function reconcileAllPayments({ limit = 50 } = {}) {
  const provider = getPaymentProvider();
  if (provider.isDemo) {
    throw Object.assign(new Error('Demo payments cannot use provider reconciliation.'), {
      status: 409, expose: true, code: 'MOCK_PAYMENT_REAL_PATH_BLOCKED',
    });
  }
  if (!paymentsConfigured()) {
    throw Object.assign(new Error('Online payments are not configured.'), { status: 503, expose: true });
  }
  const { rows } = await pool.query(
    `select distinct o.id from orders o
       join payments p on p.order_id = o.id
      where p.status in ('pending','requires_action','processing')
        and p.created_at > now() - interval '7 days'
      order by o.id limit $1`,
    [Math.min(Math.max(Number(limit) || 50, 1), 200)],
  );
  let checked = 0;
  let failed = 0;
  for (const row of rows) {
    try { await verifyPaymentWithProvider({ orderId: row.id }); checked += 1; }
    catch { failed += 1; }
  }
  return { checked, failed, candidates: rows.length };
}
