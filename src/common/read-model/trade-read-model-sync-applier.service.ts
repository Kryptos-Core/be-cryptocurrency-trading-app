import { Injectable, Logger } from '@nestjs/common';
import { unwrapCanonicalIntegrationEventPayload } from '@/common/integration-events/canonical-integration-event-envelope';
import {
  isTradeExecutedOutboxPayloadV1,
  type TradeExecutedOutboxPayloadV1,
} from '@/common/integration-events/trade-executed-outbox-payload';
import { readMarketTrades } from '@/db/schema/read-models';
import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import type { DbExecutor } from '@/db/transaction-context';

function parsePayload(row: IntegrationOutboxRow): TradeExecutedOutboxPayloadV1 | null {
  const envelopePayload = unwrapCanonicalIntegrationEventPayload<TradeExecutedOutboxPayloadV1>(
    row.payload,
  );
  if (isTradeExecutedOutboxPayloadV1(envelopePayload)) return envelopePayload;

  const legacy = row.payload as unknown;
  if (isTradeExecutedOutboxPayloadV1(legacy)) return legacy;

  return null;
}

@Injectable()
export class TradeReadModelSyncApplierService {
  private readonly logger = new Logger(TradeReadModelSyncApplierService.name);

  async applyFromOutboxRow(executor: DbExecutor, row: IntegrationOutboxRow): Promise<void> {
    const payload = parsePayload(row);
    if (!payload) {
      this.logger.warn(`Invalid trade executed outbox payload id=${row.id}`);
      throw new Error('INVALID_TRADE_EXECUTED_OUTBOX_PAYLOAD');
    }

    await executor
      .insert(readMarketTrades)
      .values({
        trade_id: payload.tradeId,
        pair_id: payload.pairId,
        maker_order_id: payload.makerOrderId,
        taker_order_id: payload.takerOrderId,
        price: payload.price,
        amount: payload.amount,
        maker_fee: payload.makerFee,
        taker_fee: payload.takerFee,
        fee_currency_id: payload.feeCurrencyId,
        executed_at: new Date(payload.executedAt),
        last_outbox_id: row.id,
      })
      .onConflictDoUpdate({
        target: readMarketTrades.trade_id,
        set: {
          pair_id: payload.pairId,
          maker_order_id: payload.makerOrderId,
          taker_order_id: payload.takerOrderId,
          price: payload.price,
          amount: payload.amount,
          maker_fee: payload.makerFee,
          taker_fee: payload.takerFee,
          fee_currency_id: payload.feeCurrencyId,
          executed_at: new Date(payload.executedAt),
          last_outbox_id: row.id,
        },
      });
  }
}
