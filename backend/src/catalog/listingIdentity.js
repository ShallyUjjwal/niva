// =====================================================================
// Listing identity — one product listing is one `plants` row.
//
// The catalog is multi-vendor: two nurseries may legitimately sell the same
// product, and the seed data reuses one human-readable slug for those
// listings. A *slug* is therefore a browse/deep-link alias, not an identity.
//
// Rules enforced here (and by every caller):
//   • a UUID always identifies exactly one listing;
//   • a slug resolves only when it matches exactly ONE listing;
//   • a slug that matches several listings is AMBIGUOUS — the caller must
//     reject it and show the candidates. There is no first-row/last-row
//     fallback, because silently choosing one nursery means the customer is
//     charged that nursery's price and the order is attributed to it.
// =====================================================================

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Index rows by primary key and by slug (slug → every listing using it). */
export function buildIdentifierIndex(rows) {
  const byId = new Map();
  const bySlug = new Map();
  for (const row of rows) {
    if (row.id) byId.set(row.id, row);
    if (!row.slug) continue;
    if (!bySlug.has(row.slug)) bySlug.set(row.slug, []);
    bySlug.get(row.slug).push(row);
  }
  return { byId, bySlug };
}

/**
 * Resolve one caller-supplied identifier against an index.
 * @returns {{row: object}|{ambiguous: object[]}|{missing: true}}
 */
export function resolveIdentifier(index, identifier) {
  const value = String(identifier ?? '').trim();
  if (!value) return { missing: true };
  const byId = index.byId.get(value);
  if (byId) return { row: byId };
  const matches = index.bySlug.get(value) || [];
  if (matches.length === 1) return { row: matches[0] };
  if (matches.length > 1) return { ambiguous: matches };
  return { missing: true };
}

/**
 * Public description of the listings behind an ambiguous slug. Carries only
 * data the storefront already shows — enough for the UI to offer a choice
 * without leaking anything.
 */
export function listingCandidates(rows) {
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    price: Number(r.price),
    quantity: r.quantity,
    availability: r.availability,
    vendorSlug: r.vendor_slug ?? r.vendorSlug ?? null,
    vendorName: r.business_name ?? r.vendorName ?? null,
    vendorCity: r.vendor_city ?? r.vendorCity ?? null,
  }));
}

/** Standard 409 body for an ambiguous identifier (shared by every route). */
export function ambiguousIdentifierError(identifier, rows) {
  return {
    error: `"${identifier}" is listed by more than one nursery. Choose the exact listing to order from.`,
    code: 'AMBIGUOUS_PLANT_SLUG',
    identifier: String(identifier),
    candidates: listingCandidates(rows),
  };
}
