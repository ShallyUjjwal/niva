import pg from 'pg';

// One-shot migration for a live dev database:
//  1. reviews.plant_id column (nullable, cascade)
//  2. plant rating trigger (reviews without a plant only affect the vendor)
//  3. vendor_installers table
// All statements are idempotent so re-running is safe.

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

async function main() {
  console.log('→ adding reviews.plant_id …');
  await pool.query(`
    alter table reviews
      add column if not exists plant_id uuid references plants(id) on delete cascade
  `);
  await pool.query('create index if not exists idx_reviews_plant on reviews (plant_id)');

  // Widen the uniqueness from (customer, vendor) to (customer, vendor, plant)
  // so a customer can review both a store and each of its plants.
  console.log('→ widening reviews uniqueness to include plant_id …');
  await pool.query(`
    do $$
    begin
      if exists (
        select 1 from pg_constraint
        where conname = 'reviews_customer_id_vendor_id_key'
          and conrelid = 'reviews'::regclass
      ) then
        alter table reviews drop constraint reviews_customer_id_vendor_id_key;
      end if;
    end $$
  `);
  await pool.query(`
    create unique index if not exists idx_reviews_store_review
      on reviews (customer_id, vendor_id, coalesce(plant_id, '00000000-0000-0000-0000-000000000000'::uuid))
  `);

  console.log('→ adding plant rating trigger …');
  await pool.query(`
    create or replace function refresh_plant_rating()
    returns trigger language plpgsql as $$
    declare v_plant_id uuid := coalesce(new.plant_id, old.plant_id);
    begin
      if v_plant_id is null then return null; end if;
      update plants p
      set rating = coalesce((select round(avg(rating)::numeric, 1) from reviews where plant_id = v_plant_id), 0),
          reviews_count = (select count(*) from reviews where plant_id = v_plant_id)
      where p.id = v_plant_id;
      return null;
    end;
    $$
  `);
  await pool.query(`
    drop trigger if exists trg_reviews_refresh_plant on reviews
  `);
  await pool.query(`
    create trigger trg_reviews_refresh_plant
      after insert or update or delete on reviews
      for each row execute function refresh_plant_rating()
  `);

  console.log('→ adding vendor_installers table …');
  await pool.query(`
    create table if not exists vendor_installers (
      id uuid primary key default gen_random_uuid(),
      vendor_id uuid not null references vendors(id) on delete cascade,
      name text not null,
      phone text,
      photo_url text,
      specialities text[] not null default '{}',
      experience_years int not null default 0 check (experience_years >= 0),
      languages text[] not null default '{}',
      is_active boolean not null default true,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `);
  await pool.query('create index if not exists idx_vendor_installers_vendor on vendor_installers (vendor_id)');
  await pool.query(`
    drop trigger if exists trg_vendor_installers_updated_at on vendor_installers
  `);
  await pool.query(`
    create trigger trg_vendor_installers_updated_at before update on vendor_installers
      for each row execute function set_updated_at()
  `);

  console.log('✅ migration complete');
  await pool.end();
}

main().catch((err) => {
  console.error('❌ migration failed:', err.message);
  process.exit(1);
});
