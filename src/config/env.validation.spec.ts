import 'reflect-metadata';
import { Environment } from '@/common/enums';
import {
  assertOnchainSandboxRpcOrThrow,
  assertSecretManagerConfigOrThrow,
  validateEnvironment,
} from './env.validation';

function minimalValidConfig(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    NODE_ENV: Environment.Production,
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
    ...overrides,
  };
}

describe('validateEnvironment', () => {
  it('maps legacy DB_* into CORE_DB_* when CORE_DB_* is omitted', () => {
    const v = validateEnvironment({
      NODE_ENV: Environment.Development,
      DB_HOST: '127.0.0.1',
      DB_PORT: '5432',
      DB_USERNAME: 'legacy_user',
      DB_PASSWORD: 'legacy_pass',
      DB_NAME: 'legacy_db',
      JWT_SECRET: 'test-jwt-secret-at-least-32-chars-long',
    });

    expect(v.CORE_DB_HOST).toBe('127.0.0.1');
    expect(v.CORE_DB_PORT).toBe('5432');
    expect(v.CORE_DB_USERNAME).toBe('legacy_user');
    expect(v.CORE_DB_PASSWORD).toBe('legacy_pass');
    expect(v.CORE_DB_NAME).toBe('legacy_db');
  });

  it('does not require PayOS env vars in production (DB/UI may supply PayOS)', () => {
    expect(() => validateEnvironment(minimalValidConfig())).not.toThrow();
  });

  it('still validates required DB and JWT when production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: Environment.Production,
        JWT_SECRET: 'x',
      } as Record<string, unknown>),
    ).toThrow(/Environment validation failed/);
  });

  it('accepts NODE_ENV=staging when required DB and JWT are present', () => {
    expect(() =>
      validateEnvironment(minimalValidConfig({ NODE_ENV: Environment.Staging })),
    ).not.toThrow();
  });

  it('does not require sandbox RPC URLs when ONCHAIN_OPERATOR_MODE is production (default)', () => {
    expect(() => validateEnvironment(minimalValidConfig())).not.toThrow();
  });

  it('applies public sandbox RPC defaults when ONCHAIN_OPERATOR_MODE=sandbox and URLs omitted', () => {
    const v = validateEnvironment(
      minimalValidConfig({
        ONCHAIN_OPERATOR_MODE: 'sandbox',
      }),
    );
    expect(v.TRON_NILE_FULL_HOST).toBe('https://nile.trongrid.io');
    expect(v.SOLANA_DEVNET_URL).toBe('https://api.devnet.solana.com');
    expect(v.BSC_CHAPEL_RPC_URL).toBe('https://data-seed-prebsc-1-s1.binance.org:8545');
  });

  it('passes when sandbox mode and all sandbox RPC URLs are set', () => {
    expect(() =>
      validateEnvironment(
        minimalValidConfig({
          ONCHAIN_OPERATOR_MODE: 'sandbox',
          TRON_NILE_FULL_HOST: 'https://nile.trongrid.io',
          SOLANA_DEVNET_URL: 'https://api.devnet.solana.com',
          BSC_CHAPEL_RPC_URL: 'https://data-seed-prebsc-1-s1.binance.org:8545',
        }),
      ),
    ).not.toThrow();
  });
});

describe('assertOnchainSandboxRpcOrThrow', () => {
  it('no-ops for production mode', () => {
    expect(() =>
      assertOnchainSandboxRpcOrThrow({
        ONCHAIN_OPERATOR_MODE: 'production',
      } as any),
    ).not.toThrow();
  });
});

describe('assertSecretManagerConfigOrThrow', () => {
  it('no-ops when USE_SECRET_MANAGER is falsy', () => {
    expect(() => assertSecretManagerConfigOrThrow({} as any)).not.toThrow();
    expect(() =>
      assertSecretManagerConfigOrThrow({ USE_SECRET_MANAGER: false } as any),
    ).not.toThrow();
  });

  it('passes when USE_SECRET_MANAGER=true and GOOGLE_CLOUD_PROJECT is set', () => {
    expect(() =>
      assertSecretManagerConfigOrThrow({
        USE_SECRET_MANAGER: true,
        GOOGLE_CLOUD_PROJECT: 'my-gcp-project',
      } as any),
    ).not.toThrow();
  });

  it('throws when USE_SECRET_MANAGER=true and GOOGLE_CLOUD_PROJECT is missing or blank', () => {
    expect(() =>
      assertSecretManagerConfigOrThrow({
        USE_SECRET_MANAGER: true,
      } as any),
    ).toThrow(/USE_SECRET_MANAGER=true requires GOOGLE_CLOUD_PROJECT/);
    expect(() =>
      assertSecretManagerConfigOrThrow({
        USE_SECRET_MANAGER: true,
        GOOGLE_CLOUD_PROJECT: '   ',
      } as any),
    ).toThrow(/USE_SECRET_MANAGER=true requires GOOGLE_CLOUD_PROJECT/);
  });
});

describe('validateEnvironment — Secret Manager wiring', () => {
  it('accepts minimal config with USE_SECRET_MANAGER unset (defaults to false)', () => {
    const v = validateEnvironment(minimalValidConfig());
    expect(v.USE_SECRET_MANAGER).toBe(false);
    expect(v.GOOGLE_CLOUD_PROJECT).toBeUndefined();
  });

  it('throws when USE_SECRET_MANAGER=true but GOOGLE_CLOUD_PROJECT is missing', () => {
    expect(() => validateEnvironment(minimalValidConfig({ USE_SECRET_MANAGER: true }))).toThrow(
      /USE_SECRET_MANAGER=true requires GOOGLE_CLOUD_PROJECT/,
    );
  });

  it('accepts USE_SECRET_MANAGER=true with GOOGLE_CLOUD_PROJECT set', () => {
    const v = validateEnvironment(
      minimalValidConfig({ USE_SECRET_MANAGER: true, GOOGLE_CLOUD_PROJECT: 'gcp-prod-1' }),
    );
    expect(v.USE_SECRET_MANAGER).toBe(true);
    expect(v.GOOGLE_CLOUD_PROJECT).toBe('gcp-prod-1');
  });
});

describe('validateEnvironment — string→boolean coercion', () => {
  it('treats the string "false" as false for USE_SECRET_MANAGER (does not throw)', () => {
    const v = validateEnvironment(minimalValidConfig({ USE_SECRET_MANAGER: 'false' }));
    expect(v.USE_SECRET_MANAGER).toBe(false);
  });

  it('treats the string "true" as true and still requires GOOGLE_CLOUD_PROJECT', () => {
    expect(() => validateEnvironment(minimalValidConfig({ USE_SECRET_MANAGER: 'true' }))).toThrow(
      /USE_SECRET_MANAGER=true requires GOOGLE_CLOUD_PROJECT/,
    );

    const v = validateEnvironment(
      minimalValidConfig({ USE_SECRET_MANAGER: 'true', GOOGLE_CLOUD_PROJECT: 'gcp-prod-1' }),
    );
    expect(v.USE_SECRET_MANAGER).toBe(true);
  });

  it.each([
    ['true', true],
    ['1', true],
    ['yes', true],
    ['on', true],
    ['TRUE', true],
    ['false', false],
    ['0', false],
    ['no', false],
    ['off', false],
    ['', false],
  ])('maps USE_SECRET_MANAGER=%p to %p', (raw, expected) => {
    const v = validateEnvironment(
      minimalValidConfig({
        USE_SECRET_MANAGER: raw,
        GOOGLE_CLOUD_PROJECT: 'gcp-prod-1',
      }),
    );
    expect(v.USE_SECRET_MANAGER).toBe(expected);
  });

  it('maps every other @IsBoolean field from its string form', () => {
    const v = validateEnvironment(
      minimalValidConfig({
        CORS_CREDENTIALS: 'false',
        LOG_ENABLED: 'false',
        BINANCE_TESTNET_ENABLED: 'true',
        BLOCKCHAIN_ALLOW_TEST_SIGNATURE: 'false',
        ALLOW_UI_TEST_SIGNATURE: 'true',
      }),
    );

    expect(v.CORS_CREDENTIALS).toBe(false);
    expect(v.LOG_ENABLED).toBe(false);
    expect(v.BINANCE_TESTNET_ENABLED).toBe(true);
    expect(v.BLOCKCHAIN_ALLOW_TEST_SIGNATURE).toBe(false);
    expect(v.ALLOW_UI_TEST_SIGNATURE).toBe(true);
  });

  it('rejects a non-boolean token instead of silently coercing it to true', () => {
    expect(() =>
      validateEnvironment(minimalValidConfig({ USE_SECRET_MANAGER: 'not-a-boolean' })),
    ).toThrow(/Environment validation failed/);
  });
});
