#!/usr/bin/env node
// =====================================================================
//  NIVA — Seed Script
// =====================================================================
//  Migrates the mock data your prototype already ships with —
//  src/data/vendors.js, src/data/mockData.js, src/data/categories.js —
//  into a real Supabase project running niva_schema.sql + migration_002.
//
//  It imports those files directly (not a copy-pasted snapshot), so if
//  you edit your mock data later, re-running this script picks up the
//  change automatically. Safe to re-run: every write is an upsert.
//
//  ---------------------------------------------------------------
//  DRY RUN (default, no setup needed) — prints exactly what would be
//  created, using an in-memory stand-in for Supabase. Good for
//  checking the mapping before you touch your real project:
//
//      node scripts/seed.mjs
//      node scripts/seed.mjs --dry-run
//
//  REAL RUN — writes to your actual Supabase project:
//
//      npm install @supabase/supabase-js
//      SUPABASE_URL=https://xxxx.supabase.co \
//      SUPABASE_SERVICE_ROLE_KEY=eyJ... \
//        node scripts/seed.mjs --live
//
//  The service role key is in Supabase → Settings → API. It's required
//  because this script creates real auth users (admin API) and needs
//  to bypass RLS to write data as if those users had. NEVER put this
//  key in frontend code or commit it — env var / secret manager only.
// =====================================================================

import { randomUUID } from 'node:crypto';
import { DEMO_VENDOR_EMAILS, demoAccountPolicy } from './demoAccounts.mjs';
import { PLANTS_DATA } from '../../frontend/src/data/mockData.js';
import { VENDORS_DATA, VENDOR_LISTINGS } from '../../frontend/src/data/vendors.js';
import { CITIES_MOCK, SOCIETIES_MOCK } from '../../frontend/src/data/categories.js';

const LIVE = process.argv.includes('--live');

// ---------------------------------------------------------------------
// Vendor logins come from the shared demo-account policy: the addresses are
// listed in ./demoAccounts.mjs and the password is DEMO_ACCOUNT_PASSWORD.
// This script contains no password literal and prints none. Demo accounts
// are disabled unless ENABLE_DEMO_ACCOUNTS=true, and NODE_ENV=production
// refuses them.
// ---------------------------------------------------------------------

// Your prototype's plant "category" tags are filter-style labels, not a
// fixed taxonomy — map each to the closest real category in the schema.
const CATEGORY_MAP = {
  indoor: 'indoor-plants',
  balcony: 'outdoor-plants',
  'low-light': 'indoor-plants',
  beginner: 'indoor-plants',
  flowering: 'flowering-plants',
  'pet-friendly': 'indoor-plants',
  'herbs-seeds': 'herbs',
};

const AVAILABILITY_MAP = {
  'In Stock': 'in_stock',
  'Low Stock': 'low_stock',
  'Out of Stock': 'out_of_stock',
};

// CITIES_MOCK names carry a trailing pincode ("Noida 201301") — strip it
// for a clean city name; the slug (CITIES_MOCK.id) is already clean.
function cleanCityName(name) {
  return name.replace(/\s+\d{5,6}$/, '').trim();
}

// SOCIETIES_MOCK.city ("Noida") doesn't match CITIES_MOCK.name verbatim
// ("Noida 201301") — match on the cleaned name instead.
function citySlugForSocietyCityName(societyCityName) {
  const match = CITIES_MOCK.find(c => cleanCityName(c.name) === societyCityName);
  return match?.id ?? null;
}

// "28.5355° N, 77.3910° E" -> { lat: 28.5355, lng: 77.391 }
function parseCoords(coordsStr) {
  const m = coordsStr.match(/(-?\d+(?:\.\d+)?)°\s*N,\s*(-?\d+(?:\.\d+)?)°\s*E/i);
  if (!m) return null;
  return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
}

// "9:00 AM – 8:00 PM" -> structured per-day hours the schema expects.
// Returns null for anything it can't confidently parse (e.g. "By
// appointment, 11 AM – 6 PM") — the caller then just keeps the
// schema's default hours rather than guessing.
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

// =======================================================================
// DB ADAPTER — same small interface backed by either the real
// @supabase/supabase-js client or an in-memory stub for --dry-run.
// Keeping the interface narrow (rather than exposing the full Supabase
// query builder) makes the two backends easy to keep equivalent.
// =======================================================================

async function makeRealDb() {
  const { createClient } = await import('@supabase/supabase-js');
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set for --live.');
  }
  const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  return {
    mode: 'live',

    async getCategoryIdBySlug() {
      const { data, error } = await supabase.from('categories').select('id, slug');
      if (error) throw error;
      return Object.fromEntries(data.map(c => [c.slug, c.id]));
    },

    async upsertCity(row) {
      const { data, error } = await supabase.from('cities').upsert(row, { onConflict: 'slug' }).select().single();
      if (error) throw error;
      return data;
    },

    async upsertSociety(row) {
      const { error } = await supabase.from('societies').upsert(row, { onConflict: 'city_id,slug' });
      if (error) throw error;
    },

    async createOrGetVendorUser(email, password, fullName) {
      const { data, error } = await supabase.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { full_name: fullName },
      });
      if (!error) return data.user.id;
      if (!error.message.includes('already been registered')) throw error;
      const { data: list, error: listErr } = await supabase.auth.admin.listUsers();
      if (listErr) throw listErr;
      const existing = list.users.find(u => u.email === email);
      if (!existing) throw new Error(`Could not find existing user for ${email}`);
      return existing.id;
    },

    async setProfileVendorRole(userId, { fullName, phone }) {
      const { error } = await supabase.from('profiles').update({ role: 'vendor', full_name: fullName, phone }).eq('id', userId);
      if (error) throw error;
    },

    async upsertVendor(row) {
      const { data, error } = await supabase.from('vendors').upsert(row, { onConflict: 'user_id' }).select().single();
      if (error) throw error;
      return data;
    },

    async upsertPlant(row) {
      const { data, error } = await supabase.from('plants').upsert(row, { onConflict: 'vendor_id,slug' }).select().single();
      if (error) throw error;
      return data;
    },

    async replacePlantImages(plantId, urls) {
      await supabase.from('plant_images').delete().eq('plant_id', plantId);
      if (!urls.length) return;
      const { error } = await supabase.from('plant_images').insert(
        urls.map((url, i) => ({ plant_id: plantId, url, sort_order: i, is_primary: i === 0 }))
      );
      if (error) throw error;
    },
  };
}

function makeStubDb() {
  const store = {
    categories: [
      'indoor-plants', 'outdoor-plants', 'flowering-plants', 'succulents',
      'herbs', 'trees', 'climbers', 'air-purifying-plants',
    ].map(slug => ({ id: randomUUID(), slug })),
    cities: [],
    societies: [],
    users: [],       // { id, email }
    profiles: [],     // { id, role, full_name, phone }
    vendors: [],
    plants: [],
    plant_images: [],
  };

  return {
    mode: 'dry-run',
    _store: store,

    async getCategoryIdBySlug() {
      return Object.fromEntries(store.categories.map(c => [c.slug, c.id]));
    },

    async upsertCity(row) {
      let existing = store.cities.find(c => c.slug === row.slug);
      if (existing) { Object.assign(existing, row); return existing; }
      existing = { id: randomUUID(), ...row };
      store.cities.push(existing);
      return existing;
    },

    async upsertSociety(row) {
      let existing = store.societies.find(s => s.city_id === row.city_id && s.slug === row.slug);
      if (existing) { Object.assign(existing, row); return; }
      store.societies.push({ id: randomUUID(), ...row });
    },

    async createOrGetVendorUser(email, password, fullName) {
      let user = store.users.find(u => u.email === email);
      if (!user) {
        user = { id: randomUUID(), email };
        store.users.push(user);
        // Mirrors the real DB's on-signup trigger creating a profile row
        store.profiles.push({ id: user.id, role: 'customer', full_name: null, phone: null });
      }
      return user.id;
    },

    async setProfileVendorRole(userId, { fullName, phone }) {
      const profile = store.profiles.find(p => p.id === userId);
      if (profile) Object.assign(profile, { role: 'vendor', full_name: fullName, phone });
    },

    async upsertVendor(row) {
      let existing = store.vendors.find(v => v.user_id === row.user_id);
      if (existing) { Object.assign(existing, row); return existing; }
      existing = { id: randomUUID(), ...row };
      store.vendors.push(existing);
      return existing;
    },

    async upsertPlant(row) {
      let existing = store.plants.find(p => p.vendor_id === row.vendor_id && p.slug === row.slug);
      if (existing) { Object.assign(existing, row); return existing; }
      existing = { id: randomUUID(), ...row };
      store.plants.push(existing);
      return existing;
    },

    async replacePlantImages(plantId, urls) {
      store.plant_images = store.plant_images.filter(img => img.plant_id !== plantId);
      urls.forEach((url, i) => store.plant_images.push({ plant_id: plantId, url, sort_order: i, is_primary: i === 0 }));
    },
  };
}

// =======================================================================
// SEEDING LOGIC — identical for both backends via the adapter above
// =======================================================================

async function seedLocations(db) {
  console.log('\n🏙️  Cities & societies...');
  const cityIdBySlug = {};
  for (const city of CITIES_MOCK) {
    const row = await db.upsertCity({ name: cleanCityName(city.name), slug: city.id, state: city.state });
    cityIdBySlug[city.id] = row.id;
  }
  for (const soc of SOCIETIES_MOCK) {
    const citySlug = citySlugForSocietyCityName(soc.city);
    const coords = parseCoords(soc.coords);
    if (!citySlug || !coords) {
      console.log(`   ⚠ skipped "${soc.name}" — could not match city or parse coords`);
      continue;
    }
    await db.upsertSociety({
      city_id: cityIdBySlug[citySlug],
      name: soc.name,
      slug: soc.id,
      latitude: coords.lat,
      longitude: coords.lng,
    });
    console.log(`   ✓ ${soc.name}`);
  }
}

async function seedVendors(db, policy) {
  console.log('\n🏪 Vendor accounts & storefronts...');
  if (!policy.enabled) {
    console.log(`   ⏭  skipped — ${policy.reason}`);
    return {};
  }
  const vendorDbIdByJsId = {};

  for (const v of VENDORS_DATA) {
    const email = DEMO_VENDOR_EMAILS[v.id];
    if (!email) {
      console.log(`   ⚠ skipped "${v.businessName}" — no demo login defined for jsId "${v.id}"`);
      continue;
    }

    const userId = await db.createOrGetVendorUser(email, policy.password, v.ownerName);
    await db.setProfileVendorRole(userId, { fullName: v.ownerName, phone: v.phone });

    const openingHours = parseOpeningHours(v.openingHours);

    const vendorRow = await db.upsertVendor({
      user_id: userId,
      business_name: v.businessName,
      slug: v.slug,
      owner_name: v.ownerName,
      tagline: v.tagline,
      description: v.description,
      phone: v.phone,
      whatsapp: v.whatsapp,
      address: v.address,
      area: v.area,
      city: v.city,
      pincode: v.pincode,
      latitude: v.latitude,
      longitude: v.longitude,
      ...(openingHours ? { opening_hours: openingHours } : {}),
      verification_status: v.verified ? 'approved' : 'pending',
      verified_at: v.verified ? new Date().toISOString() : null,
      delivery_available: v.deliveryAvailable,
      pickup_available: v.pickupAvailable,
      cover_image_url: v.coverImage,
      logo_image_url: v.logoImage,
      tags: v.tags,
    });

    vendorDbIdByJsId[v.id] = vendorRow.id;
    console.log(`   ✓ ${v.businessName}  →  login: ${email}`);
  }

  return vendorDbIdByJsId;
}

async function seedPlants(db, vendorDbIdByJsId) {
  console.log('\n🌿 Plant listings...');
  const categoryIdBySlug = await db.getCategoryIdBySlug();

  for (const listing of VENDOR_LISTINGS) {
    const plant = PLANTS_DATA.find(p => p.id === listing.plantId);
    const vendorId = vendorDbIdByJsId[listing.vendorId];
    if (!plant || !vendorId) {
      console.log(`   ⚠ skipped listing (vendor=${listing.vendorId}, plant=${listing.plantId}) — missing source data`);
      continue;
    }

    const categorySlug = CATEGORY_MAP[plant.category];
    const categoryId = categoryIdBySlug[categorySlug] ?? null;

    const plantRow = await db.upsertPlant({
      vendor_id: vendorId,
      category_id: categoryId,
      name: plant.name,
      slug: plant.id,
      description: plant.description ?? null,
      price: listing.price,
      compare_at_price: plant.originalPrice && plant.originalPrice > listing.price ? plant.originalPrice : null,
      availability: AVAILABILITY_MAP[listing.availability] ?? 'in_stock',
      quantity: listing.quantity,
      light_requirement: plant.light ?? null,
      watering_requirement: plant.water ?? null,
      difficulty: plant.difficulty ?? null,
      size: plant.size ?? null,
      indoor_outdoor: plant.category === 'balcony' ? 'outdoor' : 'indoor',
      rating: plant.rating ?? 0,
      reviews_count: plant.reviewsCount ?? 0,
      attributes: {
        botanicalName: plant.botanicalName,
        hindiName: plant.hindiName,
        currentHeightCm: plant.currentHeightCm,
        matureHeightCm: plant.matureHeightCm,
        potSizeInches: plant.potSizeInches,
        growthRate: plant.growthRate,
        petFriendly: plant.petFriendly,
        badges: plant.badges,
        deliveryEstimate: plant.deliveryEstimate,
      },
    });

    const images = plant.gallery?.length ? plant.gallery : (plant.image ? [plant.image] : []);
    await db.replacePlantImages(plantRow.id, images);

    console.log(`   ✓ ${plant.name} @ ${listing.vendorId} — ₹${listing.price} (${listing.availability})`);
  }
}

async function main() {
  console.log(LIVE
    ? '🚀 LIVE MODE — writing to your real Supabase project.'
    : '🧪 DRY RUN — nothing leaves this machine. Pass --live once you\'re ready.');

  const db = LIVE ? await makeRealDb() : makeStubDb();

  let policy;
  try {
    policy = demoAccountPolicy();
  } catch (err) {
    console.error(`\n❌ ${err.message}`);
    console.error('   Nothing was written.');
    process.exit(1);
  }
  if (!policy.enabled) console.log(`\n🔒 Demo accounts: ${policy.reason}`);

  await seedLocations(db);
  const vendorDbIdByJsId = await seedVendors(db, policy);
  await seedPlants(db, vendorDbIdByJsId);

  console.log('\n✅ Done.');
  if (policy.enabled) {
    console.log('\nVendor logins (password = DEMO_ACCOUNT_PASSWORD):');
    Object.entries(DEMO_VENDOR_EMAILS).forEach(([jsId, email]) => console.log(`   ${email}   (${jsId})`));
  } else {
    console.log('\nNo vendor logins were created.');
  }

  if (!LIVE) {
    console.log(`\n(dry run) rows that would exist: ` +
      `${db._store.cities.length} cities, ${db._store.societies.length} societies, ` +
      `${db._store.vendors.length} vendors, ${db._store.plants.length} plants, ` +
      `${db._store.plant_images.length} plant images.`);
  }
}

main().catch((err) => {
  console.error('\n❌ Seed failed:', err.message || err);
  process.exit(1);
});
