import { Injectable } from '@nestjs/common';
import { GetCurrenciesQuery } from '../../application/queries/get-currencies.query';
import type { CurrencyCatalogWarmingPort } from '../../domain/ports/currency-catalog-warming.port';

/**
 * Adapter that wraps `GetCurrenciesQuery` to expose Redis cache warming
 * through the `CurrencyCatalogWarmingPort`. Allows other contexts to
 * repopulate currency caches without importing currencies/application.
 */
@Injectable()
export class CurrencyCatalogWarmingAdapter implements CurrencyCatalogWarmingPort {
  constructor(private readonly getCurrenciesQuery: GetCurrenciesQuery) {}

  async warmActive(): Promise<void> {
    await this.getCurrenciesQuery.getActive();
  }

  async warmTradable(): Promise<void> {
    await this.getCurrenciesQuery.getTradable();
  }
}
