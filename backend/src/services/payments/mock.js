// No-money mock provider for isolated portfolio demonstrations.
// This module deliberately has no HTTP client and never calls a provider.
// Mock outcomes are written by the payment service as demo audit events and
// order status `test`; they must never flow through the real `paid` path.
import { randomUUID } from 'node:crypto';

export const MOCK_OUTCOMES = Object.freeze(['success', 'failure', 'pending']);

export function createMockProvider({ enabled = false, makeReference = randomUUID } = {}) {
  return {
    name: 'mock',
    isDemo: true,
    configured: enabled === true,

    simulateOutcome({ orderId, outcome }) {
      if (!this.configured) {
        throw Object.assign(new Error('Demo payments are disabled.'), {
          status: 404, expose: true, code: 'PAYMENTS_DEMO_DISABLED',
        });
      }
      if (!MOCK_OUTCOMES.includes(outcome)) {
        throw Object.assign(new Error('outcome must be success, failure, or pending.'), {
          status: 400, expose: true, code: 'INVALID_DEMO_OUTCOME',
        });
      }
      const token = String(makeReference()).replace(/[^a-z0-9]/gi, '').slice(0, 24).toLowerCase();
      return {
        provider: 'mock',
        outcome,
        status: `demo_${outcome}`,
        providerReference: `demo_${outcome}_${token}`,
        orderReference: String(orderId),
        moneyMoved: false,
      };
    },

    // Real payment APIs are intentionally unavailable in demo mode. These
    // methods exist to fail closed if a real payment path is accidentally used.
    async createPayment() { throw demoPathError(); },
    async fetchPayment() { throw demoPathError(); },
    async createRefund() { throw demoPathError(); },
    verifyWebhook() { return false; },
    parseWebhook() { throw demoPathError(); },
  };
}

function demoPathError() {
  return Object.assign(new Error('Mock payments cannot use real provider operations.'), {
    status: 409, expose: true, code: 'MOCK_PAYMENT_REAL_PATH_BLOCKED',
  });
}
