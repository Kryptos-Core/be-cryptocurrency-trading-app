/**
 * ─────────────────────────────────────────────────────────────────────────────
 * GCP Secret Manager bootstrap for Kryptos Core backend
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * This module is the single source of truth for secret loading. It runs
 * BEFORE `NestFactory.create()` so that `ConfigModule.forRoot({ validate })`
 * and every `ConfigService.get(...)` consumer see the resolved values.
 *
 * Production deployment:
 *   1. Create secrets in GCP Secret Manager
 *   2. Grant the service account `secretmanager.secretAccessor` role
 *   3. Set env vars:
 *      - GOOGLE_CLOUD_PROJECT=kryptos-core-418c7
 *      - USE_SECRET_MANAGER=true
 *
 * Local development:
 *   - Leave USE_SECRET_MANAGER unset / false
 *   - Reads from .env.development as usual
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { SecretManagerServiceClient } from '@google-cloud/secret-manager';
import { Logger } from '@nestjs/common';
import { parseBooleanEnvValue } from './env.validation';
import { readEnvFile } from './load-env-files';

const logger = new Logger('BootstrapSecrets');

/**
 * Map of env-var name → GCP Secret Manager resource path suffix.
 *
 * This is the ONLY list of secrets the application knows about. Every entry
 * here is loaded into `process.env` at boot, so `ConfigService.get(<name>)`
 * works for all of them regardless of the deployment mode.
 */
export const SECRET_NAMES = {
  // Database
  CORE_DB_PASSWORD: 'core-db-password',
  MARKET_TS_PASSWORD: 'market-ts-password',

  // Redis
  REDIS_PASSWORD: 'redis-password',

  // JWT / Auth
  JWT_SECRET: 'jwt-secret',
  JWT_REFRESH_SECRET: 'jwt-refresh-secret',

  // Encryption keys (32 bytes hex / 64 chars)
  WALLET_ENCRYPTION_KEY: 'wallet-encryption-key',
  BINANCE_CREDENTIALS_ENCRYPTION_KEY: 'binance-credentials-encryption-key',

  // Payment processor
  PAYOS_API_KEY: 'payos-api-key',
  PAYOS_CHECKSUM_KEY: 'payos-checksum-key',
  PAYOS_CLIENT_ID: 'payos-client-id',

  // CDN
  CLOUDINARY_API_KEY: 'cloudinary-api-key',
  CLOUDINARY_API_SECRET: 'cloudinary-api-secret',

  // SMTP
  SMTP_PASS: 'smtp-pass',

  // External APIs
  BINANCE_TESTNET_API_KEY: 'binance-testnet-api-key',
  BINANCE_TESTNET_API_SECRET: 'binance-testnet-api-secret',
  BINANCE_MAINNET_API_KEY: 'binance-mainnet-api-key',
  BINANCE_MAINNET_API_SECRET: 'binance-mainnet-api-secret',
  TRON_GRID_API_KEY: 'tron-grid-api-key',
  REOWN_PROJECT_ID: 'reown-project-id',
  VILAO_API_KEY: 'vilao-api-key',
  WALLETCONNECT_WEBHOOK_SECRET: 'walletconnect-webhook-secret',
  DEPOSIT_WATCHER_WEBHOOK_SECRET: 'deposit-watcher-webhook-secret',

  // Analytics
  CLICKHOUSE_PASSWORD: 'clickhouse-password',
} as const;

export type SecretName = keyof typeof SECRET_NAMES;

const SECRET_ENTRIES = Object.entries(SECRET_NAMES) as ReadonlyArray<
  readonly [SecretName, string]
>;

/**
 * Convert an env-var style name (e.g. `JWT_SECRET`) to the GCP Secret
 * Manager resource ID (`jwt-secret`).
 */
export function toSecretResourceId(envName: string): string {
  return envName.toLowerCase().replace(/_/g, '-');
}

export interface BootstrapSecretsOptions {
  /** Working directory used to resolve the env file. Defaults to `process.cwd()`. */
  cwd?: string;
}

/**
 * Populate `process.env` with secrets from GCP Secret Manager when
 * `USE_SECRET_MANAGER=true`. In all other modes (dev, test) this is a
 * no-op and we rely on `.env.*` files.
 *
 * The env file is read (not loaded) before resolving the flags, so that
 * `USE_SECRET_MANAGER` / `GOOGLE_CLOUD_PROJECT` can be configured in
 * `.env.<NODE_ENV>` — not only via the process environment (e.g. Docker
 * `env_file:`). Previously this flag was read before the env file existed,
 * which silently disabled Secret Manager for native runs.
 *
 * The env file is deliberately NOT loaded into `process.env`: values injected
 * by Docker `env_file:` (or the real process environment) must stay
 * authoritative, and `dotenv` would otherwise pin file values that shadow
 * them. Precedence is: process environment > env file > default.
 *
 * Returns the number of secrets successfully loaded (0 in dev/test).
 * Throws if any secret fails to load — fail-fast at boot is preferable to
 * discovering missing secrets at runtime.
 */
export async function bootstrapSecrets(options: BootstrapSecretsOptions = {}): Promise<number> {
  const cwd = options.cwd ?? process.cwd();

  const fileEnv = readEnvFile(cwd);
  const rawFlag = process.env.USE_SECRET_MANAGER ?? fileEnv.USE_SECRET_MANAGER;
  const enabled = parseBooleanEnvValue(rawFlag) === true;

  const rawProjectId = process.env.GOOGLE_CLOUD_PROJECT ?? fileEnv.GOOGLE_CLOUD_PROJECT;
  const projectId = rawProjectId?.trim() || '';

  if (!enabled) {
    logger.warn(
      'USE_SECRET_MANAGER=false → reading secrets from .env file (development / staging only)',
    );
    return 0;
  }

  // Fail fast here rather than silently targeting the default project: the
  // env validation layer runs later (inside ConfigModule), so a missing
  // project id would otherwise resolve secrets from the wrong GCP project.
  if (!projectId) {
    throw new Error(
      'USE_SECRET_MANAGER=true requires GOOGLE_CLOUD_PROJECT to be set (process env or .env file).',
    );
  }

  logger.log(`Bootstrapping secrets from GCP Secret Manager (project=${projectId})…`);

  const client = new SecretManagerServiceClient();

  let loaded = 0;
  let failed = 0;
  for (const [envName, resourceId] of SECRET_ENTRIES) {
    try {
      const [version] = await client.accessSecretVersion({
        name: `projects/${projectId}/secrets/${resourceId}/versions/latest`,
      });
      const value = version.payload?.data?.toString();
      if (!value) {
        logger.error(`Empty payload for ${envName} (resource=${resourceId})`);
        failed++;
        continue;
      }
      process.env[envName] = value;
      loaded++;
    } catch (err) {
      const message = (err as Error).message;
      if (message.includes('NOT_FOUND')) {
        logger.error(`Secret not found in Secret Manager: ${envName} (resource=${resourceId})`);
      } else {
        logger.error(`Failed to load ${envName}: ${message}`);
      }
      failed++;
    }
  }

  logger.log(`Secrets loaded: ${loaded}/${SECRET_ENTRIES.length} (failures: ${failed})`);

  if (failed > 0) {
    throw new Error(
      `Failed to load ${failed} critical secrets from Secret Manager. Refusing to start.`,
    );
  }

  return loaded;
}
