// =====================================================================
// Admin audit trail — one durable row per mutating admin action.
//
// Contract enforced by `adminAction()`:
//   • the mutation and its success row are written on the SAME client inside
//     the SAME transaction, so a committed change always has exactly one
//     `success` row and a rolled-back change has none. If the audit insert
//     throws, the transaction is rolled back — no silent unaudited mutation.
//   • failures are audited AFTER rollback, best-effort, on a separate pool
//     connection. A failed failure-audit can never change the response or
//     mask the original error (it only logs the request id).
//
// What may be stored (never anything else):
//   ids, roles, statuses, prices/quantities, allowlisted snapshots, counts,
//   booleans, a redacted reason. No request bodies, passwords, hashes,
//   tokens, emails, phone numbers, payment references or exception messages.
//
// The table itself is append-only at the database level (migration 0011
// installs BEFORE UPDATE/DELETE row triggers and a BEFORE TRUNCATE statement
// trigger raising SQLSTATE 23001). There is no read API for it in H1.
// =====================================================================
import { pool } from '../db.js';
import { ah } from '../middleware/auth.js';

/** Largest single JSON payload we will persist (guards a runaway caller). */
const MAX_JSON_BYTES = 8000;

export const AUDIT_OUTCOMES = ['success', 'failure'];

const PG_ERROR_CLASSES = {
  '23505': 'CONFLICT',  // unique_violation
  '23503': 'CONFLICT',  // foreign_key_violation
  '23514': 'VALIDATION', // check_violation
  '22P02': 'VALIDATION', // invalid_text_representation (uuid/enum)
  '22001': 'VALIDATION', // string_data_right_truncation
  '40P01': 'CONFLICT',  // deadlock_detected: retryable, not an internal bug
};

/** HTTP status → audit error class (used for handler-declared aborts). */
export function codeForStatus(status) {
  if (status === 400 || status === 422) return 'VALIDATION';
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  return 'INTERNAL';
}

/**
 * The status the central error handler (app.js) will actually answer with.
 * Kept here so the audited `http_status` always matches the response body a
 * client received, including driver errors the handler classifies itself.
 */
export function statusForError(err) {
  if (!err) return 500;
  if (err.code === '23505') return 409;
  if (err.code === '23503' || err.code === '22P02') return 400;
  if (err.name === 'MulterError') return 400;
  if (err.code === 'AMBIGUOUS_PLANT_SLUG') return err.status || 409;
  if (err.status && err.expose) return err.status;
  return 500;
}

/** Driver/library error → audit error class. Never stores err.message. */
export function classifyError(err) {
  if (!err) return 'INTERNAL';
  if (err.code && PG_ERROR_CLASSES[err.code]) return PG_ERROR_CLASSES[err.code];
  if (err.code === 'LAST_ACTIVE_ADMIN') return 'CONFLICT';
  if (err.status && err.expose) return codeForStatus(err.status);
  if (err.status && err.status < 500) return codeForStatus(err.status);
  return 'INTERNAL';
}

/** JSON-serialise a payload, or null. Oversized payloads are not stored. */
function toJsonb(value) {
  if (value === undefined || value === null) return null;
  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    return JSON.stringify({ error: 'unserialisable' });
  }
  if (text.length > MAX_JSON_BYTES) {
    return JSON.stringify({ truncated: true, bytes: text.length });
  }
  return text;
}

const INSERT_SQL = `
  insert into admin_audit (
    admin_user_id, actor_role, action, entity_type, entity_id, outcome,
    http_status, request_id, before_state, after_state, detail, error_code
  ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12)
`;

function actorOf(req) {
  // The authenticated context only. A body field claiming an actor id/role is
  // never consulted, so an admin cannot attribute an action to someone else.
  return {
    userId: req.user?.sub ?? null,
    role: req.user?.role ?? 'system',
  };
}

function entityIdOf(value) {
  if (value === undefined || value === null) return null;
  return String(value).slice(0, 120);
}

/**
 * Insert the success row on the caller's transaction client.
 * Throws on failure — the caller must roll back (adminAction does).
 */
export async function auditSuccess(client, {
  req, action, entityType, entityId, before = null, after = null,
  detail = null, httpStatus = 200,
}) {
  const actor = actorOf(req);
  await client.query(INSERT_SQL, [
    actor.userId, actor.role, action, entityType, entityIdOf(entityId), 'success',
    httpStatus, req.requestId ?? null, toJsonb(before), toJsonb(after), toJsonb(detail), null,
  ]);
}

/**
 * Best-effort failure row, written after the failed transaction was rolled
 * back. Never throws: the original error and its response take precedence.
 */
export async function auditFailure({
  req, action, entityType, entityId, httpStatus = 500, errorCode = 'INTERNAL', detail = null,
}) {
  const actor = actorOf(req);
  try {
    await pool.query(INSERT_SQL, [
      actor.userId, actor.role, action, entityType, entityIdOf(entityId), 'failure',
      httpStatus, req.requestId ?? null, null, null, toJsonb(detail), errorCode,
    ]);
  } catch (err) {
    // Log the correlation id and the SQLSTATE class only — an insert error can
    // quote the offending row, which is exactly the data we refuse to log.
    console.error(
      `[audit-write-failed] request=${req?.requestId || '-'} action=${action} code=${err?.code || 'unknown'}`,
    );
  }
}

/**
 * Wrap a mutating admin handler so it cannot commit without its audit row.
 *
 * `handler(req, client)` runs inside a transaction and returns either
 *   { abort: { status, body, entityId?, detail?, code? } }   → rolled back + failure row, or
 *   { body, status?, entityId, before?, after?, detail? }    → audited + committed.
 * Handlers must not touch `res`; the wrapper owns the response.
 */
export function adminAction(action, entityType, handler) {
  return ah(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const out = await handler(req, client);

      if (out?.abort) {
        const { status, body, entityId, detail, code } = out.abort;
        await client.query('ROLLBACK');
        await auditFailure({
          req, action, entityType,
          entityId: entityId ?? req.params?.id,
          httpStatus: status,
          errorCode: code ?? codeForStatus(status),
          detail,
        });
        return res.status(status).json(body);
      }

      await auditSuccess(client, {
        req,
        action,
        entityType,
        entityId: out.entityId,
        before: out.before ?? null,
        after: out.after ?? null,
        detail: out.detail ?? null,
        httpStatus: out.status ?? 200,
      });
      await client.query('COMMIT');
      return res.status(out.status ?? 200).json(out.body);
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* connection already gone */ }
      const status = statusForError(err);
      await auditFailure({
        req, action, entityType,
        entityId: req.params?.id,
        httpStatus: status,
        errorCode: classifyError(err),
      });
      throw err;
    } finally {
      client.release();
    }
  });
}
