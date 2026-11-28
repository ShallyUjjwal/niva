// Unit tests for the garden generation provider fallback chain.
// External AI APIs are mocked — no real Leonardo/HF calls are ever made.
// Run from backend/: node --test test/garden-service.test.mjs

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateGardenDesign, sanitizeAnswers } from '../src/services/garden/GardenGenerationService.js';

const IMG = Buffer.from('fake-image-bytes');
const ANSWERS = { spaceType: 'Balcony', sunlight: 'Full sun', size: 'Medium', maintenance: 'Low', style: 'Modern', budget: 'Moderate', density: 'balanced' };

const okLeonardo = async () => ({ success: true, provider: 'leonardo', imageUrl: 'https://leonardo.example/out.png' });
const failLeonardo = async () => ({ success: false, provider: 'leonardo', error: 'leonardo down' });
const okHf = async () => ({ success: true, provider: 'huggingface', buffer: Buffer.from('png-bytes') });
const failHf = async () => ({ success: false, provider: 'huggingface', error: 'hf down' });

describe('GardenGenerationService provider order', () => {
  test('Case 1: Leonardo succeeds → HF is not called', async () => {
    let hfCalled = 0;
    const result = await generateGardenDesign({
      answers: ANSWERS, imageBuffer: IMG, mimeType: 'image/jpeg',
      providers: { leonardo: okLeonardo, huggingface: async () => { hfCalled += 1; return failHf(); } },
    });
    assert.equal(result.success, true);
    assert.equal(result.provider, 'leonardo');
    assert.equal(result.imageUrl, 'https://leonardo.example/out.png');
    assert.equal(hfCalled, 0);
  });

  test('Case 2: Leonardo fails → HF called exactly once and succeeds', async () => {
    let hfCalls = 0;
    let leoCalls = 0;
    const result = await generateGardenDesign({
      answers: ANSWERS, imageBuffer: IMG, mimeType: 'image/jpeg',
      providers: {
        leonardo: async () => { leoCalls += 1; return failLeonardo(); },
        huggingface: async () => { hfCalls += 1; return okHf(); },
      },
    });
    assert.equal(result.success, true);
    assert.equal(result.provider, 'huggingface');
    assert.equal(leoCalls, 1, 'exactly one Leonardo attempt');
    assert.equal(hfCalls, 1, 'exactly one HF attempt');
  });

  test('Case 3: both fail → generation_failed, no provider', async () => {
    let hfCalls = 0;
    const result = await generateGardenDesign({
      answers: ANSWERS, imageBuffer: IMG, mimeType: 'image/jpeg',
      providers: { leonardo: failLeonardo, huggingface: async () => { hfCalls += 1; return failHf(); } },
    });
    assert.equal(result.success, false);
    assert.equal(result.status, 'generation_failed');
    assert.equal(result.provider, null);
    assert.equal(hfCalls, 1, 'HF still attempted exactly once');
  });

  test('prompt embeds the user answers and preservation rules', async () => {
    let capturedPrompt = '';
    await generateGardenDesign({
      answers: ANSWERS, imageBuffer: IMG, mimeType: 'image/jpeg',
      providers: { leonardo: async ({ prompt }) => { capturedPrompt = prompt; return failLeonardo(); }, huggingface: failHf },
    });
    assert.match(capturedPrompt, /Space: Balcony/);
    assert.match(capturedPrompt, /Style: Modern/);
    assert.match(capturedPrompt, /Do not redesign the architecture/);
  });

  test('sanitizeAnswers trims, collapses whitespace and drops junk', () => {
    const clean = sanitizeAnswers({ spaceType: '  Balcony   ', junk: 'x', size: 42, style: '' });
    assert.deepEqual(clean, { spaceType: 'Balcony' });
  });
});
