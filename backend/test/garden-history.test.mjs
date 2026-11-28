// Persistent AI Garden Generation History — API, ownership and durability.
//
// Runs against the disposable database + test API started by
// test/run-isolated.sh (never the development database on :5433/niva, never
// the dev API on :4000). AI providers are never called: the suite registers
// completed generations through the real save endpoint, using real image
// files in the configured upload directory, exactly as /api/garden/recreate
// does after a provider returns.
//
// Covers:
//   1. anonymous access rejected on list / get / delete / save
//   2. successful generation persistence (row + file + API shape)
//   3. history retrieval and pagination (limit / offset / total / hasMore)
//   4. single-generation retrieval
//   5. deletion removes the record AND the stored image files
//   6. persistence across an application restart (a second API process reads
//      the same history from Postgres + the shared upload directory)
//   7. ownership enforcement (User B cannot read, delete or claim User A's)
//   8. invalid input and invalid ids rejected safely
//   9. failed generation handling (no misleading history entry)
//  10. missing image/storage handling (record still deletable)
//  11. migration safety (additive only; columns + index registered)
//  12. frontend contracts (history refetches on mount and after generation)
//
// Run: node backend/test/garden-history.test.mjs   (inside run-isolated.sh)

import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertIsolation } from './isolation-guard.mjs';
import { pool } from '../src/db.js';

assertIsolation({ api: true, db: true });

const BASE = process.env.API_BASE;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(HERE, '..');
const REPO = path.resolve(BACKEND, '..');
const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(BACKEND, 'uploads');

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}

async function signup(label) {
  const email = `garden-history-${label}-${Date.now()}-${randomBytes(3).toString('hex')}@example.com`;
  const res = await api('/api/auth/signup', {
    method: 'POST',
    body: { email, password: 'GardenHistory!2345', fullName: `Garden ${label}` },
  });
  if (res.status !== 201) throw new Error(`signup ${label} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.token, id: res.body.user.id, email };
}

const createdFiles = new Set();
function storedImage({ generated = true } = {}) {
  const name = generated
    ? `garden-${Date.now()}-${randomBytes(6).toString('hex')}.png`
    : `${Date.now()}-${randomBytes(6).toString('hex')}.png`;
  const abs = path.join(UPLOAD_DIR, name);
  writeFileSync(abs, PNG);
  createdFiles.add(abs);
  return { url: `/uploads/${name}`, abs, name };
}

function saveBody(image, extra = {}) {
  return {
    generatedImageUrl: image.url,
    originalImageUrl: null,
    provider: 'leonardo',
    model: 'phoenix-1.0',
    answers: ANSWERS,
    ...extra,
  };
}

async function saveGeneration(token, image, extra) {
  return api('/api/garden/generations', { method: 'POST', token, body: saveBody(image, extra) });
}

function startApi(port) {
  return spawn(process.execPath, ['src/index.js'], {
    cwd: BACKEND,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
}

async function waitHealthy(origin, attempts = 40) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const userIds = [];

try {
  // ================================================================ setup
  const userA = await signup('a');
  const userB = await signup('b');
  userIds.push(userA.id, userB.id);

  // ============================================================ 1. anonymous
  console.log('== Anonymous access is rejected ==');
  const anonList = await api('/api/garden/generations');
  const anonOne = await api(`/api/garden/generations/${randomUUID()}`);
  const anonDelete = await api(`/api/garden/generations/${randomUUID()}`, { method: 'DELETE' });
  const anonSave = await api('/api/garden/generations', { method: 'POST', body: saveBody(storedImage()) });
  ok('anonymous list → 401', anonList.status === 401, `got ${anonList.status}`);
  ok('anonymous get → 401', anonOne.status === 401, `got ${anonOne.status}`);
  ok('anonymous delete → 401', anonDelete.status === 401, `got ${anonDelete.status}`);
  ok('anonymous save → 401', anonSave.status === 401, `got ${anonSave.status}`);
  ok('401 responses carry a JSON error, not a stack trace', typeof anonList.body?.error === 'string');

  // ================================================== 2. persistence + shape
  console.log('== Successful generation is persisted ==');
  const imageA = storedImage();
  const originalA = storedImage({ generated: false });
  const savedA = await saveGeneration(userA.token, imageA, { originalImageUrl: originalA.url });

  ok('save returns 201', savedA.status === 201, `got ${savedA.status} ${JSON.stringify(savedA.body)}`);
  const genA = savedA.body?.generation;
  ok('saved record has a real UUID id', UUID_RE.test(genA?.id || ''), JSON.stringify(genA));
  ok('saved record points at the stored generated image', genA?.generatedImageUrl === imageA.url);
  ok('saved record keeps the original reference photo', genA?.originalImageUrl === originalA.url);
  ok('saved record carries provider and model', genA?.provider === 'leonardo' && genA?.model === 'phoenix-1.0');
  ok('saved record carries the questionnaire answers', genA?.preferences?.style === 'tropical' && genA?.preferences?.spaceType === 'balcony');
  ok('saved record never exposes user_id', genA && !('userId' in genA) && !('user_id' in genA));
  ok('saved record has a creation timestamp', !Number.isNaN(new Date(genA?.createdAt).getTime()));

  const { rows: dbRows } = await pool.query(
    'select user_id, status, generated_image_url, answers, model from garden_generations where id = $1',
    [genA.id],
  );
  ok('PostgreSQL row belongs to the authenticated user', dbRows[0]?.user_id === userA.id);
  ok('PostgreSQL row is completed with a generated image', dbRows[0]?.status === 'completed' && dbRows[0]?.generated_image_url === imageA.url);
  ok('answers + model are stored as structured columns', dbRows[0]?.answers?.style === 'tropical' && dbRows[0]?.model === 'phoenix-1.0');
  ok('the generated image file exists on disk', existsSync(imageA.abs));

  const repeat = await saveGeneration(userA.token, imageA, { originalImageUrl: originalA.url });
  ok('re-saving the same image is idempotent (200, same id)', repeat.status === 200 && repeat.body?.generation?.id === genA.id,
    `got ${repeat.status} ${repeat.body?.generation?.id}`);
  const { rows: dup } = await pool.query('select count(*)::int n from garden_generations where generated_image_url = $1', [imageA.url]);
  ok('idempotent save did not duplicate the row', dup[0].n === 1, `rows=${dup[0].n}`);

  // ==================================================== 3. list + pagination
  console.log('== History retrieval and pagination ==');
  const listA = await api('/api/garden/generations?limit=10&offset=0', { token: userA.token });
  ok('history returns 200', listA.status === 200, `got ${listA.status}`);
  ok('history contains the saved design', (listA.body?.items || []).some((g) => g.id === genA.id));
  ok('pagination reports the real total', listA.body?.pagination?.total === 1, JSON.stringify(listA.body?.pagination));

  // Logging out and back in must yield the same saved designs: the history is
  // keyed by the account, not by the token or an in-memory session.
  const relogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: userA.email, password: 'GardenHistory!2345' },
  });
  ok('the user can sign in again', relogin.status === 200 && typeof relogin.body?.token === 'string', `got ${relogin.status}`);
  const reloginList = await api('/api/garden/generations?limit=10', { token: relogin.body?.token });
  ok('history survives logging out and back in', (reloginList.body?.items || []).some((g) => g.id === genA.id));

  const image2 = storedImage();
  const image3 = storedImage();
  const saved2 = await saveGeneration(userA.token, image2);
  const saved3 = await saveGeneration(userA.token, image3);
  ok('additional designs save successfully', saved2.status === 201 && saved3.status === 201,
    `${saved2.status}/${saved3.status}`);

  const page1 = await api('/api/garden/generations?limit=2&offset=0', { token: userA.token });
  ok('page 1 honours limit', page1.body?.items?.length === 2, `len=${page1.body?.items?.length}`);
  ok('page 1 reports total = 3', page1.body?.pagination?.total === 3, String(page1.body?.pagination?.total));
  ok('page 1 reports hasMore', page1.body?.pagination?.hasMore === true);

  const page2 = await api('/api/garden/generations?limit=2&offset=2', { token: userA.token });
  ok('page 2 returns the remaining design', page2.body?.items?.length === 1, `len=${page2.body?.items?.length}`);
  ok('page 2 reports no more pages', page2.body?.pagination?.hasMore === false);
  ok('pages do not overlap', !page2.body.items.some((item) => page1.body.items.some((p) => p.id === item.id)));
  ok('history is newest first', new Date(page1.body.items[0].createdAt) >= new Date(page2.body.items[0].createdAt));

  const badLimit = await api('/api/garden/generations?limit=abc', { token: userA.token });
  ok('non-numeric pagination is rejected with 400', badLimit.status === 400, `got ${badLimit.status}`);
  const capped = await api('/api/garden/generations?limit=500', { token: userA.token });
  ok('limit is capped to a sensible maximum', capped.body?.pagination?.limit === 50, String(capped.body?.pagination?.limit));

  // ===================================================== 4. single retrieval
  console.log('== Single-generation retrieval ==');
  const oneA = await api(`/api/garden/generations/${genA.id}`, { token: userA.token });
  ok('owner can fetch one generation by id', oneA.status === 200 && oneA.body?.generation?.id === genA.id);
  ok('single response matches the list shape', oneA.body?.generation?.generatedImageUrl === imageA.url);

  // ======================================================= 7. ownership
  console.log('== Ownership enforcement ==');
  const foreignGet = await api(`/api/garden/generations/${genA.id}`, { token: userB.token });
  ok('User B cannot read User A\'s generation (404, no existence leak)', foreignGet.status === 404, `got ${foreignGet.status}`);

  const foreignDelete = await api(`/api/garden/generations/${genA.id}`, { method: 'DELETE', token: userB.token });
  ok('User B cannot delete User A\'s generation (404)', foreignDelete.status === 404, `got ${foreignDelete.status}`);
  ok('the record still exists after the foreign delete attempt', existsSync(imageA.abs));
  const { rows: stillThere } = await pool.query('select count(*)::int n from garden_generations where id = $1', [genA.id]);
  ok('the database row survived the foreign delete attempt', stillThere[0].n === 1);

  const foreignClaim = await saveGeneration(userB.token, imageA);
  ok('User B cannot claim User A\'s stored image (409)', foreignClaim.status === 409, `got ${foreignClaim.status}`);

  const listB = await api('/api/garden/generations', { token: userB.token });
  ok('User B\'s history is empty', (listB.body?.items || []).length === 0, `got ${listB.body?.items?.length}`);

  // ================================================ 8. invalid input + ids
  console.log('== Invalid input and invalid ids ==');
  const invalidCases = [
    ['no answers', { ...saveBody(storedImage()), answers: {} }],
    ['remote URL', { ...saveBody(storedImage()), generatedImageUrl: 'https://evil.example/steal.png' }],
    ['path traversal', { ...saveBody(storedImage()), generatedImageUrl: '/uploads/../package.json' }],
    ['nested path', { ...saveBody(storedImage()), generatedImageUrl: '/uploads/sub/garden.png' }],
    ['missing file', { ...saveBody(storedImage()), generatedImageUrl: `/uploads/garden-${Date.now()}-${randomBytes(6).toString('hex')}.png` }],
    ['unknown provider', { ...saveBody(storedImage()), provider: 'openai' }],
    ['non-string model', { ...saveBody(storedImage()), model: 42 }],
    ['bad original image', { ...saveBody(storedImage()), originalImageUrl: '/uploads/does-not-exist.png' }],
  ];
  for (const [label, body] of invalidCases) {
    const res = await api('/api/garden/generations', { method: 'POST', token: userA.token, body });
    ok(`rejects ${label} with 400`, res.status === 400, `got ${res.status} ${JSON.stringify(res.body)}`);
  }
  const { rows: noJunk } = await pool.query(
    'select count(*)::int n from garden_generations where user_id = $1 and status = \'completed\'',
    [userA.id],
  );
  ok('rejected saves created no rows', noJunk[0].n === 3, `rows=${noJunk[0].n}`);

  const badId = await api('/api/garden/generations/not-a-uuid', { token: userA.token });
  ok('malformed id is rejected with 400', badId.status === 400, `got ${badId.status}`);
  const injection = await api(`/api/garden/generations/${encodeURIComponent("' or 1=1 --")}`, { token: userA.token });
  ok('SQL-injection-shaped id is rejected without a query error', injection.status === 400, `got ${injection.status}`);
  const missingId = await api(`/api/garden/generations/${randomUUID()}`, { token: userA.token });
  ok('unknown id answers 404', missingId.status === 404, `got ${missingId.status}`);

  // ================================================ 8b. upload validation
  console.log('== Upload validation (garden reference photo) ==');
  const postForm = async (token, form) => fetch(`${BASE}/api/garden/recreate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

  const wrongTypeForm = new FormData();
  wrongTypeForm.append('image', new Blob([Buffer.from('not an image')], { type: 'text/plain' }), 'notes.txt');
  wrongTypeForm.append('spaceType', 'balcony');
  const wrongType = await postForm(userA.token, wrongTypeForm);
  ok('a non-image upload is rejected with 400', wrongType.status === 400, `got ${wrongType.status}`);
  ok('the rejection names the accepted image types', /image/i.test(wrongType.body?.error || ''), JSON.stringify(wrongType.body));

  const hugeForm = new FormData();
  hugeForm.append('image', new Blob([Buffer.alloc(6 * 1024 * 1024, 1)], { type: 'image/png' }), 'huge.png');
  hugeForm.append('spaceType', 'balcony');
  const huge = await postForm(userA.token, hugeForm);
  ok('an oversized upload (>5 MB) is rejected with 400', huge.status === 400, `got ${huge.status}`);
  ok('upload errors do not leak server paths or stack traces',
    !/uploads|node_modules|\bat Object\b|\\\\/.test(JSON.stringify(wrongType.body || {}) + JSON.stringify(huge.body || {})),
    JSON.stringify({ wrongType: wrongType.body, huge: huge.body }));

  const listing = await fetch(`${BASE}/uploads/`);
  ok('the upload directory is not listable', listing.status !== 200, `got ${listing.status}`);
  const traversalRes = await fetch(`${BASE}/uploads/..%2f..%2fbackend%2fpackage.json`);
  ok('static path traversal cannot read project files', traversalRes.status !== 200, `got ${traversalRes.status}`);

  // ====================================== 9. failed generations stay hidden
  console.log('== Failed generation handling ==');
  const { rows: failedRows } = await pool.query(
    `insert into garden_generations (user_id, answers, generated_image_url, provider, status, error_message)
     values ($1, $2::jsonb, null, null, 'generation_failed', 'All providers failed.')
     returning id`,
    [userA.id, JSON.stringify(ANSWERS)],
  );
  const failedId = failedRows[0].id;
  const listAfterFailure = await api('/api/garden/generations?limit=50', { token: userA.token });
  ok('a failed attempt is not listed as a saved design', !listAfterFailure.body.items.some((g) => g.id === failedId));
  ok('a failed attempt does not inflate the history total', listAfterFailure.body.pagination.total === 3,
    String(listAfterFailure.body.pagination.total));
  const failedOne = await api(`/api/garden/generations/${failedId}`, { token: userA.token });
  ok('a failed attempt cannot be opened as a design (404)', failedOne.status === 404, `got ${failedOne.status}`);

  // ==================================================== 5. deletion + storage
  console.log('== Deletion removes the record and its images ==');
  const deleteA = await api(`/api/garden/generations/${genA.id}`, { method: 'DELETE', token: userA.token });
  ok('owner can delete their generation', deleteA.status === 200 && deleteA.body?.ok === true, `got ${deleteA.status}`);
  ok('both stored files are removed', !existsSync(imageA.abs) && !existsSync(originalA.abs),
    `generated=${existsSync(imageA.abs)} original=${existsSync(originalA.abs)}`);
  ok('the response reports the files it actually removed', deleteA.body?.imagesRemoved === 2, String(deleteA.body?.imagesRemoved));
  const { rows: goneRows } = await pool.query('select count(*)::int n from garden_generations where id = $1', [genA.id]);
  ok('the database row is gone', goneRows[0].n === 0);
  const afterDelete = await api('/api/garden/generations?limit=50', { token: userA.token });
  ok('deleted design no longer appears in history', !afterDelete.body.items.some((g) => g.id === genA.id));
  const deleteAgain = await api(`/api/garden/generations/${genA.id}`, { method: 'DELETE', token: userA.token });
  ok('deleting twice answers 404 (idempotent outcome)', deleteAgain.status === 404, `got ${deleteAgain.status}`);

  // Missing image on disk: the record is still removable, and the response is
  // honest about removing zero files.
  const lostImage = storedImage();
  const savedLost = await saveGeneration(userA.token, lostImage);
  unlinkSync(lostImage.abs);
  createdFiles.delete(lostImage.abs);
  const deleteLost = await api(`/api/garden/generations/${savedLost.body.generation.id}`, { method: 'DELETE', token: userA.token });
  ok('a generation whose file is already missing can still be deleted', deleteLost.status === 200, `got ${deleteLost.status}`);
  ok('missing storage is reported honestly (0 files removed)', deleteLost.body?.imagesRemoved === 0, String(deleteLost.body?.imagesRemoved));

  // ============================================== 6. persistence across restart
  console.log('== Persistence across an application restart ==');
  const survivorImage = storedImage();
  const survivorSaved = await saveGeneration(userA.token, survivorImage);
  const survivorId = survivorSaved.body?.generation?.id;
  ok('survivor design saved before restart', survivorSaved.status === 201 && UUID_RE.test(survivorId || ''));

  const restarted = startApi(4311);
  try {
    const healthy = await waitHealthy('http://127.0.0.1:4311');
    ok('a second API process starts on the same database', healthy);
    if (healthy) {
      const afterRestart = await fetch('http://127.0.0.1:4311/api/garden/generations?limit=50', {
        headers: { Authorization: `Bearer ${userA.token}` },
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
      ok('the session token is still valid after restart', afterRestart.status === 200, `got ${afterRestart.status}`);
      ok('history survives the restart', (afterRestart.body?.items || []).some((g) => g.id === survivorId));
      ok('the stored image is still served after restart', existsSync(survivorImage.abs));
    }
  } finally {
    restarted.kill();
  }

  // ================================================== 11. migration safety
  console.log('== Migration safety ==');
  const registry = readFileSync(path.join(REPO, 'database/migrations/registry.mjs'), 'utf8');
  ok('0013 is registered after 0012', /0012_nearby_vendor_counts[\s\S]*0013_garden_history/.test(registry));
  const expected = readFileSync(path.join(REPO, 'database/migrations/expected-schema.mjs'), 'utf8');
  ok('expected schema asserts the new columns', /table: 'garden_generations', column: 'answers'/.test(expected)
    && /table: 'garden_generations', column: 'model'/.test(expected));
  ok('expected schema asserts the history index', /idx_garden_generations_user_created/.test(expected));
  const migration = readFileSync(path.join(REPO, 'database/migrations/migrate-garden-history.mjs'), 'utf8');
  ok('the migration is additive only (no drop / truncate / delete)',
    !/\bdrop\s+(table|column|index|constraint)\b|\btruncate\b|\bdelete\s+from\b/i.test(migration));

  const { rows: cols } = await pool.query(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'garden_generations'`,
  );
  const colNames = cols.map((c) => c.column_name);
  ok('the test database has answers + model columns', colNames.includes('answers') && colNames.includes('model'));
  ok('the discrete answer columns are preserved (no rewrite)', ['space_type', 'sunlight', 'style', 'budget'].every((c) => colNames.includes(c)));

  // ================================================== 12. frontend contracts
  console.log('== Frontend contracts ==');
  const historySrc = readFileSync(path.join(REPO, 'frontend/src/components/myGarden/GardenHistory.jsx'), 'utf8');
  ok('history loads from the API on mount', /useEffect\(\(\)\s*=>\s*\{\s*load\(\);/.test(historySrc));
  ok('history refetches after a new generation', /GARDEN_GENERATED_EVENT/.test(historySrc));
  ok('deletion requires an explicit confirmation step', /confirmId/.test(historySrc) && /Confirm/.test(historySrc));
  ok('history renders loading, empty and error states', /Loading your saved designs/.test(historySrc)
    && /No saved designs yet/.test(historySrc) && /role="alert"/.test(historySrc));

  const dashboardSrc = readFileSync(path.join(REPO, 'frontend/src/components/myGarden/MyGardenDashboard.jsx'), 'utf8');
  ok('My Garden exposes the AI Design History tab', /<GardenHistory\s*\/>/.test(dashboardSrc) && /AI Design History/.test(dashboardSrc));

  const builderSrc = readFileSync(path.join(REPO, 'frontend/src/components/gardenBuilder/GardenBuilder.jsx'), 'utf8');
  ok('the builder saves/announces a finished design', /notifyGardenGenerated\(/.test(builderSrc) && /saveGardenGeneration\(/.test(builderSrc));

  console.log(`\n${passed} passed, ${failed} failed`);
} catch (err) {
  console.error('✗ suite error:', err);
  failed += 1;
} finally {
  // Isolated database only — this pool points at DATABASE_URL (niva_test_*).
  try {
    if (userIds.length) {
      await pool.query('delete from garden_generations where user_id = any($1::uuid[])', [userIds]);
    }
  } catch (err) {
    console.error('cleanup: could not remove test generations:', err.message);
  }
  await pool.end().catch(() => {});

  for (const file of createdFiles) {
    try { if (existsSync(file)) unlinkSync(file); } catch { /* best effort */ }
  }
  process.exit(failed ? 1 : 0);
}
