/**
 * Run database migrations with verbose logging.
 * Uses the Drizzle migrator so every applied migration is printed.
 *
 * Usage: npm run db:migrate
 *   (via the "db:migrate" script in package.json)
 *
 * Logs:
 *   - Database connection info
 *   - Each migration file name before executing
 *   - Migration success/failure summary
 */

import * as path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { loadEnvFilesForCli } from '@/config/load-env-files';
import * as schema from '@/db/schema';

loadEnvFilesForCli();

const MIGRATIONS_FOLDER = path.resolve(__dirname, '../../drizzle');

function resolveCoreDb() {
  return {
    host: process.env.CORE_DB_HOST?.trim() || process.env.DB_HOST?.trim() || '127.0.0.1',
    port: parseInt(process.env.CORE_DB_PORT?.trim() || process.env.DB_PORT?.trim() || '5432', 10),
    username: process.env.CORE_DB_USERNAME?.trim() || process.env.DB_USERNAME?.trim(),
    password: process.env.CORE_DB_PASSWORD?.trim() || process.env.DB_PASSWORD?.trim(),
    database: process.env.CORE_DB_NAME?.trim() || process.env.DB_NAME?.trim(),
  };
}

/**
 * Read the hashes already recorded in the Drizzle migrations table.
 *
 * Drizzle stores the bookkeeping table in the `drizzle` schema
 * (`drizzle.__drizzle_migrations`), not in `public`. The table does not exist
 * before the first migration run, so an absent table is reported as
 * "nothing applied yet" instead of failing the run.
 */
async function readAppliedMigrationHashes(pool: Pool): Promise<Set<string>> {
  try {
    const { rows } = (await pool.query(
      `SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id`,
    )) as {
      rows: Array<{ hash: string }>;
    };
    return new Set(rows.map((row) => row.hash));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '42P01') {
      // undefined_table — no migration has ever run on this database.
      return new Set<string>();
    }
    throw error;
  }
}

async function run() {
  const coreDb = resolveCoreDb();

  if (!coreDb.username || !coreDb.password || !coreDb.database) {
    console.error(
      '\n[X] Migration Run: thiếu biến môi trường.\n' +
        '    Cần: CORE_DB_USERNAME|DB_USERNAME, CORE_DB_PASSWORD|DB_PASSWORD, CORE_DB_NAME|DB_NAME\n' +
        '    File .env.development phải tồn tại và được load đúng.\n',
    );
    process.exit(1);
  }

  console.log('\n=============================[ Migration Run ]=============================');
  console.log('  Driver    : postgres');
  console.log(`  Host      : ${coreDb.host}`);
  console.log(`  Port      : ${coreDb.port}`);
  console.log(`  Database  : ${coreDb.database}`);
  console.log(`  Username  : ${coreDb.username}`);
  console.log('========================================================================\n');

  const pool = new Pool({
    host: coreDb.host,
    port: coreDb.port,
    user: coreDb.username,
    password: coreDb.password,
    database: coreDb.database,
    max: 10,
    statement_timeout: 60_000,
    idle_in_transaction_session_timeout: 60_000,
  });

  const db = drizzle(pool, { schema });

  try {
    console.log('[+] Pool connected\n');

    const before = await readAppliedMigrationHashes(pool);

    await migrate(db, {
      migrationsFolder: MIGRATIONS_FOLDER,
      migrationsTable: '__drizzle_migrations',
    });

    const after = await readAppliedMigrationHashes(pool);
    const applied = [...after].filter((hash) => !before.has(hash));

    if (applied.length === 0) {
      console.log('[=] No pending migrations.\n');
    } else {
      console.log(`\n[OK] ${applied.length} migration(s) executed successfully:`);
      for (const hash of applied) {
        console.log(`     - ${hash}`);
      }
      console.log('');
    }

    await pool.end();
    console.log('[+] Pool closed. Done.\n');
    process.exit(0);
  } catch (error) {
    console.error('\n[X] Migration FAILED:');
    console.error(error instanceof Error ? error.message : error);
    await pool.end().catch(() => {});
    process.exit(1);
  }
}

run();
