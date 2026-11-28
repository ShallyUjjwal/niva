export function simulatedOutcomeFromReference(reference) {
  const match = /^demo_(success|failure|pending)_[a-z0-9]+$/i.exec(String(reference || ''));
  return match?.[1]?.toLowerCase() || null;
}

export function simulatedPaymentLabel(reference) {
  const outcome = simulatedOutcomeFromReference(reference);
  return outcome ? `DEMO / SIMULATED · ${outcome.toUpperCase()}` : null;
}

export function paymentStatusLabel(status, reference) {
  return simulatedPaymentLabel(reference) || (status === 'test' ? 'TEST · NOT CHARGED' : String(status || 'unknown').toUpperCase());
}

export function receiptPaymentCopy(order, hasSimulatedTransaction = false) {
  const status = String(order?.paymentStatus || 'pending').toLowerCase();
  const method = String(order?.paymentMethod || '').toLowerCase();
  const outcome = simulatedOutcomeFromReference(order?.paymentReference);

  if (hasSimulatedTransaction || outcome) {
    const label = (outcome || 'success').toUpperCase();
    return {
      heading: 'Simulated Order Total',
      totalLabel: 'Simulated Order Total',
      note: `DEMO / SIMULATED · ${label} — Not charged. No payment was collected.`,
    };
  }
  if (method === 'cod' && status === 'pending') {
    return { heading: 'Order Total', totalLabel: 'Order Total', note: 'Payment due on delivery.' };
  }
  if (method === 'cod' && status === 'paid') {
    return { heading: 'Order Total', totalLabel: 'Order Total', note: 'COD payment recorded as collected on delivery.' };
  }
  if (status === 'paid') {
    return { heading: 'Order Total', totalLabel: 'Total paid', note: 'Payment recorded as paid.' };
  }
  if (status === 'test') {
    return { heading: 'Order Total', totalLabel: 'Order Total', note: 'Test payment — not charged.' };
  }
  if (status === 'pending') {
    return { heading: 'Order Total', totalLabel: 'Order Total', note: 'Payment pending — no payment has been collected.' };
  }
  if (status === 'refunded') {
    return { heading: 'Order Total', totalLabel: 'Order Total', note: 'Payment recorded as refunded.' };
  }
  return { heading: 'Order Total', totalLabel: 'Order Total', note: '' };
}
