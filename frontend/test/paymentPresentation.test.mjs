import test from 'node:test';
import assert from 'node:assert/strict';
import {
  paymentStatusLabel, receiptPaymentCopy, simulatedOutcomeFromReference, simulatedPaymentLabel,
} from '../src/lib/paymentPresentation.js';

test('simulated success is labeled separately from real paid state', () => {
  const reference = 'demo_success_a1b2c3';
  assert.equal(simulatedOutcomeFromReference(reference), 'success');
  assert.equal(simulatedPaymentLabel(reference), 'DEMO / SIMULATED · SUCCESS');
  assert.equal(paymentStatusLabel('test', reference), 'DEMO / SIMULATED · SUCCESS');
});

test('simulated failure and pending are recoverable labels', () => {
  assert.equal(paymentStatusLabel('test', 'demo_failure_a1b2c3'), 'DEMO / SIMULATED · FAILURE');
  assert.equal(paymentStatusLabel('test', 'demo_pending_a1b2c3'), 'DEMO / SIMULATED · PENDING');
});

test('non-demo test records remain clearly not charged', () => {
  assert.equal(simulatedOutcomeFromReference('test_a1b2c3'), null);
  assert.equal(paymentStatusLabel('test', 'test_a1b2c3'), 'TEST · NOT CHARGED');
});

test('real payment status labels are preserved', () => {
  assert.equal(paymentStatusLabel('paid', 'pay_123'), 'PAID');
  assert.equal(paymentStatusLabel('pending', null), 'PENDING');
});

test('COD receipt says payment is due on delivery, not already charged', () => {
  assert.deepEqual(receiptPaymentCopy({ paymentStatus: 'pending', paymentMethod: 'cod' }), {
    heading: 'Order Total', totalLabel: 'Order Total', note: 'Payment due on delivery.',
  });
});

test('demo receipt labels simulated total and says not charged', () => {
  assert.deepEqual(receiptPaymentCopy({
    paymentStatus: 'test', paymentMethod: 'upi', paymentReference: 'demo_failure_a1b2c3',
  }, true), {
    heading: 'Simulated Order Total',
    totalLabel: 'Simulated Order Total',
    note: 'DEMO / SIMULATED · FAILURE — Not charged. No payment was collected.',
  });
});
