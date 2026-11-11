import { defineConfig } from 'drizzle-kit';
import { loadEnvFilesForCli } from '@/config/load-env-files';

loadEnvFilesForCli();

const host = process.env.CORE_DB_HOST ?? process.env.DB_HOST ?? '127.0.0.1';
const port = process.env.CORE_DB_PORT ?? process.env.DB_PORT ?? '5432';
const username = process.env.CORE_DB_USERNAME ?? process.env.DB_USERNAME ?? '';
const password = process.env.CORE_DB_PASSWORD ?? process.env.DB_PASSWORD ?? '';
const database = process.env.CORE_DB_NAME ?? process.env.DB_NAME ?? '';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: {
    url: `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}/${database}`,
  },
  verbose: true,
  strict: true,
});
