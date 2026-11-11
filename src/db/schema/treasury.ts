import {
  boolean,
  char,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { numeric3618, timestamp6 } from './column-helpers';
import {
  managedWalletsChainEnum,
  transactionWalletsChainEnum,
  transactionWalletsPurposeEnum,
  treasuryE2eConfigsChainEnum,
  treasuryMainWalletsChainEnum,
  treasuryMainWalletsStatusEnum,
  treasuryOperationsChainEnum,
  treasuryOperationsStatusEnum,
  treasuryOperationsTypeEnum,
} from './enums';
import { users } from './users';

export const managedWallets = pgTable(
  'managed_wallets',
  {
    wallet_id: char('wallet_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    chain: managedWalletsChainEnum('chain').notNull(),
    address: varchar('address', { length: 255 }).notNull(),
    public_key: varchar('public_key', { length: 255 }).notNull(),
    encrypted_private_key: text('encrypted_private_key').notNull(),
    encrypted_seed_phrase: text('encrypted_seed_phrase'),
    label: varchar('label', { length: 100 }),
    is_default_deposit: boolean('is_default_deposit').notNull().default(false),
    default_set_at: timestamp6('default_set_at'),
    is_active: boolean('is_active').notNull().default(true),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_managed_wallet_user_chain_addr: uniqueIndex('uk_managed_wallet_user_chain_addr').on(
      table.user_id,
      table.chain,
      table.address,
    ),
    idx_managed_wallet_chain_default: index('idx_managed_wallet_chain_default').on(
      table.chain,
      table.is_default_deposit,
    ),
    idx_managed_wallet_user_active: index('idx_managed_wallet_user_active').on(
      table.user_id,
      table.is_active,
    ),
  }),
);

export const transactionWallets = pgTable(
  'transaction_wallets',
  {
    wallet_id: char('wallet_id', { length: 36 }).primaryKey(),
    chain: transactionWalletsChainEnum('chain').notNull(),
    address: varchar('address', { length: 255 }).notNull(),
    purpose: transactionWalletsPurposeEnum('purpose').notNull().default('BOTH'),
    encrypted_private_key: text('encrypted_private_key').notNull(),
    label: varchar('label', { length: 100 }),
    is_active: boolean('is_active').notNull().default(true),
    is_default_user_deposit: boolean('is_default_user_deposit').notNull().default(false),
    default_set_at: timestamp6('default_set_at'),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_tx_wallet_chain_address: uniqueIndex('uk_tx_wallet_chain_address').on(
      table.chain,
      table.address,
    ),
    idx_tx_wallet_chain_purpose: index('idx_tx_wallet_chain_purpose').on(
      table.chain,
      table.purpose,
    ),
    idx_tx_wallet_chain_active: index('idx_tx_wallet_chain_active').on(
      table.chain,
      table.is_active,
    ),
  }),
);

export const treasuryMainWallets = pgTable(
  'treasury_main_wallets',
  {
    main_wallet_id: char('main_wallet_id', { length: 36 }).primaryKey(),
    chain: treasuryMainWalletsChainEnum('chain').notNull(),
    address: varchar('address', { length: 255 }).notNull(),
    encrypted_private_key: text('encrypted_private_key').notNull(),
    label: varchar('label', { length: 100 }),
    is_default: boolean('is_default').notNull().default(false),
    status: treasuryMainWalletsStatusEnum('status').notNull().default('ACTIVE'),
    created_by: char('created_by', { length: 36 }),
    approved_by: char('approved_by', { length: 36 }),
    approved_at: timestamp6('approved_at'),
    rejected_by: char('rejected_by', { length: 36 }),
    rejected_at: timestamp6('rejected_at'),
    last_rotated_at: timestamp6('last_rotated_at'),
    rotation_interval_days: integer('rotation_interval_days'),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_tmw_chain_address: uniqueIndex('uk_tmw_chain_address').on(table.chain, table.address),
    idx_tmw_chain: index('idx_tmw_chain').on(table.chain),
    idx_tmw_chain_default: index('idx_tmw_chain_default').on(table.chain, table.is_default),
    idx_tmw_status: index('idx_tmw_status').on(table.status),
  }),
);

export const treasuryOperations = pgTable(
  'treasury_operations',
  {
    operation_id: char('operation_id', { length: 36 }).primaryKey(),
    type: treasuryOperationsTypeEnum('type').notNull(),
    chain: treasuryOperationsChainEnum('chain').notNull(),
    from_wallet_id: char('from_wallet_id', { length: 36 }).references(
      () => transactionWallets.wallet_id,
      {
        onDelete: 'set null',
      },
    ),
    to_wallet_id: char('to_wallet_id', { length: 36 }).references(
      () => transactionWallets.wallet_id,
      {
        onDelete: 'set null',
      },
    ),
    amount: numeric3618('amount').notNull().default('0'),
    asset: varchar('asset', { length: 24 }).notNull().default('NATIVE'),
    tx_hash: varchar('tx_hash', { length: 255 }),
    onchain_tx_id: char('onchain_tx_id', { length: 36 }),
    status: treasuryOperationsStatusEnum('status').notNull().default('PENDING'),
    broadcast_idempotency_key: varchar('broadcast_idempotency_key', { length: 255 }),
    actor_user_id: char('actor_user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    failure_reason: varchar('failure_reason', { length: 512 }),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
    completed_at: timestamp6('completed_at'),
  },
  (table) => ({
    idx_treasury_op_chain_type_status: index('idx_treasury_op_chain_type_status').on(
      table.chain,
      table.type,
      table.status,
    ),
    idx_treasury_op_created: index('idx_treasury_op_created').on(table.created_at),
  }),
);

export const treasuryE2eConfigs = pgTable(
  'treasury_e2e_configs',
  {
    treasury_e2e_config_id: char('treasury_e2e_config_id', { length: 36 }).primaryKey(),
    environment: varchar('environment', { length: 32 }).notNull(),
    display_name: varchar('display_name', { length: 128 }).notNull(),
    api_base_url: varchar('api_base_url', { length: 512 }).notNull(),
    chain: treasuryE2eConfigsChainEnum('chain').notNull(),
    linked_wallet_id: char('linked_wallet_id', { length: 36 }),
    withdraw_amount_auto: numeric3618('withdraw_amount_auto').notNull().default('0'),
    withdraw_amount_manual: numeric3618('withdraw_amount_manual').notNull().default('0'),
    deposit_tx_hash: varchar('deposit_tx_hash', { length: 255 }),
    deposit_amount: numeric3618('deposit_amount'),
    allow_skip: boolean('allow_skip').notNull().default(true),
    health_fail_on_critical: boolean('health_fail_on_critical').notNull().default(false),
    stale_manual_minutes: integer('stale_manual_minutes').notNull().default(15),
    stale_confirming_minutes: integer('stale_confirming_minutes').notNull().default(30),
    failed_withdrawals_24h: integer('failed_withdrawals_24h').notNull().default(10),
    reconcile_pair_limit: integer('reconcile_pair_limit').notNull().default(100),
    reconciliation_threshold: numeric3618('reconciliation_threshold').notNull().default('0'),
    encrypted_secrets: text('encrypted_secrets'),
    trader_user_id: char('trader_user_id', { length: 36 }),
    risk_user_id: char('risk_user_id', { length: 36 }),
    config_version: integer('config_version').notNull().default(1),
    status: varchar('status', { length: 16 }).notNull().default('INACTIVE'),
    created_by: char('created_by', { length: 36 }).notNull(),
    updated_by: char('updated_by', { length: 36 }).notNull(),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
    activated_at: timestamp6('activated_at'),
    archived_at: timestamp6('archived_at'),
    last_health_check_at: timestamp6('last_health_check_at'),
  },
  (table) => ({
    idx_treasury_e2e_env_status: index('idx_treasury_e2e_env_status').on(
      table.environment,
      table.status,
    ),
    idx_treasury_e2e_chain: index('idx_treasury_e2e_chain').on(table.chain),
    idx_treasury_e2e_updated: index('idx_treasury_e2e_updated').on(table.updated_at),
  }),
);
