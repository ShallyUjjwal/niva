// Semantic search over knowledge_chunks (the body of the search_knowledge_base tool).
//
// Read-only. The query embedding is passed as a bound parameter; nothing from
// the user is concatenated into SQL.
import { pool as defaultPool } from '../../db.js';
import { embedQuery as defaultEmbedQuery, toVectorLiteral, EMBEDDING_MODEL } from './embeddings.js';
import { traceRetrieval, traceEmbedding } from './observability/trace.js';

export const MAX_QUERY_CHARS = 500;
export const DEFAULT_TOP_K = 4;
export const MAX_TOP_K = 8;
// Cosine similarity below this is treated as "nothing relevant". Calibrated on the real
// model (bge-small + query prefix): on-topic hits score 0.7-0.9, unrelated text 0.5-0.6.
// It cannot separate an off-corpus PLANT question (e.g. tomato fertiliser, ~0.67) from
// a covered one, so the agent's prompt also tells the model to answer only if the
// returned text actually addresses the question.
export const MIN_SCORE = 0.6;

export class RetrievalError extends Error {
  constructor(message, { status = 500, kind = 'retrieval_failed' } = {}) {
    super(message);
    this.name = 'RetrievalError';
    this.status = status;
    this.kind = kind;
  }
}

export function validateSearchArgs({ query, topK } = {}) {
  if (typeof query !== 'string' || !query.trim()) {
    throw new RetrievalError('query must be a non-empty string.', { status: 400, kind: 'invalid_arguments' });
  }
  const text = query.trim();
  if (text.length > MAX_QUERY_CHARS) {
    throw new RetrievalError(`query must be at most ${MAX_QUERY_CHARS} characters.`, { status: 400, kind: 'invalid_arguments' });
  }
  let k = DEFAULT_TOP_K;
  if (topK !== undefined && topK !== null) {
    k = Number(topK);
    if (!Number.isInteger(k) || k < 1 || k > MAX_TOP_K) {
      throw new RetrievalError(`topK must be an integer from 1 to ${MAX_TOP_K}.`, { status: 400, kind: 'invalid_arguments' });
    }
  }
  return { query: text, topK: k };
}

/**
 * @param {{query: string, topK?: number}} args
 * @param {{pool?: import('pg').Pool, embedQuery?: Function, minScore?: number}} deps  injectable for tests
 * @returns {Promise<{source:string,title:string,heading:string,content:string,score:number}[]>}
 */
export async function searchKnowledge(args, deps = {}) {
  const { query, topK } = validateSearchArgs(args);
  return traceRetrieval({ query, topK, minScore: deps.minScore ?? MIN_SCORE }, () => retrieveChunks(query, topK, deps));
}

async function retrieveChunks(query, topK, { pool = defaultPool, embedQuery = defaultEmbedQuery, minScore = MIN_SCORE } = {}) {

  let vector;
  try {
    vector = await traceEmbedding(EMBEDDING_MODEL, () => embedQuery(query));
  } catch (err) {
    throw new RetrievalError(`Could not embed the question: ${err.message}`, { kind: err.kind || 'embedding_failed' });
  }

  try {
    const { rows } = await pool.query(
      `select source, title, heading, content,
              1 - (embedding <=> $1::vector) as score
         from knowledge_chunks
        order by embedding <=> $1::vector
        limit $2`,
      [toVectorLiteral(vector), topK],
    );
    return rows
      .map((r) => ({ ...r, score: Number(Number(r.score).toFixed(4)) }))
      .filter((r) => r.score >= minScore);
  } catch (err) {
    throw new RetrievalError(`Knowledge base query failed: ${err.code || err.message}`, { kind: 'database_error' });
  }
}
