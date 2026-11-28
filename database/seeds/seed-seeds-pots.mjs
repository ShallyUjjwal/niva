// Idempotently materialize the NIVA Seeds + Pots demo catalog as real rows in
// the `plants` table under the Seeds / Pots categories.
//
// Why: the Shop offers Plants | Seeds | Pots, but the categories and rows were
// never created, so the tabs had nothing real to show. This seeds the same demo
// items the old static catalogs carried — now as ordinary catalog rows owned by
// The Potting Shed, priced and stocked in PostgreSQL.
//
// Safety: purely additive. It only INSERTs when a row with the same vendor +
// slug does not already exist, so re-running never duplicates or overwrites a
// product. It never updates or deletes anything, and it touches no other table
// (users, orders, cart, wishlist, reviews, community posts, garden…).
//
// Prerequisites: `npm run migrate:shop-categories` (adds the categories) and
// the main demo seed (creates The Potting Shed vendor).
//
// Usage (from backend/):
//   npm run seed:seeds-pots
import 'dotenv/config';
import pg from 'pg';
import { availabilityForQty } from '../../backend/src/catalog/availability.js';

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
  options: '-c client_encoding=UTF8',
});

// Items must live under a real vendor store to satisfy the FK and appear in
// the marketplace. The Potting Shed is NIVA's dedicated supplies store.
const HOST_VENDOR_EMAIL = 'pottingshed@niva.com';

// Attributes are the same facts the old static cards displayed; ShopView's
// seed-type / material filters read them (seedType, materialGroup).
const SEEDS = [
  {
    slug: 'seed-sweet-basil',
    name: 'Italian Sweet Basil Seeds',
    price: 149,
    image: 'https://images.unsplash.com/photo-1598880940371-c756e015fea1?auto=format&fit=crop&w=800&q=80',
    description: 'Aromatic broad leaves for homemade pesto, pastas, and pizzas. Fresh, non-hybrid heirloom seeds sourced from organic farms in Himachal.',
    attributes: {
      botanicalName: 'Ocimum basilicum',
      seedType: 'Herbs',
      seedCount: '150+ Open Pollinated Seeds',
      germinationPeriod: '5–8 Days',
      difficulty: 'Beginner',
      growingSeason: 'All Year Round (Best Feb–Oct)',
      sunlight: '4–6 Hours Direct Sun',
      expectedHarvest: '45 Days after sowing',
      containerSuitability: 'Pots 6" or larger / Window Boxes',
      badges: ['High Germination 90%', 'Kitchen Essential', 'Pesto Ready'],
    },
  },
  {
    slug: 'seed-cherry-tomato',
    name: 'Balcony Cherry Tomato Seeds (Sweet Red)',
    price: 179,
    image: 'https://images.unsplash.com/photo-1592150621744-aca64f48394a?auto=format&fit=crop&w=800&q=80',
    description: 'Bite-sized sweet red cluster tomatoes bred for apartment balconies and container growing. Prolific yield from a single compact bush.',
    attributes: {
      botanicalName: 'Solanum lycopersicum var. cerasiforme',
      seedType: 'Vegetables',
      seedCount: '50+ Premium Non-GMO Seeds',
      germinationPeriod: '6–10 Days',
      difficulty: 'Easy',
      growingSeason: 'Aug–Nov & Jan–March',
      sunlight: '6+ Hours Direct Sun',
      expectedHarvest: '65–75 Days',
      containerSuitability: '10" to 12" Pot with Bamboo Stake',
      badges: ['High Yield', 'Super Sweet Fruit', 'Balcony Dwarf'],
    },
  },
  {
    slug: 'seed-marigold-genda',
    name: 'African Dwarf Marigold (Genda)',
    price: 129,
    image: 'https://images.unsplash.com/photo-1508615039623-a25605d2b022?auto=format&fit=crop&w=800&q=80',
    description: 'Rich orange pom-pom blossoms that naturally repel garden pests and mosquitoes while providing fresh flowers for daily pooja and festive garlands.',
    attributes: {
      botanicalName: 'Tagetes erecta',
      seedType: 'Flowers',
      seedCount: '80+ Easy-Grow Seeds',
      germinationPeriod: '5–7 Days',
      difficulty: 'Beginner',
      growingSeason: 'Sep–Nov & Jan–Feb',
      sunlight: '5–6 Hours Direct Sun',
      expectedHarvest: '50–60 Days',
      containerSuitability: '6" to 8" Pots / Bedding Borders',
      badges: ['Pest Repelling', 'Festive Favourite', 'Fast Bloom'],
    },
  },
  {
    slug: 'seed-coriander-dhania',
    name: 'Aromatic Desi Coriander (Dhania)',
    price: 99,
    image: 'https://images.unsplash.com/photo-1598880940371-c756e015fea1?auto=format&fit=crop&w=800&q=80',
    description: 'High-essential-oil desi dhania variety that gives multiple harvests. Never buy chemical-laden supermarket coriander again.',
    attributes: {
      botanicalName: 'Coriandrum sativum',
      seedType: 'Herbs',
      seedCount: '200+ Split Seeds',
      germinationPeriod: '7–10 Days',
      difficulty: 'Beginner',
      growingSeason: 'All Year Round (Avoid Peak Summer)',
      sunlight: '3–4 Hours Morning Sun',
      expectedHarvest: '30–40 Days',
      containerSuitability: '6" Pots / Window Planters',
      badges: ['Multiple Cuts', 'Kitchen Essential', 'High Aroma'],
    },
  },
  {
    slug: 'seed-microgreens-combo',
    name: '7-Day Microgreens Superfood Kit',
    price: 249,
    image: 'https://images.unsplash.com/photo-1584589167171-541ce45f1eea?auto=format&fit=crop&w=800&q=80',
    description: 'Grow dense, crunchy superfood greens on your kitchen counter using just water or coco peat. Packed with vitamins C, E, and K.',
    attributes: {
      seedType: 'Microgreens',
      seedCount: '2 Growing Trays + Seeds',
      germinationPeriod: '3–5 Days',
      difficulty: 'Unkillable',
      growingSeason: 'All Year Round (Indoors)',
      sunlight: 'Bright Indirect Light',
      expectedHarvest: '7–12 Days',
      containerSuitability: 'Included Shallow Trays',
      badges: ['7-Day Harvest', 'Indoor Growing', 'Superfood Mix'],
    },
  },
];

const POTS = [
  {
    slug: 'pot-terracotta-fluted',
    name: 'Artisan Ribbed Terracotta Planter (8 Inch)',
    price: 499,
    size: '8 Inch',
    image: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=800&q=80',
    description: 'Allows plant roots to breathe and prevents over-watering root rot. Features a classic matte ribbed texture.',
    attributes: {
      material: 'Natural High-Fired Earthen Terracotta',
      materialGroup: 'terracotta',
      drainageHole: true,
      matchingSaucer: true,
      badges: ['Handcrafted in Khurja', 'Natural Porous Clay'],
    },
  },
  {
    slug: 'pot-ceramic-sage-nordic',
    name: 'Nordic Sage Matte Ceramic Pot with Brass Stand',
    price: 799,
    size: '7 Inch + Stand',
    image: 'https://images.unsplash.com/photo-1545241047-6083a3684587?auto=format&fit=crop&w=800&q=80',
    description: 'Elevates your plants to eye level. Heavyweight ceramic with a satin-smooth muted sage green glaze.',
    attributes: {
      material: 'Glazed Stoneware + Rustproof Metal Stand',
      materialGroup: 'ceramic',
      drainageHole: true,
      matchingSaucer: false,
      badges: ['Luxury Finish', 'Includes Elevated Stand'],
    },
  },
  {
    slug: 'soil-organic-potting-mix',
    name: 'NIVA Forest-Blend Potting Mix (5 KG)',
    price: 299,
    size: '5 KG',
    image: 'https://images.unsplash.com/photo-1598880940371-c756e015fea1?auto=format&fit=crop&w=800&q=80',
    description: 'Engineered specially for high-rise apartment balconies. 60% lighter than regular red soil with superior moisture retention and aeration.',
    attributes: {
      material: 'Coco Peat + Vermicompost + Perlite + Neem Khali + Biochar',
      materialGroup: 'coco',
      drainageHole: false,
      matchingSaucer: false,
      badges: ['100% Organic', 'Pest Shield Packed', 'Soil-less & Lightweight'],
    },
  },
  {
    slug: 'stand-tiered-metal-black',
    name: '3-Tier Curved Balcony Plant Stand (Matte Black)',
    price: 1199,
    size: '3 Tier',
    image: 'https://images.unsplash.com/photo-1592150621744-aca64f48394a?auto=format&fit=crop&w=800&q=80',
    description: 'Maximizes vertical space in compact balconies. Weather-resistant finish handles scorching sun and monsoon rains without rusting.',
    attributes: {
      material: 'Heavy Gauge Powder-Coated Iron',
      materialGroup: 'iron',
      drainageHole: false,
      matchingSaucer: false,
      badges: ['Rustproof 5-Year Guarantee', 'Holds up to 9 Pots'],
    },
  },
];

async function categoryIdBySlug(slug) {
  const { rows } = await pool.query('select id from categories where slug = $1', [slug]);
  if (!rows[0]) {
    throw new Error(
      `Category "${slug}" not found — run "npm run migrate:shop-categories" (and the main schema/seed) first.`,
    );
  }
  return rows[0].id;
}

async function hostVendor() {
  const { rows } = await pool.query(
    `select v.id, v.user_id, u.email from vendors v join users u on u.id = v.user_id where u.email = $1`,
    [HOST_VENDOR_EMAIL],
  );
  if (!rows[0]) throw new Error(`Host vendor ${HOST_VENDOR_EMAIL} not found — run the main seed first.`);
  return rows[0];
}

async function insertItem(vendor, categoryId, item, qty) {
  // plants has unique (vendor_id, slug) — ON CONFLICT keeps this idempotent.
  // Availability is DERIVED from the unit count (one shared band rule), so a
  // small seed pack can never be seeded as "In Stock" with 2 units left.
  const { rows } = await pool.query(
    `insert into plants (vendor_id, category_id, name, slug, description, price,
                         availability, quantity, size, indoor_outdoor, attributes)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, null, $10::jsonb)
     on conflict (vendor_id, slug) do nothing
     returning id`,
    [
      vendor.id, categoryId, item.name, item.slug, item.description, item.price,
      availabilityForQty(qty), qty, item.size || null, JSON.stringify(item.attributes || {}),
    ],
  );
  if (rows[0] && item.image) {
    await pool.query(
      'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1, $2, 0, true)',
      [rows[0].id, item.image],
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
