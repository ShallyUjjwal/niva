// =====================================================================
// Order lifecycle — the ONE definition of which status may move where.
//
// Batch H1 needs to answer "does this order still need fulfilment?" in a
// place far away from the order routes (admin/vendor plant archiving). The
// answer must come from these transitions, not from a second hand-written
// list that can drift: `OPEN_ORDER_STATUSES` is derived below, so adding a
// transition here automatically extends the archive guard and vice versa.
// =====================================================================

/** Which status transitions a vendor/admin may perform. */
export const ALLOWED_TRANSITIONS = {
  pending: ['accepted', 'declined', 'cancelled'],
  accepted: ['preparing', 'cancelled', 'declined'],
  preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'completed', 'cancelled'],
  out_for_delivery: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  declined: [],
};

// A customer may cancel only while the order is still with the nursery and not
// yet packed. Vendors and admins may cancel later stages too
// (ALLOWED_TRANSITIONS), but the customer-facing UI must never offer a cancel
// the API would refuse.
export const CUSTOMER_CANCELLABLE = ['pending', 'accepted'];

/**
 * Statuses an order can still move OUT of — i.e. "not finished yet".
 * Derived from ALLOWED_TRANSITIONS (a terminal status has no next status), so
 * this can never disagree with the transition guard that enforces it.
 */
export const OPEN_ORDER_STATUSES = Object.freeze(
  Object.keys(ALLOWED_TRANSITIONS).filter((status) => ALLOWED_TRANSITIONS[status].length > 0),
);

/** True when an order in this status still needs the nursery to act. */
export const isOpenOrderStatus = (status) => OPEN_ORDER_STATUSES.includes(status);
