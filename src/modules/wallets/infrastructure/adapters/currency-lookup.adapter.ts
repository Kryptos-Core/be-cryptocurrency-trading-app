import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { currencies } from '@/db/schema/currencies';
import type { CurrencyLookupPort } from '@/modules/wallets/domain/ports';

/**
 * Infrastructure Adapter: Currency Lookup via Drizzle.
 * Provides currency symbol resolution without coupling to currencies module.
 */
@Injectable()
export class CurrencyLookupAdapter implements CurrencyLookupPort {
  private readonly logger = new Logger(CurrencyLookupAdapter.name);

  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async getSymbol(currencyId: string): Promise<string> {
    try {
      const rows = await this.db
        .select({ symbol: currencies.symbol })
        .from(currencies)
        .where(eq(currencies.currency_id, currencyId))
        .limit(1);
      return rows[0]?.symbol ?? '';
    } catch (error) {
      this.logger.error(`Failed to get currency symbol for ${currencyId}: ${error}`);
      return '';
    }
  }
}
