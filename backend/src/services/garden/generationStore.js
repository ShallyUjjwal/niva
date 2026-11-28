// Persistence for AI garden generations (garden_generations table).
// Parameterized SQL only, same pg Pool as the rest of the backend.
//
// Ownership rule for every read/delete here: user_id is part of the WHERE
// clause, never a value the caller checks afterwards. A foreign id therefore
// behaves exactly like a missing one (404), which also avoids confirming that
// another account's generation exists.

import { pool } from '../../db.js';

const FULL_COLUMNS = `id, user_id, space_type, sunlight, size, maintenance, style, budget, density,
                      answers, input_image_url, generated_image_url, provider, model, status,
                      error_message, created_at, updated_at`;

// Only a completed generation with a stored image is a real history entry.
// Failed attempts are kept in the table for diagnostics but never presented
// as a design the user can open.
const HISTORY_WHERE = "user_id = $1 and status = 'completed' and generated_image_url is not null";

/** Shape a DB row for the API. Internal columns (user_id) never leave the server. */
export function mapGeneration(row) {
  if (!row) return null;
  const stored = row.answers && typeof row.answers === 'object' ? row.answers : {};
  const preferences = Object.keys(stored).length
    ? stored
    : Object.fromEntries(
      [
        ['spaceType', row.space_type],
        ['sunlight', row.sunlight],
        ['size', row.size],
        ['maintenance', row.maintenance],
        ['style', row.style],
        ['budget', row.budget],
        ['density', row.density],
      ].filter(([, value]) => value),
    );

  return {
    id: row.id,
    status: row.status,
    generatedImageUrl: row.generated_image_url,
    originalImageUrl: row.input_image_url,
    preferences,
    provider: row.provider,
    model: row.model,
    error: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Insert a generation record in one shot at completion time.
 * (The route writes once with the final status — no partial-state updates,
 * no jobs to reconcile; the AI call happens inside the request.)
 *
 * The discrete answer columns are still written alongside `answers` so older
 * readers (and the existing schema contract) keep working unchanged.
 */
export async function recordGeneration({
  userId,
  answers,
  inputImageUrl,
  generatedImageUrl,
  provider,
  model = null,
  status,
  errorMessage,
}) {
  const { rows } = await pool.query(
    `insert into garden_generations
       (user_id, space_type, sunlight, size, maintenance, style, budget, density,
        answers, input_image_url, generated_image_url, provider, model, status, error_message)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     returning id, created_at`,
    [
      userId,
      answers.spaceType || null,
      answers.sunlight || null,
      answers.size || null,
      answers.maintenance || null,
      answers.style || null,
      answers.budget || null,
      answers.density || null,
      JSON.stringify(answers || {}),
      inputImageUrl || null,
      generatedImageUrl || null,
      provider || null,
      model || null,
      status,
      errorMessage || null,
    ],
  );
  return rows[0];
}

/**
 * Save a completed generation for a client retry (POST /api/garden/generations).
 * `where not exists` makes the write idempotent per generated image without a
 * new unique constraint (existing rows could not be validated against one).
 * Returns the full row, or null when another request already inserted it.
 */
export async function saveCompletedGeneration({
  userId,
  answers,
  inputImageUrl,
  generatedImageUrl,
  provider,
  model,
}) {
  const { rows } = await pool.query(
    `insert into garden_generations
       (user_id, space_type, sunlight, size, maintenance, style, budget, density,
        answers, input_image_url, generated_image_url, provider, model, status, error_message)
     select $1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::text,$8::text,
            $9::jsonb,$10::text,$11::text,$12::text,$13::text,'completed',null
      where not exists (
        select 1 from garden_generations where generated_image_url = $11
      )
     returning ${FULL_COLUMNS}`,
    [
      userId,
      answers.spaceType || null,
      answers.sunlight || null,
      answers.size || null,
      answers.maintenance || null,
      answers.style || null,
      answers.budget || null,
      answers.density || null,
      JSON.stringify(answers || {}),
      inputImageUrl || null,
      generatedImageUrl,
      provider || null,
      model || null,
    ],
  );
  return rows[0] || null;
}

/** Look up the record that already owns a stored generated image. */
export async function findGenerationByGeneratedUrl(generatedImageUrl) {
  const { rows } = await pool.query(
    `select ${FULL_COLUMNS} from garden_generations where generated_image_url = $1 limit 1`,
    [generatedImageUrl],
  );
  return rows[0] || null;
}

/**
 * One completed generation, scoped to its owner. Another user's id is simply
 * not found, and a failed attempt (no stored image) is not a viewable design
 * even for its owner — it must never masquerade as a successful one.
 */
export async function getGenerationForUser(userId, generationId) {
  const { rows } = await pool.query(
    `select ${FULL_COLUMNS} from garden_generations
      where id = $1 and user_id = $2
        and status = 'completed' and generated_image_url is not null`,
    [generationId, userId],
  );
  return rows[0] || null;
}

/** Delete one generation, scoped to its owner. Returns the deleted row or null. */
export async function deleteGenerationForUser(userId, generationId) {
  const { rows } = await pool.query(
    `delete from garden_generations
      where id = $1 and user_id = $2
      returning id, generated_image_url, input_image_url`,
    [generationId, userId],
  );
  return rows[0] || null;
}

/** True when any generation (of any user) still points at this stored image. */
export async function isImageReferenced(imageUrl) {
  const { rows } = await pool.query(
    `select 1 from garden_generations
      where generated_image_url = $1 or input_image_url = $1
      limit 1`,
    [imageUrl],
  );
  return Boolean(rows[0]);
}

/**
 * List a user's own completed generations, newest first.
 * Returns { items, total } so the API can paginate honestly (total is the real
 * number of rows matching the same owner/status filter, not a guess).
 */
export async function listGenerationsForUser(userId, { limit = 20, offset = 0 } = {}) {
  if (!userId) throw new Error('listGenerationsForUser requires a user id');
  const parsedLimit = Math.floor(Number(limit));
  const parsedOffset = Math.floor(Number(offset));
  const safeLimit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 50) : 20;
  const safeOffset = Number.isFinite(parsedOffset) ? Math.min(Math.max(parsedOffset, 0), 10000) : 0;

  const [page, count] = await Promise.all([
    pool.query(
      `select ${FULL_COLUMNS}
         from garden_generations
        where ${HISTORY_WHERE}
        order by created_at desc, id desc
        limit $2 offset $3`,
      [userId, safeLimit, safeOffset],
    ),
    pool.query(`select count(*)::int as total from garden_generations where ${HISTORY_WHERE}`, [userId]),
  ]);

  return { items: page.rows, total: count.rows[0]?.total ?? 0, limit: safeLimit, offset: safeOffset };
}
