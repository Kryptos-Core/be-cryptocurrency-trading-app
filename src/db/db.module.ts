import { Global, Module } from '@nestjs/common';
import { ANALYTICS_DB, CORE_DB, databaseProviders, MARKET_TS_DB } from './db.provider';

/**
 * Global module exposing the Drizzle database handles.
 *
 * `CORE_DB` is always available. `MARKET_TS_DB` is `null` unless
 * `MARKET_TS_ENABLED` is truthy (the TimescaleDB read store is optional).
 */
@Global()
@Module({
  providers: [...databaseProviders],
  exports: [CORE_DB, MARKET_TS_DB, ANALYTICS_DB],
})
export class DatabaseModule {}
