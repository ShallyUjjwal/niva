import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ah, requireAuth } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';

const router = Router();

const here = path.dirname(fileURLToPath(import.meta.url));
// Must match the static mount in app.js: <server>/uploads
const uploadDir = path.join(here, '..', '..', 'uploads');

// AI Garden Visualization — Hugging Face Inference Providers.
// Model is fixed by product decision; provider is EXPLICIT (no auto /
// cheapest routing) and verified live in the model's HF provider mapping.
const HF_MODEL = 'black-forest-labs/FLUX.2-klein-9B';
const HF_PROVIDER = 'fal-ai';
// Realistic image-generation timeout. Never 0 — real renders take seconds
// to minutes; aborts the request server-side if the provider stalls.
const HF_TIMEOUT_MS = 180_000;

// The Garden Builder wizard answers arrive as multipart fields alongside
// the photo. These labels are assembled into the design spec sent to the
// model — the user's ACTUAL selections, never hardcoded examples.
const SPEC_LABELS = {
  spaceType: 'Space type',
  sunlight: 'Sunlight',
  size: 'Space size',
  maintenance: 'Maintenance the user can do',
  style: 'Design style',
  budget: 'Budget',
  density: 'Greenery density',
};

// POST /api/garden/recreate — multipart field "image" + wizard answer
// fields. Sends BOTH to FLUX.2-klein-9B (image-to-image via the HF router)
// and returns a photorealistic transformation of THIS exact space. Without
// HF_TOKEN the endpoint reports AI_NOT_CONFIGURED instead of pretending to
// generate (no fake renders, ever).
router.post('/recreate', requireAuth, uploadImage, ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided.' });

  if (!process.env.HF_TOKEN) {
    return res.status(503).json({
      error: 'AI_NOT_CONFIGURED',
      message: 'Image generation is not configured on this server (missing HF_TOKEN). No simulated result is shown.',
    });
  }

  const spec = Object.entries(SPEC_LABELS)
    .filter(([key]) => req.body[key])
    .map(([key, label]) => `- ${label}: ${req.body[key]}`)
    .join('\n');

  const imageBuffer = fs.readFileSync(req.file.path);
  const mimeType = req.file.mimetype || 'image/jpeg';

  // Space-preserving image-to-image transformation brief. The uploaded
  // photo is the EXACT physical space; the answers are the design spec.
  const prompt =
    'The attached photograph is the EXACT physical space (its architecture, walls, floor, ceiling, railings, doors, ' +
    'windows, columns, fixed furniture, camera viewpoint, perspective and spatial proportions) that the user wants recreated.\n\n' +
    'TASK: Transform this exact space according to the user requirements below, keeping the original space fully ' +
    'recognizable — same architecture, same layout, same perspective and camera angle, same major structures. ' +
    'Add or modify ONLY garden-related elements (plants, planters, stands, soil, lighting) to implement the specification. ' +
    'Do not relocate walls, change the building, or invent a different balcony/terrace/room.\n\n' +
    'USER REQUIREMENTS (from the NIVA Garden Builder):\n' +
    (spec || '- (no specific answers collected; create a tasteful low-maintenance green transformation)') +
    '\n\nOutput: one photorealistic image of the transformed space, natural proportions, high-quality architectural photography.';

  const started = Date.now();
  try {
    // Explicit provider selection (fal-ai) — never auto/cheapest routing.
    const { InferenceClient } = await import('@huggingface/inference');
    const client = new InferenceClient(process.env.HF_TOKEN);
    const out = await client.imageToImage(
      {
        model: HF_MODEL,
        provider: HF_PROVIDER,
        inputs: new Blob([imageBuffer], { type: mimeType }),
        parameters: { prompt },
      },
      { signal: AbortSignal.timeout(HF_TIMEOUT_MS), retry_on_error: false },
    );

    // Verify actual image data came back — never trust status alone.
    const buf = Buffer.from(await out.arrayBuffer());
    if (!buf.length) {
      return res.status(502).json({ error: 'The AI provider returned an empty image. Please try again.' });
    }

    // Persist the generated image alongside existing uploads and serve it
    // through the same static route (no private server paths exposed).
    const filename = `garden-${Date.now()}-${randomBytes(6).toString('hex')}.png`;
    fs.writeFileSync(path.join(uploadDir, filename), buf);

    console.log(`[garden/recreate] ok model=${HF_MODEL} provider=${HF_PROVIDER} bytes=${buf.length} ms=${Date.now() - started}`);
    res.status(201).json({
      ok: true,
      url: `/uploads/${filename}`,
      provider: HF_PROVIDER,
      model: HF_MODEL,
    });
  } catch (err) {
    // Safe diagnostics only — never log tokens or headers.
    const ms = Date.now() - started;
    const status = err?.status ?? err?.httpStatus ?? null;
    const msg = String(err?.message || err);
    console.error(`[garden/recreate] failed model=${HF_MODEL} provider=${HF_PROVIDER} status=${status} ms=${ms} type=${err?.name}`);

    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return res.status(504).json({ error: 'AI_TIMEOUT', message: 'Generation took too long. Please try again.' });
    }
    if (/depleted|credits|402/i.test(msg) || status === 402) {
      return res.status(402).json({
        error: 'AI_QUOTA_EXHAUSTED',
        message: 'The server\u2019s Hugging Face account has run out of inference credits. Add credits (hf.co/settings/billing) or subscribe to PRO, then try again.',
      });
    }
    if (status === 429) {
      return res.status(429).json({
        error: 'AI_QUOTA_EXHAUSTED',
        message: 'The AI provider is rate-limiting requests right now. Please try again shortly.',
      });
    }
    if (status === 401 || status === 403) {
      return res.status(502).json({
        error: 'AI_AUTH_FAILED',
        message: 'The server\u2019s Hugging Face token was rejected. Check the HF_TOKEN configuration.',
      });
    }
    if (status === 503 || /upstream provider|provider error|no output/i.test(msg)) {
      return res.status(503).json({
        error: 'AI_PROVIDER_UNAVAILABLE',
        message: 'The AI provider is temporarily unavailable. Please try again in a moment.',
      });
    }
    res.status(502).json({ error: 'We couldn\u2019t recreate this space. Please try again.' });
  }
}));

export default router;
