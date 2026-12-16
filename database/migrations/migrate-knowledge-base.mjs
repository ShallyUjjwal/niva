import pg from 'pg';

// AI assistant knowledge base (RAG) — additive and idempotent.
//
//   • enables the pgvector extension (only if the server offers it)
//   • creates ONE new table, knowledge_chunks. No existing table is touched.
//
// Embedding model: BAAI/bge-small-en-v1.5 → 384-dimension vectors, so the
// column is vector(384). Changing the model later means a new column/table
// and a re-ingest; the ingestion script asserts the dimension before writing.
//
// Deliberately NOT in registry.mjs yet: registering it would make
// `db:migrate` / `db:migrate:verify` demand pgvector on every database,
// including the hosted one, before that has been checked. Run it by hand
// against a disposable database:
//
//   node database/migrations/migrate-knowledge-base.mjs
//
// Needs DATABASE_URL. Safe to re-run.

export const EMBEDDING_DIM = 384;

export async function migrateKnowledgeBase(pool) {
  const { rows } = await pool.query(
    "select 1 from pg_available_extensions where name = 'vector'",
  );
  if (!rows.length) {
    throw new Error(
      'pgvector is not available on this PostgreSQL server (pg_available_extensions has no "vector"). '
      + 'Install pgvector or use an image that ships it (e.g. pgvector/pgvector). Nothing was changed.',
    );
  }

  await pool.query('create extension if not exists vector');

  await pool.query(`
    create table if not exists knowledge_chunks (
      id uuid primary key default gen_random_uuid(),
      source text not null,                 -- document file name, e.g. snake-plant.md
      chunk_index int not null,             -- position of the chunk inside its document
      title text,                           -- document title
      heading text,                         -- section heading the chunk came from
      content text not null,                -- the text the LLM will see
      content_hash text not null,           -- sha256 of content; lets re-ingest skip unchanged chunks
      metadata jsonb not null default '{}'::jsonb,  -- topic, plants, ... from the document front matter
      embedding vector(${EMBEDDING_DIM}) not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (source, chunk_index)
    )
  `);

  // Cosine distance matches how bge models are trained to be compared.
  await pool.query(`
    create index if not exists idx_knowledge_chunks_embedding
      on knowledge_chunks using hnsw (embedding vector_cosine_ops)
  `);
  await pool.query(
    'create index if not exists idx_knowledge_chunks_source on knowledge_chunks (source)',
  );
}

// Run directly (not when imported by tests).
if (process.argv[1]?.endsWith('migrate-knowledge-base.mjs')) {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is required.');
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    console.log('→ enabling pgvector and creating knowledge_chunks …');
    await migrateKnowledgeBase(pool);
    console.log('✓ done');
  } catch (err) {
    console.error('✗', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
