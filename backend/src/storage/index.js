// Storage factory. Routes and services depend only on the adapter interface —
// put / getBuffer / getStream / exists / delete / sha256 — never on S3 or the
// filesystem directly.
//
// STORAGE_DRIVER=local (default) keeps development on backend/uploads.
// STORAGE_DRIVER=s3 uses a PRIVATE S3-compatible bucket; objects are streamed
// back through the API's signed capability, so the bucket itself is never
// public and no CORS rule is needed for images.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STORAGE_CODES, StorageError } from './errors.js';
import { createLocalStorage } from './localAdapter.js';
import { createS3Storage } from './s3Adapter.js';

export const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_UPLOAD_DIR = path.join(BACKEND_ROOT, 'uploads');

export function createStorageFromEnv(env = process.env) {
  const driver = String(env.STORAGE_DRIVER || 'local').trim().toLowerCase();
  if (driver === 'local') {
    return createLocalStorage({ dir: path.resolve(env.UPLOAD_DIR || DEFAULT_UPLOAD_DIR) });
  }
  if (driver === 's3') {
    const missing = ['S3_BUCKET'].filter((name) => !env[name]);
    if (missing.length) {
      throw new StorageError(
        STORAGE_CODES.NOT_CONFIGURED,
        `Object storage is selected but not configured (missing ${missing.join(', ')}).`,
      );
    }
    return createS3Storage({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION || 'auto',
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
      accessKeyId: env.S3_ACCESS_KEY_ID || env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY || env.AWS_SECRET_ACCESS_KEY,
      sessionToken: env.S3_SESSION_TOKEN || env.AWS_SESSION_TOKEN,
    });
  }
  throw new StorageError(STORAGE_CODES.NOT_CONFIGURED, `Unknown STORAGE_DRIVER "${driver}" (expected local or s3).`);
}

let singleton = null;

export function getStorage() {
  if (!singleton) singleton = createStorageFromEnv();
  return singleton;
}

/** Test/CLI seam: replace or reset the process-wide adapter. */
export function setStorageForTests(adapter) {
  singleton = adapter;
}

export { createLocalStorage, createS3Storage };
