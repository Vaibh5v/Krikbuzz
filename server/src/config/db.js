import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

function resolveSslConfig(connectionString) {
  if (/sslmode=disable/i.test(connectionString)) return false;
  if (/sslmode=require/i.test(connectionString)) return { rejectUnauthorized: false };
  const isLocal = /@(localhost|127\.0\.0\.1|postgres)(:|\/|$)/i.test(connectionString);
  const isRenderInternal = /@dpg-[^.]+\b/i.test(connectionString) && !connectionString.includes('.render.com');
  if (env.NODE_ENV === 'production' && !isLocal && !isRenderInternal) {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: resolveSslConfig(env.DATABASE_URL),
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('[db] Unexpected idle client error:', err.message);
});

export async function query(text, params = []) {
  return pool.query(text, params);
}

/**
 * Execute a callback inside a PostgreSQL transaction.
 * Automatically commits on success and rolls back on any error.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[db] Rollback error:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDbHealth() {
  const res = await pool.query('SELECT 1 AS ok');
  return res.rows[0]?.ok === 1;
}

export async function closeDb() {
  await pool.end();
}

