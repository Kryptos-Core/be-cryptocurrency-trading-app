/**
 * ─────────────────────────────────────────────────────────────────────────────
 * GCP Secret Manager integration for Kryptos Core backend
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * This module loads secrets from GCP Secret Manager at boot time, with
 * automatic fallback to environment variables for local development.
 *
 * Production deployment:
 *   1. Create secrets in GCP Secret Manager (see scripts/setup-secret-manager.sh)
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
import {
  Injectable,
  Logger,
  Module,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';

/** Map of env-var name → GCP Secret Manager resource path suffix */
const SECRET_NAMES = {
  // Database
  CORE_DB_PASSWORD: 'core-db-password',
  MARKET_TS_PASSWORD: 'market-ts-password',

  // Redis
  REDIS_PASSWORD: 'redis-password',

  // JWT / Auth
  JWT_SECRET: 'jwt-secret',
  CAS_SECRET_KEY: 'cas-secret-key',

  // Encryption keys (32 bytes hex / 64 chars)
  WALLET_ENCRYPTION_KEY: 'wallet-encryption-key',
  SEED_DATA_ENCRYPTION_KEY: 'seed-data-encryption-key',
  BINANCE_CREDENTIALS_ENCRYPTION_KEY: 'binance-credentials-encryption-key',

  // Payment processor
  PAYOS_API_KEY: 'payos-api-key',
  PAYOS_CHECKSUM_KEY: 'payos-checksum-key',
  PAYOS_CLIENT_ID: 'payos-client-id',

  // CDN
  CLOUDINARY_API_SECRET: 'cloudinary-api-secret',

  // SMTP
  SMTP_PASS: 'smtp-pass',

  // External APIs
  BINANCE_TESTNET_API_KEY: 'binance-testnet-api-key',
  BINANCE_TESTNET_API_SECRET: 'binance-testnet-api-secret',
  TRON_GRID_API_KEY: 'tron-grid-api-key',
  REOWN_PROJECT_ID: 'reown-project-id',
  VILAO_API_KEY: 'vilao-api-key',
} as const;

type SecretName = keyof typeof SECRET_NAMES;

/**
 * Convert an env-var style name (e.g. `JWT_SECRET`) to the GCP Secret
 * Manager resource ID (`jwt-secret`). Exported so `bootstrap-secrets.ts`
 * can use the exact same transformation and stay in sync with `SECRET_NAMES`.
 */
export function toSecretResourceId(envName: string): string {
  return envName.toLowerCase().replace(/_/g, '-');
}

/**
 * Default project ID used when `GOOGLE_CLOUD_PROJECT` is unset. Keeping it
 * here (instead of inside the service constructor) makes it easy to assert
 * in tests and easy for operators to discover.
 */
export const DEFAULT_SECRET_MANAGER_PROJECT_ID = 'kryptos-core-418c7';

@Injectable()
export class SecretManagerService implements OnModuleInit {
  private readonly logger = new Logger(SecretManagerService.name);
  private cache = new Map<string, string>();
  private enabled: boolean;
  private readonly projectId: string;
  private readonly client: SecretManagerServiceClient | null = null;

  constructor(private readonly configService: ConfigService) {
    // Resolve the project from ConfigService first (so test doubles can override),
    // then fall back to process.env / DEFAULT.
    const project = configService.get<string>('GOOGLE_CLOUD_PROJECT');
    this.projectId = project?.trim() || DEFAULT_SECRET_MANAGER_PROJECT_ID;

    // ConfigService wins because it reflects validated env values.
    const flag = configService.get<string>('USE_SECRET_MANAGER');
    this.enabled = String(flag ?? '').toLowerCase() === 'true';

    if (this.enabled) {
      // Lazily construct the client — keeps dev startup cheap and
      // ensures we never instantiate a network-touching object in
      // environments where secrets come from `.env`.
      this.client = new SecretManagerServiceClient();
    }
  }

  async onModuleInit() {
    if (!this.enabled) {
      this.logger.warn(
        'USE_SECRET_MANAGER not enabled — falling back to env vars. DO NOT use this in production.',
      );
      return;
    }
    this.logger.log(`Loading secrets from GCP Secret Manager (project=${this.projectId})…`);
  }

  /** Whether Secret Manager is enabled for the current run. */
  isEnabled(): boolean {
    return this.enabled;
  }

  /** Project ID used to look up secrets. */
  getProjectId(): string {
    return this.projectId;
  }

  /**
   * Load a secret at runtime. Caches in-memory for performance.
   * Throws if neither Secret Manager nor env var has the value.
   */
  async get(name: SecretName): Promise<string> {
    // Cache hit
    if (this.cache.has(name)) {
      return this.cache.get(name)!;
    }

    if (this.enabled && this.client) {
      try {
        const value = await this.fetchFromGcp(SECRET_NAMES[name]);
        this.cache.set(name, value);
        return value;
      } catch (err) {
        this.logger.error(
          `Failed to load secret '${name}' from Secret Manager: ${(err as Error).message}`,
        );
        // Fallback to env (allows hot-fix during incidents)
      }
    }

    const envValue = process.env[name];
    if (!envValue) {
      throw new Error(
        `Secret '${name}' not found in Secret Manager or env. Rotation may be required.`,
      );
    }
    this.cache.set(name, envValue);
    return envValue;
  }

  /**
   * Get many secrets in parallel — used at bootstrap to populate ConfigService.
   */
  async getMany<K extends SecretName>(names: readonly K[]): Promise<Record<K, string>> {
    const entries = await Promise.all(
      names.map(async (n) => [n, await this.get(n)] as const),
    );
    return Object.fromEntries(entries) as Record<K, string>;
  }

  /** Refresh cache for a single secret (call after manual rotation). */
  async refresh(name: SecretName): Promise<string> {
    this.cache.delete(name);
    return this.get(name);
  }

  private async fetchFromGcp(secretId: string): Promise<string> {
    // Caller guarantees `client` is non-null when `enabled` is true; the
    // null-check is here so the function remains safe even if a test
    // constructs a service manually.
    if (!this.client) {
      throw new Error('Secret Manager client is not initialised (USE_SECRET_MANAGER=false).');
    }
    const [version] = await this.client.accessSecretVersion({
      name: `projects/${this.projectId}/secrets/${secretId}/versions/latest`,
    });
    const payload = version.payload?.data?.toString();
    if (!payload) {
      throw new Error(`Empty payload for secret ${secretId}`);
    }
    return payload;
  }
}

/**
 * Module wiring. Import this in AppModule BEFORE ConfigModule.forRoot(),
 * then use ConfigService.get() normally — values are populated from
 * Secret Manager at boot.
 */
@Module({
  imports: [ConfigModule],
  providers: [SecretManagerService],
  exports: [SecretManagerService],
})
export class SecretManagerModule {}
