// Resolves a plant identifier that may be a UUID (canonical) or a slug
// (seeded catalog ids, e.g. "monstera-deliciosa") to the canonical UUID.
// Passing a slug into a uuid column raises Postgres 22P02, which the central
// error handler surfaces as a confusing 400 — this helper prevents that.
//
// Batch F: a slug is only an alias. When several nurseries list the same
// product under one slug, there is no correct silent answer, so this throws
// an AmbiguousListingError carrying the candidate listings. Callers are
// unchanged — the central error handler turns it into a 409 for the client.
import { ambiguousIdentifierError } from '../catalog/listingIdentity.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AmbiguousListingError extends Error {
  constructor(identifier, rows) {
    super(`"${identifier}" is listed by more than one nursery. Choose the exact listing.`);
    this.name = 'AmbiguousListingError';
    this.status = 409;
    this.expose = true;
    this.code = 'AMBIGUOUS_PLANT_SLUG';
    this.payload = ambiguousIdentifierError(identifier, rows);
  }
}

export async function resolvePlantId(pool, id) {
  if (!id) return null;
  if (UUID_RE.test(id)) return id;
  const { rows } = await pool.query(
    `select p.id, p.slug, p.name, p.price, p.quantity, p.availability,
            v.slug as vendor_slug, v.business_name, v.city as vendor_city
       from plants p join vendors v on v.id = p.vendor_id
      where p.slug = $1
      order by p.price asc, p.id`,
    [id],
  );
  if (rows.length > 1) throw new AmbiguousListingError(id, rows);
  return rows[0]?.id ?? null;
}
