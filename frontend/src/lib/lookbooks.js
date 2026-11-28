// =====================================================================
// Garden lookbook bundle resolution.
//
// Lookbooks (GARDEN_INSPO_LOOKBOOKS) reference bundle products by catalog
// slug, with hand-written names and prices. Some of those slugs (pots, soil
// mixes, stands) have no row in the products table — sending one to checkout
// fails the WHOLE order server-side ("no longer available"). So a bundle line
// may only be shown as orderable when the slug resolves in the live catalog;
// in that case the LIVE name and price are used, never the mock values.
// =====================================================================

import * as api from './api';

// Resolves a lookbook's products against the live catalog.
// Returns { available, unavailable, loading } where `available` items carry
// the real catalog name/price and `unavailable` keeps the original mock lines
// (for an honest "not in stock" display only — they can never be added).
export async function resolveLookbookProducts(products) {
  const index = await api.getPlantSlugIndex();
  const available = [];
  const unavailable = [];
  for (const p of products || []) {
    const entry = index.get(p.id);
    if (entry && !entry.ambiguous) {
      // Carry the LISTING id into the bundle line: the cart and checkout then
      // reference one nursery's listing instead of a shared slug.
      available.push({ ...p, id: entry.id, slug: entry.slug, name: entry.name, price: Number(entry.price) });
    } else {
      unavailable.push({ ...p, reason: entry?.ambiguous ? 'ambiguous' : 'missing' });
    }
  }
  return { available, unavailable };
}
