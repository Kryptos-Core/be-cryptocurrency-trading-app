/**
 * Port for warming Redis caches that hold currency catalog projections.
 *
 * The currencies context owns the cache shape and TTL. Other bounded
 * contexts (e.g. exchange sync) inject this port to repopulate caches
 * after bulk writes, without depending on currencies/application.
 */
export interface CurrencyCatalogWarmingPort {
  warmActive(): Promise<void>;
  warmTradable(): Promise<void>;
}

export const CURRENCY_CATALOG_WARMING = Symbol('CURRENCY_CATALOG_WARMING');
