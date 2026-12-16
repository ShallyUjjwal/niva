// Read-only marketplace tools for the AI assistant.
//
//   get_product_details, check_product_stock, get_product_price
//
// They read the EXISTING plants / vendors / categories tables (stock lives in
// plants.quantity + plants.availability; there is no separate inventory table).
// Only what a shopper can already see in the public catalogue is returned:
// no vendor contact details, no order, user or finance data.
//
// Visibility rules mirror routes/plants.routes.js: archived listings and
// listings of vendors that are not 'approved' are never returned.
//
// One product name can be listed by several nurseries at different prices and
// stock levels. Every tool therefore returns ALL matching listings (up to
// MAX_LISTINGS) and never silently picks one.
import { pool as defaultPool } from '../../../db.js';
import { toApiAvailability } from '../../../catalog/availability.js';

export const MAX_QUERY_CHARS = 100;
export const MAX_LISTINGS = 5;
const FUZZY_MIN_SIMILARITY = 0.5;

/**
 * Stable reference to ONE nursery's listing: plants.id (a UUID, unique per
 * nursery listing). The link uses the app's existing route #/plants/<id>.
 * A slug is never used: several nurseries can share one.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function listingRef(r) {
  return UUID_RE.test(String(r.id)) ? { listingId: String(r.id), link: `#/plants/${r.id}` } : {};
}

export class ToolError extends Error {
  constructor(message, { status = 500, kind = 'tool_failed' } = {}) {
    super(message);
    this.name = 'ToolError';
    this.status = status;
    this.kind = kind;
  }
}

/** Validate the one argument all product tools take. */
export function validateProductQuery(args) {
  const raw = args?.product_name;
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new ToolError('product_name must be a non-empty string.', { status: 400, kind: 'invalid_arguments' });
  }
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length > MAX_QUERY_CHARS) {
    throw new ToolError(`product_name must be at most ${MAX_QUERY_CHARS} characters.`, { status: 400, kind: 'invalid_arguments' });
  }
  return name;
}

// Escape LIKE wildcards so user text is matched literally.
const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Find active listings for a product name or slug: exact name/slug or
 * name-contains first; a fuzzy (pg_trgm) match only if those find nothing.
 */
export async function findListings(productName, pool = defaultPool) {
  const name = validateProductQuery({ product_name: productName });
  const select = `select p.id, p.name, p.slug, p.description, p.price, p.compare_at_price,
              p.availability, p.quantity, p.light_requirement, p.watering_requirement,
              p.difficulty, p.size, p.indoor_outdoor, p.rating, p.reviews_count,
              v.business_name as vendor_name, v.slug as vendor_slug,
              v.area as vendor_area, v.city as vendor_city,
              c.name as category_name
         from plants p
         join vendors v on v.id = p.vendor_id
         left join categories c on c.id = p.category_id
        where p.archived_at is null
          and v.verification_status = 'approved'`;
  try {
    // 1) exact name/slug or name contains the text.
    const direct = await pool.query(
      `${select}
          and ( lower(p.name) = lower($1) or p.slug = $2 or p.name ilike $3 escape '\' )
        order by (lower(p.name) = lower($1) or p.slug = $2) desc, p.price asc, p.id
        limit ${MAX_LISTINGS}`,
      [name, slugify(name), `%${likeEscape(name)}%`],
    );
    if (direct.rows.length) return direct.rows;
    // 2) only when nothing matched: typo-tolerant fuzzy match. Kept strict so a
    //    stock/price question never lands on a different plant.
    const fuzzy = await pool.query(
      `${select}
          and similarity(p.name, $1) >= ${FUZZY_MIN_SIMILARITY}
        order by similarity(p.name, $1) desc, p.price asc, p.id
        limit ${MAX_LISTINGS}`,
      [name],
    );
    return fuzzy.rows;
  } catch (err) {
    throw new ToolError(`Product lookup failed (${err.code || 'database error'}).`, { kind: 'database_error' });
  }
}

const vendorOf = (r) => ({ name: r.vendor_name, area: r.vendor_area, city: r.vendor_city });
const num = (v) => (v == null ? null : Number(v));

function notFound(name) {
  return { found: false, query: name, listings: [], note: 'No matching product is currently listed in the NIVA marketplace.' };
}

export async function getProductDetails(args, { pool } = {}) {
  const name = validateProductQuery(args);
  const rows = await findListings(name, pool);
  if (!rows.length) return notFound(name);
  return {
    found: true,
    query: name,
    listings: rows.map((r) => ({
      name: r.name,
      slug: r.slug,
      category: r.category_name,
      description: r.description,
      light: r.light_requirement,
      watering: r.watering_requirement,
      difficulty: r.difficulty,
      size: r.size,
      indoorOutdoor: r.indoor_outdoor,
      rating: num(r.rating),
      reviewsCount: r.reviews_count,
      priceInr: num(r.price),
      availability: toApiAvailability(r.availability),
      ...listingRef(r),
      vendor: vendorOf(r),
    })),
  };
}

export async function checkProductStock(args, { pool } = {}) {
  const name = validateProductQuery(args);
  const rows = await findListings(name, pool);
  if (!rows.length) return notFound(name);
  return {
    found: true,
    query: name,
    listings: rows.map((r) => ({
      name: r.name,
      availability: toApiAvailability(r.availability),
      unitsInStock: r.quantity,
      ...listingRef(r),
      vendor: vendorOf(r),
    })),
  };
}

export async function getProductPrice(args, { pool } = {}) {
  const name = validateProductQuery(args);
  const rows = await findListings(name, pool);
  if (!rows.length) return notFound(name);
  return {
    found: true,
    query: name,
    currency: 'INR',
    listings: rows.map((r) => ({
      name: r.name,
      priceInr: num(r.price),
      compareAtPriceInr: num(r.compare_at_price),
      availability: toApiAvailability(r.availability),
      ...listingRef(r),
      vendor: vendorOf(r),
    })),
  };
}
