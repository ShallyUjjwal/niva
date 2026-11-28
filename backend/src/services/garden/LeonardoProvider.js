// Leonardo AI provider — primary image generator for the Garden Builder.
//
// Official REST API (docs.leonardo.ai), backend-only:
//   1. POST /init-image        → { id, url } presigned upload details
//   2. PUT  <presigned url>    → raw image bytes (binary body, no auth header)
//   3. POST /generations       → { generationId } with init_image_id + prompt
//   4. GET  /generations/{id}  → poll until COMPLETE / FAILED, then image URLs
//
// One attempt per request — the service owns fallback, this file owns
// Leonardo specifics (endpoints, payload shape, polling, error mapping).
// Provider errors are reduced to safe messages; never log or leak the key.

// Base URL is env-overridable so automated tests can point it at a local
// mock server (never needed in production).
const LEONARDO_BASE = process.env.LEONARDO_API_BASE || 'https://cloud.leonardo.ai/api/rest/v1';

// PHOENIX is Leonardo's current general photoreal model family; its init
// image is respected via legacy init_image_id image-to-image.
const MODEL_ID = process.env.LEONARDO_MODEL_ID || 'aa77f04e-3eec-4034-9c07-d0f619684628';

// Polling bounds: real generations take seconds to a few minutes.
const POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 150_000;

export function isLeonardoConfigured() {
  return Boolean(process.env.LEONARDO_API_KEY);
}

function leonardoError(message, { status = null, kind = 'leonardo_error' } = {}) {
  const err = new Error(message);
  err.kind = kind;
  err.status = status;
  return err;
}

async function leonardoFetch(path, options = {}) {
  let res;
  try {
    res = await fetch(`${LEONARDO_BASE}${path}`, {
      ...options,
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${process.env.LEONARDO_API_KEY}`,
        ...(options.headers || {}),
      },
    });
  } catch (err) {
    throw leonardoError(`Network error talking to Leonardo: ${err.message}`, { kind: 'leonardo_network' });
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw leonardoError(`Leonardo API error ${res.status}`, { status: res.status, kind: 'leonardo_api' });
  }
  return res.json();
}

/**
 * Upload the user's photo and get an init image id.
 * @param {Buffer} imageBuffer raw bytes of the uploaded photo
 * @param {string} mimeType e.g. image/jpeg
 */
async function uploadInitImage(imageBuffer, mimeType) {
  const init = await leonardoFetch('/init-image', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ extension: mimeTypeToExtension(mimeType) }),
  });

  const id = init?.uploadInitImage?.id || init?.id;
  const uploadUrl = init?.uploadInitImage?.url || init?.url;
  if (!id || !uploadUrl) {
    throw leonardoError('Leonardo did not return an init image upload target', { kind: 'leonardo_api' });
  }

  // Presigned S3 upload: raw bytes, NO authorization header (it would break the signature).
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': mimeType },
    body: imageBuffer,
  });
  if (!put.ok) {
    throw leonardoError(`Leonardo init image upload failed (${put.status})`, { kind: 'leonardo_api' });
  }
  return id;
}

function mimeTypeToExtension(mimeType = '') {
  const map = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
  return map[mimeType] || 'jpg';
}

/**
 * Generate a garden transformation.
 * @param {{ prompt: string, imageBuffer: Buffer, mimeType: string }} input
 * @returns {Promise<{ success: boolean, provider: string, imageUrl?: string, error?: string }>}
 */
export async function generateGardenDesign({ prompt, imageBuffer, mimeType }) {
  try {
    if (!isLeonardoConfigured()) {
      throw leonardoError('LEONARDO_API_KEY is not configured', { kind: 'leonardo_not_configured' });
    }

    const initImageId = await uploadInitImage(imageBuffer, mimeType);

    const created = await leonardoFetch('/generations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        prompt,
        modelId: MODEL_ID,
        width: 1024,
        height: 768,
        num_images: 1,
        init_image_id: initImageId,
        init_strength: 0.45, // keep the real space recognizable, change the greenery
        alchemy: true,
      }),
    });
    const generationId = created?.sdGenerationJob?.generationId || created?.generationId;
    if (!generationId) {
      throw leonardoError('Leonardo did not return a generation id', { kind: 'leonardo_api' });
    }

    const imageUrl = await pollGeneration(generationId);
    return { success: true, provider: 'leonardo', imageUrl };
  } catch (err) {
    return { success: false, provider: 'leonardo', error: safeMessage(err) };
  }
}

async function pollGeneration(generationId) {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    const data = await leonardoFetch(`/generations/${generationId}`);
    const gen = data?.generations_by_pk;
    if (!gen) throw leonardoError('Leonardo generation not found while polling', { kind: 'leonardo_api' });

    if (gen.status === 'COMPLETE' || gen.status === 'PUBLISHED') {
      const url = gen.generated_images?.find((g) => g.url)?.url;
      if (!url) throw leonardoError('Leonardo finished without an image URL', { kind: 'leonardo_api' });
      return url;
    }
    if (gen.status === 'FAILED') {
      throw leonardoError('Leonardo generation failed', { kind: 'leonardo_api' });
    }
  }
  throw leonardoError('Leonardo generation timed out', { kind: 'leonardo_timeout' });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeMessage(err) {
  return err?.message ? String(err.message).slice(0, 200) : 'Unknown Leonardo error';
}
