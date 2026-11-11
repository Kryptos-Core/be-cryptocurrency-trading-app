import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { MARKET_TS_DB } from '@/config';
import { MarketReadModelRepository } from './market-read-model.repository';

describe('MarketReadModelRepository', () => {
  it('reads recent trades from MARKET_TS_DB', async () => {
    const find = jest.fn().mockResolvedValue([
      {
        trade_id: 'trade-1',
        pair_id: 'pair-1',
        price: '100',
        amount: '0.1',
        executed_at: new Date('2026-04-25T10:00:00.000Z'),
      },
    ]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        MarketReadModelRepository,
        {
          provide: DataSource,
          useValue: { getRepository: jest.fn(() => ({ find: jest.fn(), findOne: jest.fn() })) },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(
              (key: string) =>
                ({ MARKET_READ_SOURCE: 'timescale', MARKET_TS_ENABLED: 'true' })[key],
            ),
          },
        },
        {
          provide: MARKET_TS_DB,
          useValue: { getRepository: jest.fn(() => ({ find })) },
        },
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
    expect(repo.shouldUseReadModel()).toBe(true);
  });

  it('reads ticker projection from MARKET_TS_DB', async () => {
    const findOne = jest.fn().mockResolvedValue({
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
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        MarketReadModelRepository,
        {
          provide: DataSource,
          useValue: { getRepository: jest.fn(() => ({ find: jest.fn(), findOne: jest.fn() })) },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(
              (key: string) =>
                ({ MARKET_READ_SOURCE: 'timescale', MARKET_TS_ENABLED: 'true' })[key],
            ),
          },
        },
        {
          provide: MARKET_TS_DB,
          useValue: { getRepository: jest.fn(() => ({ findOne, find: jest.fn() })) },
        },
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
    const findOne = jest.fn().mockResolvedValue({ pair_id: 'pair-1', symbol: 'BTC/USDT' });

    const moduleRef = await Test.createTestingModule({
      providers: [
        MarketReadModelRepository,
        {
          provide: DataSource,
          useValue: { getRepository: jest.fn(() => ({ find: jest.fn(), findOne: jest.fn() })) },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(
              (key: string) =>
                ({ MARKET_READ_SOURCE: 'timescale', MARKET_TS_ENABLED: 'true' })[key],
            ),
          },
        },
        {
          provide: MARKET_TS_DB,
          useValue: { getRepository: jest.fn(() => ({ findOne, find: jest.fn() })) },
        },
      ],
    }).compile();

    const repo = moduleRef.get(MarketReadModelRepository);
    const result = await repo.resolvePairIdBySymbol('BTC/USDT');
    expect(result).toBe('pair-1');
  });

  it('reads OHLCV projection from MARKET_TS_DB', async () => {
    const find = jest.fn().mockResolvedValue([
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

    const moduleRef = await Test.createTestingModule({
      providers: [
        MarketReadModelRepository,
        {
          provide: DataSource,
          useValue: { getRepository: jest.fn(() => ({ find: jest.fn(), findOne: jest.fn() })) },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(
              (key: string) =>
                ({ MARKET_READ_SOURCE: 'timescale', MARKET_TS_ENABLED: 'true' })[key],
            ),
          },
        },
        {
          provide: MARKET_TS_DB,
          useValue: { getRepository: jest.fn(() => ({ find, findOne: jest.fn() })) },
        },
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

    function buildQueryBuilderMock(rows: unknown[], total: number) {
      const qb = {
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(total),
        getMany: jest.fn().mockResolvedValue(rows),
      };
      return { qb, createQueryBuilder: jest.fn(() => qb) };
    }

    async function buildRepo(createQueryBuilder: jest.Mock) {
      const moduleRef = await Test.createTestingModule({
        providers: [
          MarketReadModelRepository,
          {
            provide: DataSource,
            useValue: {
              getRepository: jest.fn(() => ({
                find: jest.fn(),
                findOne: jest.fn(),
                createQueryBuilder,
              })),
            },
          },
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn(
                (key: string) =>
                  ({ MARKET_READ_SOURCE: 'timescale', MARKET_TS_ENABLED: 'true' })[key],
              ),
            },
          },
          {
            provide: MARKET_TS_DB,
            useValue: { getRepository: jest.fn(() => ({ find: jest.fn(), findOne: jest.fn() })) },
          },
        ],
      }).compile();

      return moduleRef.get(MarketReadModelRepository);
    }

    it('maps pricing columns from the projection instead of hardcoded defaults', async () => {
      const { createQueryBuilder } = buildQueryBuilderMock([pairRow], 1);
      const repo = await buildRepo(createQueryBuilder);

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

    it('applies pagination, ordering and the active filter', async () => {
      const { qb, createQueryBuilder } = buildQueryBuilderMock([pairRow], 1);
      const repo = await buildRepo(createQueryBuilder);

      await repo.findPairsPaginated({ page: 3, limit: 20, sortOrder: 'desc' });

      expect(qb.andWhere).toHaveBeenCalledWith('m.is_active = :active', { active: true });
      expect(qb.orderBy).toHaveBeenCalledWith('m.symbol', 'DESC');
      expect(qb.skip).toHaveBeenCalledWith(40);
      expect(qb.take).toHaveBeenCalledWith(20);
    });

    it('skips the active filter when inactive pairs are requested', async () => {
      const { qb, createQueryBuilder } = buildQueryBuilderMock([], 0);
      const repo = await buildRepo(createQueryBuilder);

      const result = await repo.findPairsPaginated({ page: 1, limit: 10, includeInactive: true });

      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.orderBy).toHaveBeenCalledWith('m.symbol', 'ASC');
      expect(result.pairs).toEqual([]);
    });

    it('falls back to defaults when the projection row has no pricing columns', async () => {
      const { createQueryBuilder } = buildQueryBuilderMock(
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
      const repo = await buildRepo(createQueryBuilder);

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
