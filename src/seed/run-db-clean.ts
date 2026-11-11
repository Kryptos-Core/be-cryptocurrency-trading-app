/**
 * Delete all rows from every BASE TABLE in the configured PostgreSQL schema.
 * Includes `__drizzle_migrations` — migration history is cleared; run
 * `npm run db:migrate` after if needed.
 *
 * Usage: npm run db:clean
 *
 * Safety: blocked when NODE_ENV=production unless ALLOW_DB_CLEAN=true
 */

import { Pool } from 'pg';
import { loadEnvFilesForCli } from '@/config/load-env-files';

loadEnvFilesForCli();

async function run() {
  // Production-like runtimes (production, staging) are guarded against accidental wipes.
  const nodeEnv = (process.env.NODE_ENV ?? '').toLowerCase();
  const isProductionLike = nodeEnv === 'production' || nodeEnv === 'staging';
  if (isProductionLike && process.env.ALLOW_DB_CLEAN !== 'true') {
    console.error(
      `Refusing to clean DB: NODE_ENV=${nodeEnv}. Set ALLOW_DB_CLEAN=true if you really intend to wipe this database.`,
    );
    process.exit(1);
  }

  const database = process.env.CORE_DB_NAME || process.env.DB_NAME;
  if (!database) {
    console.error('CORE_DB_NAME|DB_NAME is not set (.env.<NODE_ENV>, e.g. .env.development)');
    process.exit(1);
  }

  const pool = new Pool({
    host: process.env.CORE_DB_HOST || process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.CORE_DB_PORT || process.env.DB_PORT || '5432', 10),
    user: process.env.CORE_DB_USERNAME || process.env.DB_USERNAME,
    password: process.env.CORE_DB_PASSWORD || process.env.DB_PASSWORD,
    database,
    max: 1,
    statement_timeout: 60_000,
  });

  try {
    const rows = (await pool.query(
      `SELECT table_name AS name
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
    )) as { rows: Array<{ name: string }> };

    const toTruncate = rows.rows.map((r) => r.name);

    if (toTruncate.length === 0) {
      console.log('No tables to truncate (empty schema?).');
    } else {
      console.log(`🗑️  Clearing all ${toTruncate.length} table(s) in "${database}"...`);

      for (const table of toTruncate) {
        const escapedTable = table.replace(/"/g, '""');
        await pool.query(`TRUNCATE TABLE "${escapedTable}" RESTART IDENTITY CASCADE`);
      }

      console.log('✅ All table data cleared (including migration history).');
    }

    // Drizzle keeps its migration bookkeeping in the `drizzle` schema, outside
    // `public`. Clearing it makes the next `db:migrate` re-apply the baseline.
    const migrationTable = await pool.query(
      `SELECT to_regclass('drizzle.__drizzle_migrations') AS table_name`,
    );
    if (migrationTable.rows[0]?.table_name) {
      await pool.query(`TRUNCATE TABLE drizzle.__drizzle_migrations RESTART IDENTITY`);
      console.log('✅ Drizzle migration history cleared.');
    }

    console.log(
      '   Run npm run db:migrate if you need the schema back, then npm run db:seed if you use seed data.',
    );
  } catch (err) {
    console.error('db:clean failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
