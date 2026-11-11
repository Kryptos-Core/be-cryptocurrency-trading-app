import { bigint, char, index, integer, pgTable, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { numeric3618, timestamp6 } from './column-helpers';
import { currencies, currencyNetworks } from './currencies';
import { withdrawalsStatusEnum } from './enums';
import { users } from './users';

export const deposits = pgTable(
  'deposits',
  {
    deposit_id: char('deposit_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    currency_id: char('currency_id', { length: 36 })
      .notNull()
      .references(() => currencies.currency_id, { onDelete: 'restrict' }),
    network_id: char('network_id', { length: 36 }).references(() => currencyNetworks.network_id, {
      onDelete: 'set null',
    }),
    amount: numeric3618('amount').notNull(),
    tx_hash: varchar('tx_hash', { length: 255 }).notNull(),
    confirmations: integer('confirmations').notNull().default(0),
    status: varchar('status', { length: 32 }).notNull().default('PENDING'),
    detected_at: timestamp6('detected_at').notNull().defaultNow(),
    credited_at: timestamp6('credited_at'),
  },
  (table) => ({
    uk_deposit_tx: uniqueIndex('uk_deposit_tx').on(table.currency_id, table.tx_hash),
    idx_deposit_user: index('idx_deposit_user').on(table.user_id, table.status),
  }),
);

export const withdrawals = pgTable(
  'withdrawals',
  {
    withdraw_id: char('withdraw_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    currency_id: char('currency_id', { length: 36 })
      .notNull()
      .references(() => currencies.currency_id, { onDelete: 'restrict' }),
    network_id: char('network_id', { length: 36 }).references(() => currencyNetworks.network_id, {
      onDelete: 'set null',
    }),
    amount: numeric3618('amount').notNull(),
    fee: numeric3618('fee').notNull().default('0'),
    to_address: varchar('to_address', { length: 255 }).notNull(),
    tx_hash: varchar('tx_hash', { length: 255 }),
    status: withdrawalsStatusEnum('status').notNull().default('REQUESTED'),
    idempotency_key: varchar('idempotency_key', { length: 64 }).notNull(),
    requested_at: timestamp6('requested_at').notNull().defaultNow(),
    processed_at: timestamp6('processed_at'),
  },
  (table) => ({
    uk_withdraw_idem: uniqueIndex('uk_withdraw_idem').on(table.user_id, table.idempotency_key),
    idx_withdraw_user: index('idx_withdraw_user').on(table.user_id, table.status),
  }),
);

export const fiatDeposits = pgTable(
  'fiat_deposits',
  {
    deposit_id: char('deposit_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    amount: numeric3618('amount').notNull(),
    status: varchar('status', { length: 20 }).notNull().default('PENDING'),
    order_code: bigint('order_code', { mode: 'number' }).notNull(),
    checkout_url: varchar('checkout_url', { length: 512 }),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_fiat_deposits_user: index('idx_fiat_deposits_user').on(table.user_id),
    idx_fiat_deposits_order_code: uniqueIndex('idx_fiat_deposits_order_code').on(table.order_code),
  }),
);
