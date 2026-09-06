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
import { SecretManagerService } from './secret-manager.module';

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

export async function bootstrapSecrets(): Promise<void> {
  // Manual instantiation (no DI yet at this stage)
  const projectId = process.env.GOOGLE_CLOUD_PROJECT || 'kryptos-core-418c7';
  const enabled = process.env.USE_SECRET_MANAGER === 'true';

  if (!enabled) {
    logger.warn(
      'USE_SECRET_MANAGER=false → reading secrets from .env file (dev only)',
    );
    return;
  }

  logger.log(`Bootstrapping secrets from GCP Secret Manager (project=${projectId})…`);

  // Lazy-load to avoid bundling @google-cloud/secret-manager in dev
  const { SecretManagerServiceClient } = await import('@google-cloud/secret-manager');
  const client = new SecretManagerServiceClient();

  let loaded = 0;
  let failed = 0;
  for (const envName of REQUIRED_SECRETS) {
    try {
      const [version] = await client.accessSecretVersion({
        name: `projects/${projectId}/secrets/${envName.toLowerCase().replace(/_/g, '-')}/versions/latest`,
      });
      const value = version.payload?.data?.toString();
      if (!value) {
        logger.error(`Empty payload for ${envName}`);
        failed++;
        continue;
      }
      process.env[envName] = value;
      loaded++;
    } catch (err) {
      const message = (err as Error).message;
      if (message.includes('NOT_FOUND')) {
        logger.error(`Secret not found in Secret Manager: ${envName}`);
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
}
