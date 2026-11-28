// Private S3-compatible object storage (AWS S3, Cloudflare R2, MinIO, B2, …).
//
// The bucket must NOT be public: every retrieval goes through the API's own
// short-lived signed capability, so bucket policy, object ACLs and CORS never
// need to expose objects directly to browsers. No credentials or bucket names
// are logged here; adapter failures are converted to generic storage errors.
import crypto from 'node:crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { STORAGE_CODES, StorageError, notFound, unavailable } from './errors.js';
import { MAX_OBJECT_BYTES, assertObjectKey } from './keys.js';
import { contentTypeFor } from './localAdapter.js';

function isNotFound(err) {
  return err?.name === 'NotFound' || err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404;
}

export function createS3Storage({
  bucket,
  region = 'auto',
  endpoint,
  forcePathStyle = false,
  accessKeyId,
  secretAccessKey,
  sessionToken,
  client,
}) {
  if (!bucket) throw new StorageError(STORAGE_CODES.NOT_CONFIGURED, 'Object storage requires a bucket name.');

  const s3 = client || new S3Client({
    region,
    ...(endpoint ? { endpoint } : {}),
    forcePathStyle: Boolean(forcePathStyle),
    ...(accessKeyId && secretAccessKey
      ? { credentials: { accessKeyId, secretAccessKey, ...(sessionToken ? { sessionToken } : {}) } }
      : {}),
  });

  return {
    driver: 's3',
    bucket,

    async put(key, buffer, { contentType } = {}) {
      assertObjectKey(key);
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new StorageError(STORAGE_CODES.UPLOAD_FAILED, 'Refusing to store an empty object.');
      }
      if (buffer.length > MAX_OBJECT_BYTES) {
        throw new StorageError(STORAGE_CODES.OBJECT_TOO_LARGE, 'Object exceeds the storage size limit.');
      }
      try {
        await s3.send(new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: buffer,
          ContentType: contentType || contentTypeFor(key),
          ContentLength: buffer.length,
        }));
      } catch (err) {
        if (err instanceof StorageError) throw err;
        throw new StorageError(STORAGE_CODES.UPLOAD_FAILED, 'Could not store the object.', { cause: err });
      }
      return {
        key,
        size: buffer.length,
        sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
      };
    },

    async getBuffer(key) {
      const result = await this.getStream(key);
      const chunks = [];
      for await (const chunk of result.stream) chunks.push(Buffer.from(chunk));
      return Buffer.concat(chunks);
    },

    async getStream(key) {
      assertObjectKey(key);
      try {
        const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return {
          stream: res.Body instanceof Readable ? res.Body : Readable.from(res.Body),
          size: Number(res.ContentLength) || 0,
          contentType: res.ContentType || contentTypeFor(key),
        };
      } catch (err) {
        if (isNotFound(err)) throw notFound(key);
        throw unavailable(err);
      }
    },

    async exists(key) {
      assertObjectKey(key);
      try {
        await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
      } catch (err) {
        if (isNotFound(err)) return false;
        throw unavailable(err);
      }
    },

    async delete(key) {
      assertObjectKey(key);
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
        return true;
      } catch (err) {
        if (isNotFound(err)) return false;
        throw unavailable(err);
      }
    },

    async sha256(key) {
      const buffer = await this.getBuffer(key);
      return crypto.createHash('sha256').update(buffer).digest('hex');
    },
  };
}
