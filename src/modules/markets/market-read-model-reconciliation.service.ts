import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { desc, sql, type SQL } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { readMarketOhlcv, readMarketTickers, readMarketTrades } from '@/db/schema/read-models';
import { MetricsService } from '@/telemetry';

export type TradeReconciliationReport = {
  coreCount: number;
  readModelCount: number;
  missingTrades: string[];
  drift: number;
  windowHours: number;
};

export type TickerReconciliationReport = {
  corePairs: number;
  readModelPairs: number;
  missingPairs: string[];
  stalePairs: string[];
  drift: number;
  windowHours: number;
};

export type OhlcvReconciliationReport = {
  intervalSec: number;
  windowHours: number;
  coreCandles: number;
  readModelCandles: number;
  missingCandles: string[];
  staleCandles: string[];
  drift: number;
};

export type ProjectionLagSummary = {
  projection: 'trades' | 'tickers' | 'ohlcv';
  lagSeconds: number;
  latestCoreAt: string | null;
  latestProjectionAt: string | null;
};

export type TradePairDetail = {
  pairId: string;
  coreCount: number;
  readModelCount: number;
  drift: number;
};

export type TickerPairDetail = {
  pairId: string;
  coreLastTradeAt: string | null;
  projectionTimestamp: string | null;
  stale: boolean;
  missing: boolean;
};

export type OhlcvPairDetail = {
  pairId: string;
  intervalSec: number;
  coreCandles: number;
  readModelCandles: number;
  drift: number;
};

export type ProjectionPairDetails = {
  trades: TradePairDetail[];
  tickers: TickerPairDetail[];
  ohlcv: OhlcvPairDetail[];
};

export type ProjectionHealthSummary = {
  status: 'up' | 'degraded';
  checkedAt: string;
  windowHours: number;
  trades: TradeReconciliationReport;
  tickers: TickerReconciliationReport;
  ohlcv: OhlcvReconciliationReport[];
  lag: {
    trades: ProjectionLagSummary;
    tickers: ProjectionLagSummary;
    ohlcv: ProjectionLagSummary;
  };
  pairDetails?: ProjectionPairDetails;
};

@Injectable()
export class MarketReadModelReconciliationService {
  private readonly logger = new Logger(MarketReadModelReconciliationService.name);
  private readonly defaultOhlcvIntervals = [60, 300, 900, 3600, 14400, 86400] as const;

  constructor(
    @Inject(CORE_DB) private readonly db: CoreDb,
    @Optional() private readonly metricsService?: MetricsService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  getDefaultOhlcvIntervals(): number[] {
    return [...this.defaultOhlcvIntervals];
  }

  async reconcileTrades(windowHours = 24): Promise<TradeReconciliationReport> {
    const coreResult = await this.db.execute<{ trade_id: string }>(sql`
      SELECT trade_id
        FROM trades
       WHERE created_at >= NOW() - (${String(windowHours)}::text || ' hours')::interval
       ORDER BY created_at DESC
    `);
    const coreRows = coreResult.rows;

    const readRows = await this.db
      .select({ trade_id: readMarketTrades.trade_id })
      .from(readMarketTrades)
      .where(
        sql`${readMarketTrades.executed_at} >= NOW() - (${String(windowHours)}::text || ' hours')::interval`,
      )
      .orderBy(desc(readMarketTrades.executed_at));

    const coreIds = new Set<string>((coreRows ?? []).map((row) => row.trade_id));
    const readIds = new Set<string>(readRows.map((row) => row.trade_id));
    const missingTrades = Array.from(coreIds)
      .filter((id: string) => !readIds.has(id))
      .slice(0, 100);

    return {
      coreCount: coreIds.size,
      readModelCount: readIds.size,
      missingTrades,
      drift: coreIds.size - readIds.size,
      windowHours,
    };
  }

  async reconcileTickers(windowHours = 24): Promise<TickerReconciliationReport> {
    const coreResult = await this.db.execute<{ pair_id: string; last_trade_at: string | Date }>(sql`
      SELECT pair_id, MAX(created_at) AS last_trade_at
        FROM trades
       WHERE created_at >= NOW() - (${String(windowHours)}::text || ' hours')::interval
       GROUP BY pair_id
    `);
    const coreRows = coreResult.rows;

    const readRows = await this.db.select().from(readMarketTickers);
    const readByPair = new Map(readRows.map((row) => [row.pair_id, row]));

    const missingPairs: string[] = [];
    const stalePairs: string[] = [];
    for (const row of coreRows) {
      const projected = readByPair.get(row.pair_id);
      if (!projected) {
        missingPairs.push(row.pair_id);
        continue;
      }
      const coreTime = new Date(row.last_trade_at).getTime();
      const readTime = new Date(projected.ticker_timestamp).getTime();
      if (readTime + 60_000 < coreTime) {
        stalePairs.push(row.pair_id);
      }
    }

    return {
      corePairs: coreRows.length,
      readModelPairs: readRows.length,
      missingPairs: missingPairs.slice(0, 100),
      stalePairs: stalePairs.slice(0, 100),
      drift: coreRows.length - readRows.length,
      windowHours,
    };
  }

  async reconcileOhlcv(windowHours = 24, intervalSec = 60): Promise<OhlcvReconciliationReport> {
    const coreResult = await this.db.execute<{
      pair_id: string;
      open_time: string | Date;
      last_trade_at: string | Date;
    }>(sql`
      WITH core_candles AS (
         SELECT
           pair_id,
           to_timestamp(FLOOR(EXTRACT(EPOCH FROM created_at) / ${intervalSec}) * ${intervalSec}) AS open_time,
           MAX(created_at) AS last_trade_at
         FROM trades
         WHERE created_at >= NOW() - (${String(windowHours)}::text || ' hours')::interval
         GROUP BY pair_id, to_timestamp(FLOOR(EXTRACT(EPOCH FROM created_at) / ${intervalSec}) * ${intervalSec})
       )
       SELECT pair_id, open_time, last_trade_at
       FROM core_candles
       ORDER BY open_time DESC
    `);
    const coreRows = coreResult.rows;

    const readRows = await this.db
      .select()
      .from(readMarketOhlcv)
      .where(
        sql`${readMarketOhlcv.interval_sec} = ${intervalSec}
             AND ${readMarketOhlcv.open_time} >= NOW() - (${String(windowHours)}::text || ' hours')::interval`,
      )
      .orderBy(desc(readMarketOhlcv.open_time));

    const readByKey = new Map(
      readRows.map((row) => [this.buildOhlcvKey(row.pair_id, row.open_time), row]),
    );

    const missingCandles: string[] = [];
    const staleCandles: string[] = [];

    for (const row of coreRows) {
      const key = this.buildOhlcvKey(row.pair_id, row.open_time);
      const projected = readByKey.get(key);
      if (!projected) {
        missingCandles.push(key);
        continue;
      }

      const coreLastTradeMs = new Date(row.last_trade_at).getTime();
      const projectedCloseBoundaryMs = projected.open_time.getTime() + intervalSec * 1000;
      if (projectedCloseBoundaryMs + 1000 < coreLastTradeMs) {
        staleCandles.push(key);
      }
    }

    return {
      intervalSec,
      windowHours,
      coreCandles: coreRows.length,
      readModelCandles: readRows.length,
      missingCandles: missingCandles.slice(0, 100),
      staleCandles: staleCandles.slice(0, 100),
      drift: coreRows.length - readRows.length,
    };
  }

  async reconcileOhlcvIntervals(
    windowHours = 24,
    intervalSecs: number[] = this.getDefaultOhlcvIntervals(),
  ): Promise<OhlcvReconciliationReport[]> {
    const normalizedIntervals = this.normalizeIntervals(intervalSecs);
    return Promise.all(
      normalizedIntervals.map((intervalSec) => this.reconcileOhlcv(windowHours, intervalSec)),
    );
  }

  async getProjectionLagSummary(): Promise<ProjectionHealthSummary['lag']> {
    const [tradeLag, tickerLag, ohlcvLag] = await Promise.all([
      this.safelyGetProjectionLag(
        'trades',
        sql`SELECT MAX(created_at) AS latest_core_at FROM trades`,
        sql`SELECT MAX(executed_at) AS latest_projection_at FROM read_market_trades`,
      ),
      this.safelyGetProjectionLag(
        'tickers',
        sql`SELECT MAX(created_at) AS latest_core_at FROM trades`,
        sql`SELECT MAX(ticker_timestamp) AS latest_projection_at FROM read_market_tickers`,
      ),
      this.safelyGetProjectionLag(
        'ohlcv',
        sql`SELECT MAX(created_at) AS latest_core_at FROM trades`,
        sql`SELECT MAX(open_time) + INTERVAL '1 minute' AS latest_projection_at FROM read_market_ohlcv WHERE interval_sec = 60`,
      ),
    ]);

    return {
      trades: tradeLag,
      tickers: tickerLag,
      ohlcv: ohlcvLag,
    };
  }

  private async safelyGetProjectionLag(
    projection: ProjectionLagSummary['projection'],
    coreQuery: SQL,
    projectionQuery: SQL,
  ): Promise<ProjectionLagSummary> {
    try {
      return await this.getProjectionLag(projection, coreQuery, projectionQuery);
    } catch (error) {
      this.logger.error(
        `Failed to get projection lag for ${projection}: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      return {
        projection,
        lagSeconds: -1,
        latestCoreAt: null,
        latestProjectionAt: null,
      };
    }
  }

  async getProjectionHealth(
    windowHours = 24,
    ohlcvIntervals: number[] = this.getDefaultOhlcvIntervals(),
    options?: { includePairDetails?: boolean; pairLimit?: number },
  ): Promise<ProjectionHealthSummary> {
    const normalizedIntervals = this.normalizeIntervals(ohlcvIntervals);
    const [trades, tickers, ohlcv, lag] = await Promise.all([
      this.reconcileTrades(windowHours),
      this.reconcileTickers(windowHours),
      this.reconcileOhlcvIntervals(windowHours, normalizedIntervals),
      this.getProjectionLagSummary(),
    ]);

    const degradedOhlcv = ohlcv.some(
      (report) =>
        report.drift !== 0 || report.missingCandles.length > 0 || report.staleCandles.length > 0,
    );

    const degraded =
      trades.drift !== 0 ||
      trades.missingTrades.length > 0 ||
      tickers.drift !== 0 ||
      tickers.missingPairs.length > 0 ||
      tickers.stalePairs.length > 0 ||
      degradedOhlcv ||
      lag.trades.lagSeconds > 300 ||
      lag.trades.lagSeconds < 0 || // -1 indicates query failure
      lag.tickers.lagSeconds > 300 ||
      lag.tickers.lagSeconds < 0 ||
      lag.ohlcv.lagSeconds > 300 ||
      lag.ohlcv.lagSeconds < 0;

    const pairDetails = options?.includePairDetails
      ? await this.getProjectionPairDetails(
          windowHours,
          normalizedIntervals,
          options?.pairLimit ?? 20,
        )
      : undefined;

    return {
      status: degraded ? 'degraded' : 'up',
      checkedAt: new Date().toISOString(),
      windowHours,
      trades,
      tickers,
      ohlcv,
      lag,
      ...(pairDetails ? { pairDetails } : {}),
    };
  }

  async collectMetrics(
    windowHours = 24,
    ohlcvIntervals: number[] = this.getDefaultOhlcvIntervals(),
  ): Promise<ProjectionHealthSummary> {
    const health = await this.getProjectionHealth(windowHours, ohlcvIntervals);
    const severity = this.resolveAlertSeverity(health);
    this.publishMetrics(health, severity);
    return health;
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async logScheduledTradeReconciliation(): Promise<void> {
    try {
      const health = await this.getProjectionHealth(24);
      const tradeReport = health.trades;
      const tickerReport = health.tickers;
      const ohlcvIssues = health.ohlcv.filter(
        (report) =>
          report.drift !== 0 || report.missingCandles.length > 0 || report.staleCandles.length > 0,
      );

      if (tradeReport.drift !== 0 || tradeReport.missingTrades.length > 0) {
        this.logger.warn(
          `Market trade reconciliation drift=${tradeReport.drift} core=${tradeReport.coreCount} read=${tradeReport.readModelCount} missing=${tradeReport.missingTrades.length}`,
        );
      } else {
        this.logger.debug(
          `Market trade reconciliation ok core=${tradeReport.coreCount} read=${tradeReport.readModelCount}`,
        );
      }

      if (
        tickerReport.drift !== 0 ||
        tickerReport.missingPairs.length > 0 ||
        tickerReport.stalePairs.length > 0
      ) {
        this.logger.warn(
          `Market ticker reconciliation drift=${tickerReport.drift} corePairs=${tickerReport.corePairs} readPairs=${tickerReport.readModelPairs} missing=${tickerReport.missingPairs.length} stale=${tickerReport.stalePairs.length}`,
        );
      } else {
        this.logger.debug(
          `Market ticker reconciliation ok corePairs=${tickerReport.corePairs} readPairs=${tickerReport.readModelPairs}`,
        );
      }

      if (ohlcvIssues.length > 0) {
        const summary = ohlcvIssues
          .map(
            (report) =>
              `interval=${report.intervalSec}s drift=${report.drift} missing=${report.missingCandles.length} stale=${report.staleCandles.length}`,
          )
          .join('; ');
        this.logger.warn(`Market OHLCV reconciliation issues ${summary}`);
      } else {
        this.logger.debug(
          `Market OHLCV reconciliation ok intervals=${health.ohlcv.map((report) => report.intervalSec).join(',')}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Market read-model reconciliation failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private async getProjectionPairDetails(
    windowHours: number,
    ohlcvIntervals: number[],
    pairLimit: number,
  ): Promise<ProjectionPairDetails> {
    const [trades, tickers, ohlcv] = await Promise.all([
      this.getTradePairDetails(windowHours, pairLimit),
      this.getTickerPairDetails(windowHours, pairLimit),
      this.getOhlcvPairDetails(windowHours, ohlcvIntervals, pairLimit),
    ]);

    return { trades, tickers, ohlcv };
  }

  private async getTradePairDetails(
    windowHours: number,
    pairLimit: number,
  ): Promise<TradePairDetail[]> {
    const [coreResult, readResult] = await Promise.all([
      this.db.execute<{ pair_id: string; core_count: number }>(sql`
        SELECT pair_id, COUNT(*)::int AS core_count
          FROM trades
         WHERE created_at >= NOW() - (${String(windowHours)}::text || ' hours')::interval
         GROUP BY pair_id
      `),
      this.db.execute<{ pair_id: string; read_count: number }>(sql`
        SELECT pair_id, COUNT(*)::int AS read_count
          FROM read_market_trades
         WHERE executed_at >= NOW() - (${String(windowHours)}::text || ' hours')::interval
         GROUP BY pair_id
      `),
    ]);
    const coreRows = coreResult.rows;
    const readRows = readResult.rows;

    const readByPair = new Map(readRows.map((row) => [row.pair_id, Number(row.read_count)]));
    return coreRows
      .map((row) => ({
        pairId: row.pair_id,
        coreCount: Number(row.core_count),
        readModelCount: readByPair.get(row.pair_id) ?? 0,
        drift: Number(row.core_count) - (readByPair.get(row.pair_id) ?? 0),
      }))
      .sort((a, b) => Math.abs(b.drift) - Math.abs(a.drift) || b.coreCount - a.coreCount)
      .slice(0, pairLimit);
  }

  private async getTickerPairDetails(
    windowHours: number,
    pairLimit: number,
  ): Promise<TickerPairDetail[]> {
    const coreResult = await this.db.execute<{
      pair_id: string;
      last_trade_at: string | Date;
    }>(sql`
      SELECT pair_id, MAX(created_at) AS last_trade_at
        FROM trades
       WHERE created_at >= NOW() - (${String(windowHours)}::text || ' hours')::interval
       GROUP BY pair_id
    `);
    const coreRows = coreResult.rows;

    const readRows = await this.db.select().from(readMarketTickers);
    const readByPair = new Map(readRows.map((row) => [row.pair_id, row]));

    return coreRows
      .map((row) => {
        const projected = readByPair.get(row.pair_id);
        const coreLastTradeAt = this.toIsoString(row.last_trade_at);
        const projectionTimestamp = this.toIsoString(projected?.ticker_timestamp ?? null);
        const stale =
          !!coreLastTradeAt &&
          !!projectionTimestamp &&
          new Date(projectionTimestamp).getTime() + 60_000 < new Date(coreLastTradeAt).getTime();
        return {
          pairId: row.pair_id,
          coreLastTradeAt,
          projectionTimestamp,
          stale,
          missing: !projected,
        };
      })
      .sort((a, b) => Number(b.missing || b.stale) - Number(a.missing || a.stale))
      .slice(0, pairLimit);
  }

  private async getOhlcvPairDetails(
    windowHours: number,
    ohlcvIntervals: number[],
    pairLimit: number,
  ): Promise<OhlcvPairDetail[]> {
    const details: OhlcvPairDetail[] = [];

    for (const intervalSec of ohlcvIntervals) {
      const [coreResult, readResult] = await Promise.all([
        this.db.execute<{ pair_id: string; core_candles: number }>(sql`
          WITH core_candles AS (
             SELECT
               pair_id,
               to_timestamp(FLOOR(EXTRACT(EPOCH FROM created_at) / ${intervalSec}) * ${intervalSec}) AS open_time
             FROM trades
             WHERE created_at >= NOW() - (${String(windowHours)}::text || ' hours')::interval
           )
           SELECT pair_id, COUNT(*)::int AS core_candles
             FROM core_candles
            GROUP BY pair_id
        `),
        this.db.execute<{ pair_id: string; read_candles: number }>(sql`
          SELECT pair_id, COUNT(*)::int AS read_candles
            FROM read_market_ohlcv
           WHERE interval_sec = ${intervalSec}
             AND open_time >= NOW() - (${String(windowHours)}::text || ' hours')::interval
           GROUP BY pair_id
        `),
      ]);
      const coreRows = coreResult.rows;
      const readRows = readResult.rows;

      const readByPair = new Map(readRows.map((row) => [row.pair_id, Number(row.read_candles)]));
      for (const row of coreRows) {
        const coreCandles = Number(row.core_candles);
        const readModelCandles = readByPair.get(row.pair_id) ?? 0;
        details.push({
          pairId: row.pair_id,
          intervalSec,
          coreCandles,
          readModelCandles,
          drift: coreCandles - readModelCandles,
        });
      }
    }

    return details
      .sort((a, b) => Math.abs(b.drift) - Math.abs(a.drift) || a.intervalSec - b.intervalSec)
      .slice(0, pairLimit);
  }

  private async getProjectionLag(
    projection: ProjectionLagSummary['projection'],
    coreQuery: SQL,
    projectionQuery: SQL,
  ): Promise<ProjectionLagSummary> {
    const [coreResult, projectionResult] = await Promise.all([
      this.db.execute<{ latest_core_at: string | Date | null }>(coreQuery),
      this.db.execute<{ latest_projection_at: string | Date | null }>(projectionQuery),
    ]);

    const latestCoreAt = this.toIsoString(coreResult.rows?.[0]?.latest_core_at ?? null);
    const latestProjectionAt = this.toIsoString(
      projectionResult.rows?.[0]?.latest_projection_at ?? null,
    );
    const lagSeconds = this.calculateLagSeconds(latestCoreAt, latestProjectionAt);

    return {
      projection,
      lagSeconds,
      latestCoreAt,
      latestProjectionAt,
    };
  }

  private publishMetrics(health: ProjectionHealthSummary, severity: number): void {
    if (!this.metricsService) return;

    this.metricsService.setMarketReadModelTradeDrift(
      health.trades.windowHours,
      health.trades.drift,
    );
    this.metricsService.setMarketReadModelTickerDrift(
      health.tickers.windowHours,
      health.tickers.drift,
    );
    this.metricsService.setMarketReadModelTickerStalePairs(
      health.tickers.windowHours,
      health.tickers.stalePairs.length,
    );

    for (const report of health.ohlcv) {
      this.metricsService.setMarketReadModelOhlcvDrift(
        report.windowHours,
        report.intervalSec,
        report.drift,
      );
    }

    this.metricsService.setMarketReadModelProjectionLagSeconds(
      'trades',
      health.lag.trades.lagSeconds,
    );
    this.metricsService.setMarketReadModelProjectionLagSeconds(
      'tickers',
      health.lag.tickers.lagSeconds,
    );
    this.metricsService.setMarketReadModelProjectionLagSeconds(
      'ohlcv',
      health.lag.ohlcv.lagSeconds,
    );
    this.metricsService.setMarketReadModelAlertSeverity(severity);
  }
  private resolveAlertSeverity(health: ProjectionHealthSummary): number {
    const warningThreshold = this.getNumberConfig('MARKET_READ_MODEL_ALERT_MAX_LAG_SECONDS', 300);
    const criticalThreshold = Math.max(
      warningThreshold,
      this.getNumberConfig('MARKET_READ_MODEL_ALERT_CRITICAL_MAX_LAG_SECONDS', 900),
    );

    const maxLag = Math.max(
      health.lag.trades.lagSeconds,
      health.lag.tickers.lagSeconds,
      health.lag.ohlcv.lagSeconds,
    );

    if (maxLag >= criticalThreshold) {
      return 2;
    }

    if (health.status !== 'up' || maxLag >= warningThreshold) {
      return 1;
    }

    return 0;
  }

  private getNumberConfig(key: string, fallback: number): number {
    const raw = this.configService?.get<string>(key);
    const value = Number(raw ?? String(fallback));
    return Number.isFinite(value) ? value : fallback;
  }
  private normalizeIntervals(intervalSecs: number[]): number[] {
    const normalized = Array.from(
      new Set(
        intervalSecs
          .map((value) => Number(value))
          .filter((value) => Number.isInteger(value) && value > 0),
      ),
    ).sort((a, b) => a - b);

    return normalized.length > 0 ? normalized : this.getDefaultOhlcvIntervals();
  }

  private buildOhlcvKey(pairId: string, openTime: string | Date): string {
    return `${pairId}:${new Date(openTime).toISOString()}`;
  }

  private toIsoString(value: string | Date | null | undefined): string | null {
    if (!value) return null;
    return new Date(value).toISOString();
  }

  private calculateLagSeconds(
    latestCoreAt: string | null,
    latestProjectionAt: string | null,
  ): number {
    if (!latestCoreAt || !latestProjectionAt) return 0;
    const lagMs = new Date(latestCoreAt).getTime() - new Date(latestProjectionAt).getTime();
    return lagMs > 0 ? Math.floor(lagMs / 1000) : 0;
  }
}
