import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { asc, count, desc, eq, sql } from 'drizzle-orm';
import { CORE_DB, MARKET_TS_DB, type CoreDb } from '@/db/db.provider';
import { readMarketOhlcv, readMarketPairs, readMarketTickers, readMarketTrades } from '@/db/schema/read-models';
import type { MarketPairRecord } from '@/modules/markets/contracts';
import type { MarketRecentTradeResponse } from '@/modules/markets/markets.service';
import type { MarketTickerDto } from '../dto';

type TickerRow = typeof readMarketTickers.$inferSelect;
type OhlcvRow = typeof readMarketOhlcv.$inferSelect;
type PairRow = typeof readMarketPairs.$inferSelect;

@Injectable()
export class MarketReadModelRepository {
  private readonly marketReadSource: string;
  private readonly marketTsEnabled: boolean;

  constructor(
    private readonly configService: ConfigService,
    @Inject(CORE_DB) private readonly db: CoreDb,
    @Optional() @Inject(MARKET_TS_DB) private readonly marketTsDb: CoreDb | null,
  ) {
    this.marketReadSource = (this.configService.get<string>('MARKET_READ_SOURCE') ?? 'postgres')
      .trim()
      .toLowerCase();
    this.marketTsEnabled =
      String(this.configService.get<string>('MARKET_TS_ENABLED') ?? 'false')
        .trim()
        .toLowerCase() === 'true';
  }

  shouldUseReadModel(): boolean {
    return this.marketReadSource === 'timescale' && this.marketTsEnabled && !!this.marketTsDb;
  }

  async resolvePairIdBySymbol(symbol: string): Promise<string | null> {
    const rows = await this.marketTs()
      .select({ pair_id: readMarketTickers.pair_id })
      .from(readMarketTickers)
      .where(eq(readMarketTickers.symbol, symbol.toUpperCase()))
      .limit(1);
    return rows[0]?.pair_id ?? null;
  }

  async getRecentTrades(pairId: string, limit = 50): Promise<MarketRecentTradeResponse[]> {
    const rows = await this.marketTs()
      .select()
      .from(readMarketTrades)
      .where(eq(readMarketTrades.pair_id, pairId))
      .orderBy(desc(readMarketTrades.executed_at))
      .limit(limit);

    return rows.map((row) => ({
      trade_id: row.trade_id,
      pair_id: row.pair_id,
      price: row.price,
      amount: row.amount,
      side: 'BUY',
      created_at: row.executed_at,
    }));
  }

  async getRecentTradesBySymbol(symbol: string, limit = 50): Promise<MarketRecentTradeResponse[]> {
    const pairId = await this.resolvePairIdBySymbol(symbol);
    if (!pairId) return [];
    return this.getRecentTrades(pairId, limit);
  }

  async getTicker(pairId: string): Promise<MarketTickerDto | null> {
    const rows = await this.marketTs()
      .select()
      .from(readMarketTickers)
      .where(eq(readMarketTickers.pair_id, pairId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return this.mapTickerRow(row);
  }

  async getTickerBySymbol(symbol: string): Promise<MarketTickerDto | null> {
    const rows = await this.marketTs()
      .select()
      .from(readMarketTickers)
      .where(eq(readMarketTickers.symbol, symbol.toUpperCase()))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return this.mapTickerRow(row);
  }

  async getAllTickers(): Promise<MarketTickerDto[]> {
    const rows = await this.marketTs()
      .select()
      .from(readMarketTickers)
      .orderBy(asc(readMarketTickers.symbol));
    return rows.map((row) => this.mapTickerRow(row));
  }

  async getOhlcv(
    pairId: string,
    intervalSec: number,
    limit: number,
  ): Promise<
    Array<{
      pair_id: string;
      interval_sec: number;
      open_time: Date;
      open: string;
      high: string;
      low: string;
      close: string;
      volume: string;
      quote_volume: string;
      trades_count: number;
    }>
  > {
    const rows = await this.marketTs()
      .select()
      .from(readMarketOhlcv)
      .where(
        sql`${readMarketOhlcv.pair_id} = ${pairId} AND ${readMarketOhlcv.interval_sec} = ${intervalSec}`,
      )
      .orderBy(desc(readMarketOhlcv.open_time))
      .limit(limit);

    return rows.reverse().map((row) => this.mapOhlcvRow(row));
  }

  async getOhlcvBySymbol(symbol: string, intervalSec: number, limit: number) {
    const pairId = await this.resolvePairIdBySymbol(symbol);
    if (!pairId) return [];
    return this.getOhlcv(pairId, intervalSec, limit);
  }

  /**
   * Paginated market-pair lookup served from the `read_market_pairs` projection.
   */
  async findPairsPaginated(params: {
    page: number;
    limit: number;
    includeInactive?: boolean;
    sortOrder?: 'asc' | 'desc';
  }): Promise<{ pairs: MarketPairRecord[]; total: number }> {
    const where = params.includeInactive ? undefined : eq(readMarketPairs.is_active, true);
    const orderColumn = params.sortOrder === 'desc' ? desc(readMarketPairs.symbol) : asc(readMarketPairs.symbol);

    const rows = await this.db
      .select()
      .from(readMarketPairs)
      .where(where)
      .orderBy(orderColumn)
      .offset((params.page - 1) * params.limit)
      .limit(params.limit);

    const totalRows = await this.db
      .select({ value: count() })
      .from(readMarketPairs)
      .where(where);
    const total = Number(totalRows[0]?.value ?? 0);

    const pairs: MarketPairRecord[] = rows.map((row) => this.mapPairRow(row));

    return { pairs, total };
  }

  private mapTickerRow(row: TickerRow): MarketTickerDto {
    return {
      symbol: row.symbol,
      pairId: row.pair_id,
      lastPrice: row.last_price,
      high24h: row.high_24h,
      low24h: row.low_24h,
      volume24h: row.volume_24h,
      quoteVolume24h: row.volume_24h_usd,
      change24h: row.change_percent_24h,
      changeAmount24h: row.change_24h,
      bestBid: row.best_bid,
      bestAsk: row.best_ask,
      open24h: row.open_24h,
      timestamp: row.ticker_timestamp.toISOString(),
    };
  }

  private mapOhlcvRow(row: OhlcvRow) {
    return {
      pair_id: row.pair_id,
      interval_sec: row.interval_sec,
      open_time: row.open_time,
      open: row.open,
      high: row.high,
      low: row.low,
      close: row.close,
      volume: row.volume,
      quote_volume: row.quote_volume,
      trades_count: row.trades_count,
    };
  }

  private mapPairRow(row: PairRow): MarketPairRecord {
    return {
      pair_id: row.pair_id,
      symbol: row.symbol,
      base_currency_id: row.base_currency_id,
      quote_currency_id: row.quote_currency_id,
      status: row.is_active ? 'ACTIVE' : 'INACTIVE',
      amount_scale: Number(row.amount_scale ?? 6),
      price_scale: Number(row.price_scale ?? 2),
      min_order_amount: String(row.min_order_amount ?? '0.0001'),
      maker_fee_rate: String(row.maker_fee_rate ?? '0.001'),
      taker_fee_rate: String(row.taker_fee_rate ?? '0.001'),
      is_active: row.is_active,
      created_at: row.created_at ?? row.updated_at,
      updated_at: row.updated_at,
    };
  }

  /**
   * Resolve the read store handle. The TimescaleDB instance is optional, so
   * every projection read funnels through here and fails loudly when the
   * read model is not available.
   */
  private marketTs(): CoreDb {
    if (!this.marketTsDb) {
      throw new Error('MARKET_TS_DB_UNAVAILABLE');
    }
    return this.marketTsDb;
  }
}
