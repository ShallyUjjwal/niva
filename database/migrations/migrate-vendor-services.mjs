// =====================================================================
// Vendor Services migration — idempotent.
//
// Extends the marketplace with vendor-offered services:
//   vendor_services          — a vendor's enabled service catalog
//   vendor_service_bookings  — customer bookings (extends booking_status)
//   service_reviews          — per-booking service reviews (product reviews
//                              stay in `reviews`)
//   service_areas            — vendor service area / travel config
//
// Also extends the shared `booking_status` enum with the richer lifecycle
// states (accepted, scheduled, on_the_way, rescheduled) and adds
// vendors.offering_type ('products' | 'services' | 'both') plus a cached
// service_tags text[] so storefront badges come straight from the row.
//
// Run:  node database/migrations/migrate-vendor-services.mjs
// Needs DATABASE_URL (defaults to the embedded dev DB).
// =====================================================================
import 'dotenv/config';

const DATABASE_URL = (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })());
const { Client } = await import('pg');

const client = new Client({ connectionString: DATABASE_URL });
await client.connect();

// Minimal statement runner: executes each statement once, records it, and
// tolerates "already exists" shapes so re-runs stay safe.
async function run(label, sql, { tolerate = [] } = {}) {
  try {
    await client.query(sql);
    console.log(`  ✓ ${label}`);
  } catch (err) {
    const msg = String(err.message);
    if (tolerate.some((t) => msg.includes(t))) {
      console.log(`  • ${label} (already applied)`);
    } else {
      throw err;
    }
  }
}

console.log('→ Vendor services migration');

// 1. Extend the shared booking_status enum. IF NOT EXISTS keeps it idempotent.
await run(
  'booking_status += accepted/scheduled/on_the_way/rescheduled',
  `alter type booking_status add value if not exists 'accepted' after 'requested'`,
  { tolerate: ['already exists'] },
);
await run(
  'booking_status += scheduled',
  `alter type booking_status add value if not exists 'scheduled' after 'accepted'`,
  { tolerate: ['already exists'] },
);
await run(
  'booking_status += on_the_way',
  `alter type booking_status add value if not exists 'on_the_way' after 'in_progress'`,
  { tolerate: ['already exists'] },
);
await run(
  'booking_status += rescheduled',
  `alter type booking_status add value if not exists 'rescheduled' after 'completed'`,
  { tolerate: ['already exists'] },
);
await run(
  'booking_status += rejected',
  `alter type booking_status add value if not exists 'rejected' after 'cancelled'`,
  { tolerate: ['already exists'] },
);

// 2. Vendor offering type + cached service badge tags.
await run(
  'vendors.offering_type',
  `alter table vendors add column if not exists offering_type text
     not null default 'products'
     check (offering_type in ('products', 'services', 'both'))`,
  { tolerate: ['already exists'] },
);
await run(
  'vendors.service_tags',
  `alter table vendors add column if not exists service_tags text[] not null default '{}'`,
  { tolerate: ['already exists'] },
);

// 3. vendor_services — one row per (vendor, service).
await run(
  'create table vendor_services',
  `create table if not exists vendor_services (
    id uuid primary key default gen_random_uuid(),
    vendor_id uuid not null references vendors(id) on delete cascade,

    service_key text not null,            -- catalog key e.g. plant_care_visit
    name text not null,
    description text,
    emoji text not null default '🧑‍🌾',

    price_type text not null default 'fixed' check (price_type in ('fixed', 'starting')),
    price numeric(10,2) not null check (price >= 0),
    duration_label text not null default '60 min',

    service_type text not null default 'home_visit'
      check (service_type in ('home_visit', 'online', 'store')),

    is_active boolean not null default true,
    max_bookings_per_day int not null default 4 check (max_bookings_per_day > 0),

    image_url text,
    rating numeric(2,1) not null default 0,
    reviews_count int not null default 0,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    unique (vendor_id, service_key)
  )`,
  { tolerate: ['already exists'] },
);

await run(
  'index vendor_services (vendor_id, is_active)',
  `create index if not exists idx_vendor_services_vendor on vendor_services (vendor_id, is_active)`,
);

await run(
  'trigger vendor_services updated_at',
  `create trigger trg_vendor_services_updated_at before update on vendor_services
     for each row execute function set_updated_at()`,
  { tolerate: ['already exists'] },
);

// 4. service_areas — where a vendor travels / serves.
await run(
  'create table service_areas',
  `create table if not exists service_areas (
    id uuid primary key default gen_random_uuid(),
    vendor_id uuid not null references vendors(id) on delete cascade,
    area_label text not null,             -- e.g. 'Sector 50'
    city text,
    travel_fee numeric(10,2) not null default 0 check (travel_fee >= 0),
    unique (vendor_id, area_label)
  )`,
  { tolerate: ['already exists'] },
);

// 5. vendor_service_bookings — the vendor-services booking flow. Extends —
//    does NOT replace — the existing gardener `service_bookings` table used
//    by the old mock flow.
await run(
  'create table vendor_service_bookings',
  `create table if not exists vendor_service_bookings (
    id uuid primary key default gen_random_uuid(),
    vendor_id uuid not null references vendors(id) on delete cascade,
    service_id uuid not null references vendor_services(id) on delete restrict,
    customer_id uuid not null references users(id) on delete cascade,

    scheduled_date date not null,
    scheduled_slot text not null,         -- '10:30 AM' style slot label
    address_id uuid references addresses(id) on delete set null,
    address_text text not null,
    area_label text,

    status booking_status not null default 'requested',
    base_price numeric(10,2) not null,
    extra_charges numeric(10,2) not null default 0,
    travel_fee numeric(10,2) not null default 0,
    total_price numeric(10,2) not null,
    customer_notes text,
    photos text[] not null default '{}',

    source text not null default 'direct' check (source in ('direct', 'niva_care')),

    -- completion report (§8) — filled when vendor completes
    report jsonb,
    completed_at timestamptz,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  { tolerate: ['already exists'] },
);

await run(
  'index vendor_service_bookings (vendor_id, status, scheduled_date)',
  `create index if not exists idx_vsb_vendor on vendor_service_bookings (vendor_id, status, scheduled_date)`,
);
await run(
  'index vendor_service_bookings (customer_id)',
  `create index if not exists idx_vsb_customer on vendor_service_bookings (customer_id, created_at desc)`,
);
await run(
  'index vendor_service_bookings (service_id, scheduled_date)',
  `create index if not exists idx_vsb_service_day on vendor_service_bookings (service_id, scheduled_date)`,
);

await run(
  'trigger vendor_service_bookings updated_at',
  `create trigger trg_vsb_updated_at before update on vendor_service_bookings
     for each row execute function set_updated_at()`,
  { tolerate: ['already exists'] },
);

// 6. service_reviews — per completed booking; product reviews untouched.
await run(
  'create table service_reviews',
  `create table if not exists service_reviews (
    id uuid primary key default gen_random_uuid(),
    booking_id uuid not null unique references vendor_service_bookings(id) on delete cascade,
    vendor_id uuid not null references vendors(id) on delete cascade,
    customer_id uuid not null references users(id) on delete cascade,
    service_id uuid references vendor_services(id) on delete set null,

    overall_rating int not null check (overall_rating between 1 and 5),
    quality_rating int check (quality_rating between 1 and 5),
    professionalism_rating int check (professionalism_rating between 1 and 5),
    punctuality_rating int check (punctuality_rating between 1 and 5),
    comment text,
    photos text[] not null default '{}',

    created_at timestamptz not null default now()
  )`,
  { tolerate: ['already exists'] },
);

await run(
  'index service_reviews (vendor_id)',
  `create index if not exists idx_service_reviews_vendor on service_reviews (vendor_id, created_at desc)`,
);

// 7. Seed helper: give the four seeded demo vendors their example services
//    (§1 example cards). Idempotent via ON CONFLICT DO NOTHING.
console.log('→ Seeding example vendor services');
await run(
  'seed demo vendor services',
  `insert into vendor_services
      (vendor_id, service_key, name, description, emoji, price_type, price, duration_label, service_type)
    select v.id, s.service_key, s.name, s.descr, s.emoji, s.price_type, s.price, s.duration, s.stype
    from vendors v
    join (values
      ('plant_care_visit',    'Plant Care Visit',          'At-home plant health check, watering guidance, pruning and basic care.', '🌿', 'fixed',    399, '60 min',    'home_visit'),
      ('repotting_refresh',   'Repotting & Soil Refresh',  'Repotting, root inspection, fresh potting mix and drainage check.',      '🪴', 'starting', 249, '30–45 min', 'home_visit'),
      ('pruning_grooming',    'Pruning & Plant Grooming',  'Pruning, dead-leaf removal, cleaning and basic plant shaping.',          '✂️', 'starting', 299, '45 min',    'home_visit'),
      ('balcony_setup',       'Balcony Garden Setup',      'Plant selection, pot placement and setup for small balconies.',          '🌱', 'starting', 1499, '60–90 min', 'home_visit'),
      ('plant_consultation',  'Plant Consultation',        'Advice on plant selection, lighting, soil, watering and pest problems.', '🧑‍🌾', 'fixed',   199, '30 min',    'online')
    ) as s(service_key, name, descr, emoji, price_type, price, duration, stype) on true
    where v.slug in ('green-leaf-nursery', 'urban-plants-co', 'garden-house', 'the-potting-shed')
    on conflict (vendor_id, service_key) do nothing`,
);

// 8. Demo service areas for the seeded vendors.
await run(
  'seed demo service areas',
  `insert into service_areas (vendor_id, area_label, city)
    select v.id, a.area, v.city
    from vendors v
    join (values ('Sector 49'), ('Sector 50'), ('Sector 51'), ('Sector 93')) as a(area) on true
    where v.slug in ('green-leaf-nursery', 'urban-plants-co', 'garden-house', 'the-potting-shed')
    on conflict (vendor_id, area_label) do nothing`,
);

// 9. Mark demo vendors as products+services so storefronts adapt (§11).
await run(
  'demo vendors offering_type = both',
  `update vendors set offering_type = 'both'
     where slug in ('green-leaf-nursery', 'urban-plants-co', 'garden-house', 'the-potting-shed')
       and offering_type = 'products'`,
);

console.log('✓ Vendor services migration complete');
await client.end();
