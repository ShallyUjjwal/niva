// =====================================================================
// Availability — the single mapping between the database enum
// (`availability_status`) and the labels the API/UI speak.
//
// Before this module the same three strings were re-declared in four files
// and one of those copies (admin.routes.js) was keyed by DB values while its
// caller passed UI labels, so an admin setting "Out of Stock" silently wrote
// `in_stock`. One table, one threshold rule, no local copies.
//
// Band rule (unchanged behaviour, previously duplicated):
//   0 units           → out_of_stock
//   1–5 units         → low_stock
//   6 units and above → in_stock
// =====================================================================

export const LOW_STOCK_MAX = 5;

export const AVAILABILITY_TO_DB = {
  'In Stock': 'in_stock',
  'Low Stock': 'low_stock',
  'Out of Stock': 'out_of_stock',
};

export const AVAILABILITY_FROM_DB = {
  in_stock: 'In Stock',
  low_stock: 'Low Stock',
  out_of_stock: 'Out of Stock',
};

export const AVAILABILITY_DB_VALUES = Object.values(AVAILABILITY_TO_DB);

/** Derive the enum value from a unit count. */
export function availabilityForQty(qty) {
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= 0) return 'out_of_stock';
  if (n <= LOW_STOCK_MAX) return 'low_stock';
  return 'in_stock';
}

/**
 * Normalise a value coming from a client (UI label OR enum value) to the
 * enum. An unknown value is NOT quietly coerced to `in_stock`: it falls back
 * to what the stock level implies, which is the honest answer.
 */
export function toDbAvailability(value, qty) {
  const raw = String(value ?? '').trim();
  if (AVAILABILITY_TO_DB[raw]) return AVAILABILITY_TO_DB[raw];
  if (AVAILABILITY_DB_VALUES.includes(raw)) return raw;
  return availabilityForQty(qty);
}

/** Enum → label, tolerating an unknown/null value from legacy rows. */
export function toApiAvailability(value) {
  return AVAILABILITY_FROM_DB[value] || 'In Stock';
}
