// Object-key rules shared by every adapter and both serving paths.
//
// Keys are flat filenames (no directories). They are generated server-side from
// random bytes, never from a client filename, and the extension is derived from
// an allow-listed MIME type. Validation is duplicated at the storage boundary
// and at the HTTP boundary so neither relies on the other.
import { invalidKey } from './errors.js';

export const MAX_KEY_LENGTH = 160;
export const MAX_OBJECT_BYTES = 12 * 1024 * 1024;
export const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif)$/i;

// Private objects: AI results (`garden-`) and the reference photos customers
// upload for generation (`gardenref-`). Catalog/vendor uploads keep their
// existing public-read behaviour.
export const PRIVATE_PREFIXES = ['garden-', 'gardenref-'];

export function validateObjectKey(key) {
  if (typeof key !== 'string' || !key) return { ok: false, reason: 'empty key' };
  if (key.length > MAX_KEY_LENGTH) return { ok: false, reason: 'key too long' };
  if (key.includes('/') || key.includes('\\') || key.includes('..') || key.includes('\0')) {
    return { ok: false, reason: 'path separators and traversal are not allowed' };
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(key)) return { ok: false, reason: 'unsupported characters' };
  if (!IMAGE_EXT_RE.test(key)) return { ok: false, reason: 'unsupported image extension' };
  return { ok: true };
}

export function assertObjectKey(key) {
  const result = validateObjectKey(key);
  if (!result.ok) throw invalidKey(result.reason);
  return key;
}

export function isPrivateKey(key) {
  return PRIVATE_PREFIXES.some((prefix) => String(key || '').startsWith(prefix));
}

/** The DB/API reference for a stored object. */
export function storageRef(key) {
  return `/uploads/${key}`;
}

/**
 * Resolve a stored reference (`/uploads/<key>`, with or without a signed query)
 * to a validated key. Returns null rather than throwing for client input.
 */
export function keyFromRef(ref) {
  if (typeof ref !== 'string') return null;
  const match = /^\/uploads\/([^/?#]+)(?:\?.*)?$/.exec(ref.trim());
  if (!match) return null;
  return validateObjectKey(match[1]).ok ? match[1] : null;
}
