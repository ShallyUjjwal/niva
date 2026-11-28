import pg from 'pg';

// Waitlist migration (idempotent — safe to re-run):
//   waitlist_signups — customers whose society/city is outside the areas our
//     approved vendors actually serve (today: the four seeded Noida sectors).
//     Instead of hitting a dead end they leave a name + phone; ops can then
//     contact them when coverage reaches their area.
//
//   • (phone, lower(society)) is unique so a repeat signup updates nothing and
//     the API can answer "you're already on the list" honestly.
//   • status drives the ops lifecycle (waiting → contacted → converted).
//   • area_label/sector is the customer's sector when it can be derived, so
//     demand can be grouped by area rather than by free-text society name.
//
// Run:  node database/migrations/migrate-waitlist.mjs
// Needs DATABASE_URL (defaults to the embedded dev DB).

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })()),
});

async function main() {
  console.log('→ creating waitlist_signups …');
  await pool.query(`
    create table if not exists waitlist_signups (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      phone text not null,                       -- normalised to a bare 10-digit national number
      email text,
      society text not null,                     -- free text: the society may not be listed at all yet
      city text,
      sector text,                               -- e.g. 'Sector 137' when derivable from the society name
      note text,
      source text not null default 'location_modal',  -- where the capture happened
      status text not null default 'waiting'
        check (status in ('waiting', 'contacted', 'converted', 'declined')),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `);

  // One signup per person per society — a repeat submission is recognised, not
  // duplicated. Case-insensitive on the society so "ats village" == "ATS Village".
  await pool.query(`
    create unique index if not exists uq_waitlist_phone_society
      on waitlist_signups (phone, lower(society))
  `);
  await pool.query(
    'create index if not exists idx_waitlist_status on waitlist_signups (status, created_at desc)',
  );
  // Grouping demand by area is the whole point of collecting it.
  await pool.query(
    'create index if not exists idx_waitlist_society on waitlist_signups (lower(society))',
  );

  await pool.query(`
    do $$ begin
      if not exists (
        select 1 from pg_trigger where tgname = 'trg_waitlist_updated_at'
      ) then
        create trigger trg_waitlist_updated_at before update on waitlist_signups
          for each row execute function set_updated_at();
      end if;
    end $$;
  `);

  console.log('✓ waitlist migration complete');
}

main()
  .catch((err) => { console.error(err); process.exit(1); })
  .finally(() => pool.end());
