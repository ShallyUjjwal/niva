// Product links for chat answers.
//
// The model never writes URLs. Tools return each nursery listing's real id
// (plants.id, a UUID unique per nursery) and the app's existing route
// "#/plants/<id>". After the answer is written, this module attaches a link
// ONLY for a listing that came from a tool result in this conversation turn
// and is what the answer is about. The plant must be named in the answer, OR the
// product tools (price / stock / details) of this turn returned listings of a
// single plant, in which case the answer is about that plant. A nursery name is
// NOT required; when the answer does name nurseries, only those listings are
// linked. Any URL the model typed itself is removed, so an invented link cannot
// reach a user.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_LINKS = 6;

/**
 * The site's public origin from APP_PUBLIC_URL (already used by emails and payments),
 * e.g. "https://niva-yssi.onrender.com/#/" → "https://niva-yssi.onrender.com".
 * Only http(s) is accepted; anything else means "no absolute links".
 */
export function publicOrigin(env = process.env) {
  try {
    const u = new URL(String(env.APP_PUBLIC_URL || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch { return null; }
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s  ]+/g, ' ').trim();
const baseName = (s) => norm(String(s ?? '').replace(/\s*\(.*?\)\s*/g, ' '));

/** Tools whose listings are the subject of the answer (as opposed to search_products, a list the model picks from). */
export const PRODUCT_TOOLS = new Set(['get_product_price', 'check_product_stock', 'get_product_details']);
const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function accept(l, plant, vendor, tool) {
  if (!l || typeof l !== 'object') return null;
  if (!UUID_RE.test(String(l.listingId)) || l.link !== `#/plants/${l.listingId}`) return null; // missing/invalid id → no link
  if (!plant) return null;
  return {
    listingId: String(l.listingId), plant: String(plant), nursery: vendor?.name ? String(vendor.name) : '',
    area: vendor?.area ? String(vendor.area) : '', city: vendor?.city ? String(vendor.city) : '',
    price: numOrNull(l.priceInr), compareAtPrice: numOrNull(l.compareAtPriceInr),
    availability: typeof l.availability === 'string' && l.availability ? l.availability : null, tool: tool || null,
    rating: numOrNull(l.rating), reviewsCount: numOrNull(l.reviewsCount),
    light: typeof l.light === 'string' && l.light ? l.light : null, watering: typeof l.watering === 'string' && l.watering ? l.watering : null,
  };
}

/** Pull linkable listings out of one tool result (JSON text). Never throws. `tool` is recorded on each listing. */
export function listingsFromToolResult(content, tool) {
  let data;
  try { data = JSON.parse(content); } catch { return []; }
  const out = [];
  for (const l of Array.isArray(data?.listings) ? data.listings : []) {
    const a = accept(l, l.name, l.vendor, tool); if (a) out.push(a);
  }
  for (const p of Array.isArray(data?.products) ? data.products : []) {
    for (const l of Array.isArray(p?.listings) ? p.listings : []) {
      const a = accept(l, p.name, l.vendor, tool); if (a) out.push(a);
    }
  }
  return out;
}

/** Nursery names a tool result returned, even for a listing that has no usable link id (the seller is still a returned fact). */
export function vendorNamesFromToolResult(content) {
  let data;
  try { data = JSON.parse(content); } catch { return []; }
  const out = [];
  const add = (l) => { if (l?.vendor?.name) out.push(String(l.vendor.name)); };
  for (const l of Array.isArray(data?.listings) ? data.listings : []) add(l);
  for (const p of Array.isArray(data?.products) ? data.products : []) for (const l of Array.isArray(p?.listings) ? p.listings : []) add(l);
  return out;
}

/** Remove any URL/markdown link the model wrote itself. */
export function stripModelUrls(text) {
  return String(text ?? '')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|#\/|\/)[^)]*\)/gi, '$1')
    .replace(/\bhttps?:\/\/\S+/gi, '')
    .replace(/(^|\s)#\/plants\/\S+/g, '$1')
    .replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * Links for the listings the answer is about. Every link says "View Plant" (the nursery is carried separately so the
 * widget can tell several apart) and points at the real listing id; nothing is linked that no tool returned.
 *   1. listings whose plant is named in the answer; if none, the listings of the single plant the product tools returned;
 *   2. if the answer names nurseries among those, only their listings; otherwise all of them (nursery name not needed).
 */
export function linksForReply(reply, listings, env = process.env) {
  const origin = publicOrigin(env);
  const text = norm(reply);
  let candidates = listings.filter((l) => text.includes(baseName(l.plant)));
  if (!candidates.length) {
    const subject = listings.filter((l) => PRODUCT_TOOLS.has(l.tool));
    if (new Set(subject.map((l) => baseName(l.plant))).size === 1) candidates = subject;
  }
  const named = candidates.filter((l) => l.nursery && text.includes(norm(l.nursery)));
  const chosen = named.length ? named : candidates;
  const seen = new Set(); const hits = [];
  for (const l of chosen) { if (!seen.has(l.listingId)) { seen.add(l.listingId); hits.push(l); } }
  return hits.slice(0, MAX_LINKS).map((l) => ({
    label: 'View Plant',
    ...(l.nursery ? { nursery: l.nursery } : {}),
    url: `#/plants/${l.listingId}`,                       // in-app route (the widget uses this)
    ...(origin ? { fullUrl: `${origin}/#/plants/${l.listingId}` } : {}), // shareable absolute address
  }));
}
