import { Controller, Get, Inject, Optional } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { HealthIndicatorResult } from '@nestjs/terminus';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { sql } from 'drizzle-orm';
import { Public } from '@/common/decorators';
import { OutboxAdminService } from '@/common/outbox/outbox-admin.service';
import { RedisService } from '@/common/services/redis.service';
import { ANALYTICS_DB, CORE_DB, type CoreDb, MARKET_TS_DB } from '@/db/db.provider';
import { MarketReadModelReconciliationService } from '@/modules/markets/market-read-model-reconciliation.service';

@ApiTags('health')
@SkipThrottle() // health checks must always respond even under load
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    @Inject(CORE_DB) private readonly db: CoreDb,
    private readonly redisService: RedisService,
    @Optional() @Inject(MARKET_TS_DB) private readonly marketTsDb: CoreDb | null = null,
    @Optional()
    @Inject(ANALYTICS_DB)
    private readonly analyticsDb: Record<string, unknown> | null = null,
    private readonly outboxAdminService: OutboxAdminService,
    @Optional()
    private readonly marketReadModelReconciliationService?: MarketReadModelReconciliationService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Liveness check',
    description: 'Returns 200 if the API process is running.',
  })
  @ApiResponse({ status: 200, description: 'API is running' })
  liveness() {
    return { ok: true, timestamp: new Date().toISOString() };
  }

  @Public()
  @Get('ready')
  @HealthCheck()
  @ApiOperation({
    summary: 'Readiness check',
    description: 'Returns 200 if DB and critical dependencies are healthy.',
  })
  @ApiResponse({ status: 200, description: 'All dependencies healthy' })
  @ApiResponse({ status: 503, description: 'One or more dependencies unhealthy' })
  readiness() {
    const checks: Array<() => Promise<HealthIndicatorResult>> = [
      async () => {
        await this.db.execute(sql`select 1`);
        return { database: { status: 'up' as const } };
      },
      async () => {
        const pong = await this.redisService.getClient().ping();
        if (pong !== 'PONG') {
          throw new Error(`Redis ping unexpected: ${String(pong)}`);
        }
        return { redis: { status: 'up' as const } };
      },
      async () => {
        const outbox = await this.outboxAdminService.getRelayHealth();
        return {
          outbox_relay: {
            status: 'up' as const,
            degraded: outbox.alerts.degraded,
            ...outbox,
          },
        };
      },
    ];

    const marketTsDb = this.marketTsDb;
    if (marketTsDb) {
      checks.push(async () => {
        await marketTsDb.execute(sql`select 1`);
        return { market_ts_db: { status: 'up' as const } };
      });
    }

    const marketReadModelReconciliationService = this.marketReadModelReconciliationService;
    if (marketReadModelReconciliationService) {
      checks.push(async () => {
        const report = await marketReadModelReconciliationService.getProjectionHealth(24);
        const { status: projectionStatus, ...details } = report;
        return {
          market_read_model: {
            status: 'up' as const,
            projection_status: projectionStatus,
            degraded: projectionStatus !== 'up',
            ...details,
          },
        };
      });
    }

    if (this.analyticsDb) {
      checks.push(async () => ({ analytics_db: { status: 'up' as const } }));
    }

    return this.health.check(checks);
  }
}
