import type {
  CurrencyCreateInput,
  CurrencyPage,
  CurrencyRecord,
  CurrencySearchPage,
  CurrencyUpdateInput,
} from '../../contracts';

/**
 * Port: Currency Repository
 * Domain-level abstraction for currency persistence.
 * Infrastructure layer provides the concrete implementation and is responsible
 * for mapping TypeORM entities to the pure `CurrencyRecord` domain shape.
 */
export interface CurrencyRepositoryPort {
  findById(id: string): Promise<CurrencyRecord | null>;

  findBySymbol(symbol: string): Promise<CurrencyRecord | null>;

  findActive(): Promise<CurrencyRecord[]>;

  findTradable(): Promise<CurrencyRecord[]>;

  symbolExists(symbol: string, excludeCurrencyId?: string): Promise<boolean>;

  create(entity: CurrencyCreateInput): Promise<CurrencyRecord>;

  update(id: string, entity: CurrencyUpdateInput): Promise<CurrencyRecord>;

  delete(id: string): Promise<void>;

  findWithPagination(
    page: number,
    limit: number,
    options?: { includeInactive?: boolean },
  ): Promise<CurrencyPage>;

  findWithSearch(params: {
    search?: string;
    isTradable?: boolean;
    isActive?: boolean;
    includeInactive?: boolean;
    page: number;
    limit: number;
  }): Promise<CurrencySearchPage>;
}

export const CURRENCY_REPOSITORY = Symbol('CURRENCY_REPOSITORY');
