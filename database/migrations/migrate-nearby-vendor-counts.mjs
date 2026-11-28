import pg from 'pg';

// Batch H1.1 — nearby vendor discovery counts active listings only.
//
// `nearby_vendors()` returns the storefront cards' "plants listed" number.
// Until now it counted every row for the vendor, so archiving a listing (H1
// hides it from the catalogue, PDP, storefront, cart and checkout) still left
// it inflating the card's count. This replaces the function with the same
// signature and the same return columns, adding `archived_at is null` to the
// per-vendor count only — distance, ordering and filtering are untouched.
//
// 0011_admin_safety added the archive columns and already ran against test
// databases, so this ships as its own forward migration instead of an edit.
//
// Deployment order: apply BEFORE deploying an API that relies on the filtered
// count. The function is replaced in place, so old code keeps working.
//
// Run:  node database/migrations/migrate-nearby-vendor-counts.mjs
// Needs DATABASE_URL (defaults to the embedded dev DB).

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

async function main() {
  // schema.sql picks its body at install time from what the host *offers*;
  // here we look at what is actually INSTALLED, so a host that merely ships
  // the PostGIS files never ends up with a body calling ST_Distance on a
  // database where the extension was never created.
  const { rows } = await pool.query(
    "select exists (select 1 from pg_extension where extname = 'postgis') as has_postgis"
  );
  const hasPostgis = rows[0].has_postgis;

  // Both bodies mirror schema.sql 0001 exactly (same parameters, same output
  // column names and types, same ordering) except for the active-only count.
  const distanceExpr = hasPostgis
    ? `round((ST_Distance(v.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography) / 1000)::numeric, 2)::float`
    : `round((6371 * 2 * asin(sqrt(
          power(sin(radians(v.latitude - p_lat) / 2), 2) +
          cos(radians(p_lat)) * cos(radians(v.latitude)) *
          power(sin(radians(v.longitude - p_lng) / 2), 2)
        )))::numeric, 2)::float`;

  const whereExpr = hasPostgis
    ? `v.verification_status = 'approved'
        and v.location is not null
        and ST_DWithin(v.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography, p_radius_km * 1000)
        and (p_search is null or v.business_name ilike '%' || p_search || '%')
      order by v.location <-> ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography`
    : `v.verification_status = 'approved'
        and v.latitude is not null and v.longitude is not null
        and (6371 * 2 * asin(sqrt(
          power(sin(radians(v.latitude - p_lat) / 2), 2) +
          cos(radians(p_lat)) * cos(radians(v.latitude)) *
          power(sin(radians(v.longitude - p_lng) / 2), 2)
        ))) <= p_radius_km
        and (p_search is null or v.business_name ilike '%' || p_search || '%')
      order by distance_km asc`;

  console.log(`→ replacing nearby_vendors() (${hasPostgis ? 'PostGIS' : 'haversine'} variant) …`);
  await pool.query(`
    create or replace function nearby_vendors(
      p_lat double precision,
      p_lng double precision,
      p_radius_km double precision default 10,
      p_search text default null
    )
    returns table (
      id uuid, business_name text, slug text, rating numeric, reviews_count int,
      distance_km double precision, is_open boolean, cover_image_url text,
      logo_image_url text, area text, city text, delivery_available boolean,
      pickup_available boolean, plants_listed bigint
    )
    language sql stable as $$
      select
        v.id, v.business_name, v.slug, v.rating, v.reviews_count,
        ${distanceExpr} as distance_km,
        is_vendor_open_now(v.id) as is_open,
        v.cover_image_url, v.logo_image_url, v.area, v.city,
        v.delivery_available, v.pickup_available,
        (select count(*) from plants p
          where p.vendor_id = v.id
            and p.archived_at is null) as plants_listed
      from vendors v
      where ${whereExpr};
    $$;
  `);

  // Prove the body the database now holds is the filtered one.
  const { rows: check } = await pool.query(
    `select pg_get_functiondef(p.oid) as def
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'nearby_vendors'`
  );
  if (!check[0] || !/archived_at is null/.test(check[0].def)) {
    throw new Error('nearby_vendors() was not replaced with the active-only count');
  }

  console.log('✓ nearby_vendors() now counts active listings only');
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => pool.end());
