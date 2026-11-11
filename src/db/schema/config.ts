import {
  boolean,
  char,
  index,
  integer,
  numeric,
  pgTable,
  text,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { numeric3618, timestamp3, timestamp6 } from './column-helpers';
import {
  adminWalletAdjustmentsTypeEnum,
  paymentMethodConfigsStatusEnum,
  paymentMethodConfigsTypeEnum,
  systemConfigsCategoryEnum,
  systemConfigsTypeEnum,
} from './enums';
import { marketPairs } from './markets';
import { users } from './users';

export const systemConfigs = pgTable('system_configs', {
  key: varchar('key', { length: 100 }).primaryKey(),
  value: text('value').notNull(),
  type: systemConfigsTypeEnum('type').notNull().default('string'),
  category: systemConfigsCategoryEnum('category').notNull().default('core'),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),
  isReadOnly: boolean('isReadOnly').notNull().default(false),
  created_at: timestamp6('created_at').notNull().defaultNow(),
  updated_at: timestamp6('updated_at').notNull().defaultNow(),
});

export const paymentMethodConfigs = pgTable(
  'payment_method_configs',
  {
    config_id: char('config_id', { length: 36 }).primaryKey(),
    type: paymentMethodConfigsTypeEnum('type').notNull(),
    network: varchar('network', { length: 64 }).notNull(),
    display_name: varchar('display_name', { length: 128 }).notNull(),
    encrypted_config: text('encrypted_config').notNull(),
    config_version: integer('config_version').notNull().default(1),
    status: paymentMethodConfigsStatusEnum('status').notNull().default('INACTIVE'),
    grace_period_minutes: integer('grace_period_minutes').notNull().default(15),
    transition_started_at: timestamp3('transition_started_at'),
    activated_at: timestamp3('activated_at'),
    sort_order: integer('sort_order').notNull().default(0),
    created_by: char('created_by', { length: 36 }).notNull(),
    updated_by: char('updated_by', { length: 36 }).notNull(),
    created_at: timestamp3('created_at').notNull().defaultNow(),
    updated_at: timestamp3('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_pmc_type_network_status: index('idx_pmc_type_network_status').on(
      table.type,
      table.network,
      table.status,
    ),
    idx_pmc_status: index('idx_pmc_status').on(table.status),
  }),
);

export const marketMakerConfigs = pgTable(
  'market_maker_configs',
  {
    config_id: char('config_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    pair_id: char('pair_id', { length: 36 })
      .notNull()
      .references(() => marketPairs.pair_id, { onDelete: 'cascade' }),
    spread_bps: integer('spread_bps').notNull(),
    spread_alert_threshold_bps: integer('spread_alert_threshold_bps').notNull().default(0),
    order_amount: numeric3618('order_amount').notNull(),
    is_active: boolean('is_active').notNull().default(true),
    stop_loss_pct: numeric('stop_loss_pct', { precision: 10, scale: 4 }),
    max_position_base: numeric3618('max_position_base'),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_mm_cfg_user_pair: uniqueIndex('uk_mm_cfg_user_pair').on(table.user_id, table.pair_id),
    idx_mm_cfg_active: index('idx_mm_cfg_active').on(table.is_active),
  }),
);

export const adminWalletAdjustments = pgTable(
  'admin_wallet_adjustments',
  {
    adjustment_id: char('adjustment_id', { length: 36 }).primaryKey(),
    actor_user_id: char('actor_user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    target_user_id: char('target_user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    currency_id: char('currency_id', { length: 36 }).notNull(),
    amount: numeric3618('amount').notNull(),
    type: adminWalletAdjustmentsTypeEnum('type').notNull(),
    note: varchar('note', { length: 500 }),
    created_at: timestamp6('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_adj_actor: index('idx_adj_actor').on(table.actor_user_id),
    idx_adj_target: index('idx_adj_target').on(table.target_user_id),
    idx_adj_created: index('idx_adj_created').on(table.created_at),
  }),
);

export const exchangeRateAuditLogs = pgTable(
  'exchange_rate_audit_log',
  {
    audit_id: char('audit_id', { length: 36 }).primaryKey(),
    changed_by: char('changed_by', { length: 36 }).notNull(),
    action: varchar('action', { length: 32 }).notNull(),
    previous_rate: numeric('previous_rate', { precision: 20, scale: 8 }).notNull(),
    new_rate: numeric('new_rate', { precision: 20, scale: 8 }).notNull(),
    previous_spread_bps: integer('previous_spread_bps').notNull(),
    new_spread_bps: integer('new_spread_bps').notNull(),
    market_rate: numeric('market_rate', { precision: 20, scale: 8 }).notNull(),
    source: varchar('source', { length: 32 }).notNull(),
    reason: varchar('reason', { length: 255 }),
    created_at: timestamp6('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_exchange_rate_audit_changed_by: index('idx_exchange_rate_audit_changed_by').on(
      table.changed_by,
    ),
    idx_exchange_rate_audit_created_at: index('idx_exchange_rate_audit_created_at').on(
      table.created_at,
    ),
  }),
);
