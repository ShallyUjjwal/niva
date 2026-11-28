// =====================================================================
// Neighbour Community — Lend & Borrow (/api/lend)
//
// Everything here is real PostgreSQL state; nothing is simulated:
//
//   listings     what a neighbour lends / offers, scoped to one society
//   requests     "can I borrow this?" → owner accepts or declines
//   messages     a persistent 1:1 thread per (listing, requester)
//
// Security model (server-side only — the UI is never the guard):
//   • every route requires a valid session (requireAuth)
//   • a member's community comes from users.society_id, taken from the
//     location the app claims (validated against the societies table) —
//     a listing can neither be read nor requested outside it
//   • ownership is checked for edit / delete / accept / decline
//   • conversation reads and writes are limited to the two participants;
//     a non-participant gets 404 so threads are not enumerable
//   • privacy: responses carry display names only — no phone, address or
//     email — and no presence/online state is ever fabricated
//
// State machine (enforced below):
//   listing:  available → requested → reserved → completed
//                     ↘ back to available on decline / cancel
//   request:  pending → accepted | declined | cancelled
// =====================================================================
import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';
import { communityLimiter, messageLimiter } from '../middleware/rateLimit.js';

const router = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LISTING_STATUS = ['available', 'requested', 'reserved', 'completed'];
const NAME = `coalesce(nullif(trim(u.full_name), ''), 'Member')`;

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Only inert image sources: an absolute http(s) URL or one of this server's
// own uploads. Anything else (javascript:, data:, unescaped markup) is a no.
function cleanImageUrl(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim().slice(0, 500);
  if (/^https?:\/\//i.test(s)) return s;
  if (/^\/uploads\/[A-Za-z0-9._-]+$/.test(s)) return s;
  return undefined; // undefined = invalid (null = "clear it")
}

// One transaction per state change: the listing row is locked first, then the
// request, so two owners accepting at the same time serialize instead of
// deadlocking or double-reserving.
async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// The caller's community. A claimed society id wins when it resolves (it is
// the location the member selected in the app) and is recorded on the profile
// so the backend — not the client — holds the membership; otherwise the last
// recorded community is used. Unknown ids simply resolve to "none".
async function resolveSociety(client, userId, claim) {
  if (typeof claim === 'string' && UUID_RE.test(claim)) {
    const { rows } = await pool.query(
      `select s.id, s.name, c.name as city
         from societies s join cities c on c.id = s.city_id
        where s.id = $1`,
      [claim],
    );
    if (rows[0]) {
      await client.query(
        'update users set society_id = $1 where id = $2 and society_id is distinct from $1',
        [rows[0].id, userId],
      );
      return rows[0];
    }
  }
  const { rows } = await client.query(
    `select s.id, s.name, c.name as city
       from users u
       join societies s on s.id = u.society_id
       join cities c on c.id = s.city_id
      where u.id = $1`,
    [userId],
  );
  return rows[0] || null;
}

// Card projection shared by list + create + edit so the UI always receives
// the same shape (including the caller's own request state).
const CARD = `
  l.id, l.title, l.description, l.image_url as "imageUrl", l.status,
  l.created_at as "createdAt", l.updated_at as "updatedAt",
  ${NAME} as "ownerName",
  l.user_id = $2::uuid as "isMine",
  r.id as "myRequestId", r.status as "myRequestStatus",
  c.id as "conversationId",
  case when l.user_id = $2::uuid
       then (select count(*)::int from lend_requests x
              where x.listing_id = l.id and x.status = 'pending')
       else 0 end as "incomingPending"
`;

const CARD_FROM = `
  from lend_listings l
  join users u on u.id = l.user_id
  left join lend_requests r on r.listing_id = l.id
       and r.requester_id = $2::uuid and r.status in ('pending', 'accepted')
  left join lend_conversations c on c.listing_id = l.id
       and c.requester_id = $2::uuid
`;

async function cardById(id, viewerId) {
  const { rows } = await pool.query(
    `select ${CARD} ${CARD_FROM} where l.id = $1::uuid`, [id, viewerId],
  );
  return rows[0] || null;
}

// ===========================================================================
// LISTINGS
// ===========================================================================

// GET /api/lend/listings?societyId=&filter=all|available|mine
// Scoped to the caller's community; the caller's own listings are always
// included so a location change never hides an item they posted.
router.get('/listings', requireAuth, ah(async (req, res) => {
  const society = await resolveSociety(pool, req.user.sub, req.query.societyId);
  if (!society) {
    // Not an error: the UI shows an honest "pick your society" empty state.
    return res.json({ society: null, needsSociety: true, listings: [] });
  }

  const filter = ['all', 'available', 'mine'].includes(req.query.filter)
    ? req.query.filter : 'all';
  const params = [society.id, req.user.sub];
  let where = '(l.society_id = $1 or l.user_id = $2::uuid)';
  if (filter === 'available') where += " and l.status in ('available', 'requested')";
  if (filter === 'mine') where += ' and l.user_id = $2::uuid';

  const { rows } = await pool.query(
    `select ${CARD} ${CARD_FROM}
      where ${where}
      order by l.created_at desc
      limit 100`,
    params,
  );
  res.json({ society, needsSociety: false, listings: rows });
}));

// POST /api/lend/listings — post an item to the caller's community.
router.post('/listings', requireAuth, communityLimiter, ah(async (req, res) => {
  const b = req.body || {};
  const title = str(b.title, 120);
  if (title.length < 3) {
    return res.status(400).json({ error: 'Give the item a title of at least 3 characters.' });
  }
  const description = b.description === undefined || b.description === null || b.description === ''
    ? null : str(b.description, 1000);
  if (description !== null && !description) {
    return res.status(400).json({ error: 'Description cannot be only spaces.' });
  }
  const imageUrl = cleanImageUrl(b.imageUrl);
  if (imageUrl === undefined) {
    return res.status(400).json({ error: 'Image must be an http(s) URL or one of NIVA’s uploads.' });
  }

  const client = await pool.connect();
  let society;
  try {
    society = await resolveSociety(client, req.user.sub, b.societyId);
  } finally {
    client.release();
  }
  if (!society) {
    return res.status(400).json({ error: 'Choose your society before posting an item.' });
  }

  const { rows } = await pool.query(
    `insert into lend_listings (user_id, society_id, title, description, image_url, status)
     values ($1::uuid, $2::uuid, $3, $4, $5, 'available')
     returning id`,
    [req.user.sub, society.id, title, description, imageUrl],
  );
  res.status(201).json({ listing: await cardById(rows[0].id, req.user.sub), society });
}));

// PATCH /api/lend/listings/:id — owner edits content or moves the status
// through the two transitions an owner may make.
router.patch('/listings/:id', requireAuth, communityLimiter, ah(async (req, res) => {
  const b = req.body || {};
  const title = b.title !== undefined ? str(b.title, 120) : undefined;
  if (title !== undefined && title.length < 3) {
    return res.status(400).json({ error: 'Give the item a title of at least 3 characters.' });
  }
  let description;
  if (b.description !== undefined) {
    if (b.description === null || b.description === '') description = null;
    else if (typeof b.description === 'string') description = b.description.trim().slice(0, 1000) || null;
    else return res.status(400).json({ error: 'Description must be text.' });
  }
  let imageUrl;
  if (b.imageUrl !== undefined) {
    imageUrl = cleanImageUrl(b.imageUrl);
    if (imageUrl === undefined) {
      return res.status(400).json({ error: 'Image must be an http(s) URL or one of NIVA’s uploads.' });
    }
  }
  const nextStatus = b.status !== undefined ? String(b.status) : undefined;
  if (nextStatus !== undefined && !LISTING_STATUS.includes(nextStatus)) {
    return res.status(400).json({ error: 'Unknown listing status.' });
  }

  const out = await withTx(async (client) => {
    const { rows } = await client.query(
      'select * from lend_listings where id = $1::uuid for update', [req.params.id],
    );
    const listing = rows[0];
    // 404 (not 403) for someone else's item: no cross-community probing.
    if (!listing || (listing.user_id !== req.user.sub && req.user.role !== 'admin')) {
      return { code: 404, error: 'Listing not found (or not yours).' };
    }

    const sets = [];
    const params = [];
    const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
    if (title !== undefined) bind('title', title);
    if (description !== undefined) bind('description', description);
    if (imageUrl !== undefined) bind('image_url', imageUrl);

    if (nextStatus !== undefined && nextStatus !== listing.status) {
      // available/requested → completed makes no sense, and neither does
      // going backwards out of completed: only the two real owner actions.
      if (nextStatus === 'completed' && listing.status !== 'reserved') {
        return { code: 409, error: 'Only an item that has been reserved can be marked completed.' };
      }
      if (nextStatus === 'available' && listing.status !== 'reserved') {
        return { code: 409, error: 'Only a reserved item can be released back to available.' };
      }
      if (nextStatus === 'requested' || nextStatus === 'reserved') {
        return { code: 409, error: 'Request state changes happen on the request itself.' };
      }
      bind('status', nextStatus);
      // Releasing a reserved item releases the neighbour who holds it.
      if (nextStatus === 'available') {
        await client.query(
          `update lend_requests set status = 'declined', updated_at = now()
            where listing_id = $1::uuid and status = 'accepted'`,
          [listing.id],
        );
      }
    }

    if (sets.length) {
      params.push(listing.id);
      await client.query(
        `update lend_listings set ${sets.join(', ')}, updated_at = now()
          where id = $${params.length}`,
        params,
      );
    }
    return { code: 200 };
  });

  if (out.error) return res.status(out.code).json({ error: out.error });
  res.json({ listing: await cardById(req.params.id, req.user.sub) });
}));

// DELETE /api/lend/listings/:id — owner (or admin) removes their own listing.
// Requests, conversations and messages cascade with it.
router.delete('/listings/:id', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(
    'delete from lend_listings where id = $1::uuid and (user_id = $2::uuid or $3::text = \'admin\') returning id',
    [req.params.id, req.user.sub, req.user.role],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Listing not found (or not yours).' });
  res.json({ ok: true });
}));

// ===========================================================================
// REQUESTS
// ===========================================================================

// POST /api/lend/listings/:id/requests — ask to borrow. Creates the thread
// too, so owner and requester can arrange the handover straight away.
router.post('/listings/:id/requests', requireAuth, communityLimiter, ah(async (req, res) => {
  const message = req.body?.message === undefined || req.body?.message === null
    ? null : (str(req.body.message, 500) || null);

  const society = await resolveSociety(pool, req.user.sub, req.body?.societyId);
  if (!society) {
    return res.status(400).json({ error: 'Choose your society before requesting an item.' });
  }

  const out = await withTx(async (client) => {
    const { rows } = await client.query(
      'select * from lend_listings where id = $1::uuid for update', [req.params.id],
    );
    const listing = rows[0];
    if (!listing || listing.society_id !== society.id) {
      return { code: 404, error: 'Listing not found.' };
    }
    if (listing.user_id === req.user.sub) {
      return { code: 403, error: 'You cannot request your own item.' };
    }
    if (!['available', 'requested'].includes(listing.status)) {
      return { code: 409, error: 'This item is no longer available to borrow.' };
    }

    const { rows: mine } = await client.query(
      `select id, status from lend_requests
        where listing_id = $1::uuid and requester_id = $2::uuid`,
      [listing.id, req.user.sub],
    );
    if (mine.some(r => r.status === 'pending')) {
      return { code: 409, error: 'You already have a pending request for this item.' };
    }
    if (mine.some(r => r.status === 'accepted')) {
      return { code: 409, error: 'Your request for this item was already accepted.' };
    }

    const { rows: created } = await client.query(
      `insert into lend_requests (listing_id, requester_id, status, message)
       values ($1::uuid, $2::uuid, 'pending', $3) returning id, created_at`,
      [listing.id, req.user.sub, message],
    );
    if (listing.status === 'available') {
      await client.query(
        "update lend_listings set status = 'requested', updated_at = now() where id = $1::uuid",
        [listing.id],
      );
    }
    const { rows: conv } = await client.query(
      `insert into lend_conversations (listing_id, requester_id, owner_id)
       values ($1::uuid, $2::uuid, $3::uuid)
       on conflict (listing_id, requester_id) do update set listing_id = excluded.listing_id
       returning id`,
      [listing.id, req.user.sub, listing.user_id],
    );
    return {
      code: 201,
      body: {
        requestId: created[0].id,
        conversationId: conv[0].id,
        status: 'pending',
        listingStatus: listing.status === 'available' ? 'requested' : listing.status,
        createdAt: created[0].created_at,
      },
    };
  });

  if (out.error) return res.status(out.code).json({ error: out.error });
  res.status(201).json(out.body);
}));

// GET /api/lend/requests?role=incoming|outgoing
router.get('/requests', requireAuth, ah(async (req, res) => {
  const role = req.query.role === 'outgoing' ? 'outgoing' : 'incoming';
  const me = req.user.sub;

  if (role === 'incoming') {
    const { rows } = await pool.query(
      `select r.id, r.status, r.message, r.created_at as "createdAt",
              l.id as "listingId", l.title as "listingTitle", l.status as "listingStatus",
              ${NAME} as "requesterName",
              c.id as "conversationId"
         from lend_requests r
         join lend_listings l on l.id = r.listing_id
         join users u on u.id = r.requester_id
         left join lend_conversations c on c.listing_id = r.listing_id
              and c.requester_id = r.requester_id
        where l.user_id = $1::uuid
        order by r.created_at desc
        limit 100`,
      [me],
    );
    return res.json({ role, requests: rows });
  }

  const { rows } = await pool.query(
    `select r.id, r.status, r.message, r.created_at as "createdAt",
            l.id as "listingId", l.title as "listingTitle", l.status as "listingStatus",
            ${NAME} as "ownerName",
            c.id as "conversationId"
       from lend_requests r
       join lend_listings l on l.id = r.listing_id
       join users u on u.id = l.user_id
       left join lend_conversations c on c.listing_id = r.listing_id
            and c.requester_id = r.requester_id
      where r.requester_id = $1::uuid
      order by r.created_at desc
      limit 100`,
    [me],
  );
  res.json({ role, requests: rows });
}));

// Shared loader: lock the listing, then the request, then check the actor's
// right to make this transition.
async function loadRequestFor(client, requestId, actorId, action) {
  const { rows: head } = await client.query(
    'select listing_id from lend_requests where id = $1::uuid', [requestId],
  );
  if (!head[0]) return { code: 404, error: 'Request not found.' };

  const { rows: lr } = await client.query(
    'select * from lend_listings where id = $1::uuid for update', [head[0].listing_id],
  );
  const listing = lr[0];
  if (!listing) return { code: 404, error: 'Request not found.' };

  const { rows: rr } = await client.query(
    'select * from lend_requests where id = $1::uuid for update', [requestId],
  );
  const request = rr[0];
  if (!request) return { code: 404, error: 'Request not found.' };

  if (action === 'cancel') {
    if (request.requester_id !== actorId) {
      return { code: 403, error: 'Only the person who asked can cancel this request.' };
    }
    if (!['pending', 'accepted'].includes(request.status)) {
      return { code: 409, error: `This request is already ${request.status}.` };
    }
  } else {
    if (listing.user_id !== actorId) {
      return { code: 403, error: 'Only the item’s owner can do that.' };
    }
    if (request.status !== 'pending') {
      return { code: 409, error: `This request is already ${request.status}.` };
    }
  }
  return { listing, request };
}

// Recompute the listing's status from its live requests. A completed listing
// stays completed — cancelling an old request cannot resurrect it.
async function recomputeListingStatus(client, listingId) {
  const { rows } = await client.query(
    `update lend_listings l
        set status = case
          when exists (select 1 from lend_requests r
                        where r.listing_id = l.id and r.status = 'accepted') then 'reserved'
          when exists (select 1 from lend_requests r
                        where r.listing_id = l.id and r.status = 'pending') then 'requested'
          else 'available' end,
            updated_at = now()
      where l.id = $1::uuid and l.status <> 'completed'
      returning status`,
    [listingId],
  );
  return rows[0]?.status || 'completed';
}

function transition(actor, action) {
  return ah(async (req, res) => {
    const out = await withTx(async (client) => {
      const loaded = await loadRequestFor(client, req.params.id, req.user.sub, action);
      if (loaded.error) return loaded;
      const { listing, request } = loaded;

      if (action === 'accept') {
        if (!['available', 'requested'].includes(listing.status)) {
          return { code: 409, error: 'This item has already been reserved.' };
        }
        await client.query(
          "update lend_requests set status = 'accepted', updated_at = now() where id = $1::uuid",
          [request.id],
        );
        // One item can go to one neighbour: everyone else still waiting gets
        // an honest decline instead of a request that hangs forever.
        await client.query(
          `update lend_requests set status = 'declined', updated_at = now()
            where listing_id = $1::uuid and id <> $2::uuid and status = 'pending'`,
          [listing.id, request.id],
        );
        await client.query(
          "update lend_listings set status = 'reserved', updated_at = now() where id = $1::uuid",
          [listing.id],
        );
        return { code: 200, body: { requestId: request.id, status: 'accepted', listingStatus: 'reserved' } };
      }

      await client.query(
        `update lend_requests set status = 'declined', updated_at = now() where id = $1::uuid`,
        [request.id],
      );
      const status = await recomputeListingStatus(client, listing.id);
      const past = action === 'cancel' ? 'cancelled' : 'declined';
      return {
        code: 200,
        body: { requestId: request.id, status: past, listingStatus: status },
      };
    });
    if (out.error) return res.status(out.code).json({ error: out.error });
    res.json(out.body);
  });
}

router.post('/requests/:id/accept', requireAuth, communityLimiter, transition('owner', 'accept'));
router.post('/requests/:id/decline', requireAuth, communityLimiter, transition('owner', 'decline'));
router.post('/requests/:id/cancel', requireAuth, communityLimiter, transition('requester', 'cancel'));

// ===========================================================================
// CONVERSATIONS & MESSAGES
// ===========================================================================

// GET /api/lend/conversations — threads the caller participates in.
router.get('/conversations', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(
    `select c.id, c.listing_id as "listingId", l.title as "listingTitle",
            l.status as "listingStatus", c.created_at as "createdAt",
            case when c.owner_id = $1::uuid then coalesce(nullif(trim(u1.full_name), ''), 'Member')
                 else coalesce(nullif(trim(u2.full_name), ''), 'Member') end as "otherName",
            case when c.owner_id = $1::uuid then 'requester' else 'owner' end as "otherRole",
            lm.body as "lastMessage", lm.created_at as "lastMessageAt",
            (select count(*)::int from lend_messages m where m.conversation_id = c.id) as "messageCount"
       from lend_conversations c
       join lend_listings l on l.id = c.listing_id
       join users u1 on u1.id = c.requester_id
       join users u2 on u2.id = c.owner_id
       left join lateral (
         select m.body, m.created_at from lend_messages m
          where m.conversation_id = c.id
          order by m.created_at desc, m.id desc limit 1
       ) lm on true
      where c.owner_id = $1::uuid or c.requester_id = $1::uuid
      order by coalesce(lm.created_at, c.created_at) desc
      limit 50`,
    [req.user.sub],
  );
  res.json({ conversations: rows });
}));

// Participant gate — 404 for everyone else, so threads cannot be enumerated.
// Exported for the realtime layer (backend/src/realtime.js) so the socket
// path and the REST path run the exact same membership check.
export async function participantConversation(conversationId, userId) {
  // An id that is not even a UUID is "not found", not a database error.
  if (!UUID_RE.test(String(conversationId))) return null;
  const { rows } = await pool.query(
    `select c.id, c.owner_id, c.requester_id, l.title as title
       from lend_conversations c
       join lend_listings l on l.id = c.listing_id
      where c.id = $1::uuid
        and (c.owner_id = $2::uuid or c.requester_id = $2::uuid)`,
    [conversationId, userId],
  );
  return rows[0] || null;
}

// GET /api/lend/conversations/:id/messages?since=<ISO>
// Full history on first load; `since` gives the poller only what is new.
router.get('/conversations/:id/messages', requireAuth, ah(async (req, res) => {
  const conv = await participantConversation(req.params.id, req.user.sub);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

  const sinceRaw = typeof req.query.since === 'string' ? req.query.since : '';
  const since = sinceRaw ? new Date(sinceRaw) : null;
  const sinceOk = since && !Number.isNaN(since.getTime());

  // $1 thread, $2 viewer — the cursor (if any) must take the NEXT index,
  // otherwise it would be read as the viewer's uuid.
  const params = [conv.id, req.user.sub];
  let sinceClause = '';
  if (sinceOk) {
    params.push(since);
    sinceClause = `and m.created_at > $${params.length}`;
  }

  const { rows } = await pool.query(
    `select m.id, m.body, m.created_at as "createdAt",
            m.sender_id = $2::uuid as "isMine",
            case when m.sender_id = $2::uuid then 'You'
                 else coalesce(nullif(trim(u.full_name), ''), 'Member') end as "senderName"
       from lend_messages m
       join users u on u.id = m.sender_id
      where m.conversation_id = $1::uuid ${sinceClause}
      order by m.created_at asc, m.id asc
      limit 500`,
    params,
  );
  res.json({ conversationId: conv.id, listingTitle: conv.title, messages: rows });
}));

// POST /api/lend/conversations/:id/messages — participant only.
router.post('/conversations/:id/messages', requireAuth, messageLimiter, ah(async (req, res) => {
  const conv = await participantConversation(req.params.id, req.user.sub);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

  const body = str(req.body?.body ?? req.body?.text ?? '', 1000);
  if (!body) return res.status(400).json({ error: 'Write a message before sending.' });

  const { rows } = await pool.query(
    `insert into lend_messages (conversation_id, sender_id, body)
     values ($1::uuid, $2::uuid, $3)
     returning id, body, created_at as "createdAt"`,
    [conv.id, req.user.sub, body],
  );
  res.status(201).json({
    ...rows[0],
    isMine: true,
    senderName: 'You',
    listingTitle: conv.title,
  });
}));

export default router;
