import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, min, sql } from 'drizzle-orm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { marketPairs } from '@/db/schema/markets';
import { orders } from '@/db/schema/orders';
import type { DbExecutor } from '@/db/transaction-context';
import type { OrderRecord, OrderWithPairRecord } from '@/modules/orders/contracts';
import type {
  CancelOrderProcedureResult,
  CreateOrderProcedureResult,
  OrderBookLevel,
  OrderRepositoryPort,
} from '@/modules/orders/domain/ports';

type MarketPairRow = {
  pair_id: string;
  base_currency_id: string;
  quote_currency_id: string;
  min_order_amount: string;
  is_active: boolean;
};
type WalletRow = { wallet_id: string; available: string; frozen: string };
type OrderRow = Record<string, unknown>;

const ORDER_COLUMNS = {
  order_id: orders.order_id,
  user_id: orders.user_id,
  pair_id: orders.pair_id,
  side: orders.side,
  type: orders.type,
  price: orders.price,
  amount: orders.amount,
  filled_amount: orders.filled_amount,
  avg_price: orders.avg_price,
  status: orders.status,
  time_in_force: orders.time_in_force,
  reserved_quote: orders.reserved_quote,
  reserved_base: orders.reserved_base,
  client_order_id: orders.client_order_id,
  idempotency_key: orders.idempotency_key,
  slippage_tolerance: orders.slippage_tolerance,
  created_at: orders.created_at,
  updated_at: orders.updated_at,
} as const;

function toNumeric(value: string | number | null | undefined): number {
  return Number(value ?? 0);
}

/**
 * Infrastructure: Order persistence on Drizzle.
 *
 * The write path (`createOrderViaProcedure`, `cancelOrderViaProcedure`) keeps
 * raw SQL because the `FOR UPDATE` locks on market pairs and wallets are the
 * concurrency control: two concurrent orders must not over-reserve the same
 * balance. The admin read path uses the query builder.
 */
@Injectable()
export class OrderRepositoryImpl implements OrderRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findById(id: string): Promise<OrderRecord | null> {
    const rows = await this.db
      .select(ORDER_COLUMNS)
      .from(orders)
      .where(eq(orders.order_id, id))
      .limit(1);
    return rows[0] ? this.mapRowToOrder(rows[0]) : null;
  }

  async findByUserIdempotency(userId: string, idempotencyKey: string): Promise<OrderRecord | null> {
    const rows = await this.db
      .select(ORDER_COLUMNS)
      .from(orders)
      .where(and(eq(orders.user_id, userId), eq(orders.idempotency_key, idempotencyKey)))
      .limit(1);
    return rows[0] ? this.mapRowToOrder(rows[0]) : null;
  }

  async findBestLimitSellPrice(pairId: string): Promise<string | null> {
    const rows = await this.db
      .select({ best_ask: min(orders.price) })
      .from(orders)
      .where(
        and(
          eq(sql`TRIM(${orders.pair_id})`, pairId.trim()),
          eq(orders.side, 'SELL'),
          eq(orders.type, 'LIMIT'),
          inArray(orders.status, ['OPEN', 'PARTIAL']),
          sql`${orders.price} IS NOT NULL`,
          sql`${orders.price} > 0`,
        ),
      );
    const raw = rows[0]?.best_ask;
    return raw == null || raw === '' ? null : String(raw);
  }

  async getOrderBook(
    pairId: string,
    side: 'BUY' | 'SELL',
    limit: number = 50,
  ): Promise<OrderBookLevel[]> {
    // The aggregate + side-dependent ordering is kept in raw SQL: the query
    // builder cannot express `CASE WHEN side = ... THEN price END`.
    const result = await this.db.execute<Record<string, unknown>>(sql`
      SELECT price::text AS price,
             SUM(amount - filled_amount)::text AS remaining,
             COUNT(*)::int AS order_count
      FROM orders
      WHERE pair_id = ${pairId}
        AND side = ${side}
        AND status IN ('OPEN', 'PARTIAL')
        AND price IS NOT NULL
        AND price > 0
      GROUP BY price
      ORDER BY
        CASE WHEN ${side} = 'BUY' THEN price END DESC,
        CASE WHEN ${side} = 'SELL' THEN price END ASC
      LIMIT ${Math.max(1, Math.trunc(limit || 50))}
    `);

    return result.rows.map((row) => ({
      price: String(row.price ?? '0'),
      remaining: String(row.remaining ?? '0'),
      order_count: Number(row.order_count ?? 0),
    }));
  }

  async createOrderViaProcedure(params: {
    orderId: string;
    userId: string;
    pairId: string;
    side: 'BUY' | 'SELL';
    type: 'LIMIT' | 'MARKET';
    price: string | null;
    amount: string;
    timeInForce: string;
    clientOrderId: string | null;
    idempotencyKey: string;
    slippageTolerance: string | null;
    marketBuyReservedQuote: string | null;
  }): Promise<CreateOrderProcedureResult> {
    return this.db.transaction(async (tx) => {
      const pair = await this.findActivePairForUpdate(tx, params.pairId);
      if (!pair) {
        return this.createError('PAIR_NOT_FOUND', 'Market pair not found or inactive');
      }

      if (params.type === 'LIMIT' && (params.price == null || toNumeric(params.price) <= 0)) {
        return this.createError('INVALID_PRICE', 'Limit order requires positive price');
      }

      if (params.amount == null || toNumeric(params.amount) < toNumeric(pair.min_order_amount)) {
        return this.createError('INVALID_AMOUNT', 'Amount below minimum');
      }

      let reserveQuote = '0';
      let reserveBase = '0';

      if (params.side === 'BUY') {
        if (params.type === 'LIMIT') {
          reserveQuote = String(toNumeric(params.amount) * toNumeric(params.price));
        } else {
          if (
            params.marketBuyReservedQuote == null ||
            toNumeric(params.marketBuyReservedQuote) <= 0
          ) {
            return this.createError(
              'INVALID_MARKET_BUY_RESERVE',
              'MARKET BUY requires a positive reserved quote',
            );
          }
          reserveQuote = String(params.marketBuyReservedQuote);
        }

        const quoteWallet = await this.findWalletForUpdate(
          tx,
          params.userId,
          String(pair.quote_currency_id),
        );
        if (!quoteWallet || toNumeric(quoteWallet.available) < toNumeric(reserveQuote)) {
          return this.createError('INSUFFICIENT_BALANCE', 'Insufficient quote balance');
        }

        await tx.execute(sql`
          UPDATE wallets
          SET available = available - ${reserveQuote}::numeric,
              frozen = frozen + ${reserveQuote}::numeric,
              updated_at = NOW()
          WHERE wallet_id = ${quoteWallet.wallet_id}
        `);
      } else {
        reserveBase = String(params.amount);
        const baseWallet = await this.findWalletForUpdate(
          tx,
          params.userId,
          String(pair.base_currency_id),
        );
        if (!baseWallet || toNumeric(baseWallet.available) < toNumeric(reserveBase)) {
          return this.createError('INSUFFICIENT_BALANCE', 'Insufficient base balance');
        }

        await tx.execute(sql`
          UPDATE wallets
          SET available = available - ${reserveBase}::numeric,
              frozen = frozen + ${reserveBase}::numeric,
              updated_at = NOW()
          WHERE wallet_id = ${baseWallet.wallet_id}
        `);
      }

      await tx.execute(sql`
        INSERT INTO orders (
          order_id, user_id, pair_id, side, type, price, amount, filled_amount, status,
          time_in_force, reserved_quote, reserved_base, client_order_id, idempotency_key,
          slippage_tolerance, created_at, updated_at
        ) VALUES (
          ${params.orderId}, ${params.userId}, ${params.pairId}, ${params.side}, ${params.type},
          ${params.price}, ${params.amount}, 0, 'OPEN',
          COALESCE(NULLIF(${params.timeInForce}, ''), 'GTC')::orders_time_in_force_enum, ${reserveQuote}, ${reserveBase},
          ${params.clientOrderId}, ${params.idempotencyKey}, ${params.slippageTolerance}, NOW(), NOW()
        )
      `);

      return {
        order_id: params.orderId,
        error_code: null,
        error_message: null,
      };
    });
  }

  async cancelOrderViaProcedure(
    orderId: string,
    userId: string,
  ): Promise<CancelOrderProcedureResult> {
    return this.db.transaction(async (tx) => {
      const row = await this.findOrderForUpdate(tx, orderId);
      if (!row) {
        return { cancelled: 0, error_code: 'ORDER_NOT_FOUND', error_message: 'Order not found' };
      }

      const order = this.mapRowToOrder(row);
      if (order.user_id !== userId) {
        return { cancelled: 0, error_code: 'FORBIDDEN', error_message: 'Forbidden' };
      }
      if (!['OPEN', 'PARTIAL'].includes(order.status)) {
        return {
          cancelled: 0,
          error_code: 'INVALID_STATE',
          error_message: `Order cannot be cancelled (status: ${order.status})`,
        };
      }

      const pair = await this.findPair(tx, order.pair_id);
      if (!pair) {
        return {
          cancelled: 0,
          error_code: 'PAIR_NOT_FOUND',
          error_message: 'Market pair not found',
        };
      }

      const releaseAmount = order.side === 'BUY' ? order.reserved_quote : order.reserved_base;
      if (toNumeric(releaseAmount) > 0) {
        const releaseCurrencyId =
          order.side === 'BUY' ? String(pair.quote_currency_id) : String(pair.base_currency_id);
        const wallet = await this.findWalletForUpdate(tx, order.user_id, releaseCurrencyId);
        if (!wallet) {
          return {
            cancelled: 0,
            error_code: 'WALLET_NOT_FOUND',
            error_message: 'Wallet not found',
          };
        }

        await tx.execute(sql`
          UPDATE wallets
          SET available = available + ${releaseAmount}::numeric,
              frozen = GREATEST(0, frozen - ${releaseAmount}::numeric),
              updated_at = NOW()
          WHERE wallet_id = ${wallet.wallet_id}
        `);
      }

      await tx.execute(sql`
        UPDATE orders
        SET status = 'CANCELLED',
            reserved_quote = CASE WHEN side = 'BUY' THEN 0 ELSE reserved_quote END,
            reserved_base = CASE WHEN side = 'SELL' THEN 0 ELSE reserved_base END,
            updated_at = NOW()
        WHERE order_id = ${orderId}
      `);

      return { cancelled: 1, error_code: null, error_message: null };
    });
  }

  async findByUser(
    userId: string,
    status: string | null,
    skip: number,
    limit: number,
  ): Promise<OrderRecord[]> {
    const normalizedStatus =
      status != null && String(status).trim() !== '' ? String(status).trim() : null;

    const rows = await this.db
      .select(ORDER_COLUMNS)
      .from(orders)
      .where(
        normalizedStatus
          ? and(eq(orders.user_id, userId), eq(orders.status, normalizedStatus as never))
          : eq(orders.user_id, userId),
      )
      .orderBy(desc(orders.created_at))
      .offset(skip)
      .limit(limit);

    return (rows as unknown as OrderRow[]).map((row) => this.mapRowToOrder(row));
  }

  async countByUser(userId: string, status: string | null): Promise<number> {
    const normalizedStatus =
      status != null && String(status).trim() !== '' ? String(status).trim() : null;

    const rows = await this.db
      .select({ total: count() })
      .from(orders)
      .where(
        normalizedStatus
          ? and(eq(orders.user_id, userId), eq(orders.status, normalizedStatus as never))
          : eq(orders.user_id, userId),
      );
    return Number(rows[0]?.total ?? 0);
  }

  async findAllForAdmin(params: {
    userId?: string;
    pairId?: string;
    status?: string;
    skip: number;
    limit: number;
  }): Promise<{ items: OrderWithPairRecord[]; total: number }> {
    const filters = [
      params.userId ? eq(orders.user_id, params.userId) : undefined,
      params.pairId ? eq(orders.pair_id, params.pairId) : undefined,
      params.status ? eq(orders.status, params.status as never) : undefined,
    ].filter((f) => f !== undefined);

    const where = filters.length > 0 ? and(...filters) : undefined;

    const [rows, totalRows] = await Promise.all([
      this.db
        .select({
          ...ORDER_COLUMNS,
          pair_symbol: marketPairs.symbol,
          pair_base_currency_id: marketPairs.base_currency_id,
          pair_quote_currency_id: marketPairs.quote_currency_id,
        })
        .from(orders)
        .leftJoin(marketPairs, eq(marketPairs.pair_id, orders.pair_id))
        .where(where)
        .orderBy(desc(orders.created_at))
        .offset(params.skip)
        .limit(params.limit),
      this.db.select({ total: count() }).from(orders).where(where),
    ]);

    return {
      items: (rows as unknown as OrderRow[]).map((row) => this.mapRowToOrderWithPair(row)),
      total: Number(totalRows[0]?.total ?? 0),
    };
  }

  async findByUserForAdmin(
    userId: string,
    skip: number,
    limit: number,
    status?: string,
  ): Promise<{ items: OrderWithPairRecord[]; total: number }> {
    return this.findAllForAdmin({ userId, status, skip, limit });
  }

  async findOpenByUserPair(userId: string, pairId: string): Promise<OrderRecord[]> {
    const rows = await this.db
      .select(ORDER_COLUMNS)
      .from(orders)
      .where(
        and(
          eq(orders.user_id, userId),
          eq(orders.pair_id, pairId),
          inArray(orders.status, ['OPEN', 'PARTIAL']),
        ),
      )
      .orderBy(orders.created_at);
    return (rows as unknown as OrderRow[]).map((row) => this.mapRowToOrder(row));
  }

  async transaction<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      const ctx: TransactionContext = tx as unknown as TransactionContext;
      return await work(ctx);
    });
  }

  private createError(error_code: string, error_message: string): CreateOrderProcedureResult {
    return { order_id: null, error_code, error_message };
  }

  private async findActivePairForUpdate(
    executor: DbExecutor,
    pairId: string,
  ): Promise<MarketPairRow | null> {
    const result = await executor.execute<MarketPairRow>(sql`
      SELECT pair_id, base_currency_id, quote_currency_id, min_order_amount, is_active
      FROM market_pairs
      WHERE pair_id = ${pairId} AND is_active = true
      FOR UPDATE
    `);
    return result.rows[0] ?? null;
  }

  private async findPair(executor: DbExecutor, pairId: string): Promise<MarketPairRow | null> {
    const result = await executor.execute<MarketPairRow>(sql`
      SELECT pair_id, base_currency_id, quote_currency_id, min_order_amount, is_active
      FROM market_pairs
      WHERE pair_id = ${pairId}
      LIMIT 1
    `);
    return result.rows[0] ?? null;
  }

  private async findWalletForUpdate(
    executor: DbExecutor,
    userId: string,
    currencyId: string,
  ): Promise<WalletRow | null> {
    const result = await executor.execute<WalletRow>(sql`
      SELECT wallet_id, available, frozen
      FROM wallets
      WHERE user_id = ${userId} AND currency_id = ${currencyId}
      LIMIT 1
      FOR UPDATE
    `);
    return result.rows[0] ?? null;
  }

  private async findOrderForUpdate(
    executor: DbExecutor,
    orderId: string,
  ): Promise<OrderRow | null> {
    const result = await executor.execute<OrderRow>(sql`
      SELECT order_id, user_id, pair_id, side, type, price, amount, filled_amount, avg_price,
             status, time_in_force, reserved_quote, reserved_base, client_order_id, idempotency_key,
             slippage_tolerance, created_at, updated_at
      FROM orders
      WHERE order_id = ${orderId}
      FOR UPDATE
    `);
    return result.rows[0] ?? null;
  }

  private mapRowToOrder(row: OrderRow): OrderRecord {
    return {
      order_id: String(row.order_id ?? ''),
      user_id: String(row.user_id ?? ''),
      pair_id: String(row.pair_id ?? ''),
      side: row.side as OrderRecord['side'],
      type: row.type as OrderRecord['type'],
      price: row.price != null ? String(row.price) : null,
      amount: String(row.amount ?? '0'),
      filled_amount: String(row.filled_amount ?? '0'),
      avg_price: row.avg_price != null ? String(row.avg_price) : null,
      status: row.status as OrderRecord['status'],
      time_in_force: (row.time_in_force as OrderRecord['time_in_force'] | null) ?? 'GTC',
      reserved_quote: String(row.reserved_quote ?? '0'),
      reserved_base: String(row.reserved_base ?? '0'),
      client_order_id: row.client_order_id != null ? String(row.client_order_id) : null,
      idempotency_key: String(row.idempotency_key ?? ''),
      slippage_tolerance: row.slippage_tolerance != null ? String(row.slippage_tolerance) : null,
      created_at: row.created_at as Date,
      updated_at: row.updated_at as Date,
    };
  }

  private mapRowToOrderWithPair(row: OrderRow): OrderWithPairRecord {
    return {
      ...this.mapRowToOrder(row),
      pair: {
        pair_id: String(row.pair_id ?? ''),
        symbol: String(row.pair_symbol ?? ''),
        base_currency_id: String(row.pair_base_currency_id ?? ''),
        quote_currency_id: String(row.pair_quote_currency_id ?? ''),
      },
    };
  }
}
