// Names of the nurseries that exist in the marketplace (read-only), used only to spot a real nursery that the model
// names although no tool returned it this turn. Cached for a few minutes; any failure yields an empty list (the
// phrase-based seller checks still apply), so this can never break an answer.
import { pool as defaultPool } from '../../db.js';

const TTL_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 1500;
let cache = { at: 0, names: [] };

export function resetVendorNameCache() { cache = { at: 0, names: [] }; }

export async function getKnownVendorNames({ pool = defaultPool, now = Date.now() } = {}) {
  if (cache.at && now - cache.at < TTL_MS) return cache.names;
  try {
    const rows = await Promise.race([
      pool.query('select business_name from vendors where business_name is not null'),
      new Promise((_, rej) => setTimeout(() => rej(new Error('vendor list timeout')), TIMEOUT_MS)),
    ]);
    const names = [...new Set(rows.rows.map((r) => String(r.business_name || '').trim()).filter((n) => n.length >= 4))];
    cache = { at: now, names };
    return names;
  } catch {
    return cache.names;   // stale list if we had one, else none
  }
}
