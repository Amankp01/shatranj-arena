import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env } from '../env.js';

const { Pool } = pg;

export let pool: pg.Pool | null = null;

export function hasDatabase(): boolean {
  return Boolean(pool);
}

export async function initDatabase(): Promise<boolean> {
  if (!env.databaseUrl) {
    console.warn('[db] DATABASE_URL not set — running with in-memory repository (data resets on restart).');
    return false;
  }

  pool = new Pool({
    connectionString: env.databaseUrl,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ssl: env.isProd && !env.databaseUrl.includes('localhost') && !env.databaseUrl.includes('127.0.0.1')
      ? { rejectUnauthorized: false }
      : undefined,
  });

  pool.on('error', (err) => {
    console.error('[db] Unexpected pool error:', err);
  });

  await pool.query('SELECT 1');
  await runMigrations();
  console.log('[db] PostgreSQL connected and migrations applied.');
  return true;
}

export async function runMigrations(): Promise<void> {
  if (!pool) return;
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');
  await pool.query(sql);
}

export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
