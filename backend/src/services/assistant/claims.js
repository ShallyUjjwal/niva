// Marketplace-claim verification.
//
// Product facts must come from tool results. After the model writes an answer, this module extracts the marketplace
// claims in it (rating, review count, seller / nursery names, number of listings, rupee amounts) and checks each
// against what the tools returned THIS turn. It returns a list of plain-language issues; empty means every claim
// found is supported. Plant-care advice that makes none of these claims is never touched. Deterministic: no model call.
import { PRODUCT_TOOLS } from './links.js';

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const baseName = (s) => norm(String(s ?? '').replace(/\s*\(.*?\)\s*/g, ' '));
const NUMBER_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6 };

// "rated 4.8", "4.8/5", "4.8 stars", "4.8 ★"; a range such as "rated 4-6" is not a rating.
const RATING_RES = [
  /\b(?:rated?|rating(?: of)?|scores?|scored)\s*(?:of\s*)?(\d(?:\.\d+)?)\b(?!\s*(?:-|–|to)\s*\d)/gi,
  /\b(\d(?:\.\d+)?)\s*(?:\/\s*5\b|out of 5\b|★|stars?\b)/gi,
];
const REVIEWS_RE = /\b(\d[\d,]*)\s+(?:customer\s+|verified\s+)?reviews?\b/gi;
// A seller can be named after a phrase ("sold by X", "you can also get it from X") or before a verb ("X also stocks it").
const SELLER_TRIGGER = /\b(?:sold by|listed by|listed at|stocked by|stocked at|offered by|sold at|found at|available (?:at|from|with|through)|(?:get|find|buy|order|purchase) (?:it|them|this|that|one) (?:at|from|through|on)|also (?:at|from))\b/gi;
const SELLER_VERB = /\b(?:stocks|carr(?:y|ies)|sells?|offers)\b/gi;            // not "stock": "in stock" is a noun
const COUNT_RE = /\b(two|three|four|five|six|[2-6])\s+(?:different\s+)?(?:nurser(?:y|ies)|sellers?|vendors?|listings?|shops?|stores?)\b/gi;
const MANY_RE = /\b(?:several|multiple|many|various|a few)\s+(?:nurser(?:y|ies)|sellers?|vendors?|shops?|stores?)\b/i;
const RUPEE_RE = /₹\s?(\d[\d,]*(?:\.\d+)?)/g;
const NAME_RE = /[A-Z][\w&'’.-]*(?:\s+(?:&\s+)?[A-Z][\w&'’.-]*)*/g;
const GENERIC_WORDS = new Set(['niva', 'the', 'sector', 'noida', 'delhi', 'india', 'indian', 'gurugram', 'gurgaon', 'ghaziabad']);

const toNum = (s) => Number(String(s).replace(/,/g, ''));

function facts(listings) {
  const vendors = new Set(); const vendorsRaw = []; const places = new Set(); const plants = new Set(); const prices = new Set();
  const ratings = []; const reviews = new Set(); const byPlant = new Map();
  for (const l of listings) {
    if (l.nursery) { vendors.add(norm(l.nursery)); vendorsRaw.push(l.nursery); }
    if (l.area) places.add(norm(l.area)); if (l.city) places.add(norm(l.city));
    if (l.plant) plants.add(baseName(l.plant));
    if (l.price != null) prices.add(l.price); if (l.compareAtPrice != null) prices.add(l.compareAtPrice);
    if (l.rating != null) ratings.push(l.rating); if (l.reviewsCount != null) reviews.add(Number(l.reviewsCount));
    const k = baseName(l.plant); if (!byPlant.has(k)) byPlant.set(k, new Set()); if (l.nursery) byPlant.get(k).add(norm(l.nursery));
  }
  const counts = new Set([...byPlant.values()].map((s) => s.size)); counts.add(vendors.size);
  return { vendors, vendorsRaw, places, plants, prices, ratings, reviews, counts };
}

function namesIn(segment) {
  const out = [];
  for (const c of segment.replace(/\([^)]*\)/g, ' ').match(NAME_RE) || []) {
    const words = c.trim().split(/\s+/);
    if (words.length < 2) continue;                                          // "Noida", "Sector": places, not sellers
    if (GENERIC_WORDS.has(norm(words[0]))) continue;
    out.push(c.trim());
  }
  return out;
}

function sellerNames(text) {
  const out = [];
  for (const m of text.matchAll(SELLER_TRIGGER)) {
    out.push(...namesIn(text.slice(m.index + m[0].length, m.index + m[0].length + 220).split(/[.!?\n]/)[0]));
  }
  for (const m of text.matchAll(SELLER_VERB)) {                              // "Plant Adda in Gurugram also stocks it"
    const before = text.slice(Math.max(0, m.index - 140), m.index).split(/[.!?\n:;]/).pop();
    out.push(...namesIn(before));
  }
  return out;
}

/** A name counts as a returned seller only if it IS a nursery returned this turn (or a 2+ word start of one: "Green Leaf"). Never a longer name containing one. */
function isReturnedSeller(name, f) {
  const n = norm(name).replace(/^the /, '');
  if (f.vendors.has(n)) return true;
  return n.split(' ').length >= 2 && [...f.vendors].some((v) => v.startsWith(`${n} `));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Real nurseries (from the vendor list) named in the reply although no tool returned them this turn. */
function unreturnedKnownVendors(text, f, knownVendors) {
  let rest = text;
  for (const raw of f.vendorsRaw) rest = rest.replace(new RegExp(escapeRe(raw), 'gi'), ' ');   // returned sellers are fine; look at what is left
  return knownVendors.filter((v) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(v)}(?![\\p{L}\\p{N}])`, 'u').test(rest));
}

/**
 * @param {string} reply   the model's answer
 * @param {{listings: object[], userMessage?: string}} ctx   listings returned by tools this turn; the customer's message
 * @returns {string[]} unsupported claims, in plain language
 */
export function checkClaims(reply, { listings = [], userMessage = '', knownVendors = [], returnedVendors = [] } = {}) {
  const text = String(reply ?? '');
  const f = facts(listings);
  for (const v of returnedVendors) { f.vendors.add(norm(v)); f.vendorsRaw.push(v); }   // sellers any tool returned THIS turn
  const issues = [];

  for (const re of RATING_RES) {
    for (const m of text.matchAll(re)) {
      const v = Number(m[1]);
      if (!f.ratings.some((r) => Math.abs(r - v) < 0.05)) issues.push(`the rating ${m[1]} (${f.ratings.length ? `the tool returned ${[...new Set(f.ratings)].join(', ')}` : 'no tool returned a rating'})`);
    }
  }
  for (const m of text.matchAll(REVIEWS_RE)) {
    if (!f.reviews.has(toNum(m[1]))) issues.push(`the review count ${m[1]} (${f.reviews.size ? `the tool returned ${[...f.reviews].join(', ')}` : 'no tool returned a review count'})`);
  }

  for (const name of sellerNames(text)) {
    const n = norm(name);
    if ([...f.plants].some((p) => p && (n.includes(p) || p.includes(baseName(name))))) continue;     // a plant (or a shortened plant name), not a seller
    if (f.places.has(n)) continue;
    if (!isReturnedSeller(name, f)) issues.push(`the seller "${name}" (not in the tool result${f.vendors.size ? `; the nurseries returned are ${[...f.vendors].join(', ')}` : ''})`);
  }
  for (const v of unreturnedKnownVendors(text, f, knownVendors)) issues.push(`the nursery "${v}" (no tool returned it this turn)`);

  for (const m of text.matchAll(COUNT_RE)) {
    const n = NUMBER_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    if (!f.counts.has(n)) issues.push(`"${m[0]}" (the tool returned ${[...f.counts].filter(Boolean).join(' or ') || 'no'} nurser${[...f.counts].join('') === '1' ? 'y' : 'ies'})`);
  }
  if (MANY_RE.test(text) && Math.max(0, ...f.counts) < 2) issues.push('"several nurseries" (fewer than two were returned)');

  if (listings.length) {            // rupee amounts: only checked when a tool returned listings (policy answers may quote fees)
    const asked = new Set([...String(userMessage).matchAll(RUPEE_RE)].map((m) => toNum(m[1])));
    for (const m of text.matchAll(RUPEE_RE)) {
      const v = toNum(m[1]);
      if (!f.prices.has(v) && !asked.has(v)) issues.push(`the amount ₹${m[1]} (not a price returned by the tool)`);
    }
  }
  return [...new Set(issues)];
}

/** True when a reply carries any marketplace claim at all (used where no tool ran). */
export const hasMarketplaceClaim = (reply) => checkClaims(reply, { listings: [] }).length > 0;

export { PRODUCT_TOOLS };
