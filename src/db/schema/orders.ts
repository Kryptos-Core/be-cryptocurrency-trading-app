import { char, index, pgTable, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import { numeric3618, timestamp6 } from './column-helpers';
import { currencies } from './currencies';
import { ordersSideEnum, ordersStatusEnum, ordersTimeInForceEnum, ordersTypeEnum } from './enums';
import { marketPairs } from './markets';
import { users } from './users';

export const orders = pgTable(
  'orders',
  {
    order_id: char('order_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    pair_id: char('pair_id', { length: 36 })
      .notNull()
      .references(() => marketPairs.pair_id, { onDelete: 'restrict' }),
    side: ordersSideEnum('side').notNull(),
    type: ordersTypeEnum('type').notNull(),
    price: numeric3618('price'),
    amount: numeric3618('amount').notNull(),
    filled_amount: numeric3618('filled_amount').notNull().default('0'),
    avg_price: numeric3618('avg_price'),
    status: ordersStatusEnum('status').notNull().default('OPEN'),
    time_in_force: ordersTimeInForceEnum('time_in_force').notNull().default('GTC'),
    reserved_quote: numeric3618('reserved_quote').notNull().default('0'),
    reserved_base: numeric3618('reserved_base').notNull().default('0'),
    client_order_id: varchar('client_order_id', { length: 64 }),
    idempotency_key: varchar('idempotency_key', { length: 64 }).notNull(),
    slippage_tolerance: numeric3618('slippage_tolerance'),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_order_idem: uniqueIndex('uk_order_idem').on(table.user_id, table.idempotency_key),
    idx_orders_user: index('idx_orders_user').on(table.user_id, table.created_at),
    idx_orders_pair_status: index('idx_orders_pair_status').on(
      table.pair_id,
      table.status,
      table.created_at,
    ),
    idx_orders_book: index('idx_orders_book').on(
      table.pair_id,
      table.side,
      table.status,
      table.price,
      table.created_at,
    ),
  }),
);

export const trades = pgTable(
  'trades',
  {
    trade_id: char('trade_id', { length: 36 }).primaryKey(),
    pair_id: char('pair_id', { length: 36 })
      .notNull()
      .references(() => marketPairs.pair_id, { onDelete: 'restrict' }),
    taker_order_id: char('taker_order_id', { length: 36 })
      .notNull()
      .references(() => orders.order_id, { onDelete: 'cascade' }),
    maker_order_id: char('maker_order_id', { length: 36 })
      .notNull()
      .references(() => orders.order_id, { onDelete: 'cascade' }),
    price: numeric3618('price').notNull(),
    amount: numeric3618('amount').notNull(),
    taker_fee: numeric3618('taker_fee').notNull().default('0'),
    maker_fee: numeric3618('maker_fee').notNull().default('0'),
    fee_currency_id: char('fee_currency_id', { length: 36 })
      .notNull()
      .references(() => currencies.currency_id),
    created_at: timestamp6('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_trades_pair_time: index('idx_trades_pair_time').on(table.pair_id, table.created_at),
    idx_trades_taker: index('idx_trades_taker').on(table.taker_order_id),
    idx_trades_maker: index('idx_trades_maker').on(table.maker_order_id),
  }),
);

export const tradeAuditLogs = pgTable(
  'trade_audit_log',
  {
    trade_id: char('trade_id', { length: 36 }).primaryKey(),
    pair_id: char('pair_id', { length: 36 }).notNull(),
    maker_order_id: char('maker_order_id', { length: 36 }).notNull(),
    taker_order_id: char('taker_order_id', { length: 36 }).notNull(),
    price: numeric3618('price').notNull(),
    amount: numeric3618('amount').notNull(),
    taker_fee: numeric3618('taker_fee').notNull(),
    maker_fee: numeric3618('maker_fee').notNull(),
    fee_currency_id: char('fee_currency_id', { length: 36 }).notNull(),
    logged_at: timestamp6('logged_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_audit_pair_time: index('idx_audit_pair_time').on(table.pair_id, table.logged_at),
    idx_audit_trade: index('idx_audit_trade').on(table.trade_id),
  }),
);
