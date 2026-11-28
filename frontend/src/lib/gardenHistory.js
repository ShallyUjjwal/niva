// AI garden generation history client.
//
// Talks to the authenticated /api/garden/generations endpoints. The token is
// attached here (never in the component) and every response is unwrapped to
// the `generation` / `{ items, pagination }` shapes the server documents.

import { getToken } from './api';

// Fired after a successful generation so an open History tab refetches
// immediately instead of waiting for a manual refresh.
export const GARDEN_GENERATED_EVENT = 'niva:garden-generated';

async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** One page of the signed-in user's own designs, newest first. */
export async function listGardenHistory({ limit = 12, offset = 0 } = {}) {
  const data = await request(`/api/garden/generations?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`);
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    pagination: data?.pagination || { limit, offset, total: 0, hasMore: false },
  };
}

export async function getGardenGeneration(id) {
  const data = await request(`/api/garden/generations/${encodeURIComponent(id)}`);
  return data?.generation || null;
}

export async function deleteGardenGeneration(id) {
  return request(`/api/garden/generations/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/**
 * Explicitly save a completed generation. Used only when the recreate request
 * succeeded but its history write did not (id === null), so a design is never
 * shown to the user and then silently lost.
 */
export async function saveGardenGeneration({ generatedImageUrl, originalImageUrl, provider, model, answers }) {
  const data = await request('/api/garden/generations', {
    method: 'POST',
    body: { generatedImageUrl, originalImageUrl, provider, model, answers },
  });
  return data?.generation || null;
}

/** Announce a freshly generated design to any mounted history view. */
export function notifyGardenGenerated(generation) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(GARDEN_GENERATED_EVENT, { detail: generation || null }));
}
