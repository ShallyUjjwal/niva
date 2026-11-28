import pg from 'pg';

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
  // Windows-locale Postgres may default to WIN1252 client encoding, which
  // chokes on emoji/₹ in the seed copy. Force UTF8 at connect time.
  options: '-c client_encoding=UTF8',
});

const users = await pool.query(
  "select id, full_name from users where email in ('asha@example.com','karan@example.com','meera@example.com')"
);
const byName = Object.fromEntries(users.rows.map(u => [u.full_name, u.id]));

const POSTS = [
  ['Asha Verma', 'story', 'My monstera finally unfurled a fenestrated leaf after 8 months! Patience (and morning misting) pays off. 🌿', 'https://images.unsplash.com/photo-1614594975525-e45190c55d0b?auto=format&fit=crop&w=1200&q=80', ['Monstera Deliciosa']],
  ['Karan Malhotra', 'inspiration', 'Turned our 6th-floor balcony into a herb station — tulsi, mint and coriander in terracotta. Total cost under ₹800.', 'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=1200&q=80', ['Krishna Tulsi']],
  ['Meera Iyer', 'tip', 'Pro tip: bottom-water your calatheas weekly and they stop getting crispy edges. Game changer for AC rooms.', 'https://images.unsplash.com/photo-1520302630591-fd1c66edc19d?auto=format&fit=crop&w=1200&q=80', ['Calathea Medallion']],
  ['Asha Verma', 'question', 'My ZZ plant has yellowing lower leaves after repotting — overwatering or transplant shock? It sits away from direct sun.', null, ['ZZ Plant']],
];

for (const [name, kind, caption, img, tags] of POSTS) {
  const uid = byName[name];
  if (!uid) { console.log('skip (no user):', name); continue; }
  await pool.query(
    'insert into community_posts (user_id, kind, caption, image_url, plant_tags) select $1, $2, $3, $4, $5 where not exists (select 1 from community_posts where caption = $3)',
    [uid, kind, caption, img, tags]
  );
}
const c = await pool.query('select count(*)::int as n from community_posts');
console.log('community posts seeded:', c.rows[0].n);
await pool.end();
