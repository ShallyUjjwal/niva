// Idempotently materialize the existing Seeds + Pots catalog items as real
// rows in the `plants` table under the Seeds / Pots categories.
//
// Why: fixes 8/9 add Seeds and Pots to the category system, but filters and
// vendor flows had zero products to show. This script inserts the same items
// the frontend mock data ships with (SEEDS_DATA / POTS_AND_SUPPLIES), so the
// unified experience matches the original NIVA content 1:1.
//
// Safety: purely additive. It only INSERTs when a row with the same vendor +
// slug does not already exist, so re-running never duplicates. It never
// updates or deletes anything, and touching it does not affect any other
// table (users, orders, cart, wishlist, reviews, community posts, garden…).
//
// Usage:
//   npm run seed:seeds-pots     (from server/, after the API/db is up)
import 'dotenv/config';
import pg from 'pg';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://niva:niva@localhost:5433/niva',
  options: '-c client_encoding=UTF8',
});

// Items must live under a real vendor store to satisfy the FK and appear in
// the marketplace. The Potting Shed is NIVA's dedicated supplies store.
const HOST_VENDOR_EMAIL = 'pottingshed@niva.com';

const SEEDS = [
  { slug: 'seed-sweet-basil', name: 'Italian Sweet Basil Seeds', price: 149,
    image: 'https://images.unsplash.com/photo-1598880940371-c756e015fea1?auto=format&fit=crop&w=800&q=80',
    description: 'Aromatic broad leaves for homemade pesto, pastas, and pizzas. Fresh, non-hybrid heirloom seeds sourced from organic farms in Himachal.' },
  { slug: 'seed-cherry-tomato', name: 'Balcony Cherry Tomato Seeds (Sweet Red)', price: 179,
    image: 'https://images.unsplash.com/photo-1592150621744-aca64f48394a?auto=format&fit=crop&w=800&q=80',
    description: 'Bite-sized sweet red cluster tomatoes bred for apartment balconies and container growing. Prolific yield from a single compact bush.' },
  { slug: 'seed-marigold-genda', name: 'African Dwarf Marigold (Genda)', price: 129,
    image: 'https://images.unsplash.com/photo-1508615039623-a25605d2b022?auto=format&fit=crop&w=800&q=80',
    description: 'Rich orange pom-pom blossoms that naturally repel garden pests and mosquitoes while providing fresh flowers for daily pooja and festive garlands.' },
  { slug: 'seed-coriander-dhania', name: 'Aromatic Desi Coriander (Dhania)', price: 99,
    image: 'https://images.unsplash.com/photo-1598880940371-c756e015fea1?auto=format&fit=crop&w=800&q=80',
    description: 'High-essential-oil desi dhania variety that gives multiple harvests. Never buy chemical-laden supermarket coriander again.' },
  { slug: 'seed-microgreens-combo', name: '7-Day Microgreens Superfood Kit', price: 249,
    image: 'https://images.unsplash.com/photo-1584589167171-541ce45f1eea?auto=format&fit=crop&w=800&q=80',
    description: 'Grow dense, crunchy superfood greens on your kitchen counter using just water or coco peat. Packed with vitamins C, E, and K.' },
];

const POTS = [
  { slug: 'pot-terracotta-fluted', name: 'Artisan Ribbed Terracotta Planter (8 Inch)', price: 499,
    image: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=800&q=80',
    description: 'Allows plant roots to breathe and prevents over-watering root rot. Features a classic matte ribbed texture.' },
  { slug: 'pot-ceramic-sage-nordic', name: 'Nordic Sage Matte Ceramic Pot with Brass Stand', price: 799,
    image: 'https://images.unsplash.com/photo-1545241047-6083a3684587?auto=format&fit=crop&w=800&q=80',
    description: 'Elevates your plants to eye level. Heavyweight ceramic with a satin-smooth muted sage green glaze.' },
  { slug: 'soil-organic-potting-mix', name: 'NIVA Forest-Blend Potting Mix (5 KG)', price: 299,
    image: 'https://images.unsplash.com/photo-1598880940371-c756e015fea1?auto=format&fit=crop&w=800&q=80',
    description: 'Engineered specially for high-rise apartment balconies. 60% lighter than regular red soil with superior moisture retention and aeration.' },
  { slug: 'stand-tiered-metal-black', name: '3-Tier Curved Balcony Plant Stand (Matte Black)', price: 1199,
    image: 'https://images.unsplash.com/photo-1592150621744-aca64f48394a?auto=format&fit=crop&w=800&q=80',
    description: 'Maximizes vertical space in compact balconies. Weather-resistant finish handles scorching sun and monsoon rains without rusting.' },
];

async function categoryIdBySlug(slug) {
  const { rows } = await pool.query('select id from categories where slug = $1', [slug]);
  if (!rows[0]) throw new Error(`Category "${slug}" not found — run the main schema/seed first.`);
  return rows[0].id;
}

async function hostVendor() {
  const { rows } = await pool.query(
    `select v.id, v.user_id, u.email from vendors v join users u on u.id = v.user_id where u.email = $1`,
    [HOST_VENDOR_EMAIL]
  );
  if (!rows[0]) throw new Error(`Host vendor ${HOST_VENDOR_EMAIL} not found — run the main seed first.`);
  return rows[0];
}

async function insertItem(vendor, categoryId, item, qty) {
  // plants has unique (vendor_id, slug) — ON CONFLICT keeps this idempotent.
  const { rows } = await pool.query(
    `insert into plants (vendor_id, category_id, name, slug, description, price,
                         availability, quantity, indoor_outdoor)
     values ($1, $2, $3, $4, $5, $6, 'in_stock', $7, 'indoor')
     on conflict (vendor_id, slug) do nothing
     returning id`,
    [vendor.id, categoryId, item.name, item.slug, item.description, item.price, qty]
  );
  if (rows[0] && item.image) {
    await pool.query(
      'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1, $2, 0, true)',
      [rows[0].id, item.image]
    );
  }
  return rows[0] ? 'inserted' : 'already present';
}

const seedsCat = await categoryIdBySlug('seeds');
const potsCat = await categoryIdBySlug('pots');
const vendor = await hostVendor();

let inserted = 0;
for (const item of SEEDS) {
  const r = await insertItem(vendor, seedsCat, item, 40);
  console.log(`  ${r === 'inserted' ? '🌱' : '·'} seeds / ${item.slug}: ${r}`);
  if (r === 'inserted') inserted++;
}
for (const item of POTS) {
  const r = await insertItem(vendor, potsCat, item, 25);
  console.log(`  ${r === 'inserted' ? '🪴' : '·'} pots / ${item.slug}: ${r}`);
  if (r === 'inserted') inserted++;
}

console.log(`\nDone — ${inserted} new catalog item(s) under The Potting Shed. Existing data untouched.`);
await pool.end();
