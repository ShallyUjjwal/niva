// Storage layer tests — no database, no network beyond a local fake S3 endpoint.
//
// Covers:
//   1. local adapter: put / exists / get / hash / delete / missing object
//   2. S3-compatible adapter against an in-process fake: upload, retrieve,
//      delete, missing object, upload failure, persistence across a new client
//   3. key validation: traversal, nested paths, bad extension, length
//   4. signed private-image access: valid, tampered, expired, user binding
//   5. migration utility dry-run: scans, hashes, writes a report, leaves sources
//
// Run: node backend/test/storage.test.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createLocalStorage } from '../src/storage/localAdapter.js';
import { createS3Storage } from '../src/storage/s3Adapter.js';
import { validateObjectKey, keyFromRef, storageRef } from '../src/storage/keys.js';
import { signGardenImageUrl, verifyGardenImageAccess } from '../src/services/garden/imageAccess.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(HERE, '..');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

let passed = 0;
let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed += 1; console.log(`  ✓ ${name}`); }
  else { failed += 1; console.log(`  ✗ ${name} ${extra}`); }
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'niva-storage-'));
const localDir = path.join(tmp, 'uploads');
fs.mkdirSync(localDir, { recursive: true });

// ---------------------------------------------------------------- local
const local = createLocalStorage({ dir: localDir });
const key = `garden-${Date.now()}-abcdefabcdef.png`;
const put = await local.put(key, PNG);
ok('local: upload returns size and sha256', put.size === PNG.length && /^[0-9a-f]{64}$/.test(put.sha256));
ok('local: exists after upload', await local.exists(key));
ok('local: retrieve returns identical bytes', (await local.getBuffer(key)).equals(PNG));
ok('local: sha256 matches', (await local.sha256(key)) === put.sha256);
const streamed = await local.getStream(key);
const streamedChunks = [];
for await (const chunk of streamed.stream) streamedChunks.push(chunk);
ok('local: stream reports size, content type and bytes',
  streamed.size === PNG.length && streamed.contentType === 'image/png'
  && Buffer.concat(streamedChunks).equals(PNG));
ok('local: delete removes the object', await local.delete(key));
ok('local: delete is idempotent', (await local.delete(key)) === false);
ok('local: missing object is not found', !(await local.exists(key)) && await local.getBuffer(key).then(() => false).catch((e) => e.code === 'OBJECT_NOT_FOUND'));

// ---------------------------------------------------------------- keys
for (const bad of ['../package.json', 'sub/garden.png', 'a\\b.png', '.png', 'x'.repeat(200) + '.png', 'notes.txt', '', 'garden.png\0']) {
  ok(`key rejected: ${JSON.stringify(bad).slice(0, 28)}`, validateObjectKey(bad).ok === false);
}
ok('key accepted: generated name', validateObjectKey('garden-1700000000000-abcdefabcdef.png').ok);
ok('ref conversion round-trips', keyFromRef(storageRef('garden-1700000000000-abcdefabcdef.png')) === 'garden-1700000000000-abcdefabcdef.png');
ok('ref with query resolves the key', keyFromRef('/uploads/gardenref-1700000000000-abcdefabcdef.png?exp=1&uid=u&sig=s') === 'gardenref-1700000000000-abcdefabcdef.png');
ok('ref traversal is refused', keyFromRef('/uploads/../package.json') === null);

// ---------------------------------------------------------------- signing
process.env.JWT_SECRET = process.env.JWT_SECRET || 'storage-suite-secret-0123456789abcdef';
const uid = '11111111-1111-1111-1111-111111111111';
const rawRef = '/uploads/gardenref-1700000000000-abcdefabcdef.png';
const signed = signGardenImageUrl(rawRef, { userId: uid });
const signedUrl = new URL(signed, 'http://local');
ok('signing adds exp/uid/sig', signedUrl.searchParams.has('exp') && signedUrl.searchParams.get('uid') === uid && signedUrl.searchParams.has('sig'));
ok('valid signature verifies', verifyGardenImageAccess({
  name: 'gardenref-1700000000000-abcdefabcdef.png',
  exp: signedUrl.searchParams.get('exp'),
  uid,
  sig: signedUrl.searchParams.get('sig'),
}).ok);
ok('expired signature is refused', verifyGardenImageAccess({
  name: 'gardenref-1700000000000-abcdefabcdef.png',
  exp: signedUrl.searchParams.get('exp'),
  uid,
  sig: signedUrl.searchParams.get('sig'),
}, { now: Date.now() + 2 * 60 * 60 * 1000 }).reason === 'expired');
ok('tampered signature is refused', verifyGardenImageAccess({
  name: 'gardenref-1700000000000-abcdefabcdef.png',
  exp: signedUrl.searchParams.get('exp'),
  uid,
  sig: signedUrl.searchParams.get('sig').slice(0, -1) + (signedUrl.searchParams.get('sig').endsWith('A') ? 'B' : 'A'),
}).ok === false);
ok('public catalog names are not signed', signGardenImageUrl('/uploads/plant-photo.png', { userId: uid }) === '/uploads/plant-photo.png');

// ---------------------------------------------------------------- fake S3
const objects = new Map();
let failPuts = false;
const fake = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const objectKey = decodeURIComponent(url.pathname.replace(/^\/[^/]+\//, ''));
  if (req.method === 'PUT') {
    if (failPuts) { res.statusCode = 500; res.end('<Error><Code>InternalError</Code></Error>'); return; }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      objects.set(objectKey, { body: Buffer.concat(chunks), type: req.headers['content-type'] || 'application/octet-stream' });
      res.statusCode = 200; res.end();
    });
    return;
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    const found = objects.get(objectKey);
    if (!found) { res.statusCode = 404; res.setHeader('Content-Type', 'application/xml'); res.end('<Error><Code>NoSuchKey</Code></Error>'); return; }
    res.setHeader('Content-Type', found.type);
    res.setHeader('Content-Length', String(found.body.length));
    res.statusCode = 200;
    res.end(req.method === 'HEAD' ? undefined : found.body);
    return;
  }
  if (req.method === 'DELETE') { objects.delete(objectKey); res.statusCode = 204; res.end(); return; }
  res.statusCode = 405; res.end();
});
await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));
const endpoint = `http://127.0.0.1:${fake.address().port}`;

const s3 = createS3Storage({
  bucket: 'niva-test-private',
  region: 'us-east-1',
  endpoint,
  forcePathStyle: true,
  accessKeyId: 'test',
  secretAccessKey: 'test',
});

const s3Key = `garden-${Date.now()}-1234567890ab.png`;
const s3Put = await s3.put(s3Key, PNG, { contentType: 'image/png' });
ok('s3: upload reports sha256', s3Put.sha256 === crypto.createHash('sha256').update(PNG).digest('hex'));
ok('s3: exists after upload', await s3.exists(s3Key));
ok('s3: retrieve returns identical bytes', (await s3.getBuffer(s3Key)).equals(PNG));
const s3Stream = await s3.getStream(s3Key);
const s3Chunks = [];
for await (const chunk of s3Stream.stream) s3Chunks.push(chunk);
ok('s3: stream reports size/content type and bytes',
  s3Stream.size === PNG.length && s3Stream.contentType === 'image/png'
  && Buffer.concat(s3Chunks).equals(PNG));
ok('s3: sha256 matches', (await s3.sha256(s3Key)) === s3Put.sha256);
ok('s3: delete removes the object', await s3.delete(s3Key));
ok('s3: missing object is not found', await s3.getBuffer(s3Key).then(() => false).catch((e) => e.code === 'OBJECT_NOT_FOUND'));
ok('s3: missing object is not conflated with an outage', (await s3.exists(s3Key)) === false);

const failKey = `garden-${Date.now()}-deadbeefdead.png`;
failPuts = true;
let uploadError = null;
try { await s3.put(failKey, PNG); } catch (err) { uploadError = err; }
failPuts = false;
ok('s3: upload failure surfaces as UPLOAD_FAILED', uploadError?.code === 'UPLOAD_FAILED');
ok('s3: failed upload left no object', (await s3.exists(failKey)) === false);

await s3.put(s3Key, PNG, { contentType: 'image/png' });
const s3AfterRestart = createS3Storage({
  bucket: 'niva-test-private', region: 'us-east-1', endpoint, forcePathStyle: true,
  accessKeyId: 'test', secretAccessKey: 'test',
});
ok('s3: a new client sees the same object (restart persistence)', (await s3AfterRestart.getBuffer(s3Key)).equals(PNG));

ok('s3: invalid key rejected before any request', await s3.put('../escape.png', PNG).then(() => false).catch((e) => e.code === 'INVALID_KEY'));
ok('s3: oversized object rejected', await s3.put('garden-1-aaaaaaaaaaaa.png', Buffer.alloc(13 * 1024 * 1024)).then(() => false).catch((e) => e.code === 'OBJECT_TOO_LARGE'));

fake.close();

// ---------------------------------------------------------------- migration dry run
const migrationSource = path.join(tmp, 'migrate-src');
fs.mkdirSync(migrationSource, { recursive: true });
fs.writeFileSync(path.join(migrationSource, 'garden-1700000000000-abcdefabcdef.png'), PNG);
fs.writeFileSync(path.join(migrationSource, 'plant-photo-1.png'), PNG);
fs.writeFileSync(path.join(migrationSource, 'notes.txt'), 'not an image');
const migration = spawnSync(process.execPath, [path.join(BACKEND, 'scripts', 'migrate-storage.mjs'), '--dry-run'], {
  cwd: BACKEND,
  env: { ...process.env, UPLOAD_DIR: migrationSource, STORAGE_DRIVER: 'local', NODE_ENV: 'test' },
  encoding: 'utf8',
});
ok('migration: dry-run exits 0', migration.status === 0, migration.stderr);
ok('migration: scans images only', /scanned=2\b/.test(migration.stdout), migration.stdout);
// The local target is the same directory, so both objects are already present
// and the dry run reports them as skipped rather than planned.
ok('migration: recognises already-present objects', /already-present=2\b/.test(migration.stdout), migration.stdout);
ok('migration: leaves source files untouched', fs.existsSync(path.join(migrationSource, 'plant-photo-1.png')));
const reportDir = path.join(BACKEND, '.storage-migration');
const reports = fs.existsSync(reportDir) ? fs.readdirSync(reportDir).filter((f) => f.endsWith('.json')) : [];
ok('migration: writes a machine-readable report', reports.length > 0);

// cleanup
fs.rmSync(tmp, { recursive: true, force: true });
for (const file of reports) fs.unlinkSync(path.join(reportDir, file));
if (fs.existsSync(reportDir)) fs.rmSync(reportDir, { recursive: true, force: true });

console.log(`\nSTORAGE: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
