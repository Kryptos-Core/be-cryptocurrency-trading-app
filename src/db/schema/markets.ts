import {
  boolean,
  char,
  index,
  numeric,
  pgTable,
  smallint,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { numeric3618, timestamp6 } from './column-helpers';
import { currencies } from './currencies';

export const marketPairs = pgTable(
  'market_pairs',
  {
    pair_id: char('pair_id', { length: 36 }).primaryKey(),
    base_currency_id: char('base_currency_id', { length: 36 })
      .notNull()
      .references(() => currencies.currency_id, { onDelete: 'restrict' }),
    quote_currency_id: char('quote_currency_id', { length: 36 })
      .notNull()
      .references(() => currencies.currency_id, { onDelete: 'restrict' }),
    symbol: varchar('symbol', { length: 32 }).notNull(),
    price_scale: smallint('price_scale').notNull().default(2),
    amount_scale: smallint('amount_scale').notNull().default(6),
    min_order_amount: numeric3618('min_order_amount').notNull().default('0.0001'),
    maker_fee_rate: numeric('maker_fee_rate', { precision: 10, scale: 8 })
      .notNull()
      .default('0.001'),
    taker_fee_rate: numeric('taker_fee_rate', { precision: 10, scale: 8 })
      .notNull()
      .default('0.001'),
    is_active: boolean('is_active').notNull().default(true),
    created_at: timestamp6('created_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_pair_symbol: uniqueIndex('uk_pair_symbol').on(table.symbol),
    uk_pair_base_quote: uniqueIndex('uk_pair_base_quote').on(
      table.base_currency_id,
      table.quote_currency_id,
    ),
    idx_pair_active: index('idx_pair_active').on(table.is_active),
  }),
);
