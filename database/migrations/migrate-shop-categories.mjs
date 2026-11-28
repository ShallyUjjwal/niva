// Add the Seeds and Pots shop categories.
//
// Why: the unified Shop page offers Plants | Seeds | Pots, but the categories
// table only shipped plant categories, so there was nothing for seeds/pots
// rows to point at and `seed:seeds-pots` failed with "Category not found".
//
// Safety: additive only — two INSERTs with ON CONFLICT (slug) DO NOTHING.
// No table is altered, no row is updated or deleted, and re-running is a no-op.
//
// Usage (from backend/):
//   npm run migrate:shop-categories
// then:
//   npm run seed:seeds-pots
import 'dotenv/config';
import pg from 'pg';

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

const CATEGORIES = [
  {
    name: 'Seeds',
    slug: 'seeds',
    description: 'Vegetable, herb and flower seeds for balcony and kitchen growing.',
    icon: '🌱',
    sort_order: 9,
  },
  {
    name: 'Pots & Supplies',
    slug: 'pots',
    description: 'Planters, potting mix and stands that go with your plants.',
    icon: '🪴',
    sort_order: 10,
  },
];

let inserted = 0;
for (const c of CATEGORIES) {
  const { rows } = await pool.query(
    `insert into categories (name, slug, description, icon, sort_order)
     values ($1, $2, $3, $4, $5)
     on conflict (slug) do nothing
     returning id`,
    [c.name, c.slug, c.description, c.icon, c.sort_order],
  );
  if (rows[0]) {
    inserted++;
    console.log(`  + category ${c.slug} (${c.name})`);
  } else {
    console.log(`  · category ${c.slug} already present`);
  }
}

console.log(`\nDone — ${inserted} new shop categor${inserted === 1 ? 'y' : 'ies'} added. Existing rows untouched.`);
await pool.end();
