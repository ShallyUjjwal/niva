// Generated garden image privacy — private serving, signed capability links,
// ownership, deletion and path-traversal resistance.
//
// Runs against the disposable database + test API started by
// test/run-isolated.sh. No AI provider is called: the suite writes a real PNG
// with the server's generated-image naming scheme and registers it through the
// public save endpoint, exactly as /api/garden/recreate does after a provider
// returns.
//
// Covers:
//   1. unauthenticated access to a generated file is refused
//   2. unsigned / tampered / expired capability links are refused
//   3. the owner's API responses carry a working short-lived link
//   4. the link is private-cacheable, not a public static asset
//   5. another user neither sees nor can address the image
//   6. deleting the generation removes the file and the link stops working
//   7. ordinary catalog uploads keep their existing public behaviour
//   8. traversal / encoded path attempts cannot escape the upload root
//
// Run: node backend/test/image-privacy.test.mjs   (inside run-isolated.sh)

import { randomBytes } from 'node:crypto';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertIsolation } from './isolation-guard.mjs';
import { signGardenImageUrl } from '../src/services/garden/imageAccess.js';

assertIsolation({ api: true, db: true });

const BASE = process.env.API_BASE;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(HERE, '..');
const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(BACKEND, 'uploads');

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const ANSWERS = {
  spaceType: 'balcony',
  sunlight: 'medium',
  size: 'small',
  maintenance: 'a-little',
  style: 'tropical',
  budget: '3000-5000',
  density: 'balanced',
};

let passed = 0;
let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed += 1; console.log(`  ✓ ${name}`); }
  else { failed += 1; console.log(`  ✗ ${name} ${extra}`); }
};

async function api(pathname, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* not json */ }
  return { status: res.status, body: json, headers: res.headers };
}

async function signup(prefix) {
  const email = `${prefix}-${Date.now()}-${randomBytes(3).toString('hex')}@niva.test`;
  const res = await api('/api/auth/signup', {
    method: 'POST',
    body: { email, password: 'NivaE2e!2026', fullName: 'Image Privacy Test' },
  });
  if (res.status !== 201 || !res.body?.token) {
    throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return { token: res.body.token, id: res.body.user?.id };
}

function storedGeneratedName() {
  return `garden-${Date.now()}-${randomBytes(6).toString('hex')}.png`;
}

const created = [];

async function main() {
  const userA = await signup('img-a');
  const userB = await signup('img-b');

  const name = storedGeneratedName();
  const abs = path.join(UPLOAD_DIR, name);
  writeFileSync(abs, PNG);
  created.push(abs);
  const rawUrl = `/uploads/${name}`;

  const saved = await api('/api/garden/generations', {
    method: 'POST',
    token: userA.token,
    body: {
      answers: ANSWERS,
      generatedImageUrl: rawUrl,
      provider: 'leonardo',
      model: 'privacy-fixture',
    },
  });
  ok('owner can save a generated design', saved.status === 201, `status ${saved.status}`);
  const generation = saved.body?.generation;
  const id = generation?.id;
  ok('response keeps the stored path', generation?.generatedImageUrl === rawUrl);
  ok(
    'response carries a signed short-lived image link',
    typeof generation?.imageUrl === 'string'
      && generation.imageUrl.startsWith(`${rawUrl}?exp=`),
    generation?.imageUrl,
  );

  // 1. The static file is no longer public.
  const anon = await api(rawUrl);
  ok('anonymous raw file access is refused', anon.status === 403, `status ${anon.status}`);

  const noQuery = await fetch(`${BASE}${rawUrl}`);
  ok('plain static GET is refused too', noQuery.status === 403, `status ${noQuery.status}`);

  // 2. Capability verification.
  const tampered = generation.imageUrl.replace(/sig=([A-Za-z0-9_-]+)$/, (m, sig) =>
    `sig=${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`);
  ok('tampered signature changes the link', tampered !== generation.imageUrl);
  const tamperedRes = await api(tampered);
  ok('tampered signature is refused', tamperedRes.status === 403, `status ${tamperedRes.status}`);

  const tamperedUid = generation.imageUrl.replace(/uid=[^&]+/, 'uid=00000000-0000-0000-0000-000000000000');
  ok('signature is bound to the owning user', (await api(tamperedUid)).status === 403);

  const expired = signGardenImageUrl(rawUrl, {
    userId: userA.id,
    ttlSeconds: 1,
    now: Date.now() - 120_000,
  });
  const expiredRes = await api(expired);
  ok('expired link is refused', expiredRes.status === 410, `status ${expiredRes.status}`);

  const missingSig = await api(`${rawUrl}?exp=${Math.floor(Date.now() / 1000) + 60}&uid=${userA.id}`);
  ok('missing signature is refused', missingSig.status === 403, `status ${missingSig.status}`);

  // 3. The signed link serves the actual image, privately.
  const served = await fetch(`${BASE}${generation.imageUrl}`);
  ok('signed link serves the image', served.status === 200, `status ${served.status}`);
  ok('served as an image', (served.headers.get('content-type') || '').startsWith('image/png'));
  ok('served with a private cache policy', /private/.test(served.headers.get('cache-control') || ''));
  ok('served with nosniff', served.headers.get('x-content-type-options') === 'nosniff');
  const bytes = Buffer.from(await served.arrayBuffer());
  ok('served bytes match the stored file', bytes.length === PNG.length);

  // 4. Ownership.
  const listB = await api('/api/garden/generations', { token: userB.token });
  ok('other user sees an empty history', listB.status === 200 && listB.body?.items?.length === 0);
  const getAsB = await api(`/api/garden/generations/${id}`, { token: userB.token });
  ok('other user cannot fetch the record', getAsB.status === 404, `status ${getAsB.status}`);
  const rawAsB = await api(rawUrl, { token: userB.token });
  ok('other user cannot fetch the raw file', rawAsB.status === 403, `status ${rawAsB.status}`);
  const deleteAsB = await api(`/api/garden/generations/${id}`, { method: 'DELETE', token: userB.token });
  ok('other user cannot delete it', deleteAsB.status === 404, `status ${deleteAsB.status}`);

  const anonList = await api('/api/garden/generations');
  ok('anonymous history listing is refused', anonList.status === 401, `status ${anonList.status}`);

  // 6b. Customer reference photos are private too, and the owner gets a
  // signed preview link from the history API.
  const refName = `gardenref-${Date.now()}-${randomBytes(6).toString('hex')}.png`;
  const refAbs = path.join(UPLOAD_DIR, refName);
  writeFileSync(refAbs, PNG);
  created.push(refAbs);
  const refRaw = `/uploads/${refName}`;
  const secondName = storedGeneratedName();
  const secondAbs = path.join(UPLOAD_DIR, secondName);
  writeFileSync(secondAbs, PNG);
  created.push(secondAbs);

  const refSaved = await api('/api/garden/generations', {
    method: 'POST',
    token: userA.token,
    body: { answers: ANSWERS, generatedImageUrl: `/uploads/${secondName}`, originalImageUrl: refRaw },
  });
  ok('reference photo can be attached to a record', refSaved.status === 201, `status ${refSaved.status}`);
  const refPreview = refSaved.body?.generation?.originalImagePreviewUrl;
  ok('reference photo preview is signed', typeof refPreview === 'string' && refPreview.startsWith(`${refRaw}?exp=`));
  ok('anonymous reference photo access is refused', (await api(refRaw)).status === 403);
  ok('reference photo is private even when signed in', (await api(refRaw, { token: userA.token })).status === 403);
  ok('owner can fetch the signed reference preview', (await fetch(`${BASE}${refPreview}`)).status === 200);
  ok('signed reference preview is not cached publicly', /private/.test((await fetch(`${BASE}${refPreview}`)).headers.get('cache-control') || ''));

  // 7. Catalog uploads keep public static behaviour.
  const publicName = `plant-public-${randomBytes(6).toString('hex')}.png`;
  const publicAbs = path.join(UPLOAD_DIR, publicName);
  writeFileSync(publicAbs, PNG);
  created.push(publicAbs);
  const publicRes = await fetch(`${BASE}/uploads/${publicName}`);
  ok('catalog uploads remain public', publicRes.status === 200, `status ${publicRes.status}`);

  // 8. Traversal attempts never escape the upload root.
  for (const probe of [
    '/uploads/..%2F..%2Fpackage.json',
    '/uploads/%2e%2e%2f%2e%2e%2fpackage.json',
    '/uploads/garden-1700000000000-abcdefabcdef.png/../../package.json',
    `/uploads/${name}%00.png`,
  ]) {
    const res = await fetch(`${BASE}${probe}`);
    const text = await res.text();
    ok(`traversal probe is contained (${probe.slice(0, 34)}…)`, res.status !== 200 && !text.includes('"name": "niva"'), `status ${res.status}`);
  }

  // 6. Deletion removes the file; the link must stop serving.
  const deleted = await api(`/api/garden/generations/${id}`, { method: 'DELETE', token: userA.token });
  ok('owner can delete the design', deleted.status === 200, `status ${deleted.status}`);
  ok('stored image file was removed', !existsSync(abs));
  const afterDelete = await fetch(`${BASE}${generation.imageUrl}`);
  ok('deleted image link returns 404', afterDelete.status === 404, `status ${afterDelete.status}`);

  console.log(`\nIMAGE PRIVACY: ${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

main()
  .catch((err) => {
    console.error('✗ image privacy suite error:', err.message);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const file of created) {
      try { if (existsSync(file)) unlinkSync(file); } catch { /* best effort */ }
    }
  });
