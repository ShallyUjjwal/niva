// Hugging Face provider — single fallback for the Garden Builder.
//
// Moved from the old inline logic in routes/garden.routes.js (same model,
// same provider choice, same request shape) and normalized to the common
// provider result contract. One attempt, no retries — fallback ownership
// lives in GardenGenerationService.

const HF_MODEL = process.env.HF_MODEL || 'black-forest-labs/FLUX.2-klein-9B';
const HF_PROVIDER = process.env.HF_PROVIDER || 'fal-ai';

// Realistic image-generation timeout; aborts if the provider stalls.
const HF_TIMEOUT_MS = 180_000;

export function isHuggingFaceConfigured() {
  return Boolean(process.env.HF_TOKEN);
}

function hfError(message, { kind = 'huggingface_error' } = {}) {
  const err = new Error(message);
  err.kind = kind;
  return err;
}

/**
 * Generate a garden transformation (image-to-image).
 * @param {{ prompt: string, imageBuffer: Buffer, mimeType: string }} input
 * @returns {Promise<{ success: boolean, provider: string, imageUrl?: string, buffer?: Buffer, error?: string }>}
 */
export async function generateGardenDesign({ prompt, imageBuffer, mimeType }) {
  try {
    if (!isHuggingFaceConfigured()) {
      throw hfError('HF_TOKEN is not configured', { kind: 'huggingface_not_configured' });
    }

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

    const buf = Buffer.from(await out.arrayBuffer());
    if (!buf.length) throw hfError('The AI provider returned an empty image');

    return { success: true, provider: 'huggingface', imageUrl: null, buffer: buf };
  } catch (err) {
    return { success: false, provider: 'huggingface', error: safeMessage(err) };
  }
}

function safeMessage(err) {
  return err?.message ? String(err.message).slice(0, 200) : 'Unknown Hugging Face error';
}
