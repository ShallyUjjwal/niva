// ------------------------------------------------------------------------
// Checkout pricing — the single source of truth for order money.
//
// The browser never sends amounts we trust: cart subtotals are computed
// from locked DB prices, and these rules reproduce exactly what the
// checkout UI shows (GardenContext mirrors the same constants for the
// pre-login cart estimate; if the two ever drift, this file wins).
//
// All arithmetic is done in integer paise so per-vendor splits can never
// lose or invent a rupee.
// ------------------------------------------------------------------------

// Existing delivery policy: free delivery at ₹1,499+, otherwise ₹99.
export const FREE_DELIVERY_THRESHOLD = 1499;
export const DELIVERY_FEE = 99;

// Existing "Society Resident Discount": flat ₹300 above ₹2,500.
export const SOCIETY_DISCOUNT_THRESHOLD = 2500;
export const SOCIETY_DISCOUNT = 300;

// Existing checkout add-on: doorstep Mali installation.
export const INSTALLATION_FEE = 1499;

export const rupeesToPaise = (r) => Math.round(Number(r) * 100);
export const paiseToRupees = (p) => p / 100;

// Cart-level totals for a given item subtotal (integer paise in/out).
export function computeTotals({ subtotalPaise, includeInstallation = false }) {
  const deliveryFeePaise =
    subtotalPaise >= FREE_DELIVERY_THRESHOLD * 100 ? 0 : DELIVERY_FEE * 100;
  const discountPaise =
    subtotalPaise > SOCIETY_DISCOUNT_THRESHOLD * 100 ? SOCIETY_DISCOUNT * 100 : 0;
  const installationPaise = includeInstallation ? INSTALLATION_FEE * 100 : 0;
  const totalPaise = Math.max(
    0,
    subtotalPaise - discountPaise + deliveryFeePaise + installationPaise,
  );
  return { subtotalPaise, discountPaise, deliveryFeePaise, installationPaise, totalPaise };
}

// Split a cart-level amount across per-vendor orders by subtotal weight
// using the largest-remainder method, so the shares sum to EXACTLY the
// cart-level amount (no rounding drift between "displayed" and "stored").
export function allocatePaise(amountPaise, weightsPaise) {
  const weightSum = weightsPaise.reduce((a, b) => a + b, 0);
  if (!amountPaise) return weightsPaise.map(() => 0);
  // All items free (weight 0): split evenly so the charge is never lost.
  if (!weightSum) {
    const even = weightsPaise.map(() => Math.floor(amountPaise / weightsPaise.length));
    even[0] += amountPaise - even.reduce((a, b) => a + b, 0);
    return even;
  }
  const exact = weightsPaise.map((w) => (amountPaise * w) / weightSum);
  const shares = exact.map((v) => Math.floor(v));
  let remainder = amountPaise - shares.reduce((a, b) => a + b, 0);
  const byFraction = exact
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; remainder > 0; k++, remainder--) {
    shares[byFraction[k % byFraction.length].i] += 1;
  }
  return shares;
}
