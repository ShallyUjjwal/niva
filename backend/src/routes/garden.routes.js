import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { ah, requireAuth } from '../middleware/auth.js';
import { uploadImage, newImageKey, IMAGE_TYPES, verifyImageContent } from '../middleware/upload.js';
import { gardenLimiter } from '../middleware/rateLimit.js';
import { generateGardenDesign, isGardenAiMockEnabled, sanitizeAnswers } from '../services/garden/GardenGenerationService.js';
import { isLeonardoConfigured } from '../services/garden/LeonardoProvider.js';
import { isHuggingFaceConfigured } from '../services/garden/HuggingFaceProvider.js';
import { getStorage } from '../storage/index.js';
import { keyFromRef, storageRef } from '../storage/keys.js';
import { attachSignedImageUrls, signGardenImageUrl } from '../services/garden/imageAccess.js';
import {
  recordGeneration,
  listGenerationsForUser,
  saveCompletedGeneration,
  findGenerationByGeneratedUrl,
  getGenerationForUser,
  deleteGenerationForUser,
  isImageReferenced,
  mapGeneration,
} from '../services/garden/generationStore.js';

const router = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDERS = new Set(['leonardo', 'huggingface']);
// Names the server itself writes: reference photos are always
// `gardenref-<epoch ms>-<12 hex>.<ext>` and generated results
// `garden-<epoch ms>-<12 hex>.<ext>`. A client may only register an image that
// this server actually produced.
const GENERATED_NAME_RE = /^garden-\d{10,}-[0-9a-f]{12}\.(png|jpe?g|webp|gif|avif)$/i;
const EXT_BY_TYPE = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp',
  'image/gif': '.gif', 'image/avif': '.avif',
};

function storageUnavailable(res) {
  return res.status(503).json({ error: 'Image storage is unavailable. Please try again.' });
}

// POST /api/garden/recreate — multipart field "image" + wizard answer fields.
// Flow: auth → validate → store reference photo privately → provider
// → persist result → record history → respond with signed render links.
router.post('/recreate', requireAuth, gardenLimiter, uploadImage, verifyImageContent, ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided.' });

  const answers = sanitizeAnswers(req.body);
  if (!Object.keys(answers).length) {
    return res.status(400).json({ error: 'At least one Garden Builder answer is required.' });
  }
  if (!isGardenAiMockEnabled() && !isLeonardoConfigured() && !isHuggingFaceConfigured()) {
    return res.status(503).json({
      error: 'AI_NOT_CONFIGURED',
      message: 'Image generation is not configured on this server. No simulated result is shown.',
    });
  }

  const imageBuffer = req.file.buffer;
  const mimeType = req.file.mimetype || 'image/jpeg';
  const storage = getStorage();
  const inputKey = newImageKey(mimeType, 'gardenref-');
  try {
    await storage.put(inputKey, imageBuffer, { contentType: mimeType });
  } catch (err) {
    console.error('[garden] reference photo storage failed:', err.message);
    return storageUnavailable(res);
  }
  const inputRef = storageRef(inputKey);

  const result = await generateGardenDesign({ answers, imageBuffer, mimeType });

  if (!result.success) {
    try {
      await recordGeneration({
        userId: req.user.sub,
        answers,
        inputImageUrl: inputRef,
        generatedImageUrl: null,
        provider: null,
        status: 'generation_failed',
        errorMessage: 'All providers failed.',
      });
    } catch (dbErr) {
      console.error('[garden] failed to record generation:', dbErr.message);
    }
    return res.status(502).json({
      success: false,
      status: 'generation_failed',
      message: 'Garden generation failed. Please try again.',
    });
  }

  let generatedRef;
  if (result.imageUrl) {
    generatedRef = await persistRemoteImage(result.imageUrl);
  } else if (result.buffer) {
    const filename = `garden-${Date.now()}-${randomBytes(6).toString('hex')}.png`;
    try {
      await storage.put(filename, result.buffer, { contentType: 'image/png' });
      generatedRef = storageRef(filename);
    } catch (err) {
      console.error('[garden] result storage failed:', err.message);
      return storageUnavailable(res);
    }
  }
  if (!generatedRef) {
    return res.status(502).json({ success: false, status: 'generation_failed', message: 'Garden generation failed. Please try again.' });
  }

  let record = null;
  try {
    record = await recordGeneration({
      userId: req.user.sub,
      answers,
      inputImageUrl: inputRef,
      generatedImageUrl: generatedRef,
      provider: result.provider,
      model: result.model || null,
      status: 'completed',
      errorMessage: null,
    });
  } catch (dbErr) {
    // Generation succeeded; a history-write failure must not fail the request.
    // The client retries the save explicitly, so the object is still referenced.
    console.error('[garden] failed to record generation:', dbErr.message);
  }

  console.log(`[garden/recreate] ok provider=${result.provider} bytes=${imageBuffer.length}`);
  res.status(201).json({
    success: true,
    status: 'completed',
    url: generatedRef,
    // Private, short-lived render/download links.
    imageUrl: signGardenImageUrl(generatedRef, { userId: req.user.sub }),
    inputImageUrl: inputRef,
    inputImagePreviewUrl: signGardenImageUrl(inputRef, { userId: req.user.sub }),
    provider: result.provider,
    model: result.model || null,
    id: record?.id ?? null,
  });
}));

// POST /api/garden/generations — save a completed generation in history.
// Idempotent per stored image; only images this server stored can be
// registered, and a client URL is never fetched.
router.post('/generations', requireAuth, ah(async (req, res) => {
  const body = req.body || {};

  const answers = sanitizeAnswers(body.answers);
  if (!Object.keys(answers).length) {
    return res.status(400).json({ error: 'At least one Garden Builder answer is required.' });
  }

  const generated = await resolveStoredImage(body.generatedImageUrl, { generatedOnly: true });
  if (!generated) {
    return res.status(400).json({ error: 'A generated garden image from this server is required.' });
  }

  let original = null;
  if (body.originalImageUrl !== undefined && body.originalImageUrl !== null && body.originalImageUrl !== '') {
    original = await resolveStoredImage(body.originalImageUrl);
    if (!original) {
      return res.status(400).json({ error: 'originalImageUrl must reference an image stored by this server.' });
    }
  }

  let provider = null;
  if (body.provider !== undefined && body.provider !== null && body.provider !== '') {
    if (typeof body.provider !== 'string' || !PROVIDERS.has(body.provider.trim().toLowerCase())) {
      return res.status(400).json({ error: 'provider must be leonardo or huggingface.' });
    }
    provider = body.provider.trim().toLowerCase();
  }

  let model = null;
  if (body.model !== undefined && body.model !== null && body.model !== '') {
    if (typeof body.model !== 'string') {
      return res.status(400).json({ error: 'model must be a string.' });
    }
    model = body.model.trim().slice(0, 120) || null;
  }

  const existing = await findGenerationByGeneratedUrl(generated.url);
  if (existing) {
    if (existing.user_id !== req.user.sub) {
      return res.status(409).json({ error: 'This image is already saved.' });
    }
    return res.json({ ok: true, alreadySaved: true, generation: attachSignedImageUrls(mapGeneration(existing), req.user.sub) });
  }

  const row = await saveCompletedGeneration({
    userId: req.user.sub,
    answers,
    inputImageUrl: original?.url ?? null,
    generatedImageUrl: generated.url,
    provider,
    model,
  });
  if (!row) {
    const raced = await findGenerationByGeneratedUrl(generated.url);
    if (raced && raced.user_id === req.user.sub) {
      return res.json({ ok: true, alreadySaved: true, generation: attachSignedImageUrls(mapGeneration(raced), req.user.sub) });
    }
    return res.status(409).json({ error: 'This image is already saved.' });
  }

  res.status(201).json({ ok: true, generation: attachSignedImageUrls(mapGeneration(row), req.user.sub) });
}));

// GET /api/garden/generations?limit=20&offset=0 — the signed-in user's own
// completed designs, newest first. Private to the owner.
router.get('/generations', requireAuth, ah(async (req, res) => {
  const limit = parseCountQuery(req.query.limit, 20);
  const offset = parseCountQuery(req.query.offset, 0);
  if (limit === null || offset === null) {
    return res.status(400).json({ error: 'limit and offset must be non-negative integers.' });
  }

  const page = await listGenerationsForUser(req.user.sub, { limit, offset });
  res.json({
    ok: true,
    items: page.items.map((row) => attachSignedImageUrls(mapGeneration(row), req.user.sub)),
    pagination: {
      limit: page.limit,
      offset: page.offset,
      total: page.total,
      hasMore: page.offset + page.items.length < page.total,
    },
  });
}));

// GET /api/garden/generations/:id — one design, owner only.
router.get('/generations/:id', requireAuth, ah(async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid generation id.' });
  }
  const row = await getGenerationForUser(req.user.sub, req.params.id);
  if (!row) return res.status(404).json({ error: 'Generation not found.' });
  res.json({ ok: true, generation: attachSignedImageUrls(mapGeneration(row), req.user.sub) });
}));

// DELETE /api/garden/generations/:id — remove the owner's record and then the
// stored objects it referenced. The DB row is the source of truth: the row is
// deleted first (owner-scoped), then objects that no surviving row references
// are deleted from storage. A failed deletion is logged but never reported as
// a successful removal of a file it did not remove.
router.delete('/generations/:id', requireAuth, ah(async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid generation id.' });
  }

  const deleted = await deleteGenerationForUser(req.user.sub, req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Generation not found.' });

  let imagesRemoved = 0;
  for (const ref of [deleted.generated_image_url, deleted.input_image_url]) {
    if (!ref) continue;
    if (await isImageReferenced(ref)) continue;
    if (await removeStoredImage(ref)) imagesRemoved += 1;
  }

  res.json({ ok: true, id: deleted.id, imagesRemoved });
}));

/** Parse a pagination query value. Returns null for anything that is not a plain count. */
function parseCountQuery(value, fallback) {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d{1,6}$/.test(value.trim())) return null;
  return Number(value.trim());
}

/**
 * Resolve a stored `/uploads/<key>` reference through the storage adapter.
 * Client input is validated as a key (no traversal, image extension only);
 * `generatedOnly` additionally requires the server's generated-image naming
 * scheme. Existence is checked in storage, so a reference to a missing object
 * is rejected exactly like one that was never issued.
 */
async function resolveStoredImage(url, { generatedOnly = false } = {}) {
  const key = keyFromRef(url);
  if (!key) return null;
  if (generatedOnly && !GENERATED_NAME_RE.test(key)) return null;
  try {
    if (!(await getStorage().exists(key))) return null;
  } catch (err) {
    console.error('[garden] storage lookup failed:', err.message);
    return null;
  }
  return { key, url: storageRef(key), name: key };
}

/** Delete a stored object, confined to the storage adapter. */
async function removeStoredImage(ref) {
  const key = keyFromRef(ref);
  if (!key) return false;
  try {
    return await getStorage().delete(key);
  } catch (err) {
    console.error(`[garden] could not delete stored object ${key}:`, err.message);
    return false;
  }
}

/**
 * Reject hosts that are not publicly routable (Batch I2e).
 * The provider URL is not user input, but a compromised or misconfigured
 * provider must not be able to make the API fetch loopback, RFC1918,
 * link-local (cloud metadata) or IPv6 local addresses.
 */
function isNonPublicHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host === 'metadata.google.internal' || host === 'metadata') return true;
  if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) return true;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!v4) return false;
  const a = Number(v4[1]);
  const b = Number(v4[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true;
  return false;
}

/** Download a provider-hosted result into private storage. */
async function persistRemoteImage(remoteUrl) {
  let parsed;
  try { parsed = new URL(remoteUrl); } catch { return null; }
  if (parsed.protocol !== 'https:') return null;
  if (isNonPublicHost(parsed.hostname)) return null;

  const res = await fetch(parsed, { redirect: 'error' });
  if (!res.ok) return null;
  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const ext = EXT_BY_TYPE[contentType];
  if (!ext) return null;

  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > 10 * 1024 * 1024) return null;
  const filename = `garden-${Date.now()}-${randomBytes(6).toString('hex')}${ext}`;
  try {
    await getStorage().put(filename, buf, { contentType });
    return storageRef(filename);
  } catch (err) {
    console.error('[garden] provider image storage failed:', err.message);
    return null;
  }
}

export default router;
