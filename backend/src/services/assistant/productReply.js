// Completeness check for product answers.
//
// When a product tool (price / stock / details) returned listings, the answer must carry what the tool returned:
// the price (price tool), availability (price and stock tools) and the nursery, and must not claim "several
// nurseries" when one listing came back or send the customer to "see the listing" for a price we already have.
// The agent asks the model once to fix an incomplete answer; if it is still incomplete, composeProductAnswer()
// writes a plain answer from the tool fields alone. Nothing here invents a value: every word comes from a tool result.
import { PRODUCT_TOOLS, MAX_LINKS } from './links.js';

const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const baseName = (s) => String(s ?? '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
const AVAILABILITY_WORDS = /\b(in stock|out of stock|low stock|limited stock|sold out|unavailable|not available|available|only \d+ (?:left|units?)|\d+ (?:left|units?))\b/i;
const SEE_LISTING = /\b(see|check|visit|view|refer to)\b[^.]{0,30}\b(the )?(listing|product page|plant page)\b/i;
const CLAIMS_MANY = /\b(several|multiple|many|various|a few|different)\s+(nurser(?:y|ies)|sellers?|vendors?|shops?)\b/i;

/** The listings the answer is about: product-tool listings merged by id (a price tool and a stock tool may both return one). */
export function productSubject(listings) {
  const byId = new Map();
  for (const l of listings) {
    if (!PRODUCT_TOOLS.has(l.tool)) continue;
    const cur = byId.get(l.listingId) || { listingId: l.listingId, plant: l.plant, nursery: l.nursery, area: l.area, city: l.city, price: null, compareAtPrice: null, availability: null, rating: null, reviewsCount: null, light: null, watering: null, isDetails: false, needPrice: false, needAvailability: false, needNursery: false };
    cur.price ??= l.price; cur.compareAtPrice ??= l.compareAtPrice; cur.availability ??= l.availability;
    cur.rating ??= l.rating; cur.reviewsCount ??= l.reviewsCount; cur.light ??= l.light; cur.watering ??= l.watering;
    if (l.tool === 'get_product_details') cur.isDetails = true;
    if (l.tool === 'get_product_price') { cur.needPrice = true; cur.needAvailability = true; cur.needNursery = true; }
    if (l.tool === 'check_product_stock') { cur.needAvailability = true; cur.needNursery = true; }
    byId.set(l.listingId, cur);
  }
  return [...byId.values()].slice(0, MAX_LINKS);
}

function priceMentioned(text, price) {
  const t = text.replace(/(\d),(?=\d{3}\b)/g, '$1');
  const p = String(price).replace(/\./g, '\\.');
  return new RegExp(`(?<![\\d.])${p}(?:\\.0+)?(?!\\d)`).test(t);
}

/** What is missing or wrong in `reply` compared with the tool data. Empty array = complete. */
export function productAnswerIssues(reply, subject) {
  if (!subject.length) return [];
  const text = String(reply ?? ''); const t = norm(text);
  const issues = [];
  for (const l of subject) {
    const who = l.nursery ? `${baseName(l.plant)} at ${l.nursery}` : baseName(l.plant);
    if (l.needPrice && l.price != null && !priceMentioned(text, l.price)) issues.push(`the price of ${who} (₹${l.price})`);
    if (l.needAvailability && l.availability && !AVAILABILITY_WORDS.test(text)) issues.push(`the availability of ${who} (${l.availability})`);
    if (l.needNursery && l.nursery && !t.includes(norm(l.nursery))) issues.push(`the nursery name (${l.nursery}) for ${baseName(l.plant)}`);
  }
  if (subject.some((l) => l.needPrice && l.price != null) && SEE_LISTING.test(text)) issues.push('a price instead of "see the listing"');
  if (CLAIMS_MANY.test(text) && new Set(subject.map((l) => norm(l.nursery))).size < 2) issues.push(`only ${subject.length} listing${subject.length === 1 ? '' : 's'} was found, so do not say several nurseries sell it`);
  return [...new Set(issues)];
}

export const completenessNudge = (issues) => `Your answer has a problem with the marketplace facts: ${issues.join('; ')}. Rewrite it using ONLY what the tool results returned this turn (plant name, price, availability, nursery, rating, review count). Remove any seller, rating, review count, number of nurseries or price the tool did not return. Do not add any fact the tool did not return.`;

const rupees = (n) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;
const where = (l) => [l.nursery, l.area, l.city].filter(Boolean).join(', ');

/**
 * A plain answer built only from the tool fields, used when the model's answer stayed incomplete. Missing fields are
 * stated as unavailable, never guessed. Returns null when no listing needs a price/availability answer.
 */
export function composeProductAnswer(subject) {
  const needed = subject.filter((l) => l.needPrice || l.needAvailability || l.isDetails);
  if (!needed.length) return null;
  const line = (l, single) => {
    const price = l.price != null ? `${rupees(l.price)}${l.compareAtPrice != null && l.compareAtPrice > l.price ? ` (marked down from ${rupees(l.compareAtPrice)})` : ''}` : 'price not available right now';
    const avail = l.availability ? l.availability.toLowerCase() : 'availability not listed';
    const extra = l.isDetails ? [l.light && `Light: ${l.light}.`, l.watering && `Watering: ${l.watering}.`, l.rating != null && `Rated ${l.rating}${l.reviewsCount != null ? ` from ${l.reviewsCount} reviews` : ''}.`].filter(Boolean).join(' ') : '';
    if (single) return `${l.plant} is ${price} and ${l.availability ? avail : '(availability not listed)'}${where(l) ? ` at ${where(l)}` : ''}.`.replace('and (', '(') + (extra ? ` ${extra}` : '');
    return `- ${l.plant}: ${price}, ${avail}${where(l) ? ` (${where(l)})` : ''}${extra ? ` ${extra}` : ''}`;
  };
  return needed.length === 1 ? line(needed[0], true) : needed.map((l) => line(l, false)).join('\n');
}
