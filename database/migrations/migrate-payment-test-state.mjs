import pg from 'pg';

// Payment-state migration (idempotent — safe to re-run):
//
//   • Adds `test` to the payment_status enum. Test-mode checkouts are
//     simulated: they must NOT be recorded as `paid`, because nothing was
//     charged and `paid` is what the admin dashboard counts as revenue.
//   • Converts historical test-mode rows (`payment_reference like 'test_%'`
//     with status paid/refunded) to `test`. Those rows came from the old
//     behaviour that marked non-COD checkouts paid without a gateway; the
//     money was never collected, so `paid`/`refunded` were both fabricated.
//
// This migration never touches rows without a `test_` reference, so a real
// gateway's payments are unaffected.
//
// Run:  node database/migrations/migrate-payment-test-state.mjs
// Needs DATABASE_URL (defaults to the embedded dev DB).

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

async function main() {
  // ALTER TYPE ... ADD VALUE cannot be used in the same transaction that uses
  // the new value, so it runs as its own autocommitted statement (pg sends
  // each query separately unless a transaction is opened explicitly).
  console.log('→ adding payment_status value "test" …');
  await pool.query("alter type payment_status add value if not exists 'test'");

  const converted = await pool.query(`
    update orders
       set payment_status = 'test'
     where payment_status in ('paid', 'refunded')
       and payment_reference like 'test\\_%' escape '\\'
     returning id
  `);
  console.log(`✓ converted ${converted.rowCount} historical test-mode payment row(s) to 'test'`);

  const remaining = await pool.query(`
    select payment_status, count(*)::int as n
      from orders
     where payment_reference like 'test\\_%' escape '\\'
     group by 1 order by 1
  `);
  console.log('  test-reference rows now:', remaining.rows);

  console.log('✓ payment_state migration complete');
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => pool.end());
