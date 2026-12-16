// search_products — browse/recommend from the live catalogue (read-only).
//
// Every filter is optional and bound as a parameter. Results are capped and
// ordered so purchasable items come first (in stock → low stock → out of stock).
// Seeds and pots are left out unless that category is asked for, so
// "suggest some plants" does not return a ceramic pot. Visibility rules match
// the rest of the catalogue: no archived listings, approved vendors only.
import { pool as defaultPool } from '../../../db.js';
import { toApiAvailability } from '../../../catalog/availability.js';
import { ToolError, MAX_QUERY_CHARS, listingRef } from './productTools.js';

export const MAX_SEARCH_RESULTS = 8;
const TEXT_FILTERS = ['query', 'category', 'light', 'difficulty', 'indoor_outdoor'];

const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const num = (v) => (v == null ? null : Number(v));

export function validateSearchProductsArgs(args) {
  const bad = (msg) => new ToolError(msg, { status: 400, kind: 'invalid_arguments' });
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  const out = {};
  for (const key of TEXT_FILTERS) {
    if (a[key] === undefined || a[key] === null || a[key] === '') continue;
    if (typeof a[key] !== 'string') throw bad(`${key} must be a string.`);
    const v = a[key].trim().replace(/\s+/g, ' ');
    if (v.length > MAX_QUERY_CHARS) throw bad(`${key} must be at most ${MAX_QUERY_CHARS} characters.`);
    if (v) out[key] = v;
  }
  for (const key of ['min_price', 'max_price']) {
    if (a[key] === undefined || a[key] === null || a[key] === '') continue;
    const n = typeof a[key] === 'number' ? a[key] : Number(a[key]);
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw bad(`${key} must be a number between 0 and 1000000.`);
    out[key] = n;
  }
  if (a.in_stock_only !== undefined && a.in_stock_only !== null) {
    if (typeof a.in_stock_only !== 'boolean') throw bad('in_stock_only must be true or false.');
    out.in_stock_only = a.in_stock_only;
  }
  if (out.min_price != null && out.max_price != null && out.min_price > out.max_price) {
    throw bad('min_price cannot be greater than max_price.');
  }
  return out;
}

export async function searchProducts(args, { pool = defaultPool } = {}) {
  const f = validateSearchProductsArgs(args);
  const where = ['p.archived_at is null', "v.verification_status = 'approved'"];
  const params = [];
  const bind = (val) => { params.push(val); return `$${params.length}`; };
  const contains = (v) => bind(`%${likeEscape(v)}%`);

  if (f.query) {
    const like = contains(f.query);
    where.push(`(p.name ilike ${like} escape '\\' or coalesce(p.description,'') ilike ${like} escape '\\')`);
  }
  if (f.category) {
    where.push(`(c.slug = ${bind(slugify(f.category))} or c.name ilike ${contains(f.category)} escape '\\')`);
  } else {
    where.push("(c.slug is null or c.slug <> all(array['seeds','pots']))");
  }
  if (f.light) where.push(`p.light_requirement ilike ${contains(f.light)} escape '\\'`);
  if (f.difficulty) where.push(`p.difficulty ilike ${contains(f.difficulty)} escape '\\'`);
  if (f.indoor_outdoor) where.push(`p.indoor_outdoor ilike ${contains(f.indoor_outdoor)} escape '\\'`);
  if (f.min_price != null) where.push(`p.price >= ${bind(f.min_price)}`);
  if (f.max_price != null) where.push(`p.price <= ${bind(f.max_price)}`);
  if (f.in_stock_only !== false) where.push("p.availability <> 'out_of_stock'");

  try {
    const { rows } = await pool.query(
      `select p.id, p.name, p.price, p.availability, p.light_requirement, p.watering_requirement,
              p.difficulty, p.indoor_outdoor, p.rating,
              v.business_name as vendor_name, v.area as vendor_area, v.city as vendor_city,
              c.name as category_name
         from plants p
         join vendors v on v.id = p.vendor_id
         left join categories c on c.id = p.category_id
        where ${where.join(' and ')}
        order by (p.availability = 'out_of_stock'), (p.availability = 'low_stock'),
                 p.rating desc, p.price asc, p.id
        limit ${MAX_SEARCH_RESULTS * 4}`,
      params,
    );
    // One entry per plant name; every nursery's price/stock goes in "listings".
    const byName = new Map();
    for (const r of rows) {
      let p = byName.get(r.name);
      if (!p) {
        if (byName.size >= MAX_SEARCH_RESULTS) continue;
        p = {
          name: r.name,
          category: r.category_name,
          light: r.light_requirement,
          watering: r.watering_requirement,
          difficulty: r.difficulty,
          indoorOutdoor: r.indoor_outdoor,
          rating: num(r.rating),
          listings: [],
        };
        byName.set(r.name, p);
      }
      p.listings.push({
        ...listingRef(r),
        priceInr: num(r.price),
        availability: toApiAvailability(r.availability),
        vendor: { name: r.vendor_name, area: r.vendor_area, city: r.vendor_city },
      });
    }
    const products = [...byName.values()];
    return {
      found: products.length > 0,
      filters: f,
      products,
      note: products.length ? undefined : 'No listed products match these filters.',
    };
  } catch (err) {
    throw new ToolError(`Product search failed (${err.code || 'database error'}).`, { kind: 'database_error' });
  }
}
