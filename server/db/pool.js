import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl || undefined,
  ssl: config.databaseUrl && /supabase|railway|render|amazonaws/.test(config.databaseUrl)
    ? { rejectUnauthorized: false }
    : false,
  max: parseInt(process.env.PG_POOL_MAX || '10', 10)
});

pool.on('error', (err) => {
  console.error('[pg pool] unexpected error on idle client', err);
});

export async function query(text, params) {
  return pool.query(text, params);
}

// Runs `fn` on a single client with `app.user_id` set for the session, so
// Postgres Row-Level-Security policies (see migrations/0002_rls.sql) can
// enforce society-post isolation even if application code has a bug.
export async function withUserContext(userId, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT set_config($1, $2, true)', ['app.user_id', userId || '']);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
