import { char, index, pgTable, uniqueIndex } from 'drizzle-orm/pg-core';
import { numeric3618, timestamp6 } from './column-helpers';
import { currencies } from './currencies';
import { walletLedgerDirectionEnum, walletLedgerRefTypeEnum } from './enums';
import { users } from './users';

export const wallets = pgTable(
  'wallets',
  {
    wallet_id: char('wallet_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    currency_id: char('currency_id', { length: 36 })
      .notNull()
      .references(() => currencies.currency_id, { onDelete: 'restrict' }),
    available: numeric3618('available').notNull().default('0'),
    frozen: numeric3618('frozen').notNull().default('0'),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_wallet_user_currency: uniqueIndex('uk_wallet_user_currency').on(
      table.user_id,
      table.currency_id,
    ),
    idx_wallet_user: index('idx_wallet_user').on(table.user_id),
  }),
);

export const walletLedgers = pgTable(
  'wallet_ledger',
  {
    ledger_id: char('ledger_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    currency_id: char('currency_id', { length: 36 })
      .notNull()
      .references(() => currencies.currency_id, { onDelete: 'cascade' }),
    wallet_id: char('wallet_id', { length: 36 })
      .notNull()
      .references(() => wallets.wallet_id, { onDelete: 'cascade' }),
    ref_type: walletLedgerRefTypeEnum('ref_type').notNull(),
    ref_id: char('ref_id', { length: 36 }).notNull(),
    direction: walletLedgerDirectionEnum('direction').notNull(),
    amount: numeric3618('amount').notNull(),
    balance_after: numeric3618('balance_after').notNull(),
    created_at: timestamp6('created_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_ledger_ref: uniqueIndex('uk_ledger_ref').on(
      table.ref_type,
      table.ref_id,
      table.user_id,
      table.currency_id,
      table.direction,
    ),
    idx_ledger_user_time: index('idx_ledger_user_time').on(table.user_id, table.created_at),
    idx_ledger_ref: index('idx_ledger_ref').on(table.ref_type, table.ref_id),
  }),
);
