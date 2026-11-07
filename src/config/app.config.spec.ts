import 'reflect-metadata';
import { Environment } from '@/common/enums';
import { createAppConfig } from './app.config';
import { validateEnvironment } from './env.validation';

function minimalValidEnv(): Record<string, unknown> {
  return {
    NODE_ENV: Environment.Development,
    DB_HOST: 'localhost',
    DB_PORT: '5432',
    DB_USERNAME: 'user',
    DB_PASSWORD: 'pass',
    DB_NAME: 'crypto',
    CORE_DB_SOURCE: 'postgres',
    CORE_DB_TYPE: 'postgres',
    CORE_DB_HOST: 'localhost',
    CORE_DB_PORT: '5432',
    CORE_DB_USERNAME: 'user',
    CORE_DB_PASSWORD: 'pass',
    CORE_DB_NAME: 'crypto',
    JWT_SECRET: 'test-jwt-secret-at-least-32-chars-long',
  };
}

describe('createAppConfig', () => {
  it('does not expose DEX subgraph or pool-map settings (Binance-only price oracle)', () => {
    const env = validateEnvironment(minimalValidEnv());
    const config = createAppConfig(env);
    expect(config).not.toHaveProperty('priceOracle');
  });

  it('maps multi-database and feature-flag env into config namespace', () => {
    const env = validateEnvironment({
      ...minimalValidEnv(),
      MARKET_TS_ENABLED: 'true',
      MARKET_TS_HOST: '127.0.0.2',
      MARKET_TS_PORT: '5433',
      MARKET_TS_USERNAME: 'ts_user',
      MARKET_TS_PASSWORD: 'ts_pass',
      MARKET_TS_DB: 'market_ts',
      ANALYTICS_ENABLED: 'true',
      CLICKHOUSE_URL: 'http://127.0.0.1:8123',
      CLICKHOUSE_USER: 'default',
      CLICKHOUSE_PASSWORD: '',
      CLICKHOUSE_DB: 'analytics',
      EVENT_OUTBOX_ENABLED: 'false',
      EVENT_OUTBOX_ALERT_MAX_DEAD_LETTER_ROWS: '4',
      EVENT_OUTBOX_ALERT_MAX_OLDEST_UNPUBLISHED_AGE_SECONDS: '120',
      EVENT_OUTBOX_ALERT_MAX_OLDEST_DEAD_LETTER_AGE_SECONDS: '30',
      EVENT_OUTBOX_ALERT_CRITICAL_MAX_DEAD_LETTER_ROWS: '12',
      EVENT_OUTBOX_ALERT_CRITICAL_MAX_OLDEST_UNPUBLISHED_AGE_SECONDS: '900',
      EVENT_OUTBOX_ALERT_CRITICAL_MAX_OLDEST_DEAD_LETTER_AGE_SECONDS: '240',
      EVENT_OUTBOX_ALERT_AUTOMATION_ENABLED: 'false',
      EVENT_OUTBOX_ALERTS_CHANNEL: 'ops:outbox:alerts',
      MARKET_READ_SOURCE: 'timescale',
    });

    const config = createAppConfig(env);

    expect(config.database.type).toBe('postgres');
    expect(config.marketTs.enabled).toBe(true);
    expect(config.marketTs.host).toBe('127.0.0.2');
    expect(config.featureFlags.marketReadSource).toBe('timescale');
    expect(config.featureFlags.eventOutboxEnabled).toBe(false);
    expect(config.featureFlags.eventOutboxAlertMaxDeadLetterRows).toBe(4);
    expect(config.featureFlags.eventOutboxAlertMaxOldestUnpublishedAgeSeconds).toBe(120);
    expect(config.featureFlags.eventOutboxAlertMaxOldestDeadLetterAgeSeconds).toBe(30);
    expect(config.featureFlags.eventOutboxAlertCriticalMaxDeadLetterRows).toBe(12);
    expect(config.featureFlags.eventOutboxAlertCriticalMaxOldestUnpublishedAgeSeconds).toBe(900);
    expect(config.featureFlags.eventOutboxAlertCriticalMaxOldestDeadLetterAgeSeconds).toBe(240);
    expect(config.featureFlags.eventOutboxAlertAutomationEnabled).toBe(false);
    expect(config.featureFlags.eventOutboxAlertsChannel).toBe('ops:outbox:alerts');
  });

  // createAppConfig is invoked from the `app` namespace factory with RAW
  // process.env, where every value is a STRING. These guards ensure the
  // string "false" is not treated as truthy.
  describe('boolean flags given as raw env strings', () => {
    const rawEnv = (overrides: Record<string, unknown>) =>
      ({
        ...minimalValidEnv(),
        ...overrides,
      }) as unknown as Parameters<typeof createAppConfig>[0];

    it('does not enable secret manager when the env string is "false"', () => {
      const config = createAppConfig(rawEnv({ USE_SECRET_MANAGER: 'false' }));
      expect(config.secretManager.enabled).toBe(false);
    });

    it('enables secret manager when the env string is "true"', () => {
      const config = createAppConfig(
        rawEnv({ USE_SECRET_MANAGER: 'true', GOOGLE_CLOUD_PROJECT: 'gcp-prod-1' }),
      );
      expect(config.secretManager.enabled).toBe(true);
      expect(config.secretManager.projectId).toBe('gcp-prod-1');
    });

    it('treats CORS_CREDENTIALS="false" as false', () => {
      const config = createAppConfig(rawEnv({ CORS_CREDENTIALS: 'false' }));
      expect(config.cors.credentials).toBe(false);
    });

    it('treats LOG_ENABLED="false" as false', () => {
      const config = createAppConfig(rawEnv({ LOG_ENABLED: 'false' }));
      expect(config.logging.enabled).toBe(false);
    });

    it('treats BINANCE_TESTNET_ENABLED="false" as false', () => {
      const config = createAppConfig(rawEnv({ BINANCE_TESTNET_ENABLED: 'false' }));
      expect(config.trading.binance.testnet.enabled).toBe(false);
      expect(config.wallet.syncEnabled).toBe(false);
    });

    it('treats BINANCE_TESTNET_ENABLED="true" as true', () => {
      const config = createAppConfig(rawEnv({ BINANCE_TESTNET_ENABLED: 'true' }));
      expect(config.trading.binance.testnet.enabled).toBe(true);
      expect(config.wallet.syncEnabled).toBe(true);
    });
  });
});
