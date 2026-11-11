import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type Repository } from 'typeorm';
import { MARKET_TS_DB } from '@/config';
import { ReadMarketOhlcv } from '@/entities/read-market-ohlcv.entity';
import { ReadMarketPair } from '@/entities/read-market-pair.entity';
import { ReadMarketTicker } from '@/entities/read-market-ticker.entity';
import { ReadMarketTrade } from '@/entities/read-market-trade.entity';
import type { MarketPairRecord } from '@/modules/markets/contracts';
import type { MarketRecentTradeResponse } from '@/modules/markets/markets.service';
import type { MarketTickerDto } from '../dto';

@Injectable()
export class MarketReadModelRepository {
  private readonly marketReadSource: string;
  private readonly marketTsEnabled: boolean;

  constructor(
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    @Optional() @Inject(MARKET_TS_DB) private readonly marketTsDb: DataSource | null,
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
    const repository = this.getRepository(ReadMarketTicker);
    const row = await repository.findOne({ where: { symbol: symbol.toUpperCase() } });
    return row?.pair_id ?? null;
  }

  async getRecentTrades(pairId: string, limit = 50): Promise<MarketRecentTradeResponse[]> {
    const repository = this.getRepository(ReadMarketTrade);
    const rows = await repository.find({
      where: { pair_id: pairId },
      order: { executed_at: 'DESC' },
      take: limit,
    });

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
    const repository = this.getRepository(ReadMarketTicker);
    const row = await repository.findOne({ where: { pair_id: pairId } });
    if (!row) return null;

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

  async getTickerBySymbol(symbol: string): Promise<MarketTickerDto | null> {
    const repository = this.getRepository(ReadMarketTicker);
    const row = await repository.findOne({ where: { symbol: symbol.toUpperCase() } });
    if (!row) return null;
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

  async getAllTickers(): Promise<MarketTickerDto[]> {
    const repository = this.getRepository(ReadMarketTicker);
    const rows = await repository.find({ order: { symbol: 'ASC' } });
    return rows.map((row) => ({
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
    }));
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
    const repository = this.getRepository(ReadMarketOhlcv);
    const rows = await repository.find({
      where: { pair_id: pairId, interval_sec: intervalSec },
      order: { open_time: 'DESC' },
      take: limit,
    });

    return rows.reverse().map((row) => ({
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
    }));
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
    const repository = this.dataSource.getRepository(ReadMarketPair);
    const qb = repository.createQueryBuilder('m');

    if (!params.includeInactive) {
      qb.andWhere('m.is_active = :active', { active: true });
    }
    qb.orderBy('m.symbol', params.sortOrder === 'desc' ? 'DESC' : 'ASC');

    const total = await qb.getCount();
    qb.skip((params.page - 1) * params.limit).take(params.limit);
    const rows = await qb.getMany();

    const pairs: MarketPairRecord[] = rows.map((row) => ({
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
    }));

    return { pairs, total };
  }

  private getRepository<TEntity extends object>(entity: { new (): TEntity }): Repository<TEntity> {
    if (!this.marketTsDb) {
      throw new Error('MARKET_TS_DB_UNAVAILABLE');
    }
    return this.marketTsDb.getRepository(entity);
  }
}
