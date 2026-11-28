import pg from 'pg';

// Booking status history migration (idempotent — safe to re-run):
//   vendor_service_booking_events — an append-only record of every booking
//     status transition, written by the API whenever a booking is created,
//     accepted/scheduled/progressed by its vendor, completed, rejected or
//     cancelled. The customer's "Track Booking" timeline reads these rows, so
//     the timeline shows what actually happened (with real timestamps) instead
//     of a ladder reconstructed from the current status.
//
//   Existing bookings created before this table existed are backfilled with an
//   honest, derived history: the 'requested' event from created_at, the current
//   status from updated_at (or completed_at for completed bookings). No event is
//   invented for a status the booking never reached.
//
// Run:  node database/migrations/migrate-booking-events.mjs
// Needs DATABASE_URL (defaults to the embedded dev DB).

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

// Mirrors BOOKING_EVENT_NOTES in backend/src/routes/services.routes.js.
const NOTES = {
  requested: 'Booking request submitted',
  accepted: 'Vendor confirmed the booking',
  scheduled: 'Appointment scheduled',
  on_the_way: 'Service provider on the way',
  in_progress: 'Service in progress',
  completed: 'Service completed',
  rejected: 'Booking rejected by the vendor',
  cancelled: 'Booking cancelled',
  rescheduled: 'Appointment rescheduled',
};

async function main() {
  console.log('→ creating vendor_service_booking_events …');
  await pool.query(`
    create table if not exists vendor_service_booking_events (
      id uuid primary key default gen_random_uuid(),
      booking_id uuid not null references vendor_service_bookings(id) on delete cascade,
      status booking_status not null,
      note text,
      actor_role text not null default 'system'
        check (actor_role in ('customer', 'vendor', 'admin', 'system')),
      occurred_at timestamptz not null default now()
    )
  `);
  await pool.query(`
    create index if not exists idx_vsbe_booking
      on vendor_service_booking_events (booking_id, occurred_at, id)
  `);

  // Backfill: only bookings that have no history yet.
  const { rows: pending } = await pool.query(`
    select b.id, b.status, b.created_at, b.updated_at, b.completed_at
    from vendor_service_bookings b
    where not exists (
      select 1 from vendor_service_booking_events e where e.booking_id = b.id
    )
  `);

  let backfilled = 0;
  for (const b of pending) {
    // Every booking was, by definition, requested when it was created.
    await pool.query(
      `insert into vendor_service_booking_events (booking_id, status, note, actor_role, occurred_at)
       values ($1, 'requested', $2, 'customer', $3)`,
      [b.id, NOTES.requested, b.created_at],
    );

    // A later status is only recorded when the booking actually reached it.
    // 'rejected' is a vendor action, 'cancelled' is (for the vendor-services
    // lifecycle) a customer action, everything else is a vendor transition.
    if (b.status !== 'requested') {
      const actor = b.status === 'cancelled' ? 'customer' : 'vendor';
      const at = b.status === 'completed' && b.completed_at ? b.completed_at : b.updated_at;
      await pool.query(
        `insert into vendor_service_booking_events (booking_id, status, note, actor_role, occurred_at)
         values ($1, $2, $3, $4, $5)`,
        [b.id, b.status, NOTES[b.status] || null, actor, at],
      );
    }
    backfilled += 1;
  }

  console.log(`✓ booking events migration complete (backfilled ${backfilled} booking${backfilled === 1 ? '' : 's'})`);
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => pool.end());
