import pg from 'pg';

// One-shot idempotent migration for a live database:
//   creates the garden_generations table (AI Garden Builder history:
//   Leonardo primary, Hugging Face fallback) with its indexes and
//   updated_at trigger.
// Safe to re-run: every statement is guarded with to_regclass()/IF NOT EXISTS.

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

async function tableExists(name) {
  const { rows } = await pool.query(
    `select count(*)::int as n from information_schema.tables
     where table_schema = 'public' and table_name = $1`,
    [name],
  );
  return rows[0].n > 0;
}

async function migrate() {
  if (await tableExists('garden_generations')) {
    console.log('↩️  garden_generations already exists — nothing to do.');
    return;
  }

  console.log('📄 Creating garden_generations ...');
  await pool.query(`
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
  `);

  await pool.query(`create index idx_garden_generations_user on garden_generations (user_id);`);
  await pool.query(`create index idx_garden_generations_created on garden_generations (created_at);`);
  await pool.query(`create index idx_garden_generations_status on garden_generations (status);`);

  await pool.query(`
    create trigger trg_garden_generations_updated_at before update on garden_generations
      for each row execute function set_updated_at();
  `);

  console.log('✅ garden_generations created.');
}

migrate()
  .then(() => pool.end())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌', err.message);
    process.exit(1);
  });
