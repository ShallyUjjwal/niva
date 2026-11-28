// =====================================================================
// Availability — the labels the API emits, in one place.
//
// backend/src/catalog/availability.js owns the enum and the unit bands:
//   0 units → out_of_stock, 1–5 → low_stock, 6+ → in_stock.
// The API translates those to the three strings below. Components used to
// compare those strings inline (and one screen offered a fourth spelling),
// so a wording change would silently break the sold-out badge. Import from
// here instead.
// =====================================================================

export const AVAILABILITY = {
  IN_STOCK: 'In Stock',
  LOW_STOCK: 'Low Stock',
  OUT_OF_STOCK: 'Out of Stock',
};

export const AVAILABILITY_LABELS = Object.values(AVAILABILITY);

export const LOW_STOCK_MAX = 5;

/** Human label for an API value (falls back to In Stock for unknown data). */
export function availabilityLabel(value) {
  return AVAILABILITY_LABELS.includes(value) ? value : AVAILABILITY.IN_STOCK;
}

/** Label implied by a unit count — mirrors the backend band rule. */
export function availabilityForQty(qty) {
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= 0) return AVAILABILITY.OUT_OF_STOCK;
  if (n <= LOW_STOCK_MAX) return AVAILABILITY.LOW_STOCK;
  return AVAILABILITY.IN_STOCK;
}

/** A listing nothing can be bought from: flagged out of stock, or 0 units. */
export function isSoldOut(listing) {
  return listing?.availability === AVAILABILITY.OUT_OF_STOCK
    || Number(listing?.quantity ?? 0) <= 0;
}

/** Buyable, but nearly gone — used for the low-stock badge. */
export function isLowStock(listing) {
  return !isSoldOut(listing) && Number(listing?.quantity ?? 0) <= LOW_STOCK_MAX;
}
