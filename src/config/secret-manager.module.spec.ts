import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_SECRET_MANAGER_PROJECT_ID,
  SecretManagerService,
  toSecretResourceId,
} from './secret-manager.module';

function buildConfigService(values: Record<string, string | undefined>): ConfigService {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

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

describe('SecretManagerService — disabled (USE_SECRET_MANAGER=false)', () => {
  it('reports disabled when the flag is missing', () => {
    const configService = buildConfigService({});
    const service = new SecretManagerService(configService);
    expect(service.isEnabled()).toBe(false);
    expect(service.getProjectId()).toBe(DEFAULT_SECRET_MANAGER_PROJECT_ID);
  });

  it('reports disabled when the flag is the literal "false"', () => {
    const configService = buildConfigService({ USE_SECRET_MANAGER: 'false' });
    const service = new SecretManagerService(configService);
    expect(service.isEnabled()).toBe(false);
  });

  it('reports disabled when the flag is empty', () => {
    const configService = buildConfigService({ USE_SECRET_MANAGER: '' });
    const service = new SecretManagerService(configService);
    expect(service.isEnabled()).toBe(false);
  });

  it('falls back to env var when USE_SECRET_MANAGER=false and env has the secret', async () => {
    process.env.JWT_SECRET = 'dev-secret';
    const configService = buildConfigService({ USE_SECRET_MANAGER: 'false' });
    const service = new SecretManagerService(configService);
    await expect(service.get('JWT_SECRET')).resolves.toBe('dev-secret');
    delete process.env.JWT_SECRET;
  });

  it('throws when neither Secret Manager nor env has the value', async () => {
    delete process.env.JWT_SECRET;
    const configService = buildConfigService({ USE_SECRET_MANAGER: 'false' });
    const service = new SecretManagerService(configService);
    await expect(service.get('JWT_SECRET')).rejects.toThrow(
      /Secret 'JWT_SECRET' not found in Secret Manager or env/,
    );
  });
});

describe('SecretManagerService — enabled (USE_SECRET_MANAGER=true)', () => {
  it('reports enabled and resolves the project id from ConfigService', () => {
    const configService = buildConfigService({
      USE_SECRET_MANAGER: 'true',
      GOOGLE_CLOUD_PROJECT: 'my-gcp-project',
    });
    const service = new SecretManagerService(configService);
    expect(service.isEnabled()).toBe(true);
    expect(service.getProjectId()).toBe('my-gcp-project');
  });

  it('falls back to the default project id when GOOGLE_CLOUD_PROJECT is unset', () => {
    const configService = buildConfigService({ USE_SECRET_MANAGER: 'true' });
    const service = new SecretManagerService(configService);
    expect(service.getProjectId()).toBe(DEFAULT_SECRET_MANAGER_PROJECT_ID);
  });

  it('caches results between calls', async () => {
    process.env.JWT_SECRET = 'env-fallback';
    const accessSecretVersion = jest.fn().mockResolvedValue([
      { payload: { data: Buffer.from('cached-value') } },
    ]);
    const configService = buildConfigService({
      USE_SECRET_MANAGER: 'true',
      GOOGLE_CLOUD_PROJECT: 'test-project',
    });
    // Inject a fake client without exercising the real network.
    const service = new SecretManagerService(configService);
    // Replace the client with our mock.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (service as any).client = { accessSecretVersion };

    const first = await service.get('JWT_SECRET');
    const second = await service.get('JWT_SECRET');

    expect(first).toBe('cached-value');
    expect(second).toBe('cached-value');
    expect(accessSecretVersion).toHaveBeenCalledTimes(1);
    expect(accessSecretVersion).toHaveBeenCalledWith({
      name: 'projects/test-project/secrets/jwt-secret/versions/latest',
    });
    delete process.env.JWT_SECRET;
  });

  it('falls back to env on Secret Manager error and logs the failure', async () => {
    process.env.JWT_SECRET = 'env-fallback';
    const accessSecretVersion = jest
      .fn()
      .mockRejectedValue(new Error('PERMISSION_DENIED: secretmanager.googleapis.com'));
    const configService = buildConfigService({
      USE_SECRET_MANAGER: 'true',
      GOOGLE_CLOUD_PROJECT: 'test-project',
    });
    const service = new SecretManagerService(configService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (service as any).client = { accessSecretVersion };

    const value = await service.get('JWT_SECRET');

    expect(value).toBe('env-fallback');
    expect(accessSecretVersion).toHaveBeenCalledTimes(1);
    delete process.env.JWT_SECRET;
  });

  it('throws when Secret Manager fails AND env is empty', async () => {
    delete process.env.JWT_SECRET;
    const accessSecretVersion = jest.fn().mockRejectedValue(new Error('INTERNAL'));
    const configService = buildConfigService({
      USE_SECRET_MANAGER: 'true',
      GOOGLE_CLOUD_PROJECT: 'test-project',
    });
    const service = new SecretManagerService(configService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (service as any).client = { accessSecretVersion };

    await expect(service.get('JWT_SECRET')).rejects.toThrow(
      /Secret 'JWT_SECRET' not found in Secret Manager or env/,
    );
  });

  it('refresh() busts the cache', async () => {
    process.env.JWT_SECRET = 'env-fallback';
    const accessSecretVersion = jest
      .fn()
      .mockResolvedValueOnce([{ payload: { data: Buffer.from('first') } }])
      .mockResolvedValueOnce([{ payload: { data: Buffer.from('second') } }]);
    const configService = buildConfigService({
      USE_SECRET_MANAGER: 'true',
      GOOGLE_CLOUD_PROJECT: 'test-project',
    });
    const service = new SecretManagerService(configService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (service as any).client = { accessSecretVersion };

    expect(await service.get('JWT_SECRET')).toBe('first');
    expect(await service.refresh('JWT_SECRET')).toBe('second');
    expect(accessSecretVersion).toHaveBeenCalledTimes(2);
    delete process.env.JWT_SECRET;
  });

  it('getMany fetches all keys in parallel and returns a typed record', async () => {
    process.env.JWT_SECRET = 'env-fallback';
    const accessSecretVersion = jest.fn(async (req: { name: string }) => {
      if (req.name.includes('jwt-secret')) {
        return [{ payload: { data: Buffer.from('jwt-value') } }];
      }
      if (req.name.includes('redis-password')) {
        return [{ payload: { data: Buffer.from('redis-value') } }];
      }
      return [{ payload: { data: undefined } }];
    });
    const configService = buildConfigService({
      USE_SECRET_MANAGER: 'true',
      GOOGLE_CLOUD_PROJECT: 'test-project',
    });
    const service = new SecretManagerService(configService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (service as any).client = { accessSecretVersion };

    const result = await service.getMany(['JWT_SECRET', 'REDIS_PASSWORD'] as const);
    expect(result).toEqual({ JWT_SECRET: 'jwt-value', REDIS_PASSWORD: 'redis-value' });
    delete process.env.JWT_SECRET;
  });
});
