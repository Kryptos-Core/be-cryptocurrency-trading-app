import { Injectable, Logger } from '@nestjs/common';
import Decimal from 'decimal.js';
import { RedisService } from '@/common/services';
import type { CircuitBreakerConfig } from '../../domain/circuit-breaker.config';

const HALT_KEY_PREFIX = 'circuit:halt:';
const PRICE_WINDOW_KEY_PREFIX = 'circuit:price:';

export type { CircuitBreakerConfig };

@Injectable()
export class CircuitBreakerService {
  private readonly logger = new Logger(CircuitBreakerService.name);

  constructor(private readonly redisService: RedisService) {}

  async isHalted(pairId: string): Promise<boolean> {
    const client = this.redisService.getClient();
    const value = await client.get(`${HALT_KEY_PREFIX}${pairId}`);
    return value !== null;
  }

  async recordPriceAndCheck(
    pairId: string,
    price: string,
    config: CircuitBreakerConfig,
  ): Promise<boolean> {
    const client = this.redisService.getClient();
    const priceKey = `${PRICE_WINDOW_KEY_PREFIX}${pairId}`;

    const referenceRaw = await client.get(priceKey);

    if (referenceRaw === null) {
      await client.set(priceKey, price, 'EX', config.windowSec);
      return false;
    }

    const referencePrice = new Decimal(referenceRaw);
    const currentPrice = new Decimal(price);
    const threshold = new Decimal(config.thresholdPct);

    const changeAbs = currentPrice.minus(referencePrice).abs();
    const changePct = changeAbs.div(referencePrice);

    if (changePct.gte(threshold)) {
      await client.set(
        `${HALT_KEY_PREFIX}${pairId}`,
        JSON.stringify({
          triggeredAt: new Date().toISOString(),
          referencePrice: referenceRaw,
          currentPrice: price,
        }),
        'EX',
        config.haltDurationSec,
      );
      this.logger.warn(
        `Circuit breaker TRIGGERED for pair ${pairId}: price moved ${changePct.mul(100).toFixed(2)}% (ref=${referenceRaw} current=${price})`,
      );
      return true;
    }

    return false;
  }

  async resumeTrading(pairId: string): Promise<void> {
    const client = this.redisService.getClient();
    await client.del(`${HALT_KEY_PREFIX}${pairId}`);
    this.logger.log(`Circuit breaker RESET for pair ${pairId} by admin`);
  }
}
