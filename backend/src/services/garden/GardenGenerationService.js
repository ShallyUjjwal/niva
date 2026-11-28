// GardenGenerationService — provider selection + fallback for AI garden
// generation. Exactly ONE Leonardo attempt, then (only on failure) ONE
// Hugging Face attempt, then a clean generation_failed. No retries, no
// loops, no provider choice exposed to the frontend.

import * as leonardo from './LeonardoProvider.js';
import * as huggingface from './HuggingFaceProvider.js';
import { buildGardenPrompt, sanitizeAnswers } from './promptBuilder.js';

export { buildGardenPrompt, sanitizeAnswers };

// ---------------------------------------------------------------------------
// Deterministic provider for browser/automated tests.
//
// Enabled ONLY by GARDEN_AI_MOCK=true outside production, so a test run never
// spends the owner's provider quota and never depends on network latency. It
// is not a simulated product path: production ignores the flag entirely and
// the route still persists a real row and a real file.
// ---------------------------------------------------------------------------
export function isGardenAiMockEnabled() {
  return process.env.GARDEN_AI_MOCK === 'true' && process.env.NODE_ENV !== 'production';
}

// A valid 1x1 PNG; the browser renders it like any generated image.
const MOCK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * @param {{
 *   answers: object,
 *   imageBuffer: Buffer,
 *   mimeType: string,
 * }} input
 * @returns {Promise<{
 *   success: boolean,
 *   status: 'completed'|'generation_failed',
 *   provider: 'leonardo'|'huggingface'|null,
 *   imageUrl?: string,      // remote URL (leonardo) — caller decides where to persist
 *   buffer?: Buffer,        // raw bytes (huggingface)
 *   error?: string,
 * }>}
 */
export async function generateGardenDesign({ answers, imageBuffer, mimeType, providers = {} } = {}) {
  const prompt = buildGardenPrompt(answers);

  if (isGardenAiMockEnabled()) {
    // `style: force-failure` exercises the honest failure UI without a
    // network call; every other request succeeds deterministically.
    if (answers && answers.style === 'force-failure') {
      return { success: false, status: 'generation_failed', provider: null, error: 'generation_failed' };
    }
    return {
      success: true,
      status: 'completed',
      provider: 'leonardo',
      model: 'niva-test-mock',
      buffer: MOCK_PNG,
    };
  }

  // Provider functions are injectable for tests; production uses the real ones.
  const leonardoGenerate = providers.leonardo || leonardo.generateGardenDesign;
  const huggingfaceGenerate = providers.huggingface || huggingface.generateGardenDesign;

  // 1. Leonardo — primary. One attempt.
  const leonardoResult = await leonardoGenerate({ prompt, imageBuffer, mimeType });
  if (leonardoResult.success) {
    console.log(`[garden] ok provider=leonardo bytes=${imageBuffer.length}`);
    return { success: true, status: 'completed', provider: 'leonardo', imageUrl: leonardoResult.imageUrl };
  }
  console.error(`[garden] leonardo failed: ${leonardoResult.error}`);

  // 2. Hugging Face — single fallback. One attempt.
  const hfResult = await huggingfaceGenerate({ prompt, imageBuffer, mimeType });
  if (hfResult.success) {
    console.log(`[garden] ok provider=huggingface bytes=${hfResult.buffer.length}`);
    return { success: true, status: 'completed', provider: 'huggingface', buffer: hfResult.buffer };
  }
  console.error(`[garden] huggingface failed: ${hfResult.error}`);

  // 3. Both failed — clean, generic failure.
  return { success: false, status: 'generation_failed', provider: null, error: 'generation_failed' };
}
