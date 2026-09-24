// Resolves a plant identifier that may be a UUID (canonical) or a slug
// (seeded catalog ids, e.g. "monstera-deliciosa") to the canonical UUID.
// Passing a slug into a uuid column raises Postgres 22P02, which the central
// error handler surfaces as a confusing 400 — this helper prevents that.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolvePlantId(pool, id) {
  if (!id) return null;
  if (UUID_RE.test(id)) return id;
  const { rows } = await pool.query('select id from plants where slug = $1 limit 1', [id]);
  return rows[0]?.id ?? null;
}
