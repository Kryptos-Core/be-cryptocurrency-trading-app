import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { calcSkip } from '@/common/utils/pagination.util';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { marketPairs } from '@/db/schema/markets';
import { type DbExecutor, getTransaction } from '@/db/transaction-context';
import type { MarketPairInput, MarketPairRecord, TradeRecord } from '@/modules/markets/contracts';
import type {
  MarketRepositoryFilterOptions,
  MarketRepositoryOrderBookLevel,
} from '../domain/ports';
import type { IMarketTickerData } from '../interfaces/market-ticker.interface';

type MarketSortBy = 'symbol' | 'base' | 'quote' | 'createdAt';
type OrderBookLevel = MarketRepositoryOrderBookLevel;
type MarketPaginationOptions = MarketRepositoryFilterOptions;

type MarketPairRow = {
  pair_id: string;
  base_currency_id: string;
  quote_currency_id: string;
  symbol: string;
  price_scale: number;
  amount_scale: number;
  min_order_amount: string;
  maker_fee_rate: string;
  taker_fee_rate: string;
  is_active: boolean | number;
  created_at: Date;
  updated_at?: Date;
  base_currency_symbol?: string;
  base_currency_name?: string;
  quote_currency_symbol?: string;
  quote_currency_name?: string;
};

type TradeRow = {
  trade_id: string;
  pair_id: string;
  taker_order_id: string;
  maker_order_id: string;
  price: string;
  amount: string;
  taker_fee: string;
  maker_fee: string;
  fee_currency_id: string;
  created_at: Date;
  taker_side?: 'BUY' | 'SELL';
};

@Injectable()
export class MarketRepository {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findOne(options: {
    where: { pair_id?: string; symbol?: string };
    relations?: string[];
  }): Promise<MarketPairRecord | null> {
    if (options?.where?.pair_id !== undefined) {
      return this.findById(options.where.pair_id);
    }
    if (options?.where?.symbol !== undefined) {
      return this.findBySymbol(options.where.symbol);
    }
    return null;
  }

  async findById(id: number | string): Promise<MarketPairRecord | null> {
    return this.findByIdUsingExecutor(this.db, id);
  }

  private async findByIdUsingExecutor(
    executor: DbExecutor,
    id: number | string,
  ): Promise<MarketPairRecord | null> {
    const result = await executor.execute<MarketPairRow>(sql`
      SELECT
        mp.pair_id,
        mp.base_currency_id,
        mp.quote_currency_id,
        mp.symbol,
        mp.price_scale,
        mp.amount_scale,
        mp.min_order_amount,
        mp.maker_fee_rate,
        mp.taker_fee_rate,
        mp.is_active,
        mp.created_at,
        mp.created_at AS updated_at,
        bc.symbol AS base_currency_symbol,
        bc.name AS base_currency_name,
        qc.symbol AS quote_currency_symbol,
        qc.name AS quote_currency_name
      FROM market_pairs mp
      INNER JOIN currencies bc ON bc.currency_id = mp.base_currency_id
      INNER JOIN currencies qc ON qc.currency_id = mp.quote_currency_id
      WHERE mp.pair_id = ${String(id)}
      LIMIT 1
    `);
    return result.rows[0] ? this.mapRowToRecord(result.rows[0]) : null;
  }

  async findBySymbol(symbol: string): Promise<MarketPairRecord | null> {
    const result = await this.db.execute<MarketPairRow>(sql`
      SELECT
        mp.pair_id,
        mp.base_currency_id,
        mp.quote_currency_id,
        mp.symbol,
        mp.price_scale,
        mp.amount_scale,
        mp.min_order_amount,
        mp.maker_fee_rate,
        mp.taker_fee_rate,
        mp.is_active,
        mp.created_at,
        mp.created_at AS updated_at,
        bc.symbol AS base_currency_symbol,
        bc.name AS base_currency_name,
        qc.symbol AS quote_currency_symbol,
        qc.name AS quote_currency_name
      FROM market_pairs mp
      INNER JOIN currencies bc ON bc.currency_id = mp.base_currency_id
      INNER JOIN currencies qc ON qc.currency_id = mp.quote_currency_id
      WHERE UPPER(mp.symbol) = ${symbol.toUpperCase()}
      LIMIT 1
    `);
    return result.rows[0] ? this.mapRowToRecord(result.rows[0]) : null;
  }

  async findByCurrencies(
    baseCurrencyId: number,
    quoteCurrencyId: number,
  ): Promise<MarketPairRecord | null> {
    const result = await this.db.execute<MarketPairRow>(sql`
      SELECT
        mp.pair_id,
        mp.base_currency_id,
        mp.quote_currency_id,
        mp.symbol,
        mp.price_scale,
        mp.amount_scale,
        mp.min_order_amount,
        mp.maker_fee_rate,
        mp.taker_fee_rate,
        mp.is_active,
        mp.created_at,
        mp.created_at AS updated_at,
        bc.symbol AS base_currency_symbol,
        bc.name AS base_currency_name,
        qc.symbol AS quote_currency_symbol,
        qc.name AS quote_currency_name
      FROM market_pairs mp
      INNER JOIN currencies bc ON bc.currency_id = mp.base_currency_id
      INNER JOIN currencies qc ON qc.currency_id = mp.quote_currency_id
      WHERE mp.base_currency_id = ${String(baseCurrencyId)} AND mp.quote_currency_id = ${String(quoteCurrencyId)}
      LIMIT 1
    `);
    return result.rows[0] ? this.mapRowToRecord(result.rows[0]) : null;
  }

  async findAll(
    page: number = 1,
    limit: number = 10,
    includeInactive: boolean = false,
  ): Promise<{ data: MarketPairRecord[]; total: number; page: number; limit: number }> {
    return this.findWithPagination(page, limit, { includeInactive });
  }

  async findWithPagination(
    page: number = 1,
    limit: number = 10,
    options?: Record<string, unknown>,
  ): Promise<{ data: MarketPairRecord[]; total: number; page: number; limit: number }> {
    const skip = calcSkip(page, limit);
    const filters = (options ?? {}) as MarketPaginationOptions;
    const includeInactive = filters.includeInactive ?? false;
    const sortBy = filters.sortBy ?? 'symbol';
    const sortOrder = filters.sortOrder === 'desc' ? 'DESC' : 'ASC';

    const conditions = [];

    if (!includeInactive) {
      conditions.push(sql`mp.is_active = TRUE`);
    }

    const search = filters.search?.trim();
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        sql`(mp.symbol ILIKE ${pattern} OR bc.symbol ILIKE ${pattern} OR qc.symbol ILIKE ${pattern} OR bc.name ILIKE ${pattern} OR qc.name ILIKE ${pattern})`,
      );
    }

    if (filters.baseSymbol?.trim()) {
      conditions.push(sql`UPPER(bc.symbol) = ${filters.baseSymbol.trim().toUpperCase()}`);
    }

    if (filters.quoteSymbol?.trim()) {
      conditions.push(sql`UPPER(qc.symbol) = ${filters.quoteSymbol.trim().toUpperCase()}`);
    }

    const normalizedQuoteSymbols = (filters.quoteSymbols ?? [])
      .map((item: string) => item.trim().toUpperCase())
      .filter(Boolean);
    if (normalizedQuoteSymbols.length > 0) {
      conditions.push(sql`UPPER(qc.symbol) = ANY(${normalizedQuoteSymbols})`);
    }

    const whereSql = conditions.length > 0 ? sql.join(conditions, sql.raw(' AND ')) : undefined;
    const orderSql = this.resolveOrderBy(sortBy, sortOrder);

    const countResult = await this.db.execute<{ total: number }>(sql`
      SELECT COUNT(*)::int AS total
        FROM market_pairs mp
        INNER JOIN currencies bc ON bc.currency_id = mp.base_currency_id
        INNER JOIN currencies qc ON qc.currency_id = mp.quote_currency_id
        ${whereSql ? sql`WHERE ${whereSql}` : sql``}
    `);

    const result = await this.db.execute<MarketPairRow>(sql`
      SELECT
        mp.pair_id,
        mp.base_currency_id,
        mp.quote_currency_id,
        mp.symbol,
        mp.price_scale,
        mp.amount_scale,
        mp.min_order_amount,
        mp.maker_fee_rate,
        mp.taker_fee_rate,
        mp.is_active,
        mp.created_at,
        mp.created_at AS updated_at,
        bc.symbol AS base_currency_symbol,
        bc.name AS base_currency_name,
        qc.symbol AS quote_currency_symbol,
        qc.name AS quote_currency_name
      FROM market_pairs mp
      INNER JOIN currencies bc ON bc.currency_id = mp.base_currency_id
      INNER JOIN currencies qc ON qc.currency_id = mp.quote_currency_id
      ${whereSql ? sql`WHERE ${whereSql}` : sql``}
      ${sql.raw(orderSql)}
      LIMIT ${limit} OFFSET ${skip}
    `);

    return {
      data: result.rows.map((row) => this.mapRowToRecord(row)),
      total: Number(countResult.rows[0]?.total ?? 0),
      page,
      limit,
    };
  }

  async findActive(): Promise<MarketPairRecord[]> {
    const result = await this.db.execute<MarketPairRow>(sql`
      SELECT
        mp.pair_id,
        mp.base_currency_id,
        mp.quote_currency_id,
        mp.symbol,
        mp.price_scale,
        mp.amount_scale,
        mp.min_order_amount,
        mp.maker_fee_rate,
        mp.taker_fee_rate,
        mp.is_active,
        mp.created_at,
        mp.created_at AS updated_at,
        bc.symbol AS base_currency_symbol,
        bc.name AS base_currency_name,
        qc.symbol AS quote_currency_symbol,
        qc.name AS quote_currency_name
      FROM market_pairs mp
      INNER JOIN currencies bc ON bc.currency_id = mp.base_currency_id
      INNER JOIN currencies qc ON qc.currency_id = mp.quote_currency_id
      WHERE mp.is_active = TRUE
      ORDER BY mp.symbol ASC
    `);
    return result.rows.map((row) => this.mapRowToRecord(row));
  }

  async pairExists(
    baseCurrencyId: string,
    quoteCurrencyId: string,
    excludePairId?: string,
  ): Promise<boolean> {
    const result = await this.db.execute<{ exists: boolean }>(sql`
      SELECT EXISTS(
        SELECT 1
          FROM market_pairs
         WHERE base_currency_id = ${baseCurrencyId}
           AND quote_currency_id = ${quoteCurrencyId}
           AND (${excludePairId ?? null}::text IS NULL OR pair_id <> ${excludePairId ?? null})
      ) AS exists
    `);
    return result.rows[0]?.exists === true;
  }

  async symbolExists(symbol: string, excludePairId?: string): Promise<boolean> {
    const result = await this.db.execute<{ exists: boolean }>(sql`
      SELECT EXISTS(
        SELECT 1
          FROM market_pairs
         WHERE UPPER(symbol) = ${symbol.toUpperCase()}
           AND (${excludePairId ?? null}::text IS NULL OR pair_id <> ${excludePairId ?? null})
      ) AS exists
    `);
    return result.rows[0]?.exists === true;
  }

  async getOrderBook(
    pairId: string,
    limit: number = 20,
  ): Promise<{ bids: OrderBookLevel[]; asks: OrderBookLevel[] }> {
    const bidsResult = await this.db.execute<{ price: string; amount: string; orders: number }>(sql`
      SELECT
        o.price::text AS price,
        SUM((o.amount::numeric - COALESCE(o.filled_amount::numeric, 0)))::text AS amount,
        COUNT(*)::int AS orders
      FROM orders o
      WHERE o.pair_id = ${pairId}
        AND o.side = 'BUY'
        AND o.status IN ('OPEN', 'PARTIAL')
        AND o.price IS NOT NULL
        AND (o.amount::numeric - COALESCE(o.filled_amount::numeric, 0)) > 0
      GROUP BY o.price
      ORDER BY o.price DESC
      LIMIT ${limit}
    `);

    const asksResult = await this.db.execute<{ price: string; amount: string; orders: number }>(sql`
      SELECT
        o.price::text AS price,
        SUM((o.amount::numeric - COALESCE(o.filled_amount::numeric, 0)))::text AS amount,
        COUNT(*)::int AS orders
      FROM orders o
      WHERE o.pair_id = ${pairId}
        AND o.side = 'SELL'
        AND o.status IN ('OPEN', 'PARTIAL')
        AND o.price IS NOT NULL
        AND (o.amount::numeric - COALESCE(o.filled_amount::numeric, 0)) > 0
      GROUP BY o.price
      ORDER BY o.price ASC
      LIMIT ${limit}
    `);

    const mapLevel = (row: { price: string; amount: string; orders: number }): OrderBookLevel => ({
      price: String(row.price ?? '0'),
      amount: String(row.amount ?? '0'),
      orders: Number(row.orders ?? 0),
    });

    return {
      bids: bidsResult.rows.map(mapLevel),
      asks: asksResult.rows.map(mapLevel),
    };
  }

  async getTicker(pairId: string): Promise<IMarketTickerData> {
    const result = await this.db.execute<{
      last_price: string;
      open_24h: string;
      high_24h: string;
      low_24h: string;
      volume_24h: string;
      quote_volume_24h: string;
      best_bid: string;
      best_ask: string;
    }>(sql`
      WITH recent_trades AS (
          SELECT t.*
            FROM trades t
           WHERE t.pair_id = ${pairId}
             AND t.created_at >= NOW() - INTERVAL '24 hours'
      ),
      latest_trade AS (
        SELECT price::text AS last_price
          FROM trades
         WHERE pair_id = ${pairId}
         ORDER BY created_at DESC
         LIMIT 1
      ),
      open_trade AS (
        SELECT price::text AS open_24h
          FROM recent_trades
         ORDER BY created_at ASC
         LIMIT 1
      ),
      recent_stats AS (
        SELECT
          COALESCE(MAX(price), 0)::text AS high_24h,
          COALESCE(MIN(price), 0)::text AS low_24h,
          COALESCE(SUM(amount), 0)::text AS volume_24h,
          COALESCE(SUM(price * amount), 0)::text AS quote_volume_24h
        FROM recent_trades
      ),
      book AS (
        SELECT
          (SELECT MAX(price)::text FROM orders WHERE pair_id = ${pairId} AND side = 'BUY' AND status IN ('OPEN', 'PARTIAL') AND price IS NOT NULL) AS best_bid,
          (SELECT MIN(price)::text FROM orders WHERE pair_id = ${pairId} AND side = 'SELL' AND status IN ('OPEN', 'PARTIAL') AND price IS NOT NULL) AS best_ask
      )
      SELECT
        COALESCE((SELECT last_price FROM latest_trade), '0') AS last_price,
        COALESCE((SELECT open_24h FROM open_trade), COALESCE((SELECT last_price FROM latest_trade), '0')) AS open_24h,
        COALESCE((SELECT high_24h FROM recent_stats), '0') AS high_24h,
        COALESCE((SELECT low_24h FROM recent_stats), '0') AS low_24h,
        COALESCE((SELECT volume_24h FROM recent_stats), '0') AS volume_24h,
        COALESCE((SELECT quote_volume_24h FROM recent_stats), '0') AS quote_volume_24h,
        COALESCE((SELECT best_bid FROM book), '0') AS best_bid,
        COALESCE((SELECT best_ask FROM book), '0') AS best_ask
    `);

    const row = result.rows[0] ?? ({} as (typeof result.rows)[number]);
    const lastPrice = String(row.last_price ?? '0');
    const open24h = String(row.open_24h ?? lastPrice);
    const changeAmount = Number(lastPrice) - Number(open24h);
    const changePercent =
      Number(open24h) > 0 ? ((changeAmount / Number(open24h)) * 100).toFixed(2) : '0';

    return {
      lastPrice,
      open24h,
      high24h: String(row.high_24h ?? '0'),
      low24h: String(row.low_24h ?? '0'),
      volume24h: String(row.volume_24h ?? '0'),
      quoteVolume24h: String(row.quote_volume_24h ?? '0'),
      change24h: changePercent,
      changeAmount24h: changeAmount.toFixed(18),
      bestBid: String(row.best_bid ?? '0'),
      bestAsk: String(row.best_ask ?? '0'),
    };
  }

  async getRecentTrades(pairId: string, limit: number = 50): Promise<TradeRecord[]> {
    const result = await this.db.execute<TradeRow>(sql`
      SELECT
        t.trade_id,
        t.pair_id,
        t.taker_order_id,
        t.maker_order_id,
        t.price,
        t.amount,
        t.taker_fee,
        t.maker_fee,
        t.fee_currency_id,
        t.created_at,
        o.side AS taker_side
      FROM trades t
      INNER JOIN orders o ON o.order_id = t.taker_order_id
      WHERE t.pair_id = ${pairId}
      ORDER BY t.created_at DESC
      LIMIT ${limit}
    `);
    return result.rows.map((row) => this.mapTradeRow(row));
  }

  async create(entity: MarketPairInput): Promise<MarketPairRecord> {
    const pairId = entity.pair_id ?? newUuid();
    await this.insertPair(this.db, pairId, entity);
    const createdPair = await this.findById(pairId);
    if (!createdPair) {
      throw new Error('Failed to fetch created market pair');
    }
    return createdPair;
  }

  async createWithinTransaction(
    ctx: TransactionContext,
    entity: MarketPairInput,
  ): Promise<MarketPairRecord> {
    const tx = getTransaction(ctx);
    const pairId = entity.pair_id ?? newUuid();
    await this.insertPair(tx, pairId, entity);
    const createdPair = await this.findByIdUsingExecutor(tx, pairId);
    if (!createdPair) {
      throw new Error('Failed to fetch created market pair');
    }
    return createdPair;
  }

  async update(id: number | string, entity: MarketPairInput): Promise<MarketPairRecord> {
    await this.updatePair(this.db, id, entity);
    const updatedPair = await this.findById(id);
    if (!updatedPair) {
      throw new Error(`Market pair with id ${id} not found after update`);
    }
    return updatedPair;
  }

  async updateWithinTransaction(
    ctx: TransactionContext,
    id: number | string,
    entity: MarketPairInput,
  ): Promise<MarketPairRecord> {
    const tx = getTransaction(ctx);
    await this.updatePair(tx, id, entity);
    const updatedPair = await this.findByIdUsingExecutor(tx, id);
    if (!updatedPair) {
      throw new Error(`Market pair with id ${id} not found after update`);
    }
    return updatedPair;
  }

  async delete(id: number | string): Promise<void> {
    await this.db.delete(marketPairs).where(eq(marketPairs.pair_id, String(id)));
  }

  private async insertPair(
    executor: DbExecutor,
    pairId: string,
    entity: MarketPairInput,
  ): Promise<void> {
    await executor.insert(marketPairs).values({
      pair_id: pairId,
      base_currency_id: entity.base_currency_id ?? '',
      quote_currency_id: entity.quote_currency_id ?? '',
      symbol: entity.symbol ? entity.symbol.toUpperCase() : '',
      price_scale: entity.price_scale ?? 2,
      amount_scale: entity.amount_scale ?? 6,
      min_order_amount: entity.min_order_amount ?? '0.0001',
      maker_fee_rate: entity.maker_fee_rate ?? '0.001',
      taker_fee_rate: entity.taker_fee_rate ?? '0.001',
      is_active: entity.is_active ?? true,
    });
  }

  private async updatePair(
    executor: DbExecutor,
    id: number | string,
    entity: MarketPairInput,
  ): Promise<void> {
    const patch: Partial<typeof marketPairs.$inferInsert> = {};

    if (entity.base_currency_id !== undefined) {
      patch.base_currency_id = entity.base_currency_id ?? '';
    }
    if (entity.quote_currency_id !== undefined) {
      patch.quote_currency_id = entity.quote_currency_id ?? '';
    }
    if (entity.symbol !== undefined) {
      patch.symbol = entity.symbol ? entity.symbol.toUpperCase() : '';
    }
    if (entity.price_scale !== undefined) {
      patch.price_scale = entity.price_scale;
    }
    if (entity.amount_scale !== undefined) {
      patch.amount_scale = entity.amount_scale;
    }
    if (entity.min_order_amount !== undefined) {
      patch.min_order_amount = entity.min_order_amount ?? '';
    }
    if (entity.maker_fee_rate !== undefined) {
      patch.maker_fee_rate = entity.maker_fee_rate ?? '';
    }
    if (entity.taker_fee_rate !== undefined) {
      patch.taker_fee_rate = entity.taker_fee_rate ?? '';
    }
    if (entity.is_active !== undefined) {
      patch.is_active = entity.is_active;
    }

    if (Object.keys(patch).length === 0) {
      return;
    }

    await executor
      .update(marketPairs)
      .set(patch)
      .where(eq(marketPairs.pair_id, String(id)));
  }

  private resolveOrderBy(sortBy: MarketSortBy, sortOrder: 'ASC' | 'DESC'): string {
    switch (sortBy) {
      case 'base':
        return `ORDER BY bc.symbol ${sortOrder}, qc.symbol ASC, mp.symbol ASC`;
      case 'quote':
        return `ORDER BY qc.symbol ${sortOrder}, bc.symbol ASC, mp.symbol ASC`;
      case 'createdAt':
        return `ORDER BY mp.created_at ${sortOrder}, mp.symbol ASC`;
      default:
        return `ORDER BY mp.symbol ${sortOrder}`;
    }
  }

  private mapRowToRecord(row: MarketPairRow): MarketPairRecord {
    const isActive = row.is_active === true || row.is_active === 1;
    const record: MarketPairRecord = {
      pair_id: String(row.pair_id ?? ''),
      base_currency_id: String(row.base_currency_id ?? ''),
      quote_currency_id: String(row.quote_currency_id ?? ''),
      symbol: String(row.symbol ?? ''),
      price_scale: Number(row.price_scale ?? 2),
      amount_scale: Number(row.amount_scale ?? 6),
      min_order_amount: String(row.min_order_amount ?? '0.0001'),
      maker_fee_rate: String(row.maker_fee_rate ?? '0.001'),
      taker_fee_rate: String(row.taker_fee_rate ?? '0.001'),
      is_active: isActive,
      status: isActive ? 'ACTIVE' : 'INACTIVE',
      created_at: row.created_at,
      updated_at: row.updated_at ?? row.created_at,
    };
    if (row.base_currency_symbol || row.quote_currency_symbol) {
      record.base_currency = {
        currency_id: String(row.base_currency_id ?? ''),
        symbol: String(row.base_currency_symbol ?? ''),
        name: String(row.base_currency_name ?? ''),
      };
      record.quote_currency = {
        currency_id: String(row.quote_currency_id ?? ''),
        symbol: String(row.quote_currency_symbol ?? ''),
        name: String(row.quote_currency_name ?? ''),
      };
    }
    return record;
  }

  private mapTradeRow(row: TradeRow): TradeRecord {
    return {
      trade_id: String(row.trade_id ?? ''),
      pair_id: String(row.pair_id ?? ''),
      taker_order_id: String(row.taker_order_id ?? ''),
      maker_order_id: String(row.maker_order_id ?? ''),
      price: String(row.price ?? '0'),
      amount: String(row.amount ?? '0'),
      taker_fee: String(row.taker_fee ?? '0'),
      maker_fee: String(row.maker_fee ?? '0'),
      fee_currency_id: String(row.fee_currency_id ?? ''),
      created_at: row.created_at,
      taker_side: row.taker_side ?? 'BUY',
    };
  }
}
