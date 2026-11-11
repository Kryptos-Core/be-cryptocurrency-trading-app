import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  index,
  integer,
  jsonb,
  pgTable,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { numeric3618, timestamp6 } from './column-helpers';
import {
  linkedWalletsStatusEnum,
  onchainTransactionsAssetEnum,
  onchainTransactionsStatusEnum,
  onchainTransactionsTypeEnum,
  transactionWalletsChainEnum,
} from './enums';
import { users } from './users';

export const linkedWallets = pgTable(
  'linked_wallets',
  {
    link_id: char('link_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    chain: transactionWalletsChainEnum('chain').notNull(),
    address: varchar('address', { length: 255 }).notNull(),
    label: varchar('label', { length: 100 }),
    status: linkedWalletsStatusEnum('status').notNull().default('PENDING'),
    linked_at: timestamp6('linked_at'),
    created_at: timestamp6('created_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_linked_wallet_user_chain_addr: uniqueIndex('uk_linked_wallet_user_chain_addr').on(
      table.user_id,
      table.chain,
      table.address,
    ),
    idx_linked_wallet_user: index('idx_linked_wallet_user').on(table.user_id, table.status),
  }),
);

export const onchainTransactions = pgTable(
  'onchain_transactions',
  {
    tx_id: char('tx_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 }).references(() => users.user_id, {
      onDelete: 'cascade',
    }),
    linked_wallet_id: char('linked_wallet_id', { length: 36 }).references(
      () => linkedWallets.link_id,
      {
        onDelete: 'set null',
      },
    ),
    treasury_operation_id: char('treasury_operation_id', { length: 36 }),
    chain: transactionWalletsChainEnum('chain').notNull(),
    type: onchainTransactionsTypeEnum('type').notNull(),
    asset: onchainTransactionsAssetEnum('asset').notNull().default('NATIVE'),
    tx_hash: varchar('tx_hash', { length: 255 }),
    log_index: integer('log_index').notNull().default(0),
    from_address: varchar('from_address', { length: 255 }),
    to_address: varchar('to_address', { length: 255 }).notNull(),
    amount: numeric3618('amount').notNull(),
    confirmations: integer('confirmations').notNull().default(0),
    status: onchainTransactionsStatusEnum('status').notNull().default('PENDING'),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    confirmed_at: timestamp6('confirmed_at'),
    credited_currency_id: char('credited_currency_id', { length: 36 }),
    credited_amount: numeric3618('credited_amount'),
    conversion_rate: numeric3618('conversion_rate'),
    high_risk_flag: varchar('high_risk_flag', { length: 100 }),
    risk_flags_set_at: timestamp6('risk_flags_set_at'),
  },
  (table) => ({
    uk_onchain_tx_chain_hash_log: uniqueIndex('uk_onchain_tx_chain_hash_log').on(
      table.chain,
      table.tx_hash,
      table.log_index,
    ),
    idx_onchain_tx_user: index('idx_onchain_tx_user').on(table.user_id, table.type, table.status),
    idx_onchain_tx_created: index('idx_onchain_tx_created').on(table.user_id, table.created_at),
    idx_onchain_tx_treasury_operation: index('idx_onchain_tx_treasury_operation').on(
      table.treasury_operation_id,
    ),
    idx_onchain_tx_asset: index('idx_onchain_tx_asset').on(table.asset),
    idx_onchain_tx_high_risk_flag: index('idx_onchain_tx_high_risk_flag')
      .on(table.high_risk_flag)
      .where(sql`${table.high_risk_flag} is not null`),
  }),
);

export const depositMatchRequests = pgTable(
  'deposit_match_requests',
  {
    match_id: char('match_id', { length: 36 }).primaryKey(),
    tx_id: char('tx_id', { length: 36 }).notNull(),
    requested_user_id: char('requested_user_id', { length: 36 }).notNull(),
    proposer_id: char('proposer_id', { length: 36 }).notNull(),
    proposer_role: varchar('proposer_role', { length: 50 }).notNull(),
    approver_id: char('approver_id', { length: 36 }),
    approver_role: varchar('approver_role', { length: 50 }),
    status: varchar('status', { length: 32 }).notNull().default('PENDING'),
    idempotency_key: varchar('idempotency_key', { length: 64 }).notNull(),
    proposed_at: timestamp6('proposed_at').notNull().defaultNow(),
    resolved_at: timestamp6('resolved_at'),
    audit_log: jsonb('audit_log').notNull().default(sql`'[]'::jsonb`),
  },
  (table) => ({
    uk_deposit_match_tx: uniqueIndex('uk_deposit_match_tx').on(table.tx_id),
    idx_deposit_match_proposer_date: index('idx_deposit_match_proposer_date').on(
      table.proposer_id,
      table.proposed_at,
    ),
    idx_deposit_match_approver_date: index('idx_deposit_match_approver_date').on(
      table.approver_id,
      table.resolved_at,
    ),
  }),
);

export const depositWatcherCursors = pgTable(
  'deposit_watcher_cursors',
  {
    chain: varchar('chain', { length: 64 }).primaryKey(),
    // `mode: 'number'` — matches the Postgres `bigint` column in the baseline
    // migration. The repository reads/writes the value as a string, so the
    // 2^53 boundary is handled at the repository boundary, not by the schema.
    cursor_value: bigint('cursor_value', { mode: 'number' }).notNull().default(0),
    cursor_kind: varchar('cursor_kind', { length: 32 }).notNull().default('TIMESTAMP_MS'),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_deposit_watcher_cursors_updated_at: index('idx_deposit_watcher_cursors_updated_at').on(
      table.updated_at,
    ),
  }),
);
