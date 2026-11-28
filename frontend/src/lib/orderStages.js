// =====================================================================
// Shared order-stage helpers — ONE source of truth for the confirmation
// modal, My Orders and the tracking view. Everything is derived from the
// backend order status + persisted order_events; nothing is faked.
// =====================================================================

export const ORDER_EVENT_LABELS = {
  pending: 'Order placed',
  accepted: 'Order confirmed',
  preparing: 'Packing in progress',
  ready: 'Packed & ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Order cancelled',
  declined: 'Order declined by nursery',
};

// Mirrors the backend ALLOWED_TRANSITIONS ladder exactly: pending → accepted →
// preparing → ready → out_for_delivery → completed. Nothing here can mark an
// order further along than the stored status/events already put it.
const RANK = {
  pending: 1,
  accepted: 2,
  preparing: 3,
  ready: 4,
  out_for_delivery: 5,
  completed: 6,
  cancelled: 0,
  declined: 0,
};

// Customer-facing heading for the tracking page, derived from the same
// persisted status. A submitted order is never announced as confirmed.
export const ORDER_STATUS_HEADING = {
  pending: 'Awaiting nursery confirmation',
  accepted: 'Nursery confirmed your order',
  preparing: 'Packing your plants',
  ready: 'Packed and ready to leave',
  out_for_delivery: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'This order was cancelled',
  declined: 'This order was declined',
};

export function orderHeading(status) {
  return ORDER_STATUS_HEADING[status] || 'Order updates';
}

// Compact badge wording for the same status.
export const ORDER_STATUS_SHORT = {
  pending: 'Placed',
  accepted: 'Confirmed',
  preparing: 'Packing',
  ready: 'Packed',
  out_for_delivery: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Cancelled',
  declined: 'Declined',
};

const TERMINAL_BAD = new Set(['cancelled', 'declined']);

export const isOrderCancelled = (status) => TERMINAL_BAD.has(status);

// The stage ladder shown to the customer. Only stages that apply to this
// order are returned (pickup orders never show "Out for Delivery"), and a
// stage is only marked done when the backend status/events actually reached
// it — future stages stay visibly pending.
export function orderStages(status, deliveryType = 'delivery') {
  const rank = RANK[status] ?? 1;
  const cancelled = isOrderCancelled(status);
  const stages = [
    {
      key: 'placed',
      label: 'Order Placed',
      doneSub: 'Request received',
      currentSub: 'Recorded',
      pendingSub: 'Pending',
      done: true, // an order exists ⇒ it was placed
    },
    {
      key: 'confirmed',
      label: 'Order Confirmed',
      doneSub: 'Accepted by the nursery',
      currentSub: 'The nursery accepted your order',
      pendingSub: 'Pending',
      done: rank >= RANK.accepted,
    },
    {
      key: 'packing',
      label: 'Packing',
      doneSub: 'Preparing your plants',
      currentSub: 'Packing in progress',
      pendingSub: 'Pending',
      done: rank >= RANK.preparing,
    },
    {
      key: 'ready',
      label: 'Packed & Ready',
      doneSub: 'Ready to leave the nursery',
      currentSub: 'Final checks at the nursery',
      pendingSub: 'Pending',
      done: rank >= RANK.ready,
    },
  ];
  if (deliveryType !== 'pickup') {
    stages.push({
      key: 'dispatch',
      label: 'Out for Delivery',
      doneSub: 'On the way',
      currentSub: 'On the way to you',
      pendingSub: 'Pending',
      done: rank >= RANK.out_for_delivery,
    });
  }
  stages.push({
    key: 'delivered',
    label: deliveryType === 'pickup' ? 'Picked Up' : 'Delivered',
    doneSub: deliveryType === 'pickup' ? 'From your nursery' : 'At your door',
    // Also the wording while it is the newest reached stage — a delivered order
    // must never read as if delivery is still under way.
    currentSub: deliveryType === 'pickup' ? 'Collected from your nursery' : 'At your door',
    pendingSub: 'Pending',
    done: status === 'completed',
  });

  // The current stage is the FURTHEST stage the persisted status actually
  // reached — never the next one. Highlighting the following rung would claim
  // work (packing, dispatch) has started before the nursery recorded it.
  const current = cancelled
    ? null
    : (stages.filter(s => s.done).slice(-1)[0]?.key ?? null);
  return { stages, current, cancelled };
}

// Timestamp for a stage, read from the recorded events (falls back to the
// order's creation time for the very first stage).
const STAGE_EVENT_STATUS = {
  placed: ['pending'],
  confirmed: ['accepted'],
  packing: ['preparing'],
  ready: ['ready'],
  dispatch: ['out_for_delivery'],
  delivered: ['completed'],
};

export function stageTimestamp(events, stageKey, createdAt) {
  const wanted = STAGE_EVENT_STATUS[stageKey] || [];
  const matches = (events || []).filter(e => wanted.includes(e.status));
  if (!matches.length) return stageKey === 'placed' ? createdAt || null : null;
  // The first recorded time this stage became true — never a guessed date.
  return matches[0].occurredAt;
}

// Timestamp of the most recent recorded event with one of the given statuses.
function lastEventAt(events, statuses) {
  const matches = (events || []).filter(e => statuses.includes(e.status));
  return matches.length ? matches[matches.length - 1].occurredAt : null;
}

// Vertical tracking timeline for the order page: one row per stage with an
// explicit state ('done' | 'current' | 'upcoming') and the REAL time it was
// reached — taken from the persisted order_events. Upcoming rows never carry a
// date: NIVA has no courier integration, so no delivery estimate is invented.
export function orderTimeline(status, deliveryType = 'delivery', events = [], createdAt = null) {
  const { stages, current, cancelled } = orderStages(status, deliveryType);
  const rows = stages.map(s => {
    // A cancelled order's rank is 0, so "reached" has to come from its own
    // recorded history — the steps it genuinely completed before it stopped.
    const done = cancelled ? stageTimestamp(events, s.key, createdAt) != null : s.done;
    const isCurrent = !cancelled && current === s.key;
    return {
      key: s.key,
      label: s.label,
      // The newest reached stage is the highlighted one; everything beyond it
      // is still upcoming, so no future step is described as in progress.
      state: isCurrent ? 'current' : done ? 'done' : 'upcoming',
      sub: isCurrent ? s.currentSub || s.doneSub : done ? s.doneSub : s.pendingSub,
      at: done ? stageTimestamp(events, s.key, createdAt) : null,
    };
  });

  if (cancelled) {
    // None of the later rungs will ever happen — show only what was reached,
    // then the terminal outcome.
    return [
      ...rows.filter(r => r.state !== 'upcoming'),
      {
        key: 'cancelled',
        label: status === 'declined' ? 'Declined by the nursery' : 'Order cancelled',
        state: 'cancelled',
        sub: status === 'declined' ? 'This order was not accepted' : 'No further updates',
        at: lastEventAt(events, [status]),
      },
    ];
  }
  return rows;
}

export function formatOrderTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
    });
  } catch { return ''; }
}

export function formatOrderDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return ''; }
}
