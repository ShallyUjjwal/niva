import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  // A background/idle client error shouldn't crash the whole server.
  console.error('Unexpected Postgres pool error:', err);
});
