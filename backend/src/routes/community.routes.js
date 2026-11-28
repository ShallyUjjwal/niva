import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, optionalAuth } from '../middleware/auth.js';
import { communityLimiter } from '../middleware/rateLimit.js';

// Community feed: user posts with likes + simple JSONB comments (v1).
// Visible to everyone; writing requires auth; moderation is admin-only
// (see admin.routes.js POST /api/admin/community/:id/moderate).

const router = Router();

const CARD = `
  p.id, p.kind, p.caption, p.image_url as "imageUrl", p.plant_tags as "plantTags",
  p.comments, p.moderation_status as "moderationStatus", p.created_at as "createdAt",
  u.id as "userId", coalesce(u.full_name, u.email) as "authorName",
  case when u.full_name is not null
       then lower(regexp_replace(u.full_name, '\\s+', '', 'g'))
       else 'member' end as "authorHandle"
`;

function withViewer(rows, viewerId) {
  return rows.map(r => ({
    ...r,
    likesCount: (r.liked_by || []).length,
    isLiked: viewerId ? (r.liked_by || []).includes(viewerId) : false,
    liked_by: undefined,
  }));
}

// GET /api/community?kind=&limit= — visible posts, newest first
// optionalAuth attaches the viewer (if logged in) so isLiked/like states
// reflect the calling user instead of always rendering anonymous.
router.get('/', optionalAuth, ah(async (req, res) => {
  const parsed = parseInt(req.query.limit, 10);
  const limit = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), 60) : 30;
  const kind = typeof req.query.kind === 'string' ? req.query.kind : null;
  const where = ["p.moderation_status = 'visible'"];
  const params = [limit];
  if (kind) { params.push(kind); where.push(`p.kind = $${params.length}`); }
  const { rows } = await pool.query(
    `select ${CARD}, p.liked_by from community_posts p join users u on u.id = p.user_id
     ${where.length ? `where ${where.join(' and ')}` : ''}
     order by p.created_at desc limit $1`,
    params
  );
  res.json(withViewer(rows, req.user?.sub || null));
}));

// POST /api/community — create a post (auth required)
router.post('/', requireAuth, communityLimiter, ah(async (req, res) => {
  const { kind, caption, imageUrl, plantTags } = req.body || {};
  if (!caption || !String(caption).trim()) {
    return res.status(400).json({ error: 'A caption is required.' });
  }
  const safeKind = ['story', 'inspiration', 'tip', 'question'].includes(kind) ? kind : 'story';
  const tags = Array.isArray(plantTags) ? plantTags.slice(0, 6).map(t => String(t).slice(0, 60)) : [];
  const url = imageUrl && /^https?:\/\//i.test(imageUrl) ? String(imageUrl).slice(0, 500) : null;
  const { rows } = await pool.query(
    `insert into community_posts (user_id, kind, caption, image_url, plant_tags)
     values ($1::uuid, $2, $3, $4, $5) returning id`,
    [req.user.sub, safeKind, String(caption).trim().slice(0, 2000), url, tags]
  );
  const { rows: full } = await pool.query(
    `select ${CARD}, p.liked_by from community_posts p join users u on u.id = p.user_id where p.id = $1::uuid`,
    [rows[0].id]
  );
  res.status(201).json(withViewer(full, req.user.sub)[0]);
}));

// POST /api/community/:id/like — toggle the viewer's like (auth required)
router.post('/:id/like', requireAuth, communityLimiter, ah(async (req, res) => {
  const { rows: found } = await pool.query(
    "select liked_by from community_posts where id = $1::uuid and moderation_status = 'visible'",
    [req.params.id],
  );
  if (!found[0]) return res.status(404).json({ error: 'Post not found.' });
  const liked = (found[0].liked_by || []).includes(req.user.sub);
  const { rows } = await pool.query(
    liked
      ? 'update community_posts set liked_by = array_remove(liked_by, $2::uuid) where id = $1::uuid returning liked_by'
      : 'update community_posts set liked_by = array_append(liked_by, $2::uuid) where id = $1::uuid returning liked_by',
    [req.params.id, req.user.sub]
  );
  res.json({ liked: !liked, likesCount: (rows[0].liked_by || []).length });
}));

// POST /api/community/:id/comments — add a comment (auth required)
router.post('/:id/comments', requireAuth, communityLimiter, ah(async (req, res) => {
  const text = String(req.body?.text ?? '').trim();
  if (!text) return res.status(400).json({ error: 'Comment text is required.' });
  const { rows: found } = await pool.query(
    "select id from community_posts where id = $1::uuid and moderation_status = 'visible'",
    [req.params.id],
  );
  if (!found[0]) return res.status(404).json({ error: 'Post not found.' });
  const { rows: me } = await pool.query('select coalesce(full_name, split_part(email, \'@\', 1)) as name from users where id = $1::uuid', [req.user.sub]);
  const comment = {
    user: me[0]?.name || 'Member',
    userId: req.user.sub,
    text: text.slice(0, 500),
    at: new Date().toISOString(),
  };
  const { rows } = await pool.query(
    `update community_posts set comments = comments || $2::jsonb where id = $1::uuid returning comments`,
    [req.params.id, JSON.stringify([comment])]
  );
  res.status(201).json({ comments: rows[0].comments });
}));

// DELETE /api/community/:id — author deletes their own post
router.delete('/:id', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(
    'delete from community_posts where id = $1::uuid and user_id = $2::uuid returning id',
    [req.params.id, req.user.sub]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Post not found (or not yours).' });
  res.json({ ok: true });
}));

export default router;
