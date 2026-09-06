import { Controller, Get, Inject, Optional } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { HealthIndicatorResult } from '@nestjs/terminus';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { InjectDataSource } from '@nestjs/typeorm';
import { SkipThrottle } from '@nestjs/throttler';
import type { DataSource } from 'typeorm';
import { Public } from '@/common/decorators';
import { OutboxAdminService } from '@/common/outbox/outbox-admin.service';
import { RedisService } from '@/common/services/redis.service';
import { ANALYTICS_DB, MARKET_TS_DB } from '@/config';
import { MarketReadModelReconciliationService } from '@/modules/markets/market-read-model-reconciliation.service';

@ApiTags('health')
@SkipThrottle() // health checks must always respond even under load
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly redisService: RedisService,
    @Optional() @Inject(MARKET_TS_DB) private readonly marketTsDb: DataSource | null = null,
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
      async () => this.db.pingCheck('database', { connection: this.dataSource }),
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

    if (this.marketTsDb) {
      checks.push(async () => this.db.pingCheck('market_ts_db', { connection: this.marketTsDb }));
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
