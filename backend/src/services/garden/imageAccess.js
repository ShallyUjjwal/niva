// Private access to garden imagery: AI results (`garden-*`) and the reference
// photos customers upload (`gardenref-*`).
//
// Those objects are not public. The API issues a short-lived HMAC capability
// (`?exp=&uid=&sig=`) scoped to the owning user; the `/uploads` handler
// verifies it and streams the object from the storage adapter (local disk or a
// private bucket). Catalog imagery keeps its public-read behaviour.
//
// Why a capability URL instead of a Bearer check on the file route:
// `<img src>` and Download links cannot send an Authorization header. It is the
// same model as a private-object-store signed URL: it names the object, an
// expiry and the owning user id, and is only ever signed for that owner's rows.
import crypto from 'node:crypto';
import { IMAGE_EXT_RE, MAX_KEY_LENGTH, isPrivateKey } from '../../storage/keys.js';

const DEFAULT_TTL_SECONDS = 60 * 60;

// Kept for callers/tests that referenced the generated-image naming scheme.
export const GARDEN_FILE_RE = /^garden-\d{10,}-[0-9a-f]{12}\.(png|jpe?g|webp|gif|avif)$/i;
const PRIVATE_NAME_RE = new RegExp(`^[A-Za-z0-9][A-Za-z0-9._-]{0,${MAX_KEY_LENGTH - 1}}${IMAGE_EXT_RE.source}$`, 'i');

function signingSecret(env = process.env) {
  return env.GARDEN_IMAGE_SIGNING_SECRET || env.JWT_SECRET || '';
}

/** The stored key for a private image reference, or null for anything else. */
export function gardenFileName(url) {
  if (typeof url !== 'string') return null;
  const match = /^\/uploads\/([^/?#]+)$/.exec(url.trim());
  if (!match) return null;
  return isPrivateKey(match[1]) && PRIVATE_NAME_RE.test(match[1]) ? match[1] : null;
}

function signature(name, exp, uid, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${name}\n${exp}\n${uid}`)
    .digest('base64url');
}

/**
 * Build a signed, expiring URL for one private object owned by `userId`.
 * Returns the original value unchanged when it is not a private object (e.g. a
 * catalog photo), so callers can map safely.
 */
export function signGardenImageUrl(url, { userId, ttlSeconds = DEFAULT_TTL_SECONDS, now = Date.now() } = {}) {
  const name = gardenFileName(url);
  const secret = signingSecret();
  if (!name || !userId || !secret) return url;
  const exp = Math.floor(now / 1000) + Math.max(1, Math.min(Number(ttlSeconds) || DEFAULT_TTL_SECONDS, 24 * 60 * 60));
  const uid = String(userId);
  const sig = signature(name, exp, uid, secret);
  return `/uploads/${name}?exp=${exp}&uid=${encodeURIComponent(uid)}&sig=${sig}`;
}

/** Verify a capability presented to `/uploads`. Never throws. */
export function verifyGardenImageAccess({ name, exp, uid, sig } = {}, { now = Date.now() } = {}) {
  if (!PRIVATE_NAME_RE.test(String(name || ''))) return { ok: false, reason: 'not_private' };
  if (!/^\d{1,12}$/.test(String(exp || ''))) return { ok: false, reason: 'bad_expiry' };
  const expiry = Number(exp);
  if (expiry * 1000 <= now) return { ok: false, reason: 'expired' };
  if (!uid || typeof uid !== 'string' || uid.length > 64) return { ok: false, reason: 'bad_user' };
  if (!sig || typeof sig !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(sig)) return { ok: false, reason: 'bad_signature' };
  const secret = signingSecret();
  if (!secret) return { ok: false, reason: 'not_configured' };
  const expected = signature(name, expiry, uid, secret);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: 'bad_signature' };
  return { ok: true, userId: uid };
}

/**
 * Shape one API generation for the owner: stored references stay as they are
 * (clients and the save-retry use them) and signed render links are added.
 */
export function attachSignedImageUrls(generation, userId, opts = {}) {
  if (!generation) return generation;
  return {
    ...generation,
    imageUrl: signGardenImageUrl(generation.generatedImageUrl, { userId, ...opts }),
    originalImagePreviewUrl: signGardenImageUrl(generation.originalImageUrl, { userId, ...opts }),
  };
}
