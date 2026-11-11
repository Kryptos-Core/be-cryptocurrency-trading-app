import { getTableName } from 'drizzle-orm';
import { readMarketOhlcv, readMarketTickers, readMarketTrades } from '@/db/schema/read-models';
import { MarketReadModelReconciliationService } from './market-read-model-reconciliation.service';

/**
 * Drizzle mock for the reconciliation service.
 *
 * `db.execute` serves the raw-SQL statements (core side + projection lag),
 * while `db.select().from(<table>)` serves the projection reads. The mock
 * resolves a different row set per table so the ticker and OHLCV projections
 * can be exercised independently.
 */
type ExecuteRows = Record<string, unknown>[];

/**
 * Row sets per table. A table may map to a single row set or to a queue of
 * row sets consumed one per query — needed when the same projection is read
 * twice (e.g. two OHLCV intervals).
 */
type TableRows = ExecuteRows | ExecuteRows[];

function createDbMock(options: {
  execute?: jest.Mock;
  selectRows?: ExecuteRows;
  rowsByTable?: Record<string, TableRows>;
}) {
  const execute = options.execute ?? jest.fn().mockResolvedValue({ rows: [] });
  const selectRows = options.selectRows ?? [];
  const rowsByTable = options.rowsByTable ?? {};
  const queues = new Map<string, ExecuteRows[]>();

  const takeRows = (key: string | undefined): ExecuteRows => {
    if (!key) return selectRows;
    const configured = rowsByTable[key];
    if (!configured) return selectRows;
    if (Array.isArray(configured[0])) {
      const queue = queues.get(key) ?? (configured as ExecuteRows[]).slice();
      queues.set(key, queue);
      return queue.shift() ?? [];
    }
    return configured as ExecuteRows;
  };

  let activeRows = selectRows;

  /**
   * A chainable, awaitable query-builder stand-in.
   *
   * The returned object is a resolved promise decorated with the Drizzle
   * builder methods, so `await db.select().from(t)` yields the rows while
   * `db.select().from(t).where(...).orderBy(...)` still chains.
   */
  const chainable = (rows: ExecuteRows) => {
    const chain = Promise.resolve(rows) as unknown as Record<string, unknown>;
    chain.from = jest.fn((table: unknown) => {
      const key = getTableName(table as Parameters<typeof getTableName>[0]);
      activeRows = takeRows(key);
      return chainable(activeRows);
    });
    chain.where = jest.fn(() => chain);
    chain.orderBy = jest.fn(() => chain);
    chain.limit = jest.fn(() => chain);
    chain.offset = jest.fn(() => chain);
    return chain;
  };

  const builder = chainable(selectRows);

  const db = {
    execute,
    select: jest.fn(() => builder),
    where: jest.fn(() => builder),
    orderBy: jest.fn(() => builder),
  };

  return { db, execute };
}

describe('MarketReadModelReconciliationService', () => {
  it('compares core trades with read model trades', async () => {
    const { db, execute } = createDbMock({
      execute: jest
        .fn()
        .mockResolvedValueOnce({ rows: [{ trade_id: 'trade-1' }, { trade_id: 'trade-2' }] }),
      rowsByTable: {
        [getTableName(readMarketTrades)]: [{ trade_id: 'trade-1' }],
      },
    });

    const service = new MarketReadModelReconciliationService(db as never);

    const report = await service.reconcileTrades(24);

    expect(report).toEqual({
      coreCount: 2,
      readModelCount: 1,
      missingTrades: ['trade-2'],
      drift: 1,
      windowHours: 24,
    });
    expect(execute).toHaveBeenCalled();
  });

  it('compares ticker projection freshness against core trades', async () => {
    const { db } = createDbMock({
      execute: jest.fn().mockResolvedValue({
        rows: [
          { pair_id: 'pair-1', last_trade_at: '2026-04-25T10:10:00.000Z' },
          { pair_id: 'pair-2', last_trade_at: '2026-04-25T10:10:00.000Z' },
        ],
      }),
      rowsByTable: {
        [getTableName(readMarketTickers)]: [
          { pair_id: 'pair-1', ticker_timestamp: new Date('2026-04-25T10:09:30.000Z') },
        ],
      },
    });

    const service = new MarketReadModelReconciliationService(db as never);

    const report = await service.reconcileTickers(24);

    expect(report).toEqual({
      corePairs: 2,
      readModelPairs: 1,
      missingPairs: ['pair-2'],
      stalePairs: [],
      drift: 1,
      windowHours: 24,
    });
  });

  it('reconciles OHLCV projection against derived core candles', async () => {
    const { db } = createDbMock({
      execute: jest.fn().mockResolvedValue({
        rows: [
          {
            pair_id: 'pair-1',
            open_time: '2026-04-25T10:00:00.000Z',
            last_trade_at: '2026-04-25T10:00:20.000Z',
          },
          {
            pair_id: 'pair-2',
            open_time: '2026-04-25T10:01:00.000Z',
            last_trade_at: '2026-04-25T10:01:10.000Z',
          },
        ],
      }),
      rowsByTable: {
        [getTableName(readMarketOhlcv)]: [
          {
            pair_id: 'pair-1',
            open_time: new Date('2026-04-25T10:00:00.000Z'),
            last_trade_id: 'trade-1',
          },
        ],
      },
    });

    const service = new MarketReadModelReconciliationService(db as never);

    const report = await service.reconcileOhlcv(24, 60);

    expect(report).toEqual({
      intervalSec: 60,
      windowHours: 24,
      coreCandles: 2,
      readModelCandles: 1,
      missingCandles: ['pair-2:2026-04-25T10:01:00.000Z'],
      staleCandles: [],
      drift: 1,
    });
  });

  it('reconciles multiple OHLCV intervals', async () => {
    const execute = jest
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            pair_id: 'pair-1',
            open_time: '2026-04-25T10:00:00.000Z',
            last_trade_at: '2026-04-25T10:00:20.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            pair_id: 'pair-1',
            open_time: '2026-04-25T10:04:00.000Z',
            last_trade_at: '2026-04-25T10:04:50.000Z',
          },
        ],
      });

    const { db } = createDbMock({ execute });

    const service = new MarketReadModelReconciliationService(db as never);

    const reports = await service.reconcileOhlcvIntervals(24, [60, 300]);

    expect(reports).toHaveLength(2);
    expect(reports.map((report) => report.intervalSec)).toEqual([60, 300]);
  });

  it('builds projection health summary with lag details', async () => {
    const execute = jest
      .fn()
      .mockResolvedValueOnce({ rows: [{ trade_id: 'trade-1' }] })
      .mockResolvedValueOnce({
        rows: [{ pair_id: 'pair-1', last_trade_at: '2026-04-25T10:10:00.000Z' }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            pair_id: 'pair-1',
            open_time: '2026-04-25T10:10:00.000Z',
            last_trade_at: '2026-04-25T10:10:20.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            pair_id: 'pair-1',
            open_time: '2026-04-25T10:14:00.000Z',
            last_trade_at: '2026-04-25T10:14:20.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ latest_core_at: '2026-04-25T10:10:30.000Z' }] })
      .mockResolvedValueOnce({ rows: [{ latest_projection_at: '2026-04-25T10:10:10.000Z' }] })
      .mockResolvedValueOnce({ rows: [{ latest_core_at: '2026-04-25T10:10:30.000Z' }] })
      .mockResolvedValueOnce({ rows: [{ latest_projection_at: '2026-04-25T10:10:20.000Z' }] })
      .mockResolvedValueOnce({ rows: [{ latest_core_at: '2026-04-25T10:10:30.000Z' }] })
      .mockResolvedValueOnce({ rows: [{ latest_projection_at: '2026-04-25T10:10:00.000Z' }] });

    const { db } = createDbMock({
      execute,
      rowsByTable: {
        [getTableName(readMarketTrades)]: [{ trade_id: 'trade-1' }],
        [getTableName(readMarketTickers)]: [
          { pair_id: 'pair-1', ticker_timestamp: new Date('2026-04-25T10:10:20.000Z') },
        ],
        [getTableName(readMarketOhlcv)]: [
          [
            {
              pair_id: 'pair-1',
              open_time: new Date('2026-04-25T10:10:00.000Z'),
              last_trade_id: 'trade-1',
            },
          ],
          [
            {
              pair_id: 'pair-1',
              open_time: new Date('2026-04-25T10:14:00.000Z'),
              last_trade_id: 'trade-2',
            },
          ],
        ],
      },
    });

    const service = new MarketReadModelReconciliationService(db as never);

    const report = await service.getProjectionHealth(24, [60, 300]);

    expect(report.status).toBe('up');
    expect(report.ohlcv).toHaveLength(2);
    expect(report.ohlcv.map((item) => item.intervalSec)).toEqual([60, 300]);
    expect(report.lag.trades.lagSeconds).toBe(20);
    expect(report.lag.tickers.lagSeconds).toBe(10);
    expect(report.lag.ohlcv.lagSeconds).toBe(30);
  });

  it('publishes alert severity metric from reconciliation health', async () => {
    const metricsService = {
      setMarketReadModelTradeDrift: jest.fn(),
      setMarketReadModelTickerDrift: jest.fn(),
      setMarketReadModelTickerStalePairs: jest.fn(),
      setMarketReadModelOhlcvDrift: jest.fn(),
      setMarketReadModelProjectionLagSeconds: jest.fn(),
      setMarketReadModelAlertSeverity: jest.fn(),
    };

    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'MARKET_READ_MODEL_ALERT_MAX_LAG_SECONDS') return '300';
        if (key === 'MARKET_READ_MODEL_ALERT_CRITICAL_MAX_LAG_SECONDS') return '900';
        return undefined;
      }),
    };

    const { db } = createDbMock({});

    const service = new MarketReadModelReconciliationService(
      db as never,
      metricsService as never,
      configService as never,
    );

    jest.spyOn(service, 'getProjectionHealth').mockResolvedValue({
      status: 'up',
      checkedAt: '2026-04-26T00:00:00.000Z',
      windowHours: 24,
      trades: { coreCount: 0, readModelCount: 0, missingTrades: [], drift: 0, windowHours: 24 },
      tickers: {
        corePairs: 0,
        readModelPairs: 0,
        missingPairs: [],
        stalePairs: [],
        drift: 0,
        windowHours: 24,
      },
      ohlcv: [
        {
          intervalSec: 60,
          windowHours: 24,
          coreCandles: 0,
          readModelCandles: 0,
          missingCandles: [],
          staleCandles: [],
          drift: 0,
        },
      ],
      lag: {
        trades: {
          projection: 'trades',
          lagSeconds: 120,
          latestCoreAt: null,
          latestProjectionAt: null,
        },
        tickers: {
          projection: 'tickers',
          lagSeconds: 80,
          latestCoreAt: null,
          latestProjectionAt: null,
        },
        ohlcv: {
          projection: 'ohlcv',
          lagSeconds: 45,
          latestCoreAt: null,
          latestProjectionAt: null,
        },
      },
    });

    await service.collectMetrics(24, [60]);

    expect(metricsService.setMarketReadModelAlertSeverity).toHaveBeenCalledWith(0);

    (service.getProjectionHealth as jest.Mock).mockResolvedValue({
      status: 'degraded',
      checkedAt: '2026-04-26T00:00:00.000Z',
      windowHours: 24,
      trades: {
        coreCount: 1,
        readModelCount: 0,
        missingTrades: ['trade-1'],
        drift: 1,
        windowHours: 24,
      },
      tickers: {
        corePairs: 1,
        readModelPairs: 0,
        missingPairs: ['pair-1'],
        stalePairs: [],
        drift: 1,
        windowHours: 24,
      },
      ohlcv: [
        {
          intervalSec: 60,
          windowHours: 24,
          coreCandles: 1,
          readModelCandles: 0,
          missingCandles: ['pair-1:2026-04-26T00:00:00.000Z'],
          staleCandles: [],
          drift: 1,
        },
      ],
      lag: {
        trades: {
          projection: 'trades',
          lagSeconds: 980,
          latestCoreAt: null,
          latestProjectionAt: null,
        },
        tickers: {
          projection: 'tickers',
          lagSeconds: 20,
          latestCoreAt: null,
          latestProjectionAt: null,
        },
        ohlcv: {
          projection: 'ohlcv',
          lagSeconds: 15,
          latestCoreAt: null,
          latestProjectionAt: null,
        },
      },
    });

    await service.collectMetrics(24, [60]);

    expect(metricsService.setMarketReadModelAlertSeverity).toHaveBeenLastCalledWith(2);
  });
});
