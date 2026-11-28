import pg from 'pg';

// Orders follow-up migration (idempotent — safe to re-run):
//  1. order_events       — chronological fulfilment history per order, so
//                          confirmation/tracking show REAL statuses only.
//  2. orders.delivery_slot — customer-chosen delivery window snapshot.
//  3. orders.client_reference — checkout idempotency key so a repeated
//                          submission can never create a duplicate order.
//  4. Backfill a minimal event history for orders placed before this
//     migration (created_at → 'pending', plus current status if it moved).
//  5. Order money breakdown — delivery_fee / discount_amount /
//     installation_fee columns so the displayed checkout total and the
//     persisted order total are computed from the same stored numbers.
//     Defaults keep every pre-existing row readable: old orders stored
//     total == subtotal, so a zero-fee breakdown is consistent with them.

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

async function main() {
  console.log('→ creating order_events …');
  await pool.query(`
    create table if not exists order_events (
      id uuid primary key default gen_random_uuid(),
      order_id uuid not null references orders(id) on delete cascade,
      status order_status not null,
      note text,
      occurred_at timestamptz not null default now()
    )
  `);
  await pool.query('create index if not exists idx_order_events_order on order_events (order_id, occurred_at)');

  console.log('→ adding orders.delivery_slot / orders.client_reference …');
  await pool.query('alter table orders add column if not exists delivery_slot text');
  await pool.query('alter table orders add column if not exists client_reference text');
  // One checkout splits into one order PER VENDOR, all carrying the same
  // client_reference — idempotency must therefore be unique per
  // (customer, reference, vendor). The old per-(customer, reference) index
  // made every multi-vendor checkout fail with a unique violation.
  await pool.query('drop index if exists uq_orders_customer_client_ref');
  await pool.query(`
    create unique index if not exists uq_orders_customer_client_ref
      on orders (customer_id, client_reference, vendor_id)
      where client_reference is not null
  `);

  console.log('→ adding orders.delivery_fee / discount_amount / installation_fee …');
  await pool.query(`
    alter table orders
      add column if not exists delivery_fee numeric(10,2) not null default 0,
      add column if not exists discount_amount numeric(10,2) not null default 0,
      add column if not exists installation_fee numeric(10,2) not null default 0
  `);

  console.log('→ backfilling events for pre-existing orders …');
  await pool.query(`
    insert into order_events (order_id, status, note, occurred_at)
    select o.id, 'pending', 'Order placed', o.created_at
    from orders o
    where not exists (select 1 from order_events e where e.order_id = o.id)
  `);
  await pool.query(`
    insert into order_events (order_id, status, note, occurred_at)
    select o.id, o.status, 'Current status (backfilled)', o.updated_at
    from orders o
    where o.status <> 'pending'
      and not exists (
        select 1 from order_events e where e.order_id = o.id and e.status = o.status
      )
  `);

  console.log('✓ orders migration complete');
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => pool.end());
