import {
  boolean,
  char,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { numeric3618, timestamp6 } from './column-helpers';

export const readMarketPairs = pgTable(
  'read_market_pairs',
  {
    pair_id: char('pair_id', { length: 36 }).primaryKey(),
    symbol: varchar('symbol', { length: 32 }).notNull(),
    base_currency_id: char('base_currency_id', { length: 36 }).notNull(),
    quote_currency_id: char('quote_currency_id', { length: 36 }).notNull(),
    is_active: boolean('is_active').notNull().default(true),
    price_scale: smallint('price_scale').notNull().default(2),
    amount_scale: smallint('amount_scale').notNull().default(6),
    min_order_amount: numeric3618('min_order_amount').notNull().default('0.0001'),
    maker_fee_rate: numeric('maker_fee_rate', { precision: 10, scale: 8 })
      .notNull()
      .default('0.001'),
    taker_fee_rate: numeric('taker_fee_rate', { precision: 10, scale: 8 })
      .notNull()
      .default('0.001'),
    created_at: timestamp6('created_at').notNull().defaultNow(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_read_market_pairs_symbol: uniqueIndex('idx_read_market_pairs_symbol').on(table.symbol),
    idx_read_market_pairs_base_quote: index('idx_read_market_pairs_base_quote').on(
      table.base_currency_id,
      table.quote_currency_id,
    ),
  }),
);

export const readMarketTickers = pgTable(
  'read_market_tickers',
  {
    pair_id: char('pair_id', { length: 36 }).primaryKey(),
    symbol: varchar('symbol', { length: 32 }).notNull(),
    last_price: numeric3618('last_price').notNull(),
    best_bid: numeric3618('best_bid').notNull(),
    best_ask: numeric3618('best_ask').notNull(),
    volume_24h: numeric3618('volume_24h').notNull().default('0'),
    volume_24h_usd: numeric3618('volume_24h_usd').notNull().default('0'),
    change_24h: numeric3618('change_24h').notNull().default('0'),
    change_percent_24h: numeric3618('change_percent_24h').notNull().default('0'),
    high_24h: numeric3618('high_24h').notNull(),
    low_24h: numeric3618('low_24h').notNull(),
    open_24h: numeric3618('open_24h').notNull(),
    ticker_timestamp: timestamp6('ticker_timestamp').notNull(),
    last_outbox_id: char('last_outbox_id', { length: 36 }),
  },
  (table) => ({
    idx_read_market_tickers_symbol: index('idx_read_market_tickers_symbol').on(table.symbol),
  }),
);

export const readMarketTrades = pgTable(
  'read_market_trades',
  {
    trade_id: char('trade_id', { length: 36 }).primaryKey(),
    pair_id: char('pair_id', { length: 36 }).notNull(),
    maker_order_id: char('maker_order_id', { length: 36 }).notNull(),
    taker_order_id: char('taker_order_id', { length: 36 }).notNull(),
    price: numeric3618('price').notNull(),
    amount: numeric3618('amount').notNull(),
    maker_fee: numeric3618('maker_fee').notNull().default('0'),
    taker_fee: numeric3618('taker_fee').notNull().default('0'),
    fee_currency_id: char('fee_currency_id', { length: 36 }).notNull(),
    executed_at: timestamp6('executed_at').notNull(),
    last_outbox_id: char('last_outbox_id', { length: 36 }),
  },
  (table) => ({
    idx_read_market_trades_pair_executed: index('idx_read_market_trades_pair_executed').on(
      table.pair_id,
      table.executed_at,
    ),
  }),
);

export const readMarketOhlcv = pgTable(
  'read_market_ohlcv',
  {
    pair_id: char('pair_id', { length: 36 }).notNull(),
    interval_sec: integer('interval_sec').notNull(),
    open_time: timestamp6('open_time').notNull(),
    open: numeric3618('open').notNull(),
    high: numeric3618('high').notNull(),
    low: numeric3618('low').notNull(),
    close: numeric3618('close').notNull(),
    volume: numeric3618('volume').notNull().default('0'),
    quote_volume: numeric3618('quote_volume').notNull().default('0'),
    trades_count: integer('trades_count').notNull().default(0),
    last_trade_id: char('last_trade_id', { length: 36 }),
    last_outbox_id: char('last_outbox_id', { length: 36 }),
  },
  (table) => ({
    // Composite primary key — a per-column `.primaryKey()` would emit one
    // PRIMARY KEY clause per column, which is invalid SQL.
    pk_read_market_ohlcv: primaryKey({
      name: 'pk_read_market_ohlcv',
      columns: [table.pair_id, table.interval_sec, table.open_time],
    }),
    idx_read_market_ohlcv_pair_interval_time: index('idx_read_market_ohlcv_pair_interval_time').on(
      table.pair_id,
      table.interval_sec,
      table.open_time,
    ),
  }),
);

export const readOnchainDeposits = pgTable(
  'read_onchain_deposits',
  {
    tx_id: char('tx_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 }).notNull(),
    chain: varchar('chain', { length: 64 }).notNull(),
    type: varchar('type', { length: 32 }).notNull().default('DEPOSIT'),
    tx_hash: varchar('tx_hash', { length: 255 }),
    from_address: varchar('from_address', { length: 255 }).notNull().default(''),
    to_address: varchar('to_address', { length: 255 }).notNull().default(''),
    amount: numeric3618('amount').notNull(),
    status: varchar('status', { length: 32 }).notNull(),
    confirmations: integer('confirmations').notNull().default(0),
    settled: boolean('settled').notNull().default(false),
    credited_currency_id: char('credited_currency_id', { length: 36 }),
    credited_amount: numeric3618('credited_amount'),
    conversion_rate: numeric3618('conversion_rate'),
    created_at: timestamp6('created_at').notNull(),
    confirmed_at: timestamp6('confirmed_at'),
    last_outbox_id: char('last_outbox_id', { length: 36 }).notNull(),
    updated_at: timestamp6('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_read_onchain_deposits_user_created: index('idx_read_onchain_deposits_user_created').on(
      table.user_id,
      table.created_at,
    ),
  }),
);
