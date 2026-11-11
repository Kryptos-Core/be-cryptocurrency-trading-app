import { Injectable } from '@nestjs/common';
import type { MarketPairReadModelSyncPayload } from '@/common/integration-events/market-pair-read-model-sync.integration-event';
import { readMarketPairs } from '@/db/schema/read-models';
import type { DbExecutor } from '@/db/transaction-context';

/**
 * Synchronous read-model upsert for market pairs — used by outbox relay (must complete before published_at).
 * {@link MarketPairReadModelProjectionHandler} delegates here so tests can still use EventBus.publish if needed.
 */
@Injectable()
export class MarketPairReadModelSyncApplierService {
  async apply(executor: DbExecutor, payload: MarketPairReadModelSyncPayload): Promise<void> {
    await executor
      .insert(readMarketPairs)
      .values({
        pair_id: payload.pairId,
        symbol: payload.symbol.toUpperCase(),
        base_currency_id: payload.baseCurrencyId,
        quote_currency_id: payload.quoteCurrencyId,
        is_active: payload.isActive,
        price_scale: payload.priceScale,
        amount_scale: payload.amountScale,
        min_order_amount: payload.minOrderAmount,
        maker_fee_rate: payload.makerFeeRate,
        taker_fee_rate: payload.takerFeeRate,
        created_at: new Date(payload.createdAt),
      })
      .onConflictDoUpdate({
        target: readMarketPairs.pair_id,
        set: {
          symbol: payload.symbol.toUpperCase(),
          base_currency_id: payload.baseCurrencyId,
          quote_currency_id: payload.quoteCurrencyId,
          is_active: payload.isActive,
          price_scale: payload.priceScale,
          amount_scale: payload.amountScale,
          min_order_amount: payload.minOrderAmount,
          maker_fee_rate: payload.makerFeeRate,
          taker_fee_rate: payload.takerFeeRate,
          updated_at: new Date(),
        },
      });
  }
}
