/**
 * Helper to bootstrap config from GCP Secret Manager.
 *
 * Call this from main.ts BEFORE NestFactory.create() to populate env vars
 * so that @nestjs/config can read them via ConfigService.
 *
 * Usage:
 *   // main.ts
 *   import { bootstrapSecrets } from './config/bootstrap-secrets';
 *
 *   async function bootstrap() {
 *     await bootstrapSecrets();
 *     const app = await NestFactory.create(AppModule);
 *     ...
 *   }
 */

import { Logger } from '@nestjs/common';
import { SecretManagerServiceClient } from '@google-cloud/secret-manager';
import { DEFAULT_SECRET_MANAGER_PROJECT_ID, toSecretResourceId } from './secret-manager.module';

const logger = new Logger('BootstrapSecrets');

const REQUIRED_SECRETS = [
  // DB
  'CORE_DB_PASSWORD',
  'MARKET_TS_PASSWORD',
  'REDIS_PASSWORD',
  // Auth
  'JWT_SECRET',
  // Encryption (must be 64 hex chars)
  'WALLET_ENCRYPTION_KEY',
  'SEED_DATA_ENCRYPTION_KEY',
  'BINANCE_CREDENTIALS_ENCRYPTION_KEY',
  // Payments / CDN
  'PAYOS_API_KEY',
  'PAYOS_CHECKSUM_KEY',
  'CLOUDINARY_API_SECRET',
  'SMTP_PASS',
  // External
  'BINANCE_TESTNET_API_KEY',
  'BINANCE_TESTNET_API_SECRET',
] as const;

/**
 * Populate `process.env` with secrets from GCP Secret Manager when
 * `USE_SECRET_MANAGER=true`. In all other modes (dev, test) this is a
 * no-op and we rely on `.env.*` files.
 *
 * Returns the number of secrets successfully loaded (0 in dev/test).
 * Throws if any required secret fails to load — fail-fast at boot is
 * preferable to discovering missing secrets at runtime.
 */
export async function bootstrapSecrets(): Promise<number> {
  const projectId =
    process.env.GOOGLE_CLOUD_PROJECT?.trim() || DEFAULT_SECRET_MANAGER_PROJECT_ID;
  const enabled = String(process.env.USE_SECRET_MANAGER ?? '').toLowerCase() === 'true';

  if (!enabled) {
    logger.warn('USE_SECRET_MANAGER=false → reading secrets from .env file (dev only)');
    return 0;
  }

  logger.log(`Bootstrapping secrets from GCP Secret Manager (project=${projectId})…`);

  const client = new SecretManagerServiceClient();

  let loaded = 0;
  let failed = 0;
  for (const envName of REQUIRED_SECRETS) {
    const resourceId = toSecretResourceId(envName);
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

  logger.log(`Secrets loaded: ${loaded}/${REQUIRED_SECRETS.length} (failures: ${failed})`);

  if (failed > 0) {
    throw new Error(
      `Failed to load ${failed} critical secrets from Secret Manager. Refusing to start.`,
    );
  }

  return loaded;
}
