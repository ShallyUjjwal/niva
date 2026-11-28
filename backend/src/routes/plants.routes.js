import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';
import { UUID_RE, listingCandidates } from '../catalog/listingIdentity.js';
import { resolveLocation } from '../location/coverage.js';

const router = Router();

// Human availability strings ↔ DB enums. Defined once in
// catalog/availability.js and re-exported here for existing importers.
import {
  AVAILABILITY_TO_DB, AVAILABILITY_FROM_DB, availabilityForQty, toApiAvailability,
} from '../catalog/availability.js';
export {
  AVAILABILITY_TO_DB, AVAILABILITY_FROM_DB, availabilityForQty, toApiAvailability,
};

// -------------------------------------------------------------------------
// GET /api/plants — public browse/search with filters
//   ?search=&category=slug&vendor=slug&minPrice=&maxPrice=&availability=
//   &light=&water=&difficulty=&indoorOutdoor=&sort=&page=&pageSize=
// -------------------------------------------------------------------------
router.get('/', ah(async (req, res) => {
  const q = req.query;
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const pageSize = Math.min(60, Math.max(1, parseInt(q.pageSize, 10) || 24));

  // Archived listings are not part of the marketplace: they are kept for
  // history (and for the admin/vendor management views) but never browsable.
  const where = ["v.verification_status = 'approved'", 'p.archived_at is null'];
  const params = [];
  const bind = (val) => { params.push(val); return `$${params.length}`; };

  // Location-aware product browsing. Product delivery coverage is the
  // vendor's city + delivery/pickup flag (the schema stores no delivery
  // polygons), so that is exactly what is applied — never a claimed pincode
  // area the data does not support. A location without a city (labels only)
  // leaves the catalog unfiltered rather than hiding every product.
  const location = await resolveLocation(req.query);
  if (location.error) return res.status(400).json({ error: location.error });
  if (location.provided && location.city) {
    where.push(`lower(v.city) = lower(${bind(location.city)})`);
    where.push('(v.delivery_available or v.pickup_available)');
  }

  if (q.search) {
    params.push(`%${String(q.search)}%`);
    const like = `$${params.length}`;
    where.push(`(p.name ilike ${like} or coalesce(p.description,'') ilike ${like} or v.business_name ilike ${like})`);
  }
  // "all" (and friends) are UI pseudo-categories meaning "no filter" —
  // passing them through would compare c.slug='all' and return zero rows.
  const categoryParam = String(q.category || '').trim();
  if (categoryParam && categoryParam !== 'all' && categoryParam !== 'any' && categoryParam !== '*') {
    where.push(`c.slug = ${bind(categoryParam)}`);
  }
  // Comma-separated categories to leave out. The unified Shop uses this so its
  // Plants tab ("All Categories") does not pick up the Seed/Pot catalog rows
  // that share this table — including their share of the paginated results.
  const excluded = String(q.excludeCategories || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (excluded.length) {
    where.push(`(c.slug is null or not (c.slug = any(${bind(excluded)}::text[])))`);
  }
  if (q.vendor) where.push(`v.slug = ${bind(q.vendor)}`);
  for (const [key, op] of [['minPrice', '>='], ['maxPrice', '<=']]) {
    if (q[key] === undefined || q[key] === '') continue;
    const price = Number(q[key]);
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: `${key} must be a non-negative number.` });
    }
    where.push(`p.price ${op} ${bind(price)}`);
  }
  if (q.light) where.push(`p.light_requirement ilike ${bind(`%${q.light}%`)}`);
  if (q.water) where.push(`p.watering_requirement ilike ${bind(`%${q.water}%`)}`);
  if (q.difficulty) where.push(`p.difficulty ilike ${bind(`%${q.difficulty}%`)}`);
  if (q.indoorOutdoor) where.push(`p.indoor_outdoor ilike ${bind(`%${q.indoorOutdoor}%`)}`);
  if (q.availability) {
    const keys = String(q.availability).split(',').map(s => AVAILABILITY_TO_DB[s.trim()]).filter(Boolean);
    if (keys.length) where.push(`p.availability = any(${bind(keys)})`);
  }

  const sorts = {
    'price-asc': 'p.price asc',
    'price-desc': 'p.price desc',
    'rating': 'p.rating desc, p.reviews_count desc',
    'name': 'p.name asc',
    'newest': 'p.created_at desc',
    'popular': 'p.rating desc, p.reviews_count desc',
  };
  const orderBy = sorts[q.sort] || sorts.popular;

  const whereSql = where.join(' and ');
  const { rows: countRows } = await pool.query(
    `select count(*)::int as n
     from plants p
     join vendors v on v.id = p.vendor_id
     left join categories c on c.id = p.category_id
     where ${whereSql}`,
    params
  );

  params.push(pageSize, (page - 1) * pageSize);
  const lim = `$${params.length - 1}`;
  const off = `$${params.length}`;

  const { rows } = await pool.query(
    `select p.*, v.business_name, v.slug as vendor_slug, v.area as vendor_area, v.city as vendor_city,
            c.name as category_name, c.slug as category_slug,
            coalesce(json_agg(json_build_object('url', pi.url, 'sortOrder', pi.sort_order, 'isPrimary', pi.is_primary)
                      order by pi.sort_order) filter (where pi.id is not null), '[]') as images
     from plants p
     join vendors v on v.id = p.vendor_id
     left join categories c on c.id = p.category_id
     left join plant_images pi on pi.plant_id = p.id
     where ${whereSql}
     group by p.id, v.business_name, v.slug, v.area, v.city, c.name, c.slug
     order by ${orderBy}
     limit ${lim} offset ${off}`,
    params
  );

  res.json({
    plants: rows.map(r => ({
      id: r.id,
      vendorId: r.vendor_id,
      vendorSlug: r.vendor_slug,
      vendorName: r.business_name,
      vendorArea: r.vendor_area,
      vendorCity: r.vendor_city,
      categorySlug: r.category_slug,
      categoryName: r.category_name,
      name: r.name,
      slug: r.slug,
      description: r.description,
      price: Number(r.price),
      compareAtPrice: r.compare_at_price == null ? null : Number(r.compare_at_price),
      availability: AVAILABILITY_FROM_DB[r.availability],
      quantity: r.quantity,
      light: r.light_requirement,
      water: r.watering_requirement,
      difficulty: r.difficulty,
      size: r.size,
      indoorOutdoor: r.indoor_outdoor,
      rating: Number(r.rating),
      reviewsCount: r.reviews_count,
      attributes: r.attributes || {},
      images: r.images || [],
      image: r.images?.find(i => i.isPrimary)?.url || r.images?.[0]?.url || null,
    })),
    total: countRows[0].n,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(countRows[0].n / pageSize)),
  });
}));

// -------------------------------------------------------------------------
// GET /api/plants/:id — public plant detail
// -------------------------------------------------------------------------
router.get('/:id', ah(async (req, res, next) => {
  // `/mine` is a separate authenticated route declared below. Without this
  // hand-off Express matched it here as id="mine" and the route was dead.
  if (req.params.id === 'mine') return next();
  // Identifier may be a UUID (canonical) or a slug (seeded catalog ids and
  // shareable links, e.g. #/plants/monstera-deliciosa). Looking a slug up
  // against the uuid column would raise 22P02 and surface a 400 to users.
  const isUuid = UUID_RE.test(req.params.id);
  // A slug is a browse/deep-link alias, not an identity: several nurseries may
  // list the same product under it. Look up every match, then decide — never
  // "order by id limit 1", which used to hand the customer an arbitrary
  // vendor's price and stock.
  const { rows } = await pool.query(
    `select p.*, v.business_name, v.slug as vendor_slug, v.area as vendor_area, v.city as vendor_city,
            v.phone as vendor_phone, v.whatsapp as vendor_whatsapp, v.delivery_available, v.pickup_available,
            v.rating as vendor_rating, v.verification_status,
            c.name as category_name, c.slug as category_slug
     from plants p
     join vendors v on v.id = p.vendor_id
     left join categories c on c.id = p.category_id
     where ${isUuid ? 'p.id = $1' : 'p.slug = $1'}
     order by p.price asc, p.id`,
    [req.params.id]
  );
  // Only active listings are candidates. An archived listing stays out of the
  // catalog even if it is the only match, and an ambiguous slug resolves to
  // the active listings (an archived sibling is not a choice a customer has).
  const activeRows = rows.filter(row => !row.archived_at);
  if (activeRows.length > 1) {
    // Ambiguous deep link: answer with the listings so the UI can let the
    // customer choose, instead of quietly picking one nursery.
    return res.status(409).json({
      error: `"${req.params.id}" is listed by more than one nursery. Choose the exact listing.`,
      code: 'AMBIGUOUS_PLANT_SLUG',
      identifier: String(req.params.id),
      candidates: listingCandidates(activeRows),
    });
  }
  const r = activeRows[0];
  if (!r) {
    // The identifier resolved, but only to archived listing(s): say so
    // explicitly (410 Gone) instead of a misleading 404 "not found".
    if (rows.length) {
      return res.status(410).json({
        code: 'LISTING_ARCHIVED',
        error: 'This listing is no longer available.',
      });
    }
    return res.status(404).json({ error: 'Plant not found.' });
  }

  const { rows: imgRows } = await pool.query(
    'select url, alt_text, sort_order, is_primary from plant_images where plant_id = $1 order by sort_order',
    [r.id]
  );

  // Other listings of the same plant name from other vendors
  const { rows: altVendors } = await pool.query('select * from vendors_for_plant_name($1, null, null)', [r.name]);

  res.json({
    id: r.id,
    vendorId: r.vendor_id,
    vendorSlug: r.vendor_slug,
    vendorName: r.business_name,
    vendorArea: r.vendor_area,
    vendorCity: r.vendor_city,
    vendorPhone: r.vendor_phone,
    vendorWhatsapp: r.vendor_whatsapp,
    vendorDeliveryAvailable: r.delivery_available,
    vendorPickupAvailable: r.pickup_available,
    vendorRating: Number(r.vendor_rating),
    categorySlug: r.category_slug,
    categoryName: r.category_name,
    name: r.name,
    slug: r.slug,
    description: r.description,
    price: Number(r.price),
    compareAtPrice: r.compare_at_price == null ? null : Number(r.compare_at_price),
    availability: AVAILABILITY_FROM_DB[r.availability],
    quantity: r.quantity,
    light: r.light_requirement,
    water: r.watering_requirement,
    difficulty: r.difficulty,
    size: r.size,
    indoorOutdoor: r.indoor_outdoor,
    rating: Number(r.rating),
    reviewsCount: r.reviews_count,
    attributes: r.attributes || {},
    images: imgRows.map(i => ({ url: i.url, alt: i.alt_text, sortOrder: i.sort_order, isPrimary: i.is_primary })),
    image: imgRows.find(i => i.is_primary)?.url || imgRows[0]?.url || null,
    otherVendors: altVendors,
  });
}));

// -------------------------------------------------------------------------
// GET /api/plants/mine — the logged-in vendor's own listings (any status)
// -------------------------------------------------------------------------
router.get('/mine', requireAuth, ah(async (req, res) => {
  const { rows: vendorRows } = await pool.query('select id from vendors where user_id = $1', [req.user.sub]);
  const vendor = vendorRows[0];
  if (!vendor) return res.json([]);

  const { rows } = await pool.query(
    `select p.*, coalesce(json_agg(json_build_object('url', pi.url, 'sortOrder', pi.sort_order, 'isPrimary', pi.is_primary)
              order by pi.sort_order) filter (where pi.id is not null), '[]') as images
     from plants p
     left join plant_images pi on pi.plant_id = p.id
     where p.vendor_id = $1
     group by p.id
     order by p.created_at desc`,
    [vendor.id]
  );

  res.json(rows.map(r => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    price: Number(r.price),
    compareAtPrice: r.compare_at_price == null ? null : Number(r.compare_at_price),
    availability: AVAILABILITY_FROM_DB[r.availability],
    quantity: r.quantity,
    light: r.light_requirement,
    water: r.watering_requirement,
    difficulty: r.difficulty,
    size: r.size,
    categorySlug: null,
    categoryId: r.category_id,
    rating: Number(r.rating),
    reviewsCount: r.reviews_count,
    images: r.images || [],
    image: r.images?.find(i => i.isPrimary)?.url || r.images?.[0]?.url || null,
    // Management view: the vendor sees its own archived listings and can tell
    // them apart from live ones.
    archivedAt: r.archived_at || null,
  })));
}));

export default router;
