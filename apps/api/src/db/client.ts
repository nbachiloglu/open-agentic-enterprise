import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

/**
 * Postgres connection (ADR 0002). One owning component per store: Postgres
 * owns relational + vector + audit data; Redis owns queue state only.
 * DATABASE_URL comes from the environment (.env, gitignored).
 */

export type Db = NodePgDatabase<typeof schema>;

let pool: pg.Pool | undefined;
let db: Db | undefined;

function getPool(): pg.Pool {
  if (pool) return pool;
  const url = process.env['DATABASE_URL'];
  if (!url) {
    throw new Error('DATABASE_URL is not set (see .env.example)');
  }
  pool = new pg.Pool({ connectionString: url });
  return pool;
}

export function getDb(): Db {
  if (db) return db;
  db = drizzle(getPool(), { schema });
  return db;
}

/** Raw pool for parameterized queries that bypass the drizzle query builder. */
export function getPoolClient(): pg.Pool {
  return getPool();
}

/** Extension required by the vector column; run once at startup. */
export async function ensureExtensions(): Promise<void> {
  const database = getDb();
  await database.execute('CREATE EXTENSION IF NOT EXISTS vector');
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = undefined;
    db = undefined;
  }
}