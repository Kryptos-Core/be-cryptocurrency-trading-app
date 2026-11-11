import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, ilike, or, sql } from 'drizzle-orm';
import { calcSkip } from '@/common/utils/pagination.util';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { currencies } from '@/db/schema/currencies';
import type {
  CurrencyCreateInput,
  CurrencyPage,
  CurrencyRecord,
  CurrencySearchPage,
  CurrencyUpdateInput,
} from '../../contracts';
import type { CurrencyRepositoryPort } from '../../domain/ports';

type CurrencyRow = typeof currencies.$inferSelect;

@Injectable()
export class CurrencyRepository implements CurrencyRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findById(id: number | string): Promise<CurrencyRecord | null> {
    const rows = await this.db
      .select()
      .from(currencies)
      .where(eq(currencies.currency_id, String(id)))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findBySymbol(symbol: string): Promise<CurrencyRecord | null> {
    const rows = await this.db
      .select()
      .from(currencies)
      .where(sql`UPPER(${currencies.symbol}) = ${symbol.toUpperCase()}`)
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findActive(): Promise<CurrencyRecord[]> {
    const rows = await this.db
      .select()
      .from(currencies)
      .where(eq(currencies.is_active, true))
      .orderBy(asc(currencies.symbol));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findTradable(): Promise<CurrencyRecord[]> {
    const rows = await this.db
      .select()
      .from(currencies)
      .where(and(eq(currencies.is_active, true), eq(currencies.is_tradable, true)))
      .orderBy(asc(currencies.symbol));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async symbolExists(symbol: string, excludeCurrencyId?: string): Promise<boolean> {
    const rows = await this.db
      .select({
        exists: sql<boolean>`EXISTS(
          SELECT 1
            FROM currencies
           WHERE UPPER(symbol) = ${symbol.toUpperCase()}
             AND (${excludeCurrencyId ?? null}::text IS NULL OR currency_id <> ${excludeCurrencyId ?? null})
        )`,
      })
      .from(currencies)
      .limit(1);
    return rows[0]?.exists === true;
  }

  async create(entity: CurrencyCreateInput): Promise<CurrencyRecord> {
    const currencyId = entity.currency_id ?? newUuid();
    const [created] = await this.db
      .insert(currencies)
      .values({
        currency_id: currencyId,
        symbol: entity.symbol?.toUpperCase() ?? '',
        name: entity.name ?? '',
        precision_scale: entity.precision_scale ?? 8,
        min_withdraw: entity.min_withdraw ?? '0',
        is_tradable: entity.is_tradable ?? true,
        is_active: entity.is_active ?? true,
      })
      .returning();
    if (!created) throw new Error('Failed to fetch created currency');
    return this.mapRowToRecord(created);
  }

  async update(id: number | string, entity: CurrencyUpdateInput): Promise<CurrencyRecord> {
    const patch: Partial<CurrencyRow> = {};
    if (entity.symbol !== undefined) patch.symbol = entity.symbol?.toUpperCase() ?? '';
    if (entity.name !== undefined) patch.name = entity.name;
    if (entity.precision_scale !== undefined) patch.precision_scale = entity.precision_scale;
    if (entity.min_withdraw !== undefined) patch.min_withdraw = entity.min_withdraw;
    if (entity.is_tradable !== undefined) patch.is_tradable = entity.is_tradable;
    if (entity.is_active !== undefined) patch.is_active = entity.is_active;

    if (Object.keys(patch).length === 0) {
      const existing = await this.findById(id);
      if (!existing) throw new Error(`Currency with ID ${id} not found after update`);
      return existing;
    }

    const [updated] = await this.db
      .update(currencies)
      .set(patch)
      .where(eq(currencies.currency_id, String(id)))
      .returning();
    if (!updated) throw new Error(`Currency with ID ${id} not found after update`);
    return this.mapRowToRecord(updated);
  }

  async delete(id: number | string): Promise<void> {
    await this.db.delete(currencies).where(eq(currencies.currency_id, String(id)));
  }

  async findWithPagination(
    page: number = 1,
    limit: number = 10,
    options?: { includeInactive?: boolean },
  ): Promise<CurrencyPage> {
    const skip = calcSkip(page, limit);
    const includeInactive = options?.includeInactive ?? false;

    const where = includeInactive ? undefined : eq(currencies.is_active, true);

    const rows = await this.db
      .select()
      .from(currencies)
      .where(where)
      .orderBy(asc(currencies.symbol))
      .offset(skip)
      .limit(limit);

    const totalRows = await this.db
      .select({ value: count() })
      .from(currencies)
      .where(where);

    return {
      data: rows.map((row) => this.mapRowToRecord(row)),
      total: Number(totalRows[0]?.value ?? 0),
      page,
      limit,
    };
  }

  async findWithSearch(params: {
    search?: string;
    isTradable?: boolean;
    isActive?: boolean;
    includeInactive?: boolean;
    page: number;
    limit: number;
  }): Promise<CurrencySearchPage> {
    const skip = calcSkip(params.page, params.limit);
    const conditions = [];

    const search = params.search?.trim();
    if (search) {
      const pattern = `%${search.toUpperCase()}%`;
      conditions.push(
        or(
          ilike(sql`UPPER(${currencies.symbol})`, pattern),
          ilike(sql`UPPER(${currencies.name})`, pattern),
        ),
      );
    }

    if (params.isTradable !== undefined) {
      conditions.push(eq(currencies.is_tradable, params.isTradable));
    }

    if (params.isActive !== undefined) {
      conditions.push(eq(currencies.is_active, params.isActive));
    } else if (!params.includeInactive) {
      conditions.push(eq(currencies.is_active, true));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await this.db
      .select()
      .from(currencies)
      .where(where)
      .orderBy(asc(currencies.symbol))
      .offset(skip)
      .limit(params.limit);

    const totalRows = await this.db
      .select({ value: count() })
      .from(currencies)
      .where(where);

    return {
      currencies: rows.map((row) => this.mapRowToRecord(row)),
      total: Number(totalRows[0]?.value ?? 0),
      page: params.page,
      limit: params.limit,
    };
  }

  private mapRowToRecord(row: CurrencyRow): CurrencyRecord {
    return {
      currency_id: String(row.currency_id ?? ''),
      symbol: String(row.symbol ?? ''),
      name: String(row.name ?? ''),
      precision_scale: Number(row.precision_scale ?? 8),
      min_withdraw: String(row.min_withdraw ?? '0'),
      is_tradable: row.is_tradable === true,
      is_active: row.is_active === true,
    };
  }
}
