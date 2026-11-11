import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { OutboxIntegrationEventType } from '@/common/integration-events/integration-event-catalog';
import type { TradeExecutedOutboxPayloadV1 } from '@/common/integration-events/trade-executed-outbox-payload';
import { OutboxAppender } from '@/common/outbox/outbox-appender.service';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { type DbTransaction, getTransaction } from '@/db/transaction-context';
import type { MatchingRepositoryPort, TradeExecuteResult } from '../../domain/ports';
import type { OrderBookOrder } from '../../interfaces';

type OrderRow = {
  order_id: string;
  pair_id: string;
  user_id: string;
  side: 'BUY' | 'SELL';
  type: 'LIMIT' | 'MARKET';
  time_in_force: string;
  price: string | null;
  amount: string;
  filled_amount: string;
  status: string;
  reserved_quote: string;
  reserved_base: string;
  slippage_tolerance: string | null;
  created_at: Date;
};

type PairRow = {
  base_currency_id: string;
  quote_currency_id: string;
};

type WalletRow = {
  wallet_id: string;
  available: string;
  frozen: string;
};

function numeric(value: string | number | null | undefined): number {
  return Number(value ?? 0);
}

/**
 * Infrastructure: Matching engine persistence on Drizzle.
 *
 * `executeTrade` is the hot path of the exchange: it locks both orders,
 * settles four wallets and appends the outbox event in a single transaction.
 * The statements stay in raw SQL because the locking order and the
 * conditional arithmetic are load-bearing for settlement correctness.
 */
@Injectable()
export class MatchingRepository implements MatchingRepositoryPort {
  private readonly logger = new Logger(MatchingRepository.name);

  constructor(
    @Inject(CORE_DB) private readonly db: CoreDb,
    private readonly outboxAppender: OutboxAppender,
  ) {}

  async getOpenOrdersForPair(pairId: string, side: 'BUY' | 'SELL'): Promise<OrderBookOrder[]> {
    const result = await this.db.execute<OrderRow>(sql`
      SELECT order_id, user_id, pair_id, side, type, price, amount, filled_amount,
             status, time_in_force, reserved_quote, reserved_base,
             slippage_tolerance, created_at
      FROM orders
      WHERE pair_id = ${pairId} AND side = ${side} AND status IN ('OPEN', 'PARTIAL')
      ORDER BY
        CASE WHEN ${side} = 'BUY' THEN price END DESC,
        CASE WHEN ${side} = 'SELL' THEN price END ASC,
        created_at ASC
    `);
    return result.rows.map((row) => this.mapRowToOrderBookOrder(row));
  }

  async executeTrade(params: {
    pairId: string;
    makerOrderId: string;
    takerOrderId: string;
    price: string;
    amount: string;
    feeCurrencyId: string;
    takerFee: string;
    makerFee: string;
  }): Promise<TradeExecuteResult> {
    return this.db.transaction(async (tx) => {
      if (numeric(params.amount) <= 0 || numeric(params.price) <= 0) {
        return {
          trade_id: null,
          error_code: 'INVALID_TRADE_INPUT',
          error_message: 'Trade amount and price must be positive',
        };
      }

      const maker = await this.findOrderForUpdate(tx, params.makerOrderId);
      const taker = await this.findOrderForUpdate(tx, params.takerOrderId);
      if (!maker || !taker) {
        return {
          trade_id: null,
          error_code: 'ORDER_NOT_FOUND',
          error_message: 'Maker or taker order not found',
        };
      }

      const makerRemaining = numeric(maker.amount) - numeric(maker.filled_amount);
      const takerRemaining = numeric(taker.amount) - numeric(taker.filled_amount);
      const amount = numeric(params.amount);
      const price = numeric(params.price);
      const quoteDelta = amount * price;

      if (makerRemaining <= 0 || takerRemaining <= 0) {
        return {
          trade_id: null,
          error_code: 'ORDER_NOT_OPEN',
          error_message: 'Maker or taker order has no remaining quantity',
        };
      }
      if (amount > makerRemaining || amount > takerRemaining) {
        return {
          trade_id: null,
          error_code: 'OVERFILL_ATTEMPT',
          error_message: 'Requested fill amount exceeds current DB remaining',
        };
      }

      const pair = await this.findPair(tx, params.pairId);
      if (!pair) {
        return {
          trade_id: null,
          error_code: 'PAIR_NOT_FOUND',
          error_message: 'Market pair not found',
        };
      }

      const makerBaseWallet = await this.getOrCreateWalletForUpdate(
        tx,
        maker.user_id,
        pair.base_currency_id,
      );
      const makerQuoteWallet = await this.getOrCreateWalletForUpdate(
        tx,
        maker.user_id,
        pair.quote_currency_id,
      );
      const takerBaseWallet = await this.getOrCreateWalletForUpdate(
        tx,
        taker.user_id,
        pair.base_currency_id,
      );
      const takerQuoteWallet = await this.getOrCreateWalletForUpdate(
        tx,
        taker.user_id,
        pair.quote_currency_id,
      );

      if (maker.side === 'SELL') {
        const fromFrozen = Math.min(numeric(takerQuoteWallet.frozen), quoteDelta);
        const fromAvailable = quoteDelta - fromFrozen;
        if (fromAvailable > numeric(takerQuoteWallet.available)) {
          return {
            trade_id: null,
            error_code: 'INSUFFICIENT_BALANCE',
            error_message: 'Taker quote wallet cannot cover trade',
          };
        }
      }

      const tradeId = newUuid();
      await tx.execute(sql`
        INSERT INTO trades (
          trade_id, pair_id, taker_order_id, maker_order_id, price, amount,
          taker_fee, maker_fee, fee_currency_id, created_at
        ) VALUES (
          ${tradeId}, ${params.pairId}, ${params.takerOrderId}, ${params.makerOrderId},
          ${params.price}, ${params.amount}, ${params.takerFee}, ${params.makerFee},
          ${params.feeCurrencyId}, NOW()
        )
      `);

      await this.applyOrderFill(tx, maker, params.amount, params.price, quoteDelta);
      await this.applyOrderFill(tx, taker, params.amount, params.price, quoteDelta);

      if (maker.side === 'SELL') {
        const fromFrozen = Math.min(numeric(takerQuoteWallet.frozen), quoteDelta);
        const fromAvailable = quoteDelta - fromFrozen;

        await this.applyWalletDelta(tx, makerBaseWallet.wallet_id, 0, -amount);
        await this.applyWalletDelta(
          tx,
          makerQuoteWallet.wallet_id,
          quoteDelta - numeric(params.makerFee),
          0,
        );
        await this.applyWalletDelta(
          tx,
          takerQuoteWallet.wallet_id,
          -fromAvailable,
          -fromFrozen,
        );
        await this.applyWalletDelta(
          tx,
          takerBaseWallet.wallet_id,
          amount - numeric(params.takerFee),
          0,
        );
      } else {
        await this.applyWalletDelta(tx, makerQuoteWallet.wallet_id, 0, -quoteDelta);
        await this.applyWalletDelta(
          tx,
          makerBaseWallet.wallet_id,
          amount - numeric(params.makerFee),
          0,
        );
        await this.applyWalletDelta(tx, takerBaseWallet.wallet_id, 0, -amount);
        await this.applyWalletDelta(
          tx,
          takerQuoteWallet.wallet_id,
          quoteDelta - numeric(params.takerFee),
          0,
        );
      }

      const makerBaseAfter = await this.getWalletBalanceAfter(
        tx,
        maker.user_id,
        pair.base_currency_id,
      );
      const makerQuoteAfter = await this.getWalletBalanceAfter(
        tx,
        maker.user_id,
        pair.quote_currency_id,
      );
      const takerBaseAfter = await this.getWalletBalanceAfter(
        tx,
        taker.user_id,
        pair.base_currency_id,
      );
      const takerQuoteAfter = await this.getWalletBalanceAfter(
        tx,
        taker.user_id,
        pair.quote_currency_id,
      );

      if (!makerBaseAfter || !makerQuoteAfter || !takerBaseAfter || !takerQuoteAfter) {
        return {
          trade_id: null,
          error_code: 'WALLET_NOT_FOUND',
          error_message: 'Trade settlement wallet not found',
        };
      }

      if (maker.side === 'SELL') {
        await this.insertLedger(
          tx,
          maker.user_id,
          pair.base_currency_id,
          makerBaseAfter.wallet_id,
          tradeId,
          'DEBIT',
          params.amount,
          makerBaseAfter.balance_after,
        );
        await this.insertLedger(
          tx,
          maker.user_id,
          pair.quote_currency_id,
          makerQuoteAfter.wallet_id,
          tradeId,
          'CREDIT',
          String(quoteDelta - numeric(params.makerFee)),
          makerQuoteAfter.balance_after,
        );
        await this.insertLedger(
          tx,
          taker.user_id,
          pair.quote_currency_id,
          takerQuoteAfter.wallet_id,
          tradeId,
          'DEBIT',
          String(quoteDelta),
          takerQuoteAfter.balance_after,
        );
        await this.insertLedger(
          tx,
          taker.user_id,
          pair.base_currency_id,
          takerBaseAfter.wallet_id,
          tradeId,
          'CREDIT',
          String(amount - numeric(params.takerFee)),
          takerBaseAfter.balance_after,
        );
      } else {
        await this.insertLedger(
          tx,
          maker.user_id,
          pair.quote_currency_id,
          makerQuoteAfter.wallet_id,
          tradeId,
          'DEBIT',
          String(quoteDelta),
          makerQuoteAfter.balance_after,
        );
        await this.insertLedger(
          tx,
          maker.user_id,
          pair.base_currency_id,
          makerBaseAfter.wallet_id,
          tradeId,
          'CREDIT',
          String(amount - numeric(params.makerFee)),
          makerBaseAfter.balance_after,
        );
        await this.insertLedger(
          tx,
          taker.user_id,
          pair.base_currency_id,
          takerBaseAfter.wallet_id,
          tradeId,
          'DEBIT',
          params.amount,
          takerBaseAfter.balance_after,
        );
        await this.insertLedger(
          tx,
          taker.user_id,
          pair.quote_currency_id,
          takerQuoteAfter.wallet_id,
          tradeId,
          'CREDIT',
          String(quoteDelta - numeric(params.takerFee)),
          takerQuoteAfter.balance_after,
        );
      }

      const tradePayload: TradeExecutedOutboxPayloadV1 = {
        tradeId,
        pairId: params.pairId,
        makerOrderId: params.makerOrderId,
        takerOrderId: params.takerOrderId,
        price: params.price,
        amount: params.amount,
        makerFee: params.makerFee,
        takerFee: params.takerFee,
        feeCurrencyId: params.feeCurrencyId,
        executedAt: new Date().toISOString(),
      };

      // The outbox row is written inside the same transaction as the trade
      // insert so the event can never diverge from the settled state.
      await this.outboxAppender.append(getTransaction(tx as unknown as object), {
        aggregateType: 'trade',
        aggregateId: tradeId,
        eventType: OutboxIntegrationEventType.TradeExecutedV1,
        payload: tradePayload as unknown as Record<string, unknown>,
        dedupeKey: `trade-executed:${tradeId}`,
        causationId: params.takerOrderId,
        partitionKey: params.pairId,
        kafkaTopic: 'trades.executed',
      });

      return {
        trade_id: tradeId,
        error_code: null,
        error_message: null,
      };
    });
  }

  async cancelIocRemainder(orderId: string, userId: string): Promise<void> {
    const ok = await this.db.transaction(async (tx) => {
      const order = await this.findOrderForUpdate(tx, orderId);
      if (!order || order.user_id !== userId || !['OPEN', 'PARTIAL'].includes(order.status)) {
        return false;
      }

      const pair = await this.findPair(tx, order.pair_id);
      if (!pair) {
        return false;
      }

      const releaseAmount =
        order.side === 'BUY' ? numeric(order.reserved_quote) : numeric(order.reserved_base);
      const releaseCurrencyId =
        order.side === 'BUY' ? pair.quote_currency_id : pair.base_currency_id;
      const wallet = await this.getOrCreateWalletForUpdate(
        tx,
        order.user_id,
        releaseCurrencyId,
      );

      if (releaseAmount > 0) {
        await this.applyWalletDelta(tx, wallet.wallet_id, releaseAmount, -releaseAmount);
      }

      await tx.execute(sql`
        UPDATE orders
        SET status = 'CANCELLED',
            reserved_quote = CASE WHEN side = 'BUY' THEN 0 ELSE reserved_quote END,
            reserved_base = CASE WHEN side = 'SELL' THEN 0 ELSE reserved_base END,
            updated_at = NOW()
        WHERE order_id = ${orderId}
      `);
      return true;
    });

    if (!ok) {
      this.logger.warn(`cancelIocRemainder noop for ${orderId}: INVALID_STATE`);
    }
  }

  private async findOrderForUpdate(
    tx: DbTransaction,
    orderId: string,
  ): Promise<OrderRow | null> {
    const result = await tx.execute<OrderRow>(sql`
      SELECT order_id, pair_id, user_id, side, type, time_in_force, price, amount, filled_amount,
             status, reserved_quote, reserved_base, slippage_tolerance, created_at
      FROM orders
      WHERE order_id = ${orderId}
      FOR UPDATE
    `);
    return result.rows[0] ?? null;
  }

  private async findPair(tx: DbTransaction, pairId: string): Promise<PairRow | null> {
    const result = await tx.execute<PairRow>(sql`
      SELECT base_currency_id, quote_currency_id
      FROM market_pairs
      WHERE pair_id = ${pairId}
      LIMIT 1
    `);
    return result.rows[0] ?? null;
  }

  private async getOrCreateWalletForUpdate(
    tx: DbTransaction,
    userId: string,
    currencyId: string,
  ): Promise<WalletRow> {
    let result = await tx.execute<WalletRow>(sql`
      SELECT wallet_id, available, frozen
      FROM wallets
      WHERE user_id = ${userId} AND currency_id = ${currencyId}
      LIMIT 1
      FOR UPDATE
    `);
    if (result.rows[0]) return result.rows[0];

    await tx.execute(sql`
      INSERT INTO wallets (wallet_id, user_id, currency_id, available, frozen, updated_at)
      VALUES (${newUuid()}, ${userId}, ${currencyId}, 0, 0, NOW())
      ON CONFLICT (user_id, currency_id) DO NOTHING
    `);

    result = await tx.execute<WalletRow>(sql`
      SELECT wallet_id, available, frozen
      FROM wallets
      WHERE user_id = ${userId} AND currency_id = ${currencyId}
      LIMIT 1
      FOR UPDATE
    `);
    return result.rows[0];
  }

  private async applyOrderFill(
    tx: DbTransaction,
    order: OrderRow,
    fillAmount: string,
    fillPrice: string,
    quoteDelta: number,
  ): Promise<void> {
    const prevFilled = numeric(order.filled_amount);
    const remainingBefore = numeric(order.amount) - prevFilled;
    await tx.execute(sql`
      UPDATE orders
      SET filled_amount = filled_amount + ${fillAmount}::numeric,
          avg_price = ((COALESCE(avg_price, 0) * ${fillPrice}::numeric) + (${fillPrice}::numeric * ${fillAmount}::numeric))
            / NULLIF((${fillPrice}::numeric + ${fillAmount}::numeric), 0),
          status = CASE WHEN (${String(remainingBefore)}::numeric - ${fillAmount}::numeric) <= 0 THEN 'FILLED' ELSE 'PARTIAL' END,
          reserved_quote = CASE WHEN side = 'BUY' THEN GREATEST(0, reserved_quote - ${String(quoteDelta)}::numeric) ELSE reserved_quote END,
          reserved_base = CASE WHEN side = 'SELL' THEN GREATEST(0, reserved_base - ${fillAmount}::numeric) ELSE reserved_base END,
          updated_at = NOW()
      WHERE order_id = ${order.order_id}
    `);
  }

  private async applyWalletDelta(
    tx: DbTransaction,
    walletId: string,
    deltaAvailable: number,
    deltaFrozen: number,
  ): Promise<void> {
    await tx.execute(sql`
      UPDATE wallets
      SET available = available + ${String(deltaAvailable)}::numeric,
          frozen = frozen + ${String(deltaFrozen)}::numeric,
          updated_at = NOW()
      WHERE wallet_id = ${walletId}
    `);
  }

  private async getWalletBalanceAfter(
    tx: DbTransaction,
    userId: string,
    currencyId: string,
  ): Promise<{ wallet_id: string; balance_after: string } | null> {
    const result = await tx.execute<{ wallet_id: string; balance_after: string }>(sql`
      SELECT wallet_id, (available + frozen)::text AS balance_after
      FROM wallets
      WHERE user_id = ${userId} AND currency_id = ${currencyId}
      LIMIT 1
    `);
    return result.rows[0] ?? null;
  }

  private async insertLedger(
    tx: DbTransaction,
    userId: string,
    currencyId: string,
    walletId: string,
    tradeId: string,
    direction: 'CREDIT' | 'DEBIT',
    amount: string,
    balanceAfter: string,
  ): Promise<void> {
    await tx.execute(sql`
      INSERT INTO wallet_ledger (
        ledger_id, user_id, currency_id, wallet_id, ref_type, ref_id, direction, amount, balance_after, created_at
      ) VALUES (
        ${newUuid()}, ${userId}, ${currencyId}, ${walletId}, 'TRADE', ${tradeId}, ${direction},
        ${amount}, ${balanceAfter}, NOW()
      )
      ON CONFLICT (ref_type, ref_id, user_id, currency_id, direction) DO NOTHING
    `);
  }

  private mapRowToOrderBookOrder(r: OrderRow): OrderBookOrder {
    const amount = parseFloat(String(r.amount ?? '0'));
    const filled = parseFloat(String(r.filled_amount ?? '0'));
    return {
      order_id: String(r.order_id ?? '').trim(),
      pair_id: String(r.pair_id ?? '').trim(),
      user_id: String(r.user_id ?? '').trim(),
      side: String(r.side ?? '')
        .trim()
        .toUpperCase() as 'BUY' | 'SELL',
      type: String(r.type ?? '')
        .trim()
        .toUpperCase() as 'LIMIT' | 'MARKET',
      time_in_force: r.time_in_force ?? 'GTC',
      price: r.price != null ? String(r.price) : null,
      amount: String(r.amount ?? '0'),
      filled_amount: String(r.filled_amount ?? '0'),
      status: r.status ?? 'OPEN',
      created_at: r.created_at,
      remaining: String(amount - filled),
      slippage_tolerance: r.slippage_tolerance != null ? String(r.slippage_tolerance) : null,
    };
  }
}
