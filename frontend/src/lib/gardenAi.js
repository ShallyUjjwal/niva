// Real AI garden recreation client.
//
// Sends the user's actual uploaded photo + their actual Garden Builder
// answers to the backend, which runs an image-to-image transformation
// (the photo IS the space being transformed). If no AI provider is
// configured server-side, the backend returns AI_NOT_CONFIGURED and we
// surface an honest setup notice — never a simulated render.

import { getToken } from './api';

export const GARDEN_AI_STAGES = [
  'Uploading…',
  'Processing your space…',
  'Designing your garden…',
  'Generating result…',
];

export function createGardenGeneration({ imageFile, answers, onStage, signal }) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('image', imageFile, imageFile.name || 'space.jpg');
    // Pass through the user's ACTUAL answers — no hardcoded examples.
    for (const [key, value] of Object.entries(answers || {})) {
      if (value) form.append(key, String(value));
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/garden/recreate');
    xhr.responseType = 'json';
    xhr.timeout = 180000; // real generation can take a while
    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    // Stage 1 ends when the upload finishes; stage timing is honest
    // (processing/designing/generating run server-side).
    xhr.upload.onprogress = (e) => {
      if (e.loaded >= e.total) onStage?.(1);
    };
    xhr.upload.onload = () => onStage?.(1);
    xhr.onloadstart = () => onStage?.(0);

    let stageTimer = null;
    xhr.onloadstart = () => {
      onStage?.(0);
      // Advance the visible stage on generous timers while the server
      // works — generation is the long pole, not the upload.
      let stage = 0;
      stageTimer = setInterval(() => {
        stage = Math.min(stage + 1, GARDEN_AI_STAGES.length - 1);
        onStage?.(stage);
        if (stage === GARDEN_AI_STAGES.length - 1) clearInterval(stageTimer);
      }, 20000);
    };

    xhr.onload = () => {
      clearInterval(stageTimer);
      const body = xhr.response || {};
      if (xhr.status >= 200 && xhr.status < 300 && body.url) {
        // id is the saved history row; inputImageUrl lets the client retry that
        // save if the server's write failed.
        resolve({
          url: body.url,
          // Private, short-lived render/download link for the generated design.
          // `url` is the stored path and is no longer publicly served.
          imageUrl: body.imageUrl || null,
          inputImageUrl: body.inputImageUrl,
          provider: body.provider,
          model: body.model,
          id: body.id ?? null,
        });
        return;
      }
      if (body.error === 'AI_NOT_CONFIGURED') {
        reject(Object.assign(new Error(body.message), { code: 'AI_NOT_CONFIGURED' }));
        return;
      }
      if (body.error === 'AI_QUOTA_EXHAUSTED') {
        reject(Object.assign(new Error(body.message), { code: 'AI_QUOTA_EXHAUSTED' }));
        return;
      }
      if (body.status === 'generation_failed') {
        reject(Object.assign(new Error(body.message || 'Garden generation failed. Please try again.'), { code: 'GENERATION_FAILED' }));
        return;
      }
      if (xhr.status === 401) {
        reject(new Error('Please log in to generate your garden design.'));
        return;
      }
      reject(new Error(body.message || body.error || `Generation failed (${xhr.status}).`));
    };
    xhr.onerror = () => {
      clearInterval(stageTimer);
      reject(new Error('Network error while generating. Please try again.'));
    };
    xhr.ontimeout = () => {
      clearInterval(stageTimer);
      reject(new Error('Generation took too long. Please try again.'));
    };

    onStage?.(0);
    xhr.send(form);
  });
}
