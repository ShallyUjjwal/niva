// =====================================================================
// Live catalog resolution for client-side bundles.
//
// The Garden Builder and the lookbooks assemble bundles from static ids.
// An id with no row in the products table can never be delivered, and
// sending it to checkout fails the WHOLE order server-side ("no longer
// available"). A static price is also just a guess — the live row is what
// the server charges. So every bundle line must resolve against the live
// catalog before it may be offered as orderable, and when it does, the
// LIVE name and price replace the static ones. Never the other way round.
// =====================================================================

import * as api from './api';

// Splits bundle items into { available, unavailable } by resolving each
// item's id against the live catalog index.
//
// Two things changed with multi-vendor identity:
//   • an available line's `id` becomes the LISTING id (a plant UUID), not the
//     static slug — so the cart, checkout and order item all stay bound to
//     the exact nursery listing whose price was displayed; the original slug
//     is kept as `slug` for links;
//   • a slug used by more than one listing is NOT orderable. Picking one here
//     would silently bind the customer to whichever row the index happened to
//     hold, which is exactly the ambiguity the API now refuses.
export async function resolveBundleItems(items) {
  const index = await api.getPlantSlugIndex();
  const available = [];
  const unavailable = [];
  for (const item of items || []) {
    const entry = index.get(item.id);
    if (entry && !entry.ambiguous) {
      available.push({
        ...item,
        id: entry.id,
        slug: entry.slug,
        name: entry.name,
        price: Number(entry.price),
        orderable: true,
      });
    } else {
      unavailable.push({
        ...item,
        orderable: false,
        reason: entry?.ambiguous ? 'ambiguous' : 'missing',
      });
    }
  }
  return { available, unavailable };
}
