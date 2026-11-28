#!/usr/bin/env node
// =====================================================================
//  NIVA — Extra vendor catalog seed (one-off developer data)
// =====================================================================
//  Purpose: the vendor-storefront carousel (§9 "different vendors must
//  have different catalogs") needs varied per-vendor plant counts to
//  demo/test against. The base seed.mjs only seeds VENDOR_LISTINGS
//  (4–5 plants per vendor). This script inserts ADDITIONAL plants for
//  specific vendors by REUSING existing plant definitions — no new
//  plant records are invented (a plant row is unique per (vendor,
//  slug), so the same plant sold by two vendors is legitimate and
//  matches the marketplace model used everywhere else in NIVA).
//
//  Usage:  npm run seed --workspace backend   OR   node seed-more-plants.mjs
//  Safe to re-run — every write is an upsert on (vendor_id, slug).
// =====================================================================

import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { VENDORS_DATA } from '../../frontend/src/data/vendors.js';
import { PLANTS_DATA } from '../../frontend/src/data/mockData.js';

// Batch I2d: no silent fallback to the embedded development database.
if (!process.env.DATABASE_URL) {
  console.error('✗ DATABASE_URL is required — Batch I2d removed the silent localhost fallback (see database/README.md).');
  process.exit(1);
}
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

const AVAILABILITY_MAP = {
  'In Stock': 'in_stock',
  'Low Stock': 'low_stock',
  'Out of Stock': 'out_of_stock',
};

const GALLERY_POOL = [
  'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735',
  'https://images.unsplash.com/photo-1416879595882-3373a0480b5b',
  'https://images.unsplash.com/photo-1509423350716-97f9360b4e09',
  'https://images.unsplash.com/photo-1485955900006-10f4d324d411',
  'https://images.unsplash.com/photo-1520412099551-62b6bafeb5bb',
  'https://images.unsplash.com/photo-1470058869958-2a77ade41c02',
  'https://images.unsplash.com/photo-1459156212016-c812468e2115',
].map(id => `${id}?auto=format&fit=crop&w=1200&q=80`);

// (vendorJsId, plantId, price, availability, quantity) — mirrors the
// VENDOR_LISTINGS tuple shape used by seed.mjs (§5 in the spec).
// Counts after this script ≈ Green Leaf 9, Urban Plants 10, Garden House 15.
const EXTRA_LISTINGS = [
  // Green Leaf Nursery — 9 total (5 already seeded by seed.mjs)
  { vendorId: 'green-leaf-nursery', plantId: 'areca-palm',           price: 549, availability: 'In Stock', quantity: 18 },
  { vendorId: 'green-leaf-nursery', plantId: 'spider-plant-variegated', price: 329, availability: 'In Stock', quantity: 25 },
  { vendorId: 'green-leaf-nursery', plantId: 'calathea-medallion',  price: 799, availability: 'Low Stock', quantity: 4 },
  { vendorId: 'green-leaf-nursery', plantId: 'rubber-plant-burgundy', price: 799, availability: 'In Stock', quantity: 10 },
  { vendorId: 'green-leaf-nursery', plantId: 'holy-tulsi-krishna',  price: 179, availability: 'In Stock', quantity: 40 },

  // Urban Plants Co. — +5 (10 total; base adds 5)
  { vendorId: 'urban-plants-co', plantId: 'snake-plant-laurentii',  price: 429, availability: 'In Stock', quantity: 30 },
  { vendorId: 'urban-plants-co', plantId: 'peace-lily-sensai',      price: 649, availability: 'In Stock', quantity: 15 },
  { vendorId: 'urban-plants-co', plantId: 'zz-plant-emerald',       price: 699, availability: 'In Stock', quantity: 12 },
  { vendorId: 'urban-plants-co', plantId: 'money-plant-golden',     price: 229, availability: 'In Stock', quantity: 50 },
  { vendorId: 'urban-plants-co', plantId: 'holy-tulsi-krishna',     price: 219, availability: 'Low Stock', quantity: 6 },

  // Garden House — +10 (15 total; base adds 5)
  { vendorId: 'garden-house', plantId: 'snake-plant-laurentii',     price: 379, availability: 'In Stock', quantity: 45 },
  { vendorId: 'garden-house', plantId: 'peace-lily-sensai',         price: 629, availability: 'In Stock', quantity: 20 },
  { vendorId: 'garden-house', plantId: 'zz-plant-emerald',         price: 599, availability: 'In Stock', quantity: 16 },
  { vendorId: 'garden-house', plantId: 'money-plant-golden',        price: 189, availability: 'In Stock', quantity: 70 },
  { vendorId: 'garden-house', plantId: 'fiddle-leaf-fig',          price: 1299, availability: 'Low Stock', quantity: 3 },
  { vendorId: 'garden-house', plantId: 'spider-plant-variegated',   price: 299, availability: 'In Stock', quantity: 35 },
  { vendorId: 'garden-house', plantId: 'calathea-medallion',        price: 749, availability: 'In Stock', quantity: 9 },
];

const PRICE_JITTER = [0, 0, 0]; // keeps re-runs stable (no randomization)

async function vendorDbIds() {
  const dbIdBySlug = {};
  // VENDORS_DATA JS ids equal their slugs — verify they exist in the DB.
  for (const v of VENDORS_DATA) {
    const { rows } = await pool.query('select id from vendors where slug = $1', [v.slug]);
    if (rows[0]) dbIdBySlug[v.id] = rows[0].id;
  }
  return dbIdBySlug;
}

async function main() {
  console.log(' greenhouse Extra vendor listings seed (reuses existing plant definitions)…');
  const dbIdBySlug = await vendorDbIds();
  const vendorSlugs = Object.keys(dbIdBySlug);
  if (vendorSlugs.length === 0) {
    console.log('⚠ No seeded vendors found — run `npm run seed --workspace backend` first.');
    process.exit(1);
  }

  const { rows: categories } = await pool.query('select id, slug from categories');
  const categoryIdBySlug = Object.fromEntries(categories.map(c => [c.slug, c.id]));

  let added = 0;
  for (const listing of EXTRA_LISTINGS) {
    const vendorDbId = dbIdBySlug[listing.vendorId];
    const plant = PLANTS_DATA.find(p => p.id === listing.plantId);
    if (!vendorDbId || !plant) continue;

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
        vendorDbId, categoryId, plant.name, plant.id, plant.description ?? null,
        listing.price + PRICE_JITTER[0],
        plant.originalPrice && plant.originalPrice > listing.price ? plant.originalPrice : null,
        AVAILABILITY_MAP[listing.availability] ?? 'in_stock', listing.quantity,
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
    const cover = plant.image ?? null;
    const images = cover ? [cover] : [];
    for (const url of GALLERY_POOL) {
      if (images.length >= 3) break;
      if (!cover || !images.some(u => u.includes(url.split('?')[0].split('/photo-')[1] ?? url))) {
        if (images.length < 3 && cover && url !== cover.split('?')[0]) images.push(url);
      }
    }
    await pool.query('delete from plant_images where plant_id = $1', [plantId]);
    for (let i = 0; i < images.length; i++) {
      await pool.query(
        'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1,$2,$3,$4)',
        [plantId, images[i], i, i === 0]
      );
    }
    added += 1;
    console.log(`   ✓ ${plant.name} @ ${listing.vendorId} — ₹${listing.price}`);
  }

  const { rows: counts } = await pool.query(
    `select v.slug, count(p.id) as plants
       from vendors v left join plants p on p.vendor_id = v.id
      group by v.slug order by plants desc`
  );
  console.log('\\n📊 Final per-vendor plant counts:');
  for (const c of counts) console.log(`   ${c.slug}: ${c.plants}`);
  console.log(`✔ ${added} extra listings ensured.`);
  await pool.end();
}

main().catch(err => { console.error(err); process.exit(1); });
