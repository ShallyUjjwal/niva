// Embeddings, computed LOCALLY with @huggingface/transformers (ONNX runtime).
// No API, no token, no per-call cost.
//
// Model: BAAI/bge-small-en-v1.5 (ONNX export "Xenova/bge-small-en-v1.5",
// 8-bit quantised) → 384-dimension vectors, matching vector(384) in
// knowledge_chunks. The weights (~35 MB) download once from the Hugging Face
// hub on first use and are cached in EMBEDDING_CACHE_DIR (default backend/.models).
//
// bge pools the [CLS] token and expects L2-normalised vectors. It is also
// asymmetric: a SEARCH QUERY gets an instruction prefix, stored PASSAGES do
// not (embedQuery / embedPassages apply that rule).
//
// Every result is checked against EMBEDDING_DIM, so a model change fails loudly
// instead of writing vectors the column would reject.
import path from 'node:path';
import { BACKEND_ROOT } from '../../env.js';

export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'Xenova/bge-small-en-v1.5';
export const EMBEDDING_DIM = 384;
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';
const BATCH_SIZE = 16;

export class EmbeddingError extends Error {
  constructor(message, kind = 'embedding_failed') {
    super(message);
    this.name = 'EmbeddingError';
    this.kind = kind;
  }
}

// Local model: always "configured". Kept so callers can ask the same question
// of every provider.
export function isEmbeddingConfigured() {
  return true;
}

let extractorPromise = null;
function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.cacheDir = process.env.EMBEDDING_CACHE_DIR || path.join(BACKEND_ROOT, '.models');
      return pipeline('feature-extraction', EMBEDDING_MODEL, { dtype: 'q8' });
    })().catch((err) => {
      extractorPromise = null; // allow a retry on the next call
      throw err;
    });
  }
  return extractorPromise;
}

async function embedBatch(texts) {
  try {
    const extractor = await getExtractor();
    const output = await extractor(texts, { pooling: 'cls', normalize: true });
    const rows = output.tolist();
    if (rows.length !== texts.length) {
      throw new EmbeddingError(`Expected ${texts.length} embeddings, got ${rows.length}.`);
    }
    for (const row of rows) {
      if (row.length !== EMBEDDING_DIM) {
        throw new EmbeddingError(
          `Embedding has ${row.length} dimensions but the database column is vector(${EMBEDDING_DIM}).`,
          'dimension_mismatch',
        );
      }
    }
    return rows;
  } catch (err) {
    if (err instanceof EmbeddingError) throw err;
    throw new EmbeddingError(`Embedding failed: ${String(err?.message || 'unknown').slice(0, 200)}`);
  }
}

export async function embedPassages(texts) {
  const out = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    out.push(...await embedBatch(texts.slice(i, i + BATCH_SIZE)));
  }
  return out;
}

export async function embedQuery(text) {
  const [vec] = await embedBatch([QUERY_PREFIX + text]);
  return vec;
}

/** pgvector text literal, passed as a bound parameter and cast with ::vector. */
export const toVectorLiteral = (vec) => `[${vec.join(',')}]`;
