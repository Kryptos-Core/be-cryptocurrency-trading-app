import { Injectable, Logger } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { unwrapCanonicalIntegrationEventPayload } from '@/common/integration-events/canonical-integration-event-envelope';
import {
  isTradeExecutedOutboxPayloadV1,
  type TradeExecutedOutboxPayloadV1,
} from '@/common/integration-events/trade-executed-outbox-payload';
import { readMarketOhlcv } from '@/db/schema/read-models';
import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import type { DbExecutor } from '@/db/transaction-context';

const INTERVALS = [60, 300, 900, 3600, 14400, 86400] as const;

function parsePayload(row: IntegrationOutboxRow): TradeExecutedOutboxPayloadV1 | null {
  const envelopePayload = unwrapCanonicalIntegrationEventPayload<TradeExecutedOutboxPayloadV1>(
    row.payload,
  );
  if (isTradeExecutedOutboxPayloadV1(envelopePayload)) return envelopePayload;

  const legacy = row.payload as unknown;
  if (isTradeExecutedOutboxPayloadV1(legacy)) return legacy;

  return null;
}

function toWindowStart(date: Date, intervalSec: number): Date {
  const ms = intervalSec * 1000;
  return new Date(Math.floor(date.getTime() / ms) * ms);
}

@Injectable()
export class MarketOhlcvReadModelSyncApplierService {
  private readonly logger = new Logger(MarketOhlcvReadModelSyncApplierService.name);

  async applyFromOutboxRow(executor: DbExecutor, row: IntegrationOutboxRow): Promise<void> {
    const payload = parsePayload(row);
    if (!payload) {
      this.logger.warn(`Invalid trade executed payload for OHLCV projection id=${row.id}`);
      throw new Error('INVALID_TRADE_EXECUTED_OUTBOX_PAYLOAD');
    }

    const executedAt = new Date(payload.executedAt);
    const price = payload.price;
    const amount = payload.amount;
    const quoteVolume = (Number(payload.price) * Number(payload.amount)).toString();

    for (const intervalSec of INTERVALS) {
      const openTime = toWindowStart(executedAt, intervalSec);
      const existingRows = await executor
        .select()
        .from(readMarketOhlcv)
        .where(
          and(
            eq(readMarketOhlcv.pair_id, payload.pairId),
            eq(readMarketOhlcv.interval_sec, intervalSec),
            eq(readMarketOhlcv.open_time, openTime),
          ),
        )
        .limit(1);
      const existing = existingRows[0];

      if (!existing) {
        await executor.insert(readMarketOhlcv).values({
          pair_id: payload.pairId,
          interval_sec: intervalSec,
          open_time: openTime,
          open: price,
          high: price,
          low: price,
          close: price,
          volume: amount,
          quote_volume: quoteVolume,
          trades_count: 1,
          last_trade_id: payload.tradeId,
          last_outbox_id: row.id,
        });
        continue;
      }

      const high = Math.max(Number(existing.high), Number(price)).toString();
      const low = Math.min(Number(existing.low), Number(price)).toString();
      const volume = (Number(existing.volume) + Number(amount)).toString();
      const nextQuoteVolume = (Number(existing.quote_volume) + Number(quoteVolume)).toString();

      await executor
        .update(readMarketOhlcv)
        .set({
          high,
          low,
          close: price,
          volume,
          quote_volume: nextQuoteVolume,
          trades_count: existing.trades_count + 1,
          last_trade_id: payload.tradeId,
          last_outbox_id: row.id,
        })
        .where(
          and(
            eq(readMarketOhlcv.pair_id, payload.pairId),
            eq(readMarketOhlcv.interval_sec, intervalSec),
            eq(readMarketOhlcv.open_time, openTime),
          ),
        );
    }
  }
}
