import type { OrderBookOrder } from '../../interfaces';
import { MatchingLockContentionError } from '../../errors/matching-lock-contention.error';
import type {
  CircuitBreakerPort,
  MatchingRepositoryPort,
  PriceValidatorPort,
  TradeObserverPort,
} from '../../domain/ports';
import { MatchingService } from './matching.service';
import { OrderBookService } from '../../domain/services/orderbook';
import { MarketOrderStrategy } from '../../domain/services/strategies/market-order.strategy';
import { PriceTimePriorityStrategy } from '../../domain/services/strategies/price-time-priority.strategy';
import type { RedisService } from '@/common/services';

function order(overrides: Partial<OrderBookOrder> & { order_id: string }): OrderBookOrder {
  return {
    pair_id: 'pair-1',
    user_id: 'user-1',
    side: 'BUY',
    type: 'LIMIT',
    price: '100',
    amount: '1',
    filled_amount: '0',
    status: 'OPEN',
    created_at: new Date('2025-01-01T00:00:00.000Z'),
    remaining: '1',
    ...overrides,
    order_id: overrides.order_id,
  };
}

describe('MatchingService', () => {
  let service: MatchingService;
  let matchingRepository: jest.Mocked<MatchingRepositoryPort>;
  let circuitBreaker: jest.Mocked<CircuitBreakerPort>;
  let priceValidator: jest.Mocked<PriceValidatorPort>;
  let redisClient: { set: jest.Mock; eval: jest.Mock };

  beforeEach(() => {
    redisClient = {
      set: jest.fn().mockResolvedValue('OK'),
      eval: jest.fn().mockResolvedValue(1),
    };

    matchingRepository = {
      getOpenOrdersForPair: jest.fn().mockResolvedValue([]),
      executeTrade: jest.fn(),
      cancelIocRemainder: jest.fn(),
    } as unknown as jest.Mocked<MatchingRepositoryPort>;

    circuitBreaker = {
      isHalted: jest.fn().mockResolvedValue(false),
      recordPriceAndCheck: jest.fn().mockResolvedValue(false),
      resumeTrading: jest.fn(),
    };

    priceValidator = {
      validate: jest.fn().mockResolvedValue({
        valid: true,
        marketPrice: '50000',
        tradePrice: '50000',
        deviationPct: '0',
        maxAllowedPct: '1',
        stale: false,
      }),
    };

    const mockRedisService = { getClient: () => redisClient } as unknown as RedisService;
    const mockObservers: TradeObserverPort[] = [];

    service = new MatchingService(
      new OrderBookService(),
      matchingRepository,
      new PriceTimePriorityStrategy(),
      new MarketOrderStrategy(),
      mockRedisService,
      mockObservers,
      circuitBreaker,
      priceValidator,
    );
  });

  it('skips matching when circuit breaker is halted', async () => {
    circuitBreaker.isHalted.mockResolvedValueOnce(true);

    const results = await service.runMatch({
      takerOrder: order({ order_id: 'taker-1' }),
      pairId: 'pair-1',
      feeCurrencyId: 'quote-1',
      makerFeeRate: '0.001',
      takerFeeRate: '0.002',
    });

    expect(results).toEqual([]);
    expect(redisClient.set).not.toHaveBeenCalled();
  });

  it('throws lock contention when redis lock cannot be acquired', async () => {
    redisClient.set.mockResolvedValue(null);

    await expect(
      service.runMatch({
        takerOrder: order({ order_id: 'taker-lock' }),
        pairId: 'pair-1',
        feeCurrencyId: 'quote-1',
        makerFeeRate: '0.001',
        takerFeeRate: '0.002',
      }),
    ).rejects.toBeInstanceOf(MatchingLockContentionError);
  });
});
