import {
  boolean,
  char,
  integer,
  pgTable,
  smallint,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { numeric3618 } from './column-helpers';

export const currencies = pgTable(
  'currencies',
  {
    currency_id: char('currency_id', { length: 36 }).primaryKey(),
    symbol: varchar('symbol', { length: 16 }).notNull(),
    name: varchar('name', { length: 64 }).notNull(),
    precision_scale: smallint('precision_scale').notNull().default(8),
    min_withdraw: numeric3618('min_withdraw').notNull().default('0'),
    is_tradable: boolean('is_tradable').notNull().default(true),
    is_active: boolean('is_active').notNull().default(true),
  },
  (table) => ({
    uk_currency_symbol: uniqueIndex('uk_currency_symbol').on(table.symbol),
  }),
);

export const currencyNetworks = pgTable(
  'currency_networks',
  {
    network_id: char('network_id', { length: 36 }).primaryKey(),
    currency_id: char('currency_id', { length: 36 })
      .notNull()
      .references(() => currencies.currency_id, { onDelete: 'cascade' }),
    network_code: varchar('network_code', { length: 32 }).notNull(),
    deposit_enabled: boolean('deposit_enabled').notNull().default(true),
    withdraw_enabled: boolean('withdraw_enabled').notNull().default(true),
    min_confirmations: integer('min_confirmations').notNull().default(12),
    withdraw_fee: numeric3618('withdraw_fee').notNull().default('0'),
  },
  (table) => ({
    uk_currency_network: uniqueIndex('uk_currency_network').on(
      table.currency_id,
      table.network_code,
    ),
  }),
);
