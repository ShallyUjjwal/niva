// Central error/security reporting without leaking secrets or request data.
//
// OBSERVABILITY_WEBHOOK_URL may point at a Slack-compatible or generic JSON
// endpoint. Payloads are deliberately small: an event name, timestamp,
// environment and non-sensitive identifiers. Error messages are truncated and
// never include bodies, headers, query strings, tokens or credentials.
import { randomUUID } from 'node:crypto';

const safeContext = (context = {}) => {
  const out = {};
  for (const [key, value] of Object.entries(context)) {
    if (!/^[a-zA-Z0-9_]{1,40}$/.test(key)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null) {
      out[key] = typeof value === 'string' ? value.slice(0, 80) : value;
    }
  }
  return out;
};

async function postEvent(event, payload) {
  const url = process.env.OBSERVABILITY_WEBHOOK_URL;
  if (!url) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event,
        service: 'niva-api',
        env: process.env.NODE_ENV || 'unknown',
        at: new Date().toISOString(),
        ...payload,
      }),
      signal: controller.signal,
    });
  } catch {
    // Monitoring must never break the request path.
  } finally {
    clearTimeout(timer);
  }
}

export async function reportError(event, err, context = {}) {
  // Keep the full stack in the server log; the remote payload stays minimal.
  console.error(JSON.stringify({
    t: new Date().toISOString(),
    event,
    error: {
      name: String(err?.name || 'Error').slice(0, 80),
      code: String(err?.code || '').slice(0, 80),
      message: String(err?.message || '').slice(0, 300),
    },
    ...safeContext(context),
  }));
  await postEvent(event, {
    severity: 'error',
    errorName: String(err?.name || 'Error').slice(0, 80),
    errorCode: String(err?.code || '').slice(0, 80),
    context: safeContext(context),
  });
}

export async function reportSecurityEvent(event, context = {}) {
  console.warn(JSON.stringify({
    t: new Date().toISOString(),
    event,
    security: true,
    ...safeContext(context),
  }));
  await postEvent(event, { severity: 'warning', security: true, context: safeContext(context) });
}

export function newIncidentId() {
  return randomUUID();
}
