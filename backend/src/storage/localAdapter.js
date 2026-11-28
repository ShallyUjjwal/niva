// Local filesystem adapter — the development and test default.
//
// Objects are flat files inside UPLOAD_DIR. Every path is resolved and checked
// to sit directly in that directory, so a key can never escape it even if key
// validation were bypassed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { STORAGE_CODES, StorageError, invalidKey, notFound, unavailable } from './errors.js';
import { MAX_OBJECT_BYTES, assertObjectKey } from './keys.js';

function absPath(root, key) {
  assertObjectKey(key);
  const abs = path.resolve(root, key);
  if (path.dirname(abs) !== root) throw invalidKey('resolved outside the storage root');
  return abs;
}

export function createLocalStorage({ dir }) {
  if (!dir) throw new StorageError(STORAGE_CODES.NOT_CONFIGURED, 'Local storage requires a directory.');
  const root = path.resolve(dir);
  fs.mkdirSync(root, { recursive: true });

  return {
    driver: 'local',
    root,

    async put(key, buffer) {
      const abs = absPath(root, key);
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new StorageError(STORAGE_CODES.UPLOAD_FAILED, 'Refusing to store an empty object.');
      }
      if (buffer.length > MAX_OBJECT_BYTES) {
        throw new StorageError(STORAGE_CODES.OBJECT_TOO_LARGE, 'Object exceeds the storage size limit.');
      }
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      try {
        await fs.promises.writeFile(abs, buffer);
      } catch (err) {
        throw new StorageError(STORAGE_CODES.UPLOAD_FAILED, 'Could not store the object.', { cause: err });
      }
      return { key, size: buffer.length, sha256 };
    },

    async getBuffer(key) {
      const abs = absPath(root, key);
      try {
        return await fs.promises.readFile(abs);
      } catch (err) {
        if (err.code === 'ENOENT') throw notFound(key);
        throw unavailable(err);
      }
    },

    async getStream(key) {
      const abs = absPath(root, key);
      try {
        const stat = await fs.promises.stat(abs);
        if (!stat.isFile()) throw notFound(key);
        return {
          stream: fs.createReadStream(abs),
          size: stat.size,
          contentType: contentTypeFor(key),
        };
      } catch (err) {
        if (err instanceof StorageError) throw err;
        if (err.code === 'ENOENT') throw notFound(key);
        throw unavailable(err);
      }
    },

    async exists(key) {
      const abs = absPath(root, key);
      try {
        const stat = await fs.promises.stat(abs);
        return stat.isFile();
      } catch {
        return false;
      }
    },

    async delete(key) {
      const abs = absPath(root, key);
      try {
        await fs.promises.unlink(abs);
        return true;
      } catch (err) {
        if (err.code === 'ENOENT') return false;
        throw unavailable(err);
      }
    },

    async sha256(key) {
      const buffer = await this.getBuffer(key);
      return crypto.createHash('sha256').update(buffer).digest('hex');
    },
  };
}

export function contentTypeFor(key) {
  const ext = path.extname(String(key || '')).toLowerCase();
  return {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.avif': 'image/avif',
  }[ext] || 'application/octet-stream';
}
