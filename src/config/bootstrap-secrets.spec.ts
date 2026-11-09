import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const mockAccessSecretVersion = jest.fn();

jest.mock('@google-cloud/secret-manager', () => ({
  SecretManagerServiceClient: jest.fn().mockImplementation(() => ({
    accessSecretVersion: mockAccessSecretVersion,
  })),
}));

import {
  SECRET_NAMES,
  bootstrapSecrets,
  toSecretResourceId,
} from './bootstrap-secrets';

const ENV_KEYS = [
  'USE_SECRET_MANAGER',
  'GOOGLE_CLOUD_PROJECT',
  ...Object.keys(SECRET_NAMES),
] as const;

describe('toSecretResourceId', () => {
  it('lowercases and replaces underscores with hyphens', () => {
    expect(toSecretResourceId('JWT_SECRET')).toBe('jwt-secret');
    expect(toSecretResourceId('CORE_DB_PASSWORD')).toBe('core-db-password');
    expect(toSecretResourceId('WALLET_ENCRYPTION_KEY')).toBe('wallet-encryption-key');
  });

  it('passes through already-lower-cased names', () => {
    expect(toSecretResourceId('jwt-secret')).toBe('jwt-secret');
  });
});

describe('SECRET_NAMES', () => {
  it('maps every secret to a lower-case hyphenated resource id', () => {
    for (const [envName, resourceId] of Object.entries(SECRET_NAMES)) {
      expect(resourceId).toBe(envName.toLowerCase().replace(/_/g, '-'));
    }
  });

  it('covers every secret consumed via ConfigService', () => {
    for (const required of [
      'CORE_DB_PASSWORD',
      'MARKET_TS_PASSWORD',
      'REDIS_PASSWORD',
      'JWT_SECRET',
      'JWT_REFRESH_SECRET',
      'WALLET_ENCRYPTION_KEY',
      'BINANCE_CREDENTIALS_ENCRYPTION_KEY',
      'PAYOS_API_KEY',
      'PAYOS_CHECKSUM_KEY',
      'PAYOS_CLIENT_ID',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
      'SMTP_PASS',
      'BINANCE_TESTNET_API_KEY',
      'BINANCE_TESTNET_API_SECRET',
      'BINANCE_MAINNET_API_KEY',
      'BINANCE_MAINNET_API_SECRET',
      'TRON_GRID_API_KEY',
      'REOWN_PROJECT_ID',
      'VILAO_API_KEY',
      'WALLETCONNECT_WEBHOOK_SECRET',
      'CLICKHOUSE_PASSWORD',
      'DEPOSIT_WATCHER_WEBHOOK_SECRET',
    ]) {
      expect(SECRET_NAMES).toHaveProperty(required);
    }
  });

  it('does not list secrets that no consumer reads', () => {
    expect(SECRET_NAMES).not.toHaveProperty('CAS_SECRET_KEY');
  });
});

describe('bootstrapSecrets', () => {
  const originalEnv: Record<string, string | undefined> = {};
  let tmpDir: string;
  let originalNodeEnv: string | undefined;

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
    originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bootstrap-secrets-'));
    mockAccessSecretVersion.mockReset();
    mockAccessSecretVersion.mockResolvedValue([
      { payload: { data: Buffer.from('secret-value') } },
    ]);
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = originalEnv[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('is a no-op when USE_SECRET_MANAGER is not enabled', async () => {
    await expect(bootstrapSecrets({ cwd: tmpDir })).resolves.toBe(0);
    expect(mockAccessSecretVersion).not.toHaveBeenCalled();
  });

  it('reads USE_SECRET_MANAGER from the env file when process.env does not have it', async () => {
    fs.writeFileSync(
      path.join(tmpDir, '.env.development'),
      'USE_SECRET_MANAGER=true\nGOOGLE_CLOUD_PROJECT=from-file\n',
    );

    await expect(bootstrapSecrets({ cwd: tmpDir })).resolves.toBe(Object.keys(SECRET_NAMES).length);
    expect(mockAccessSecretVersion).toHaveBeenCalled();
  });

  it('accepts every truthy token for USE_SECRET_MANAGER', async () => {
    for (const token of ['true', '1', 'yes', 'on']) {
      mockAccessSecretVersion.mockClear();
      fs.writeFileSync(
        path.join(tmpDir, '.env.development'),
        `USE_SECRET_MANAGER=${token}\nGOOGLE_CLOUD_PROJECT=from-file\n`,
      );

      await expect(bootstrapSecrets({ cwd: tmpDir })).resolves.toBe(Object.keys(SECRET_NAMES).length);
      expect(mockAccessSecretVersion).toHaveBeenCalled();
    }
  });

  it('does not pin env-file values into process.env', async () => {
    fs.writeFileSync(
      path.join(tmpDir, '.env.development'),
      'USE_SECRET_MANAGER=true\nGOOGLE_CLOUD_PROJECT=from-file\nSOME_UNRELATED_VAR=file-value\n',
    );

    await bootstrapSecrets({ cwd: tmpDir });

    expect(process.env.SOME_UNRELATED_VAR).toBeUndefined();
  });

  it('keeps the process environment authoritative over the env file', async () => {
    fs.writeFileSync(
      path.join(tmpDir, '.env.development'),
      'USE_SECRET_MANAGER=true\nGOOGLE_CLOUD_PROJECT=from-file\n',
    );
    process.env.GOOGLE_CLOUD_PROJECT = 'from-process';

    await bootstrapSecrets({ cwd: tmpDir });

    expect(mockAccessSecretVersion).toHaveBeenCalledWith({
      name: `projects/from-process/secrets/jwt-secret/versions/latest`,
    });
  });

  it('loads every secret into process.env', async () => {
    process.env.USE_SECRET_MANAGER = 'true';
    process.env.GOOGLE_CLOUD_PROJECT = 'my-project';

    await bootstrapSecrets({ cwd: tmpDir });

    for (const envName of Object.keys(SECRET_NAMES)) {
      expect(process.env[envName]).toBe('secret-value');
    }
  });

  it('throws when GOOGLE_CLOUD_PROJECT is missing while Secret Manager is enabled', async () => {
    process.env.USE_SECRET_MANAGER = 'true';

    await expect(bootstrapSecrets({ cwd: tmpDir })).rejects.toThrow(
      /USE_SECRET_MANAGER=true requires GOOGLE_CLOUD_PROJECT/,
    );
    expect(mockAccessSecretVersion).not.toHaveBeenCalled();
  });

  it('throws when a secret cannot be loaded', async () => {
    process.env.USE_SECRET_MANAGER = 'true';
    process.env.GOOGLE_CLOUD_PROJECT = 'my-project';
    mockAccessSecretVersion.mockRejectedValue(new Error('PERMISSION_DENIED'));

    await expect(bootstrapSecrets({ cwd: tmpDir })).rejects.toThrow(
      /Failed to load \d+ critical secrets/,
    );
  });

  it('throws when a secret returns an empty payload', async () => {
    process.env.USE_SECRET_MANAGER = 'true';
    process.env.GOOGLE_CLOUD_PROJECT = 'my-project';
    mockAccessSecretVersion.mockResolvedValue([{ payload: { data: Buffer.from('') } }]);

    await expect(bootstrapSecrets({ cwd: tmpDir })).rejects.toThrow(
      /Failed to load \d+ critical secrets/,
    );
  });
});
