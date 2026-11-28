-- =====================================================================
--  NIVA — Database Schema (self-hosted PostgreSQL, no Supabase)
-- =====================================================================
--  Works on any Postgres 14+ with the postgis and pgcrypto extensions
--  available — a local install, Railway, Render, Neon, or a managed
--  RDS instance. Nothing here is Supabase-specific.
--
--  What's different from the Supabase version:
--    - No `auth.users` / `profiles` split. There's just one `users`
--      table, with its own password_hash column. The Express API
--      handles signup/login/JWTs itself (bcrypt + jsonwebtoken).
--    - No Row Level Security. A hand-rolled backend connects to
--      Postgres as a single trusted service account, not as
--      per-request authenticated Postgres roles — so authorization
--      (e.g. "can this user edit this plant?") is enforced in the
--      Express route handlers instead of the database. See
--      backend/src/routes/*.js for those checks.
--    - Everything else — vendors, plants, categories, reviews,
--      enquiries, the nearby-search PostGIS function — is identical
--      in spirit to the Supabase version.
-- =====================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- PostGIS is used when available (hosted Postgres) for exact geo math.
-- Vanilla Postgres (e.g. the zero-setup embedded dev database) falls back
-- to haversine distance in SQL — see the conditional blocks below.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'postgis') then
    create extension if not exists "postgis";
  end if;
end $$;

create type user_role as enum ('customer', 'vendor', 'admin');
create type verification_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type availability_status as enum ('in_stock', 'low_stock', 'out_of_stock');
create type enquiry_status as enum ('new', 'seen', 'responded', 'closed');
create type contact_method as enum ('app_message', 'call', 'whatsapp');
create type order_status as enum ('pending', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled', 'declined');
create type delivery_type as enum ('pickup', 'delivery');
-- 'test' = simulated payment (no gateway configured): never counted as revenue.
create type payment_status as enum ('pending', 'paid', 'failed', 'refunded', 'test');
create type booking_status as enum ('requested', 'confirmed', 'in_progress', 'completed', 'cancelled');

create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- USERS — replaces Supabase's auth.users + profiles with one table
-- ---------------------------------------------------------------------
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  role user_role not null default 'customer',
  full_name text,
  phone text unique,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_users_updated_at before update on users
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- LOCATION
-- ---------------------------------------------------------------------
create table cities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  state text,
  created_at timestamptz not null default now()
);

create table societies (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities(id) on delete cascade,
  name text not null,
  slug text not null,
  latitude double precision not null,
  longitude double precision not null,
  created_at timestamptz not null default now(),
  unique (city_id, slug)
);

-- ---------------------------------------------------------------------
-- CATEGORIES
-- ---------------------------------------------------------------------
create table categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  icon text,
  sort_order int not null default 0
);

insert into categories (name, slug, sort_order) values
  ('Indoor Plants', 'indoor-plants', 1),
  ('Outdoor Plants', 'outdoor-plants', 2),
  ('Flowering Plants', 'flowering-plants', 3),
  ('Succulents', 'succulents', 4),
  ('Herbs', 'herbs', 5),
  ('Trees', 'trees', 6),
  ('Climbers', 'climbers', 7),
  ('Air Purifying Plants', 'air-purifying-plants', 8)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- VENDORS
-- ---------------------------------------------------------------------
create table vendors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references users(id) on delete cascade,

  business_name text not null,
  slug text not null unique,
  owner_name text,
  tagline text,
  description text,

  phone text not null,
  whatsapp text,

  address text,
  area text,
  city text,
  state text,
  pincode text,

  latitude double precision,
  longitude double precision,

  opening_hours jsonb not null default '{
    "mon": {"open": "09:00", "close": "19:00", "closed": false},
    "tue": {"open": "09:00", "close": "19:00", "closed": false},
    "wed": {"open": "09:00", "close": "19:00", "closed": false},
    "thu": {"open": "09:00", "close": "19:00", "closed": false},
    "fri": {"open": "09:00", "close": "19:00", "closed": false},
    "sat": {"open": "09:00", "close": "19:00", "closed": false},
    "sun": {"open": "09:00", "close": "19:00", "closed": false}
  }'::jsonb,

  verification_status verification_status not null default 'pending',
  verified_at timestamptz,

  rating numeric(2,1) not null default 0,
  reviews_count int not null default 0,

  delivery_available boolean not null default false,
  pickup_available boolean not null default true,

  cover_image_url text,
  logo_image_url text,
  tags text[] not null default '{}',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- PostGIS geo columns/indexes — only when the extension is available.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'postgis') then
    alter table societies add column if not exists location geography(Point, 4326)
      generated always as (ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography) stored;
    create index if not exists idx_societies_location on societies using gist (location);

    alter table vendors add column if not exists location geography(Point, 4326)
      generated always as (
        case when latitude is not null and longitude is not null
          then ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
          else null
        end
      ) stored;
    create index if not exists idx_vendors_location on vendors using gist (location);
  end if;
end $$;

create index idx_vendors_verification on vendors (verification_status);
create index idx_vendors_name_trgm on vendors using gin (business_name gin_trgm_ops);

create trigger trg_vendors_updated_at before update on vendors
  for each row execute function set_updated_at();

create or replace function is_vendor_open_now(p_vendor_id uuid)
returns boolean language plpgsql stable as $$
declare
  v_hours jsonb; v_day text; v_now time; v_open time; v_close time; v_closed boolean;
begin
  select opening_hours into v_hours from vendors where id = p_vendor_id;
  if v_hours is null then return null; end if;
  v_day := lower(to_char(now() at time zone 'Asia/Kolkata', 'dy'));
  v_now := (now() at time zone 'Asia/Kolkata')::time;
  v_closed := coalesce((v_hours -> v_day ->> 'closed')::boolean, false);
  if v_closed then return false; end if;
  v_open := (v_hours -> v_day ->> 'open')::time;
  v_close := (v_hours -> v_day ->> 'close')::time;
  return v_now between v_open and v_close;
end;
$$;

-- ---------------------------------------------------------------------
-- PLANTS
-- ---------------------------------------------------------------------
create table plants (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors(id) on delete cascade,
  category_id uuid references categories(id) on delete set null,

  name text not null,
  slug text not null,
  description text,

  price numeric(10,2) not null check (price >= 0),
  compare_at_price numeric(10,2) check (compare_at_price is null or compare_at_price >= price),

  availability availability_status not null default 'in_stock',
  quantity int not null default 0 check (quantity >= 0),

  light_requirement text,
  watering_requirement text,
  difficulty text,
  size text,
  indoor_outdoor text,

  rating numeric(2,1) not null default 0,
  reviews_count int not null default 0,

  attributes jsonb not null default '{}'::jsonb,

  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) stored,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (vendor_id, slug)
);

create index idx_plants_vendor on plants (vendor_id);
create index idx_plants_category on plants (category_id);
create index idx_plants_availability on plants (availability);
create index idx_plants_search on plants using gin (search_vector);
create index idx_plants_name_trgm on plants using gin (name gin_trgm_ops);
create index idx_plants_attributes on plants using gin (attributes);

create trigger trg_plants_updated_at before update on plants
  for each row execute function set_updated_at();

create table plant_images (
  id uuid primary key default gen_random_uuid(),
  plant_id uuid not null references plants(id) on delete cascade,
  url text not null,
  alt_text text,
  sort_order int not null default 0,
  is_primary boolean not null default false
);

create index idx_plant_images_plant on plant_images (plant_id);

-- ---------------------------------------------------------------------
-- REVIEWS
-- ---------------------------------------------------------------------
create table reviews (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id) on delete cascade,
  vendor_id uuid not null references vendors(id) on delete cascade,
  plant_id uuid references plants(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  vendor_reply text,
  vendor_replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_reviews_vendor on reviews (vendor_id);
create index idx_reviews_plant on reviews (plant_id);
-- one store-level review (plant_id null) per customer per vendor …
create unique index idx_reviews_store_level
  on reviews (customer_id, vendor_id) where plant_id is null;
-- … and one review per customer per vendor per plant
create unique index idx_reviews_plant_level
  on reviews (customer_id, vendor_id, plant_id) where plant_id is not null;

create trigger trg_reviews_updated_at before update on reviews
  for each row execute function set_updated_at();

create or replace function refresh_vendor_rating()
returns trigger language plpgsql as $$
declare v_vendor_id uuid := coalesce(new.vendor_id, old.vendor_id);
begin
  update vendors v
  set rating = coalesce((select round(avg(rating)::numeric, 1) from reviews where vendor_id = v_vendor_id), 0),
      reviews_count = (select count(*) from reviews where vendor_id = v_vendor_id)
  where v.id = v_vendor_id;
  return null;
end;
$$;

create trigger trg_reviews_refresh_vendor
  after insert or update or delete on reviews
  for each row execute function refresh_vendor_rating();

-- Plant-level rating mirrors the average of reviews tied to that plant
-- (reviews without a plant only affect the vendor aggregate).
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
$$;

create trigger trg_reviews_refresh_plant
  after insert or update or delete on reviews
  for each row execute function refresh_plant_rating();

-- ---------------------------------------------------------------------
-- ENQUIRIES
-- ---------------------------------------------------------------------
create table enquiries (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id) on delete cascade,
  vendor_id uuid not null references vendors(id) on delete cascade,
  plant_id uuid references plants(id) on delete set null,
  message text not null,
  contact_method contact_method not null default 'app_message',
  status enquiry_status not null default 'new',
  vendor_response text,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_enquiries_vendor on enquiries (vendor_id, status);
create index idx_enquiries_customer on enquiries (customer_id);

create trigger trg_enquiries_updated_at before update on enquiries
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- COMMUNITY POSTS — user-generated feed (photos, tips, questions,
-- inspiration). Moderation: 'visible' | 'hidden'. Comments are a simple
-- JSONB array (v1); likes counted per user via the liked_by array.
-- ---------------------------------------------------------------------
create table community_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null default 'story' check (kind in ('story','inspiration','tip','question')),
  caption text not null,
  image_url text,
  plant_tags text[] not null default '{}',
  comments jsonb not null default '[]'::jsonb,
  liked_by uuid[] not null default '{}',
  moderation_status text not null default 'visible' check (moderation_status in ('visible','hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_community_posts_user on community_posts (user_id);
create index idx_community_posts_kind on community_posts (kind, created_at desc);
create index idx_community_posts_moderation on community_posts (moderation_status, created_at desc);

create trigger trg_community_posts_updated_at before update on community_posts
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- ADDRESSES — saved customer addresses used at checkout
-- ---------------------------------------------------------------------
create table addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id) on delete cascade,
  label text,
  recipient_name text,
  phone text,
  flat_tower text,
  society text,
  city text,
  pincode text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_addresses_customer on addresses (customer_id);

create trigger trg_addresses_updated_at before update on addresses
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- CART — one active cart per customer; items point at real plant rows.
-- (plants.vendor_id makes the per-vendor order split possible.)
-- ---------------------------------------------------------------------
create table carts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null unique references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_carts_updated_at before update on carts
  for each row execute function set_updated_at();

create table cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references carts(id) on delete cascade,
  plant_id uuid not null references plants(id) on delete cascade,
  quantity int not null default 1 check (quantity > 0),
  added_at timestamptz not null default now(),
  unique (cart_id, plant_id)
);

create index idx_cart_items_cart on cart_items (cart_id);

-- ---------------------------------------------------------------------
-- WISHLISTS
-- ---------------------------------------------------------------------
create table wishlists (
  customer_id uuid not null references users(id) on delete cascade,
  plant_id uuid not null references plants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, plant_id)
);

-- ---------------------------------------------------------------------
-- ORDERS (Phase 2 — scaffolded, not required to launch)
-- ---------------------------------------------------------------------
create table orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id) on delete restrict,
  vendor_id uuid not null references vendors(id) on delete restrict,
  status order_status not null default 'pending',
  delivery_type delivery_type not null default 'pickup',
  delivery_address text,
  delivery_society_id uuid references societies(id),
  subtotal numeric(10,2) not null default 0,
  -- Cart-level charges, allocated per vendor order at checkout time.
  -- total_amount = subtotal - discount_amount + delivery_fee + installation_fee.
  delivery_fee numeric(10,2) not null default 0,
  discount_amount numeric(10,2) not null default 0,
  installation_fee numeric(10,2) not null default 0,
  total_amount numeric(10,2) not null default 0,
  payment_status payment_status not null default 'pending',
  payment_method text,
  payment_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Snapshot of the customer-chosen delivery window.
  delivery_slot text,
  -- Checkout idempotency key (unique per customer + reference + vendor).
  client_reference text
);

create index idx_orders_customer on orders (customer_id);
create index idx_orders_vendor on orders (vendor_id, status);
-- Checkout idempotency: one cart may split into one order per vendor, all
-- sharing the same client_reference — unique per (customer, reference, vendor).
create unique index uq_orders_customer_client_ref
  on orders (customer_id, client_reference, vendor_id)
  where client_reference is not null;

-- Append-only status history for an order (populated on creation and on
-- every status transition; read back by the order timeline APIs).
create table order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  status order_status not null,
  note text,
  occurred_at timestamptz not null default now()
);

create index idx_order_events_order on order_events (order_id, occurred_at);

create trigger trg_orders_updated_at before update on orders
  for each row execute function set_updated_at();

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  plant_id uuid references plants(id) on delete set null,
  plant_name_snapshot text not null,
  unit_price numeric(10,2) not null,
  quantity int not null check (quantity > 0),
  subtotal numeric(10,2) generated always as (unit_price * quantity) stored
);

create index idx_order_items_order on order_items (order_id);

-- ---------------------------------------------------------------------
-- GARDENERS & SERVICE BOOKINGS
-- ---------------------------------------------------------------------
create table gardeners (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references users(id) on delete set null,
  name text not null,
  phone text not null,
  avatar_url text,
  specialties text[] not null default '{}',
  service_areas text[] not null default '{}',
  rating numeric(2,1) not null default 0,
  reviews_count int not null default 0,
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

create table service_bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id) on delete cascade,
  gardener_id uuid references gardeners(id) on delete set null,
  service_type text not null,
  scheduled_date date not null,
  scheduled_time_slot text,
  address text not null,
  status booking_status not null default 'requested',
  price numeric(10,2),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_bookings_customer on service_bookings (customer_id);
create index idx_bookings_gardener on service_bookings (gardener_id, status);

create trigger trg_bookings_updated_at before update on service_bookings
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- MY GARDEN
-- ---------------------------------------------------------------------
create table user_garden_plants (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id) on delete cascade,
  plant_id uuid references plants(id) on delete set null,
  custom_name text,
  nickname text,
  location_in_home text,
  image_url text,
  date_added date not null default current_date,
  last_watered_at date,
  notes text,
  created_at timestamptz not null default now()
);

create index idx_garden_plants_customer on user_garden_plants (customer_id);

-- =====================================================================
-- NEARBY VENDOR SEARCH — unchanged from the Supabase version, pure
-- Postgres/PostGIS, called directly from Express via `pg`.
-- =====================================================================
-- PostGIS version of nearby search (used when the extension exists).
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'postgis') then
    execute $fn$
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
    language sql stable as $body$
      select
        v.id, v.business_name, v.slug, v.rating, v.reviews_count,
        round((ST_Distance(v.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography) / 1000)::numeric, 2)::float as distance_km,
        is_vendor_open_now(v.id) as is_open,
        v.cover_image_url, v.logo_image_url, v.area, v.city,
        v.delivery_available, v.pickup_available,
        (select count(*) from plants p where p.vendor_id = v.id) as plants_listed
      from vendors v
      where v.verification_status = 'approved'
        and v.location is not null
        and ST_DWithin(v.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography, p_radius_km * 1000)
        and (p_search is null or v.business_name ilike '%' || p_search || '%')
      order by v.location <-> ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;
    $body$;
    $fn$;
  else
    -- Haversine great-circle distance (km) — accurate enough for
    -- marketplace discovery within a city radius.
    execute $fn$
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
    language sql stable as $body$
      select
        v.id, v.business_name, v.slug, v.rating, v.reviews_count,
        round((6371 * 2 * asin(sqrt(
          power(sin(radians(v.latitude - p_lat) / 2), 2) +
          cos(radians(p_lat)) * cos(radians(v.latitude)) *
          power(sin(radians(v.longitude - p_lng) / 2), 2)
        )))::numeric, 2)::float as distance_km,
        is_vendor_open_now(v.id) as is_open,
        v.cover_image_url, v.logo_image_url, v.area, v.city,
        v.delivery_available, v.pickup_available,
        (select count(*) from plants p where p.vendor_id = v.id) as plants_listed
      from vendors v
      where v.verification_status = 'approved'
        and v.latitude is not null and v.longitude is not null
        and (6371 * 2 * asin(sqrt(
          power(sin(radians(v.latitude - p_lat) / 2), 2) +
          cos(radians(p_lat)) * cos(radians(v.latitude)) *
          power(sin(radians(v.longitude - p_lng) / 2), 2)
        ))) <= p_radius_km
        and (p_search is null or v.business_name ilike '%' || p_search || '%')
      order by distance_km asc;
    $body$;
    $fn$;
  end if;
end $$;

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
  where p.name ilike p_plant_name and v.verification_status = 'approved'
  order by p.price asc;
$$;

-- =====================================================================
-- END OF SCHEMA — no RLS here; authorization lives in the Express API.
-- =====================================================================

-- ---------------------------------------------------------------------
-- VENDOR INSTALLERS — installation/setup staff associated with a store.
-- Public-facing on storefronts; managed by the owning vendor in the portal.
-- ---------------------------------------------------------------------
create table vendor_installers (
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
);

create index idx_vendor_installers_vendor on vendor_installers (vendor_id);

create trigger trg_vendor_installers_updated_at before update on vendor_installers
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- GARDEN GENERATIONS — AI Garden Builder results (Leonardo primary,
-- Hugging Face fallback). Answers snapshot the wizard at generation time;
-- image URLs follow the existing local /uploads convention. One row per
-- generation attempt, including failures.
-- ---------------------------------------------------------------------
create table garden_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  space_type text,
  sunlight text,
  size text,
  maintenance text,
  style text,
  budget text,
  density text,
  input_image_url text,
  generated_image_url text,
  provider text,
  status text not null default 'pending',
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_garden_generations_user on garden_generations (user_id);
create index idx_garden_generations_created on garden_generations (created_at);
create index idx_garden_generations_status on garden_generations (status);

create trigger trg_garden_generations_updated_at before update on garden_generations
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- VENDOR SERVICES (marketplace services layer)
-- Extends booking_status enum with the vendor-services lifecycle.
-- Full DDL lives in database/migrations/migrate-vendor-services.mjs
-- (idempotent; run via `npm run migrate:vendor-services` in backend/).
-- ---------------------------------------------------------------------
alter type booking_status add value if not exists 'accepted' after 'requested';
alter type booking_status add value if not exists 'scheduled' after 'accepted';
alter type booking_status add value if not exists 'on_the_way' after 'in_progress';
alter type booking_status add value if not exists 'rescheduled' after 'completed';
alter type booking_status add value if not exists 'rejected' after 'cancelled';

alter table vendors add column if not exists offering_type text
  not null default 'products' check (offering_type in ('products', 'services', 'both'));
alter table vendors add column if not exists service_tags text[] not null default '{}';

create table if not exists vendor_services (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors(id) on delete cascade,
  service_key text not null,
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
);
create index if not exists idx_vendor_services_vendor on vendor_services (vendor_id, is_active);
create trigger trg_vendor_services_updated_at before update on vendor_services
  for each row execute function set_updated_at();

create table if not exists service_areas (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors(id) on delete cascade,
  area_label text not null,
  city text,
  travel_fee numeric(10,2) not null default 0 check (travel_fee >= 0),
  unique (vendor_id, area_label)
);

create table if not exists vendor_service_bookings (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references vendors(id) on delete cascade,
  service_id uuid not null references vendor_services(id) on delete restrict,
  customer_id uuid not null references users(id) on delete cascade,
  scheduled_date date not null,
  scheduled_slot text not null,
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
  report jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_vsb_vendor on vendor_service_bookings (vendor_id, status, scheduled_date);
create index if not exists idx_vsb_customer on vendor_service_bookings (customer_id, created_at desc);
create index if not exists idx_vsb_service_day on vendor_service_bookings (service_id, scheduled_date);
create trigger trg_vsb_updated_at before update on vendor_service_bookings
  for each row execute function set_updated_at();

-- Append-only status history for a service booking — the customer's tracking
-- timeline. Mirrors database/migrations/migrate-booking-events.mjs, which also
-- backfills history for bookings created before this table existed.
create table if not exists vendor_service_booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references vendor_service_bookings(id) on delete cascade,
  status booking_status not null,
  note text,
  -- Who caused the transition: the customer (booking + cancelling), the
  -- vendor (lifecycle transitions) or the platform.
  actor_role text not null default 'system'
    check (actor_role in ('customer', 'vendor', 'admin', 'system')),
  occurred_at timestamptz not null default now()
);
create index if not exists idx_vsbe_booking
  on vendor_service_booking_events (booking_id, occurred_at, id);

create table if not exists service_reviews (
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
);
create index if not exists idx_service_reviews_vendor on service_reviews (vendor_id, created_at desc);

-- =====================================================================
-- WAITLIST — customers whose society is outside the served areas.
-- Mirrors database/migrations/migrate-waitlist.mjs so a fresh
-- apply-schema install has the table the /api/waitlist route needs.
-- =====================================================================
create table if not exists waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  email text,
  society text not null,
  city text,
  sector text,
  note text,
  source text not null default 'location_modal',
  status text not null default 'waiting'
    check (status in ('waiting', 'contacted', 'converted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_waitlist_phone_society
  on waitlist_signups (phone, lower(society));
create index if not exists idx_waitlist_status on waitlist_signups (status, created_at desc);
create index if not exists idx_waitlist_society on waitlist_signups (lower(society));
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_waitlist_updated_at') then
    create trigger trg_waitlist_updated_at before update on waitlist_signups
      for each row execute function set_updated_at();
  end if;
end $$;

-- =====================================================================
-- LEND & BORROW — neighbour community lending, requests and messaging.
-- Mirrors database/migrations/migrate-lend-borrow.mjs so a fresh
-- apply-schema install has the tables /api/lend routes need.
-- updated_at is written by the application (no trigger: CREATE TRIGGER
-- has no IF NOT EXISTS, and this section must stay re-runnable).
-- =====================================================================
alter table users add column if not exists society_id uuid references societies(id) on delete set null;

create table if not exists lend_listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  society_id uuid not null references societies(id) on delete cascade,
  title text not null,
  description text,
  image_url text,
  status text not null default 'available'
    check (status in ('available', 'requested', 'reserved', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lend_listings_society_idx on lend_listings (society_id, created_at desc);
create index if not exists lend_listings_owner_idx on lend_listings (user_id);

create table if not exists lend_requests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references lend_listings(id) on delete cascade,
  requester_id uuid not null references users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists lend_requests_pending_uidx
  on lend_requests (listing_id, requester_id) where status = 'pending';
create index if not exists lend_requests_requester_idx on lend_requests (requester_id, created_at desc);

create table if not exists lend_conversations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references lend_listings(id) on delete cascade,
  requester_id uuid not null references users(id) on delete cascade,
  owner_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (listing_id, requester_id)
);
create index if not exists lend_conversations_participants_idx
  on lend_conversations (owner_id, requester_id);

create table if not exists lend_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references lend_conversations(id) on delete cascade,
  sender_id uuid not null references users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists lend_messages_conversation_idx on lend_messages (conversation_id, created_at);
