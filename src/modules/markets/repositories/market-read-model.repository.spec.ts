import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { CORE_DB, MARKET_TS_DB } from '@/db/db.provider';
import { MarketReadModelRepository } from './market-read-model.repository';

/**
 * Minimal Drizzle query-builder mock.
 *
 * `select()` returns a chainable builder whose terminal method (`limit`,
 * `orderBy`, `offset`) resolves the rows. The mock records the applied
 * predicates so the tests can assert on filtering and ordering.
 */
type Rows = Record<string, unknown>[];

function createQueryBuilderMock(rows: Rows) {
  const state: {
    where?: unknown;
    orderBy?: unknown;
    limit?: number;
    offset?: number;
  } = {};

  const builder: Record<string, unknown> = {
    from: jest.fn(() => builder),
    innerJoin: jest.fn(() => builder),
    where: jest.fn((condition: unknown) => {
      state.where = condition;
      return builder;
    }),
    orderBy: jest.fn((...args: unknown[]) => {
      state.orderBy = args;
      return builder;
    }),
    offset: jest.fn((value: number) => {
      state.offset = value;
      return builder;
    }),
    limit: jest.fn((value: number) => {
      state.limit = value;
      return Promise.resolve(rows);
    }),
  };

  return { builder, state };
}

function createDbMock(overrides?: { select?: Rows; count?: number }) {
  const selectRows = overrides?.select ?? [];
  const countValue = overrides?.count ?? selectRows.length;
  const { builder, state } = createQueryBuilderMock(selectRows);

  const db = {
    select: jest.fn(() => builder),
    from: jest.fn(() => builder),
    where: jest.fn((condition: unknown) => {
      state.where = condition;
      return builder;
    }),
    orderBy: jest.fn((...args: unknown[]) => {
      state.orderBy = args;
      return builder;
    }),
    offset: jest.fn((value: number) => {
      state.offset = value;
      return builder;
    }),
    limit: jest.fn((value: number) => {
      state.limit = value;
      return Promise.resolve(selectRows);
    }),
  };

  // The count query uses a distinct projection shape.
  db.select = jest.fn((projection?: { value?: unknown }) => {
    if (projection && 'value' in projection) {
      const countBuilder: Record<string, unknown> = {};
      countBuilder.from = jest.fn(() => countBuilder);
      countBuilder.where = jest.fn(() => Promise.resolve([{ value: countValue }]));
      countBuilder.offset = jest.fn(() => countBuilder);
      countBuilder.limit = jest.fn(() => Promise.resolve([{ value: countValue }]));
      return countBuilder;
    }
    return builder;
  }) as unknown as typeof db.select;

  return { db, state };
}

describe('MarketReadModelRepository', () => {
  const configStub = {
    provide: ConfigService,
    useValue: {
      get: jest.fn(
        (key: string) => ({ MARKET_READ_SOURCE: 'timescale', MARKET_TS_ENABLED: 'true' })[key],
      ),
    },
  };

  it('reads recent trades from MARKET_TS_DB', async () => {
    const { db, state } = createDbMock({
      select: [
        {
          trade_id: 'trade-1',
          pair_id: 'pair-1',
          price: '100',
          amount: '0.1',
          executed_at: new Date('2026-04-25T10:00:00.000Z'),
        },
      ],
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        MarketReadModelRepository,
        { provide: CORE_DB, useValue: createDbMock().db },
        { provide: MARKET_TS_DB, useValue: db },
        configStub,
      ],
    }).compile();

    const repo = moduleRef.get(MarketReadModelRepository);
    const result = await repo.getRecentTrades('pair-1', 10);

    expect(result).toEqual([
      {
        trade_id: 'trade-1',
        pair_id: 'pair-1',
        price: '100',
        amount: '0.1',
        side: 'BUY',
        created_at: new Date('2026-04-25T10:00:00.000Z'),
      },
    ]);
    expect(state.limit).toBe(10);
    expect(repo.shouldUseReadModel()).toBe(true);
  });

  it('reads ticker projection from MARKET_TS_DB', async () => {
    const { db } = createDbMock({
      select: [
        {
          pair_id: 'pair-1',
          symbol: 'BTC/USDT',
          last_price: '65000',
          high_24h: '66000',
          low_24h: '64000',
          volume_24h: '100',
          volume_24h_usd: '6500000',
          change_percent_24h: '1.56',
          change_24h: '1000',
          best_bid: '64999',
          best_ask: '65001',
          open_24h: '64000',
          ticker_timestamp: new Date('2026-04-25T10:00:00.000Z'),
        },
      ],
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        MarketReadModelRepository,
        { provide: CORE_DB, useValue: createDbMock().db },
        { provide: MARKET_TS_DB, useValue: db },
        configStub,
      ],
    }).compile();

    const repo = moduleRef.get(MarketReadModelRepository);
    const result = await repo.getTicker('pair-1');

    expect(result).toEqual({
      symbol: 'BTC/USDT',
      pairId: 'pair-1',
      lastPrice: '65000',
      high24h: '66000',
      low24h: '64000',
      volume24h: '100',
      quoteVolume24h: '6500000',
      change24h: '1.56',
      changeAmount24h: '1000',
      bestBid: '64999',
      bestAsk: '65001',
      open24h: '64000',
      timestamp: '2026-04-25T10:00:00.000Z',
    });
  });

  it('resolves pair id by symbol from ticker projection', async () => {
    const { db } = createDbMock({
      select: [{ pair_id: 'pair-1', symbol: 'BTC/USDT' }],
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        MarketReadModelRepository,
        { provide: CORE_DB, useValue: createDbMock().db },
        { provide: MARKET_TS_DB, useValue: db },
        configStub,
      ],
    }).compile();

    const repo = moduleRef.get(MarketReadModelRepository);
    const result = await repo.resolvePairIdBySymbol('BTC/USDT');
    expect(result).toBe('pair-1');
  });

  it('reads OHLCV projection from MARKET_TS_DB', async () => {
    const { db, state } = createDbMock({
      select: [
        {
          pair_id: 'pair-1',
          interval_sec: 60,
          open_time: new Date('2026-04-25T10:00:00.000Z'),
          open: '100',
          high: '110',
          low: '90',
          close: '105',
          volume: '1.5',
          quote_volume: '157.5',
          trades_count: 3,
        },
      ],
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        MarketReadModelRepository,
        { provide: CORE_DB, useValue: createDbMock().db },
        { provide: MARKET_TS_DB, useValue: db },
        configStub,
      ],
    }).compile();

    const repo = moduleRef.get(MarketReadModelRepository);
    const result = await repo.getOhlcv('pair-1', 60, 100);

    expect(result).toEqual([
      {
        pair_id: 'pair-1',
        interval_sec: 60,
        open_time: new Date('2026-04-25T10:00:00.000Z'),
        open: '100',
        high: '110',
        low: '90',
        close: '105',
        volume: '1.5',
        quote_volume: '157.5',
        trades_count: 3,
      },
    ]);
    expect(state.limit).toBe(100);
  });

  describe('findPairsPaginated', () => {
    const pairRow = {
      pair_id: 'pair-1',
      symbol: 'BTC/USDT',
      base_currency_id: 'btc-id',
      quote_currency_id: 'usdt-id',
      is_active: true,
      price_scale: 4,
      amount_scale: 8,
      min_order_amount: '0.00000001',
      maker_fee_rate: '0.00050000',
      taker_fee_rate: '0.00075000',
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-04-25T10:00:00.000Z'),
    };

    async function buildRepo(rows: Rows, total: number) {
      const { db, state } = createDbMock({ select: rows, count: total });

      const moduleRef = await Test.createTestingModule({
        providers: [
          MarketReadModelRepository,
          { provide: CORE_DB, useValue: db },
          { provide: MARKET_TS_DB, useValue: createDbMock().db },
          configStub,
        ],
      }).compile();

      return { repo: moduleRef.get(MarketReadModelRepository), state };
    }

    it('maps pricing columns from the projection instead of hardcoded defaults', async () => {
      const { repo } = await buildRepo([pairRow], 1);

      const result = await repo.findPairsPaginated({ page: 1, limit: 10 });

      expect(result.total).toBe(1);
      expect(result.pairs).toEqual([
        {
          pair_id: 'pair-1',
          symbol: 'BTC/USDT',
          base_currency_id: 'btc-id',
          quote_currency_id: 'usdt-id',
          status: 'ACTIVE',
          amount_scale: 8,
          price_scale: 4,
          min_order_amount: '0.00000001',
          maker_fee_rate: '0.00050000',
          taker_fee_rate: '0.00075000',
          is_active: true,
          created_at: new Date('2026-01-01T00:00:00.000Z'),
          updated_at: new Date('2026-04-25T10:00:00.000Z'),
        },
      ]);
    });

    it('applies pagination and the active filter', async () => {
      const { repo, state } = await buildRepo([pairRow], 1);

      await repo.findPairsPaginated({ page: 3, limit: 20, sortOrder: 'desc' });

      expect(state.where).toBeDefined();
      expect(state.offset).toBe(40);
      expect(state.limit).toBe(20);
    });

    it('skips the active filter when inactive pairs are requested', async () => {
      const { repo, state } = await buildRepo([], 0);

      const result = await repo.findPairsPaginated({ page: 1, limit: 10, includeInactive: true });

      expect(state.where).toBeUndefined();
      expect(result.pairs).toEqual([]);
    });

    it('falls back to defaults when the projection row has no pricing columns', async () => {
      const { repo } = await buildRepo(
        [
          {
            pair_id: 'pair-2',
            symbol: 'ETH/USDT',
            base_currency_id: 'eth-id',
            quote_currency_id: 'usdt-id',
            is_active: false,
            updated_at: new Date('2026-04-25T10:00:00.000Z'),
          },
        ],
        1,
      );

      const result = await repo.findPairsPaginated({ page: 1, limit: 10 });

      expect(result.pairs[0]).toEqual(
        expect.objectContaining({
          status: 'INACTIVE',
          is_active: false,
          amount_scale: 6,
          price_scale: 2,
          min_order_amount: '0.0001',
          maker_fee_rate: '0.001',
          taker_fee_rate: '0.001',
          created_at: new Date('2026-04-25T10:00:00.000Z'),
        }),
      );
    });
  });
});
