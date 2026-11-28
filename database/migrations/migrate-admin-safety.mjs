import pg from 'pg';

// Batch H1 — admin safety + persistent audit trail (idempotent, safe to re-run).
//
//   1. plants.archived_at / archived_by / archive_reason
//      Removal is archival, not DELETE: reviews, cart rows, wishlists and
//      plant_images cascade on a hard delete (and order-detail images are read
//      through plant_images), so deleting destroyed history. NULL archived_at
//      means "active", so no backfill is needed. availability and quantity stay
//      untouched — they mean stock, not visibility — and a restore therefore
//      returns the listing with its original price and stock.
//
//   2. admin_audit — append-only trail for every mutating admin action.
//      No read API exists; rows are written by backend/src/services/adminAudit.js
//      in the same transaction as the mutation it describes.
//
//   3. vendors_for_plant_name() — same signature and return contract, with the
//      archived-listing predicate added so "other nurseries" never advertises a
//      delisted row.
//
// Deployment order: apply this migration BEFORE deploying code that references
// the new column/table (everything here is additive, so old code keeps working
// while the migration runs).
//
// Run:  node database/migrations/migrate-admin-safety.mjs
// Needs DATABASE_URL (defaults to the embedded dev DB).

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

async function main() {
  // ---------------------------------------------------------------- plants
  console.log('→ adding plant archive columns …');
  await pool.query(`
    alter table plants add column if not exists archived_at    timestamptz;
    alter table plants add column if not exists archived_by    uuid;
    alter table plants add column if not exists archive_reason text;
  `);

  // FK is added separately (and conditionally): `add column if not exists`
  // cannot carry a constraint idempotently on its own.
  await pool.query(`
    do $$ begin
      if not exists (
        select 1 from pg_constraint where conname = 'plants_archived_by_fkey'
      ) then
        alter table plants
          add constraint plants_archived_by_fkey
          foreign key (archived_by) references users(id) on delete set null;
      end if;
    end $$;
  `);

  // Partial indexes: the customer catalog only ever asks for active listings,
  // so the index stays small and the hot queries keep their plan.
  await pool.query(`
    create index if not exists idx_plants_active_created
      on plants (created_at desc) where archived_at is null;
    create index if not exists idx_plants_active_vendor
      on plants (vendor_id, created_at desc) where archived_at is null;
  `);

  // ----------------------------------------------------------- admin_audit
  console.log('→ creating admin_audit …');
  await pool.query(`
    create table if not exists admin_audit (
      id              uuid primary key default gen_random_uuid(),
      occurred_at     timestamptz not null default now(),
      admin_user_id   uuid references users(id) on delete set null,
      actor_role      text not null default 'admin'
                        check (actor_role in ('admin', 'vendor', 'system')),
      action          text not null,
      entity_type     text not null,
      entity_id       text,
      outcome         text not null check (outcome in ('success', 'failure')),
      http_status     smallint,
      request_id      text,
      before_state    jsonb,
      after_state     jsonb,
      detail          jsonb,
      error_code      text
    )
  `);

  await pool.query(`
    create index if not exists idx_admin_audit_time    on admin_audit (occurred_at desc);
    create index if not exists idx_admin_audit_entity  on admin_audit (entity_type, entity_id, occurred_at desc);
    create index if not exists idx_admin_audit_admin   on admin_audit (admin_user_id, occurred_at desc);
    create index if not exists idx_admin_audit_action  on admin_audit (action, occurred_at desc);
    create index if not exists idx_admin_audit_request on admin_audit (request_id);
  `);

  // Append-only guards. A row-level trigger covers UPDATE/DELETE; TRUNCATE
  // bypasses row triggers entirely, so it needs its own statement-level one.
  // 23001 = restrict_violation (explicit, so tests can assert the exact code).
  await pool.query(`
    create or replace function admin_audit_immutable() returns trigger
    language plpgsql as $$
    begin
      raise exception 'admin_audit is append-only (attempted %)', tg_op
        using errcode = '23001';
    end $$;

    create or replace function admin_audit_no_truncate() returns trigger
    language plpgsql as $$
    begin
      raise exception 'admin_audit is append-only (attempted TRUNCATE)'
        using errcode = '23001';
    end $$;
  `);

  await pool.query(`
    drop trigger if exists trg_admin_audit_immutable on admin_audit;
    create trigger trg_admin_audit_immutable
      before update or delete on admin_audit
      for each row execute function admin_audit_immutable();

    drop trigger if exists trg_admin_audit_no_truncate on admin_audit;
    create trigger trg_admin_audit_no_truncate
      before truncate on admin_audit
      for each statement execute function admin_audit_no_truncate();
  `);

  // ------------------------------------------- archived-aware name lookup
  // Same signature and return columns as schema.sql 0001 — only the predicate
  // changes, so every existing caller keeps working unchanged.
  console.log('→ replacing vendors_for_plant_name() with an archived-aware body …');
  await pool.query(`
    create or replace function vendors_for_plant_name(
      p_plant_name text, p_lat double precision default null, p_lng double precision default null
    )
    returns table (
      vendor_id uuid, business_name text, slug text, plant_id uuid,
      price numeric, availability availability_status, distance_km double precision
    )
    language sql stable as $$
      select
        v.id, v.business_name, v.slug, p.id, p.price, p.availability,
        case when p_lat is not null and p_lng is not null
               and v.latitude is not null and v.longitude is not null
          then round((6371 * 2 * asin(sqrt(
            power(sin(radians(v.latitude - p_lat) / 2), 2) +
            cos(radians(p_lat)) * cos(radians(v.latitude)) *
            power(sin(radians(v.longitude - p_lng) / 2), 2)
          )))::numeric, 2)::float
          else null
        end as distance_km
      from plants p join vendors v on v.id = p.vendor_id
      where p.name ilike p_plant_name
        and p.archived_at is null
        and v.verification_status = 'approved'
      order by p.price asc;
    $$;
  `);

  console.log('✓ admin safety + audit migration complete');
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => pool.end());
