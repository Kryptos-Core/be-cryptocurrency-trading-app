import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export const CORE_DB = 'CORE_DB';
export const MARKET_TS_DB = 'MARKET_TS_DB';
export const ANALYTICS_DB = 'ANALYTICS_DB';

export type CoreDb = ReturnType<typeof drizzle<typeof schema>>;

function asBool(value: string | undefined, defaultValue: boolean): boolean {
  if (value == null) return defaultValue;
  const normalized = value.trim().toLowerCase();
  return ['true', '1', 'yes', 'on'].includes(normalized);
}

export interface CoreDbConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

export function resolveCoreDb(config: ConfigService): CoreDbConfig {
  return {
    host: config.get<string>('CORE_DB_HOST') ?? config.get<string>('DB_HOST') ?? '127.0.0.1',
    port: config.get<number>('CORE_DB_PORT') ?? config.get<number>('DB_PORT') ?? 5432,
    username: config.get<string>('CORE_DB_USERNAME') ?? config.get<string>('DB_USERNAME') ?? '',
    password: config.get<string>('CORE_DB_PASSWORD') ?? config.get<string>('DB_PASSWORD') ?? '',
    database: config.get<string>('CORE_DB_NAME') ?? config.get<string>('DB_NAME') ?? '',
  };
}

export function resolveMarketTsDb(config: ConfigService): CoreDbConfig {
  const core = resolveCoreDb(config);
  return {
    host: config.get<string>('MARKET_TS_HOST') ?? core.host,
    port: config.get<number>('MARKET_TS_PORT') ?? core.port,
    username: config.get<string>('MARKET_TS_USERNAME') ?? core.username,
    password: config.get<string>('MARKET_TS_PASSWORD') ?? core.password,
    database: config.get<string>('MARKET_TS_DB') ?? core.database,
  };
}

function createPool(db: CoreDbConfig): Pool {
  return new Pool({
    host: db.host,
    port: db.port,
    user: db.username,
    password: db.password,
    database: db.database,
    max: 10,
    statement_timeout: 30_000,
    idle_in_transaction_session_timeout: 30_000,
  });
}

const coreDbProvider: Provider = {
  provide: CORE_DB,
  inject: [ConfigService],
  useFactory: (config: ConfigService): CoreDb => {
    const pool = createPool(resolveCoreDb(config));
    return drizzle(pool, { schema });
  },
};

const marketTsDbProvider: Provider = {
  provide: MARKET_TS_DB,
  inject: [ConfigService],
  useFactory: (config: ConfigService): CoreDb | null => {
    if (!asBool(config.get<string>('MARKET_TS_ENABLED'), false)) return null;
    const pool = createPool(resolveMarketTsDb(config));
    return drizzle(pool, { schema });
  },
};

const analyticsDbProvider: Provider = {
  provide: ANALYTICS_DB,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    if (!asBool(config.get<string>('ANALYTICS_ENABLED'), false)) return null;

    return {
      url: config.get<string>('CLICKHOUSE_URL') ?? 'http://127.0.0.1:8123',
      user: config.get<string>('CLICKHOUSE_USER') ?? 'default',
      password: config.get<string>('CLICKHOUSE_PASSWORD') ?? '',
      database: config.get<string>('CLICKHOUSE_DB') ?? 'analytics',
    };
  },
};

export const databaseProviders: Provider[] = [
  coreDbProvider,
  marketTsDbProvider,
  analyticsDbProvider,
];
