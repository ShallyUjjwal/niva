import pg from 'pg';

// 0013 — Persistent AI Garden Generation History (additive only).
//
// 0003 created garden_generations with one column per wizard answer. This
// migration adds the two things the history feature needs and nothing else:
//
//   model    the provider's model identifier, so a past design can say which
//            model produced it (provider alone is not enough).
//   answers  the complete questionnaire as JSONB — one object, forward
//            compatible with new wizard questions without another column.
//            Backfilled ONCE from the existing discrete columns, which stay
//            in place and are still written by the generation route.
//
// Plus a composite index for the history query: the user's own designs,
// newest first (user_id, created_at desc). The old single-column indexes are
// kept — dropping them would be a destructive change with no benefit.
//
// Safe to re-run: every statement is IF NOT EXISTS, and the backfill only
// touches rows whose answers object is still empty. Nothing is deleted or
// rewritten, and no unrelated table is touched.
//
// Run: node database/migrations/migrate-garden-history.mjs
// Needs DATABASE_URL (no silent localhost fallback — see database/README.md).

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => {
    throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.');
  })()),
});

async function main() {
  const { rows: table } = await pool.query(
    `select count(*)::int as n from information_schema.tables
      where table_schema = 'public' and table_name = 'garden_generations'`,
  );
  if (!table[0].n) {
    throw new Error('garden_generations does not exist — apply 0003_garden_generations first.');
  }

  console.log('📄 Adding garden_generations.model + answers ...');
  await pool.query('alter table garden_generations add column if not exists model text');
  await pool.query(
    "alter table garden_generations add column if not exists answers jsonb not null default '{}'::jsonb",
  );

  console.log('📇 Creating (user_id, created_at desc) history index ...');
  await pool.query(
    'create index if not exists idx_garden_generations_user_created on garden_generations (user_id, created_at desc)',
  );

  // Backfill answers for rows created before this column existed. The jsonb
  // object keeps only the answers that were actually recorded (nulls dropped);
  // rows with no answers at all keep '{}'.
  const { rowCount } = await pool.query(`
    update garden_generations
       set answers = jsonb_strip_nulls(jsonb_build_object(
             'spaceType', space_type,
             'sunlight', sunlight,
             'size', size,
             'maintenance', maintenance,
             'style', style,
             'budget', budget,
             'density', density
           ))
     where answers = '{}'::jsonb
       and (space_type is not null or sunlight is not null or size is not null
            or maintenance is not null or style is not null or budget is not null
            or density is not null)
  `);
  console.log(`↩️  backfilled answers for ${rowCount} existing generation(s)`);

  // Prove the shape the application now relies on.
  const { rows: cols } = await pool.query(
    `select column_name, data_type, is_nullable
       from information_schema.columns
      where table_schema = 'public' and table_name = 'garden_generations'
        and column_name in ('model', 'answers')
      order by column_name`,
  );
  const byName = Object.fromEntries(cols.map((c) => [c.column_name, c]));
  if (!byName.model || !byName.answers || byName.answers.is_nullable !== 'NO') {
    throw new Error(`garden_generations columns missing after migration: ${JSON.stringify(cols)}`);
  }

  const { rows: idx } = await pool.query(
    "select 1 from pg_indexes where schemaname = 'public' and indexname = 'idx_garden_generations_user_created'",
  );
  if (!idx[0]) throw new Error('idx_garden_generations_user_created was not created');

  console.log('✅ garden history schema ready (model, answers, user_created index)');
}

main()
  .then(() => pool.end())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌', err.message);
    process.exit(1);
  });
