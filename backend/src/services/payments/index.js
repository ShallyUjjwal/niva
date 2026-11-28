import { createDisabledProvider, createRazorpayProvider } from './razorpay.js';
import { createMockProvider } from './mock.js';

let singleton = null;

const KNOWN_PROVIDERS = new Set(['disabled', 'razorpay', 'mock']);

export function isPaymentDemoModeEnabled(env = process.env) {
  return env.PAYMENTS_DEMO_MODE === 'true'
    && String(env.PAYMENT_PROVIDER || '').trim().toLowerCase() === 'mock'
    && env.PAYMENTS_LIVE !== 'true'
    && env.NODE_ENV !== 'production';
}

/** Pure startup policy so tests can exercise fail-closed cases without booting the API. */
export function paymentConfigurationError(env = process.env) {
  const provider = String(env.PAYMENT_PROVIDER || 'disabled').trim().toLowerCase();
  const demo = env.PAYMENTS_DEMO_MODE === 'true';
  const live = env.PAYMENTS_LIVE === 'true';

  if (!KNOWN_PROVIDERS.has(provider)) return 'PAYMENT_PROVIDER must be disabled, razorpay, or mock.';
  if (env.PAYMENTS_DEMO_MODE !== undefined && env.PAYMENTS_DEMO_MODE !== ''
    && !['true', 'false'].includes(env.PAYMENTS_DEMO_MODE)) {
    return 'PAYMENTS_DEMO_MODE must be exactly true or false.';
  }
  if (demo && env.NODE_ENV === 'production') return 'PAYMENTS_DEMO_MODE=true is forbidden in production.';
  if (demo && provider !== 'mock') return 'PAYMENTS_DEMO_MODE=true requires PAYMENT_PROVIDER=mock.';
  if (provider === 'mock' && !demo) return 'PAYMENT_PROVIDER=mock requires PAYMENTS_DEMO_MODE=true.';
  if (provider === 'mock' && live) return 'PAYMENT_PROVIDER=mock cannot be used with PAYMENTS_LIVE=true.';
  if (provider === 'mock' && ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']
    .some((name) => Boolean(env[name]))) {
    return 'Remove Razorpay credentials when PAYMENT_PROVIDER=mock.';
  }
  if (live && provider !== 'razorpay') return 'PAYMENTS_LIVE=true requires PAYMENT_PROVIDER=razorpay.';
  return null;
}

export function getPaymentProvider(env = process.env) {
  const name = String(env.PAYMENT_PROVIDER || 'disabled').trim().toLowerCase();
  const demoEnabled = isPaymentDemoModeEnabled(env);
  if (!KNOWN_PROVIDERS.has(name)) {
    throw Object.assign(new Error('Unknown payment provider configuration.'), {
      code: 'UNKNOWN_PAYMENT_PROVIDER',
    });
  }
  if (name === 'mock' && !demoEnabled) {
    throw Object.assign(new Error('Mock payment provider is not enabled.'), {
      code: 'PAYMENTS_DEMO_DISABLED',
    });
  }
  const cacheKey = `${name}:${demoEnabled}`;
  if (singleton?.cacheKey === cacheKey) return singleton.provider;
  let provider;
  if (name === 'disabled') provider = createDisabledProvider();
  else if (name === 'razorpay') provider = createRazorpayProvider();
  else provider = createMockProvider({ enabled: demoEnabled });
  // A production process must never silently fall back to "disabled" when an
  // operator selected an unknown provider. Startup validation also rejects it.
  provider.requestedName = name;
  singleton = { cacheKey, provider };
  return provider;
}

export function setPaymentProviderForTests(provider) {
  singleton = { cacheKey: 'test-override', provider };
}

export function resetPaymentProviderForTests() {
  singleton = null;
}

export function paymentsConfigured(env = process.env) {
  return getPaymentProvider(env).configured === true;
}
