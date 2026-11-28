// =====================================================================
// Waitlist routes — /api/waitlist
//
// Coverage today is the areas our approved vendors actually serve (the four
// seeded Noida sectors). A customer outside them used to hit a dead end:
// they could pick a location but nothing could be delivered or booked. This
// endpoint turns that dead end into a signup, so the demand is captured
// instead of lost.
//
//   POST /api/waitlist          — public: join the list for a society
//
// Design notes:
//   • Public and unauthenticated on purpose — the people we cannot serve are
//     exactly the ones least likely to have an account. Guarded by a per-IP
//     rate limiter instead.
//   • (phone, lower(society)) is unique, so a repeat submission is recognised
//     and answered with "you're already on the list" rather than duplicated.
//   • The response carries a REAL queue position (count of earlier waiting
//     signups for the same society), not an invented "you're #1,000".
//   • `sector` is derived server-side from the served area labels, so demand
//     can be grouped by area even when the society is free text.
// =====================================================================
import { Router } from 'express';
import { pool } from '../db.js';
import { ah } from '../middleware/auth.js';
import { waitlistLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Where a capture happened — a closed set so the column stays groupable.
const SOURCES = new Set(['location_modal', 'services_view', 'explore', 'booking', 'footer']);

// Normalise an Indian mobile number to its bare 10-digit national form.
// Accepts "9876543210", "+91 98765 43210", "098765-43210". Returns null when
// the input cannot be a real mobile number (Indian mobiles start 6-9).
function normalisePhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  let national = digits;
  if (national.length === 12 && national.startsWith('91')) national = national.slice(2);
  else if (national.length === 11 && national.startsWith('0')) national = national.slice(1);
  return /^[6-9]\d{9}$/.test(national) ? national : null;
}

// Best-effort "which sector is this society in" — matches the society name
// against the area labels vendors actually serve. Null when nothing matches
// (i.e. the customer really is outside current coverage).
async function deriveSector(society) {
  // Longest label first so a specific area wins over a broader one that
  // happens to be its prefix. DISTINCT happens in the subquery because
  // Postgres rejects an ORDER BY expression that is not in a DISTINCT
  // select list.
  const { rows } = await pool.query(
    `select area_label
       from (select distinct area_label from service_areas) a
      order by length(area_label) desc`,
  );
  const needle = String(society).toLowerCase();
  const hit = rows.find((r) => needle.includes(String(r.area_label).toLowerCase()));
  return hit ? hit.area_label : null;
}

// ---------------------------------------------------------------------------
// POST /api/waitlist — join the waitlist for a society/area we don't serve.
// ---------------------------------------------------------------------------
router.post('/', waitlistLimiter, ah(async (req, res) => {
  const b = req.body || {};

  const name = String(b.name ?? '').trim();
  if (name.length < 2 || name.length > 120) {
    return res.status(400).json({ error: 'Please enter your name (2–120 characters).' });
  }

  const phone = normalisePhone(b.phone);
  if (!phone) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
  }

  const society = String(b.society ?? '').trim();
  if (society.length < 2 || society.length > 160) {
    return res.status(400).json({ error: 'Please tell us your society or locality (2–160 characters).' });
  }

  const email = b.email ? String(b.email).trim().slice(0, 160) : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'That email address does not look right.' });
  }

  const city = b.city ? String(b.city).trim().slice(0, 80) : null;
  const note = b.note ? String(b.note).trim().slice(0, 500) : null;
  const source = SOURCES.has(b.source) ? b.source : 'location_modal';
  const sector = await deriveSector(society);

  // Insert, or recognise the existing signup. `on conflict do nothing`
  // targets the (phone, lower(society)) unique index, so a repeat is a
  // no-op that returns no row — we then read the original back.
  const inserted = await pool.query(
    `insert into waitlist_signups (name, phone, email, society, city, sector, note, source)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict do nothing
     returning id, society, city, sector, created_at`,
    [name, phone, email, society, city, sector, note, source],
  );

  let row = inserted.rows[0];
  const alreadyOnList = !row;
  if (alreadyOnList) {
    const { rows } = await pool.query(
      `select id, society, city, sector, created_at
         from waitlist_signups
        where phone = $1 and lower(society) = lower($2)`,
      [phone, society],
    );
    row = rows[0];
    if (!row) {
      // Should not happen (the unique index guarantees it) — never invent a
      // success we cannot back with a row.
      return res.status(500).json({ error: 'Could not record your signup. Please try again.' });
    }
  }

  // Real position: how many waiting signups for this society sort strictly
  // before this one (1-based), plus the total waiting here. The ordering is
  // (created_at, id) rather than created_at alone because node rounds the
  // timestamp to whole milliseconds (Postgres keeps microseconds), so
  // comparing against the value we got back would drop the row itself and
  // report a position one too low. Aggregate counts only — no other
  // customer's data leaks.
  const { rows: waitRows } = await pool.query(
    `select count(*)::int as waiting
       from waitlist_signups
      where lower(society) = lower($1) and status = 'waiting'`,
    [society],
  );
  const { rows: aheadRows } = await pool.query(
    `select count(*)::int as ahead
       from waitlist_signups
      where lower(society) = lower($1) and status = 'waiting'
        and (created_at, id) < ($2, $3)`,
    [society, row.created_at, row.id],
  );

  res.status(alreadyOnList ? 200 : 201).json({
    ok: true,
    id: row.id,
    alreadyOnList,
    society: row.society,
    city: row.city,
    sector: row.sector,
    queuePosition: (aheadRows[0]?.ahead || 0) + 1,
    waitingInArea: waitRows[0]?.waiting || 1,
  });
}));

export default router;
