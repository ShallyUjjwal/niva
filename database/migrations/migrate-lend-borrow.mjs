// Neighbour Community — Lend & Borrow schema (additive only).
//
// Why: the Community "Lend & Borrow" (Local Plant Exchange) tab was driven by
// a hardcoded array in CommunityView.jsx and its "Contact Neighbor" button only
// toggled a note saying messaging was not live. Nothing about the feature was
// ever persisted, so these tables give it a real home:
//
//   lend_listings      — what a neighbour offers / asks for, scoped to a society
//   lend_requests      — "can I borrow this?" with owner accept / decline
//   lend_conversations — one thread per (listing, requester)
//   lend_messages      — the actual neighbour-to-neighbour messages
//   users.society_id   — the community a member belongs to (server-recorded, so
//                        the backend can scope reads instead of trusting a
//                        client-supplied location)
//
// Safety: strictly additive. Every statement is IF NOT EXISTS (tables, indexes,
// the users column) and nothing is updated or deleted — re-running is a no-op
// and existing users, orders, community posts and catalog rows are untouched.
// No triggers are added (the shared set_updated_at() trigger cannot be
// created with IF NOT EXISTS), so updated_at is written by the application.
//
// Usage (from backend/):
//   npm run migrate:lend-borrow
import 'dotenv/config';
import pg from 'pg';

const connectionString = (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })());
const pool = new pg.Pool({ connectionString });

const STATEMENTS = [
  {
    name: 'users.society_id (community membership)',
    sql: `alter table users add column if not exists society_id uuid references societies(id) on delete set null`,
  },
  {
    name: 'lend_listings',
    sql: `create table if not exists lend_listings (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      society_id uuid not null references societies(id) on delete cascade,
      title text not null,
      description text,
      image_url text,
      status text not null default 'available'
        check (status in ('available', 'requested', 'reserved', 'completed')),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
  },
  {
    name: 'index lend_listings by society',
    sql: `create index if not exists lend_listings_society_idx on lend_listings (society_id, created_at desc)`,
  },
  {
    name: 'index lend_listings by owner',
    sql: `create index if not exists lend_listings_owner_idx on lend_listings (user_id)`,
  },
  {
    name: 'lend_requests',
    sql: `create table if not exists lend_requests (
      id uuid primary key default gen_random_uuid(),
      listing_id uuid not null references lend_listings(id) on delete cascade,
      requester_id uuid not null references users(id) on delete cascade,
      status text not null default 'pending'
        check (status in ('pending', 'accepted', 'declined', 'cancelled')),
      message text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
  },
  {
    // One live request per (listing, requester): a double-click or a retry can
    // never create a second pending ask. After a decline/cancel the neighbour
    // may ask again — only PENDING is unique, so history is never rewritten.
    name: 'index one pending request per member per listing',
    sql: `create unique index if not exists lend_requests_pending_uidx
          on lend_requests (listing_id, requester_id) where status = 'pending'`,
  },
  {
    name: 'index lend_requests by requester',
    sql: `create index if not exists lend_requests_requester_idx on lend_requests (requester_id, created_at desc)`,
  },
  {
    name: 'lend_conversations',
    sql: `create table if not exists lend_conversations (
      id uuid primary key default gen_random_uuid(),
      listing_id uuid not null references lend_listings(id) on delete cascade,
      requester_id uuid not null references users(id) on delete cascade,
      owner_id uuid not null references users(id) on delete cascade,
      created_at timestamptz not null default now(),
      unique (listing_id, requester_id)
    )`,
  },
  {
    name: 'index lend_conversations by participant',
    sql: `create index if not exists lend_conversations_participants_idx
          on lend_conversations (owner_id, requester_id)`,
  },
  {
    name: 'lend_messages',
    sql: `create table if not exists lend_messages (
      id uuid primary key default gen_random_uuid(),
      conversation_id uuid not null references lend_conversations(id) on delete cascade,
      sender_id uuid not null references users(id) on delete cascade,
      body text not null check (char_length(body) between 1 and 1000),
      created_at timestamptz not null default now()
    )`,
  },
  {
    name: 'index lend_messages by conversation',
    sql: `create index if not exists lend_messages_conversation_idx
          on lend_messages (conversation_id, created_at)`,
  },
];

let created = 0;
for (const s of STATEMENTS) {
  const before = await probeExists(s.sql);
  await pool.query(s.sql);
  const after = await probeExists(s.sql);
  const didSomething = before !== after;
  if (didSomething) created++;
  console.log(`  ${didSomething ? '+' : '·'} ${s.name}${didSomething ? '' : ' (already present)'}`);
}

// ALTER TABLE ... ADD COLUMN IF NOT EXISTS reports success either way, so the
// column check above is what tells us whether anything actually happened.
async function probeExists(sql) {
  if (/alter table/i.test(sql)) {
    const { rows } = await pool.query(
      `select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'users' and column_name = 'society_id'`,
    );
    return !!rows[0];
  }
  const nameMatch = sql.match(/(?:table|index) if not exists (\w+)/i);
  if (!nameMatch) return null;
  const name = nameMatch[1];
  const { rows } = await pool.query(
    `select to_regclass($1) is not null as present`,
    [`public.${name}`],
  );
  return !!rows[0].present;
}

console.log(`\nDone — ${created} change(s) applied. Nothing was updated or deleted; re-running is a no-op.`);
await pool.end();
