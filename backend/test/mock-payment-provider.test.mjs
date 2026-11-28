import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPaymentProvider, paymentConfigurationError, resetPaymentProviderForTests,
} from '../src/services/payments/index.js';

const mockEnv = {
  NODE_ENV: 'development', PAYMENT_PROVIDER: 'mock', PAYMENTS_LIVE: 'false',
  PAYMENTS_DEMO_MODE: 'true',
};

test('mock provider supports success, failure, and pending with demo references', () => {
  for (const outcome of ['success', 'failure', 'pending']) {
    resetPaymentProviderForTests();
    const provider = getPaymentProvider({ ...mockEnv });
    const result = provider.simulateOutcome({ orderId: 'order-123', outcome });
    assert.equal(result.provider, 'mock');
    assert.equal(result.outcome, outcome);
    assert.equal(result.status, `demo_${outcome}`);
    assert.match(result.providerReference, new RegExp(`^demo_${outcome}_`));
    assert.equal(result.moneyMoved, false);
  }
});

test('mock provider does not make external network requests', async () => {
  resetPaymentProviderForTests();
  const provider = getPaymentProvider({ ...mockEnv });
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('network call forbidden in this test'); };
  try {
    provider.simulateOutcome({ orderId: 'order-123', outcome: 'success' });
    await assert.rejects(provider.createPayment({}), /Mock payments cannot use real provider operations/);
    assert.equal(provider.verifyWebhook(Buffer.from('{}'), 'anything'), false);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    resetPaymentProviderForTests();
  }
});

test('mock provider is unavailable unless demo mode is explicitly enabled', () => {
  resetPaymentProviderForTests();
  assert.throws(
    () => getPaymentProvider({ NODE_ENV: 'development', PAYMENT_PROVIDER: 'mock', PAYMENTS_LIVE: 'false', PAYMENTS_DEMO_MODE: 'false' }),
    /not enabled/,
  );
  resetPaymentProviderForTests();
  assert.equal(paymentConfigurationError({
    NODE_ENV: 'development', PAYMENT_PROVIDER: 'mock', PAYMENTS_LIVE: 'false', PAYMENTS_DEMO_MODE: 'false',
  }), 'PAYMENT_PROVIDER=mock requires PAYMENTS_DEMO_MODE=true.');
});

test('production configuration rejects the mock provider', () => {
  assert.equal(paymentConfigurationError({
    NODE_ENV: 'production', PAYMENT_PROVIDER: 'mock', PAYMENTS_LIVE: 'false', PAYMENTS_DEMO_MODE: 'true',
  }), 'PAYMENTS_DEMO_MODE=true is forbidden in production.');
});

test('mock configuration rejects Razorpay credentials and unknown providers', () => {
  assert.equal(paymentConfigurationError({
    ...mockEnv, RAZORPAY_KEY_ID: 'not-a-secret-value',
  }), 'Remove Razorpay credentials when PAYMENT_PROVIDER=mock.');
  assert.equal(paymentConfigurationError({
    NODE_ENV: 'development', PAYMENT_PROVIDER: 'other', PAYMENTS_LIVE: 'false', PAYMENTS_DEMO_MODE: 'false',
  }), 'PAYMENT_PROVIDER must be disabled, razorpay, or mock.');
});

test('invalid simulated outcomes are rejected', () => {
  resetPaymentProviderForTests();
  const provider = getPaymentProvider({ ...mockEnv });
  assert.throws(() => provider.simulateOutcome({ orderId: 'order-123', outcome: 'paid' }), /outcome must be/);
  resetPaymentProviderForTests();
});
