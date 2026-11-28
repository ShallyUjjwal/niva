#!/usr/bin/env node
// =====================================================================
//  NIVA — Seed Script (self-hosted backend, no Supabase)
// =====================================================================
//  Migrates your prototype's mock data — ../src/data/vendors.js,
//  mockData.js, categories.js — into this Postgres database, using
//  plain `pg` + bcrypt directly (no BaaS admin API needed).
//
//  Usage:
//    DATABASE_URL=postgres://... node seed.mjs
//    (or just `npm run seed` after setting DATABASE_URL in .env)
//
//  Safe to re-run — every write is an upsert.
//
//  ADMIN: this script no longer creates a default-password administrator.
//  A published demo login used to be seeded and force-promoted on every run
//  — anyone reading the repo owned the platform. Set ADMIN_EMAIL +
//  ADMIN_PASSWORD (min 12 chars) to create one, or use the operator script:
//  node backend/scripts/create-admin.mjs <email> [--create].
//  An existing account is never promoted or re-passworded by this script.
//
//  DEMO ACCOUNTS: vendor storefronts and their reviewer customers are demo
//  logins, so they are disabled by default and their password is never
//  stored in this file. Opt in for a development database with:
//      ENABLE_DEMO_ACCOUNTS=true DEMO_ACCOUNT_PASSWORD=<8+ chars> npm run seed
//  NODE_ENV=production refuses this even when the flag is set (see
//  ./demoAccounts.mjs). No account is ever created with a built-in password.
// =====================================================================

import dotenv from 'dotenv';
import pg from 'pg';
import bcrypt from 'bcryptjs';

// THE OPERATOR'S SHELL ENVIRONMENT, captured before .env is merged in.
//
// Demo accounts may only be enabled by a variable that is actually present in
// the shell (prefixed on the command line or exported). A value that exists
// only in backend/.env must NOT switch them on: a copied .env, or a stale line
// left behind months ago, would otherwise silently publish demo logins.
const SHELL_ENV_KEYS = new Set(Object.keys(process.env));
dotenv.config({ quiet: true });

// Batch I2d: no silent fallback. The script writes to whichever database
// DATABASE_URL names; an absent URL used to target the embedded dev database
// by accident, which is precisely how a seed run reaches the wrong cluster.
if (!process.env.DATABASE_URL) {
  console.error('✗ DATABASE_URL is required — Batch I2d removed the silent localhost fallback (see database/README.md).');
  process.exit(1);
}
import {
  DEMO_VENDOR_EMAILS, DEMO_CUSTOMER_ACCOUNTS,
  demoAccountPolicy, demoAccountSummaryLines,
  upsertDemoVendorUsers, upsertDemoCustomers,
} from './demoAccounts.mjs';
import { PLANTS_DATA } from '../../frontend/src/data/mockData.js';
import { VENDORS_DATA, VENDOR_LISTINGS } from '../../frontend/src/data/vendors.js';
import { CITIES_MOCK, SOCIETIES_MOCK } from '../../frontend/src/data/categories.js';

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const CATEGORY_MAP = {
  indoor: 'indoor-plants',
  balcony: 'outdoor-plants',
  'low-light': 'indoor-plants',
  beginner: 'indoor-plants',
  flowering: 'flowering-plants',
  'pet-friendly': 'indoor-plants',
  'herbs-seeds': 'herbs',
};

// Verified Unsplash pool for the Zara-style stacked gallery: each plant gets
// its own photo first, then enough lifestyle/detail shots to reach 3 images.
const GALLERY_POOL = [
  'photo-1466692476868-aef1dfb1e735', 'photo-1416879595882-3373a0480b5b',
  'photo-1509423350716-97f9360b4e09', 'photo-1485955900006-10f4d324d411',
  'photo-1520412099551-62b6bafeb5bb', 'photo-1470058869958-2a77ade41c02',
  'photo-1459156212016-c812468e2115', 'photo-1446071103084-c257b5f70672',
  'photo-1463320726281-696a485928c7', 'photo-1512428813834-c702c7702b78',
  'photo-1447069387593-a5de0862481e', 'photo-1462530260150-162092dbf011',
  'photo-1493957988430-a5f2e15f39a3', 'photo-1517191434949-5e90cd67d2b6',
  'photo-1520302630591-fd1c66edc19d', 'photo-1614594975525-e45190c55d0b',
].map(id => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`);

// Availability is DERIVED from the unit count by the backend's single band
// rule — no local copies. The mock catalog's hand-written labels disagreed
// with their own stock (zz-plant-emerald: 5 units "In Stock", fiddle-leaf-fig:
// 3 units "In Stock"), which put rows in a band contradiction the API could
// never have produced itself.
import { availabilityForQty } from '../../backend/src/catalog/availability.js';

function cleanCityName(name) {
  return name.replace(/\s+\d{5,6}$/, '').trim();
}

function citySlugForSocietyCityName(societyCityName) {
  const match = CITIES_MOCK.find(c => cleanCityName(c.name) === societyCityName);
  return match?.id ?? null;
}

function parseCoords(coordsStr) {
  const m = coordsStr.match(/(-?\d+(?:\.\d+)?)°\s*N,\s*(-?\d+(?:\.\d+)?)°\s*E/i);
  if (!m) return null;
  return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
}

function parseOpeningHours(str) {
  const m = str.match(/(\d{1,2}(?::\d{2})?\s?[AP]M)\s*[–-]\s*(\d{1,2}(?::\d{2})?\s?[AP]M)/i);
  if (!m) return null;
  const to24 = (t) => {
    const mm = t.trim().match(/(\d{1,2})(?::(\d{2}))?\s?([AP]M)/i);
    if (!mm) return null;
    let [, h, min = '00', ap] = mm;
    h = parseInt(h, 10);
    if (ap.toUpperCase() === 'PM' && h !== 12) h += 12;
    if (ap.toUpperCase() === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${min}`;
  };
  const open = to24(m[1]);
  const close = to24(m[2]);
  if (!open || !close) return null;
  const day = { open, close, closed: false };
  return { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day };
}

async function seedLocations() {
  console.log('\n🏙️  Cities & societies...');
  const cityIdBySlug = {};
  for (const city of CITIES_MOCK) {
    const { rows } = await pool.query(
      `insert into cities (name, slug, state) values ($1,$2,$3)
       on conflict (slug) do update set name = excluded.name returning id`,
      [cleanCityName(city.name), city.id, city.state]
    );
    cityIdBySlug[city.id] = rows[0].id;
  }
  for (const soc of SOCIETIES_MOCK) {
    const citySlug = citySlugForSocietyCityName(soc.city);
    const coords = parseCoords(soc.coords);
    if (!citySlug || !coords) { console.log(`   ⚠ skipped "${soc.name}"`); continue; }
    await pool.query(
      `insert into societies (city_id, name, slug, latitude, longitude) values ($1,$2,$3,$4,$5)
       on conflict (city_id, slug) do update set latitude = excluded.latitude, longitude = excluded.longitude`,
      [cityIdBySlug[citySlug], soc.name, soc.id, coords.lat, coords.lng]
    );
    console.log(`   ✓ ${soc.name}`);
  }
}

const DEFAULT_OPENING_HOURS = {
  mon: { open: '09:00', close: '19:00', closed: false },
  tue: { open: '09:00', close: '19:00', closed: false },
  wed: { open: '09:00', close: '19:00', closed: false },
  thu: { open: '09:00', close: '19:00', closed: false },
  fri: { open: '09:00', close: '19:00', closed: false },
  sat: { open: '09:00', close: '19:00', closed: false },
  sun: { open: '09:00', close: '19:00', closed: false },
};

async function seedVendors(policy) {
  console.log('\n🏪 Vendor accounts & storefronts...');
  if (!policy.enabled) {
    console.log(`   ⏭  skipped — ${policy.reason}`);
    console.log('      Enable with: ENABLE_DEMO_ACCOUNTS=true DEMO_ACCOUNT_PASSWORD=<8+ chars> npm run seed');
    return {};
  }

  // One shared password for every demo login, taken from the environment by
  // demoAccounts.mjs. This module never contains a password literal.
  const accounts = VENDORS_DATA
    .map((v) => ({ jsId: v.id, email: DEMO_VENDOR_EMAILS[v.id], fullName: v.ownerName, phone: v.phone }))
    .filter((a) => a.email);
  const userIdByJsId = await upsertDemoVendorUsers(pool, accounts, policy);

  const vendorDbIdByJsId = {};

  for (const v of VENDORS_DATA) {
    const userId = userIdByJsId[v.id];
    if (!userId) { console.log(`   ⚠ no demo login defined for "${v.id}", skipped`); continue; }

    const openingHours = parseOpeningHours(v.openingHours) || DEFAULT_OPENING_HOURS;
    const { rows: vendorRows } = await pool.query(
      `insert into vendors (
         user_id, business_name, slug, owner_name, tagline, description, phone, whatsapp,
         address, area, city, pincode, latitude, longitude, opening_hours,
         verification_status, verified_at, delivery_available, pickup_available,
         cover_image_url, logo_image_url, tags
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
       on conflict (user_id) do update set business_name = excluded.business_name
       returning id`,
      [
        userId, v.businessName, v.slug, v.ownerName, v.tagline, v.description, v.phone, v.whatsapp,
        v.address, v.area, v.city, v.pincode, v.latitude, v.longitude, JSON.stringify(openingHours),
        v.verified ? 'approved' : 'pending', v.verified ? new Date() : null,
        v.deliveryAvailable, v.pickupAvailable, v.coverImage, v.logoImage, v.tags,
      ]
    );

    vendorDbIdByJsId[v.id] = vendorRows[0].id;
    // Email only — the password is never echoed, not even in development.
    console.log(`   ✓ ${v.businessName}  →  login: ${DEMO_VENDOR_EMAILS[v.id]}`);
  }

  return vendorDbIdByJsId;
}

async function seedPlants(vendorDbIdByJsId) {
  console.log('\n🌿 Plant listings...');
  const { rows: categories } = await pool.query('select id, slug from categories');
  const categoryIdBySlug = Object.fromEntries(categories.map(c => [c.slug, c.id]));

  for (const listing of VENDOR_LISTINGS) {
    const plant = PLANTS_DATA.find(p => p.id === listing.plantId);
    const vendorId = vendorDbIdByJsId[listing.vendorId];
    if (!plant || !vendorId) continue;

    const categoryId = categoryIdBySlug[CATEGORY_MAP[plant.category]] ?? null;

    const { rows } = await pool.query(
      `insert into plants (
         vendor_id, category_id, name, slug, description, price, compare_at_price,
         availability, quantity, light_requirement, watering_requirement, difficulty,
         size, indoor_outdoor, rating, reviews_count, attributes
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       on conflict (vendor_id, slug) do update set price = excluded.price, availability = excluded.availability, quantity = excluded.quantity
       returning id`,
      [
        vendorId, categoryId, plant.name, plant.id, plant.description ?? null,
        listing.price,
        plant.originalPrice && plant.originalPrice > listing.price ? plant.originalPrice : null,
        availabilityForQty(listing.quantity), listing.quantity,
        plant.light ?? null, plant.water ?? null, plant.difficulty ?? null, plant.size ?? null,
        plant.category === 'balcony' ? 'outdoor' : 'indoor',
        plant.rating ?? 0, plant.reviewsCount ?? 0,
        JSON.stringify({
          botanicalName: plant.botanicalName, hindiName: plant.hindiName,
          currentHeightCm: plant.currentHeightCm, matureHeightCm: plant.matureHeightCm,
          potSizeInches: plant.potSizeInches, growthRate: plant.growthRate,
          petFriendly: plant.petFriendly, badges: plant.badges, deliveryEstimate: plant.deliveryEstimate,
        }),
      ]
    );

    const plantId = rows[0].id;
    const own = plant.gallery?.length ? plant.gallery : (plant.image ? [plant.image] : []);
    const images = [...own];
    // Fill the stack to 3 with pool shots the plant doesn't already use —
    // deterministic (index by row position) so re-seeding is stable.
    for (const url of GALLERY_POOL) {
      if (images.length >= 3) break;
      if (!images.includes(url)) images.push(url);
    }
    await pool.query('delete from plant_images where plant_id = $1', [plantId]);
    for (let i = 0; i < images.length; i++) {
      await pool.query(
        'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1,$2,$3,$4)',
        [plantId, images[i], i, i === 0]
      );
    }

    console.log(`   ✓ ${plant.name} @ ${listing.vendorId} — ₹${listing.price}`);
  }
}

async function seedInstallers(vendorDbIdByJsId) {
  console.log('\n🔧 Installation staff...');
  const INSTALLERS = {
    'green-leaf-nursery': [
      { name: 'Ravi Kashyap', phone: '+919810011001', specialities: ['Balcony setup', 'Vertical garden', 'Drip irrigation'], experienceYears: 8, languages: ['Hindi', 'English'] },
      { name: 'Sunil Yadav', phone: '+919810011002', specialities: ['Repotting', 'Terrace garden'], experienceYears: 5, languages: ['Hindi'] },
    ],
    'urban-plants-co': [
      { name: 'Imran Sheikh', phone: '+919810022001', specialities: ['Indoor styling', 'Moss poles', 'Grow lights'], experienceYears: 6, languages: ['Hindi', 'English'] },
    ],
    'garden-house': [
      { name: 'Om Prakash', phone: '+919810033001', specialities: ['Outdoor landscaping', 'Lawn care'], experienceYears: 12, languages: ['Hindi'] },
    ],
  };

  const { rows: vendorRows } = await pool.query('select id, slug from vendors');
  const dbIdBySlug = Object.fromEntries(vendorRows.map(v => [v.slug, v.id]));

  for (const [slug, staff] of Object.entries(INSTALLERS)) {
    const vendorDbId = dbIdBySlug[slug] || vendorDbIdByJsId[slug];
    if (!vendorDbId) { console.log(`   ⚠ vendor "${slug}" not found, skipped`); continue; }
    await pool.query('delete from vendor_installers where vendor_id = $1', [vendorDbId]);
    for (const s of staff) {
      await pool.query(
        `insert into vendor_installers (vendor_id, name, phone, specialities, experience_years, languages)
         values ($1,$2,$3,$4,$5,$6)`,
        [vendorDbId, s.name, s.phone, s.specialities, s.experienceYears, s.languages]
      );
      console.log(`   ✓ ${s.name} @ ${slug}`);
    }
  }
}

async function seedPlantReviews(policy) {
  console.log('\n⭐ Plant reviews...');
  if (!policy.enabled) {
    // The reviewers are demo logins too, so they follow the same policy.
    console.log(`   ⏭  skipped — ${policy.reason}`);
    return;
  }
  const customerIds = await upsertDemoCustomers(pool, DEMO_CUSTOMER_ACCOUNTS, policy);

  // [plantSlug, customerEmail, rating, comment]
  const REVIEWS = [
    ['zz-plant-emerald', 'asha@example.com', 5, 'Thriving in my darkest corridor — zero effort, still looks showroom fresh after four months.'],
    ['zz-plant-emerald', 'karan@example.com', 4, 'Arrived well packed and bigger than expected. One leaf yellowed in week one but it recovered.'],
    ['golden-pothos-money-plant', 'meera@example.com', 5, 'Trailing vines already past the pot rim in a month. Best low-light pick for my flat.'],
  ];

  for (const [slug, email, rating, comment] of REVIEWS) {
    const { rows: pRows } = await pool.query('select id, vendor_id from plants where slug = $1 limit 1', [slug]);
    if (!pRows[0]) { console.log(`   ⚠ plant "${slug}" not found, skipped`); continue; }
    // Manual upsert (NULLs are distinct in unique indexes).
    const { rows: existing } = await pool.query(
      'select id from reviews where customer_id = $1::uuid and vendor_id = $2::uuid and plant_id is not distinct from $3::uuid',
      [customerIds[email], pRows[0].vendor_id, pRows[0].id]
    );
    if (existing[0]) {
      await pool.query('update reviews set rating = $2, comment = $3 where id = $1::uuid', [existing[0].id, rating, comment]);
    } else {
      await pool.query(
        'insert into reviews (customer_id, vendor_id, plant_id, rating, comment) values ($1,$2,$3,$4,$5)',
        [customerIds[email], pRows[0].vendor_id, pRows[0].id, rating, comment]
      );
    }
    console.log(`   ✓ ${rating}★ on ${slug} by ${email}`);
  }
}

// Creates an administrator ONLY from explicit operator input, and never
// touches an account that already exists. Previously this inserted a
// hard-coded password and force-promoted whatever row held the address —
// a privilege-escalation path in every seeded environment.
async function seedAdmin() {
  console.log('\n🛡️  Admin account...');
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!email && !password) {
    console.log('   ⏭  Skipped — no default admin is seeded by design.');
    console.log('      Provision one explicitly (never commit the password):');
    console.log('      ADMIN_PASSWORD=… node backend/scripts/create-admin.mjs <email> --create');
    return;
  }
  if (!email || password.length < 12) {
    throw new Error(
      'Set BOTH ADMIN_EMAIL and ADMIN_PASSWORD (password ≥ 12 characters), or omit both to skip admin seeding.',
    );
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const { rows } = await pool.query(
    `insert into users (email, password_hash, role, full_name)
     values ($1, $2, 'admin', 'NIVA Admin')
     on conflict (email) do nothing
     returning id`,
    [email, passwordHash]
  );
  if (rows[0]) console.log(`   ✓ admin created: ${email} (password from ADMIN_PASSWORD)`);
  else console.log(`   • ${email} already exists — left untouched (role and password unchanged).`);
}

async function main() {
  console.log('🚀 Seeding NIVA database...');

  // Resolve the demo-account policy once, before any write. A misconfigured
  // opt-in (flag on, password missing or too short) throws here: nothing is
  // created rather than something being created with a guessable password.
  let policy;
  try {
    policy = demoAccountPolicy(process.env, { shellKeys: SHELL_ENV_KEYS });
  } catch (err) {
    console.error(`\n❌ ${err.message}`);
    console.error('   Demo accounts were NOT created.');
    process.exit(1);
  }
  if (policy.production) {
    console.log('\n🔒 Demo accounts: REFUSED. ' + policy.reason);
    // Opting in *and* running with NODE_ENV=production is a misconfiguration,
    // not a preference: stop instead of pretending the request was honoured.
    if (policy.requested) {
      console.error('\n❌ ENABLE_DEMO_ACCOUNTS was set in a production environment.');
      console.error('   No demo accounts were created. Unset it for production seeding.');
      await pool.end().catch(() => {});
      process.exit(1);
    }
  } else if (!policy.enabled) {
    console.log(`\n🔒 Demo accounts: ${policy.reason}`);
  }

  await seedLocations();
  await seedAdmin();
  const vendorDbIdByJsId = await seedVendors(policy);
  await seedPlants(vendorDbIdByJsId);
  await seedInstallers(vendorDbIdByJsId);
  await seedPlantReviews(policy);

  console.log('\n✅ Done.');
  if (policy.enabled) {
    console.log('   Demo logins created (development data only; password = DEMO_ACCOUNT_PASSWORD):');
    demoAccountSummaryLines().forEach((line) => console.log(line));
  } else {
    console.log('   No demo accounts were created.');
  }
  console.log('   Admin: provision with backend/scripts/create-admin.mjs — no default admin exists.');

  await pool.end();
}

main().catch((err) => {
  console.error('\n❌ Seed failed:', err?.message || err);
  if (err?.detail) console.error('   detail:', err.detail);
  if (err?.stack) console.error(err.stack.split('\n').slice(1, 4).join('\n'));
  process.exit(1);
});
