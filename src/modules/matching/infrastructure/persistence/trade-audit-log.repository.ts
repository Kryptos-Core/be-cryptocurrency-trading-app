import { Inject, Injectable } from '@nestjs/common';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { tradeAuditLogs } from '@/db/schema/orders';
import type { TradeAuditLogInput } from '../../contracts';
import type { TradeAuditLogRepositoryPort } from '../../domain/ports';

/**
 * Infrastructure implementation of TradeAuditLogRepositoryPort.
 */
@Injectable()
export class TradeAuditLogRepository implements TradeAuditLogRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async save(record: TradeAuditLogInput): Promise<void> {
    await this.db.insert(tradeAuditLogs).values({
      trade_id: record.trade_id!,
      pair_id: record.pair_id!,
      maker_order_id: record.maker_order_id!,
      taker_order_id: record.taker_order_id!,
      price: record.price!,
      amount: record.amount!,
      taker_fee: record.taker_fee!,
      maker_fee: record.maker_fee!,
      fee_currency_id: record.fee_currency_id!,
    });
  }
}
