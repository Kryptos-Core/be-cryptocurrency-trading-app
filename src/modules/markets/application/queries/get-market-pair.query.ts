import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MarketPairRecord } from '@/modules/markets/contracts';
import type { MarketTickerDto } from '../../dto';
import { MarketsService } from '../../markets.service';
import { MarketReadModelRepository } from '../../repositories';

/**
 * GetMarketPairQuery - read-only query for market pair data.
 * Delegates to MarketsService; use this from controllers instead of calling the service directly.
 */
@Injectable()
export class GetMarketPairQuery {
  constructor(
    private readonly marketsService: MarketsService,
    private readonly config: ConfigService,
    private readonly marketReadModelRepository: MarketReadModelRepository,
  ) {}

  private readProjectionEnabled(): boolean {
    const v = (this.config.get<string>('READ_MARKETS_FROM_PROJECTION') ?? '').trim().toLowerCase();
    return v === 'true' || v === '1' || v === 'yes';
  }

  async findAll(params: {
    page?: number;
    limit?: number;
    includeInactive?: boolean;
    includeTickers?: boolean;
    search?: string | null;
    baseSymbol?: string | null;
    quoteSymbol?: string | null;
    quoteSymbols?: string | null;
    sortBy?: string | null;
    sortOrder?: string | null;
    fuzzySearch?: boolean;
  }): Promise<{
    pairs: MarketPairRecord[];
    total: number;
    page: number;
    limit: number;
    tickers?: MarketTickerDto[];
  }> {
    const page = params.page ?? 1;
    const limit = params.limit ?? 10;
    const includeTickers = params.includeTickers ?? false;

    if (
      this.readProjectionEnabled() &&
      !includeTickers &&
      !(params.search ?? '').trim() &&
      !(params.baseSymbol ?? '').trim() &&
      !(params.quoteSymbol ?? '').trim() &&
      !(params.quoteSymbols ?? '').trim() &&
      !(params.sortBy ?? '').trim()
    ) {
      const { pairs, total } = await this.marketReadModelRepository.findPairsPaginated({
        page,
        limit,
        includeInactive: params.includeInactive ?? false,
        sortOrder: (params.sortOrder ?? 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc',
      });
      return { pairs, total, page, limit };
    }

    return this.marketsService.findAll(
      page,
      limit,
      params.includeInactive ?? false,
      params.includeTickers ?? false,
      params.search ?? null,
      params.baseSymbol ?? null,
      params.quoteSymbol ?? null,
      params.quoteSymbols ?? null,
      params.sortBy ?? null,
      params.sortOrder ?? null,
      params.fuzzySearch ?? false,
    );
  }

  async findOne(pairId: string): Promise<MarketPairRecord> {
    return this.marketsService.findOne(pairId);
  }

  async findBySymbol(symbol: string): Promise<MarketPairRecord> {
    return this.marketsService.findBySymbol(symbol);
  }

  async findActive(): Promise<MarketPairRecord[]> {
    return this.marketsService.findActive();
  }
}
