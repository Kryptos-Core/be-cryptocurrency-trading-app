import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { bytea } from './bytea';
import { timestamp6 } from './column-helpers';
import { userSecurityChangeRequestsStatusEnum, usersRoleEnum, usersStatusEnum } from './enums';

export const users = pgTable(
  'users',
  {
    user_id: char('user_id', { length: 36 }).primaryKey(),
    email: varchar('email', { length: 255 }).notNull(),
    password_hash: varchar('password_hash', { length: 255 }).notNull(),
    first_name: varchar('first_name', { length: 100 }),
    last_name: varchar('last_name', { length: 100 }),
    two_fa_secret: bytea('two_fa_secret'),
    status: usersStatusEnum('status').notNull().default('ACTIVE'),
    role: usersRoleEnum('role').notNull().default('TRADER'),
    identity_verified: smallint('identity_verified').notNull().default(0),
    email_verified: smallint('email_verified').notNull().default(0),
    avatar_url: varchar('avatar_url', { length: 512 }),
    avatar_public_id: varchar('avatar_public_id', { length: 255 }),
    fcm_token: varchar('fcm_token', { length: 512 }),
    two_fa_enabled: smallint('two_fa_enabled').notNull().default(0),
    created_at: timestamp6('created_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_users_email: uniqueIndex('uk_users_email').on(table.email),
  }),
);

export const userSecurityChangeRequests = pgTable(
  'user_security_change_requests',
  {
    request_id: char('request_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    change_type: varchar('change_type', { length: 50 }).notNull(),
    payload_json: jsonb('payload_json').notNull(),
    status: userSecurityChangeRequestsStatusEnum('status').notNull().default('PENDING'),
    requested_at: timestamp6('requested_at').notNull().defaultNow(),
    reviewed_at: timestamp6('reviewed_at'),
    reviewed_by: char('reviewed_by', { length: 36 }),
    review_note: varchar('review_note', { length: 500 }),
    created_at: timestamp6('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_user_security_requests_user: index('idx_user_security_requests_user').on(table.user_id),
    idx_user_security_requests_status: index('idx_user_security_requests_status').on(table.status),
    idx_user_security_requests_requested_at: index('idx_user_security_requests_requested_at').on(
      table.requested_at,
    ),
  }),
);

export const userBinanceCredentials = pgTable(
  'user_binance_credentials',
  {
    id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    credentials_encrypted: text('credentials_encrypted').notNull(),
    label: varchar('label', { length: 100 }),
    permissions: text('permissions').default('SPOT'),
    testnet: boolean('testnet').default(false),
    is_active: boolean('is_active').default(true),
    last_used_at: timestamp6('last_used_at'),
    created_at: timestamp6('created_at').defaultNow(),
    updated_at: timestamp6('updated_at').defaultNow(),
  },
  (table) => ({
    uk_ubc_user_label: uniqueIndex('uk_ubc_user_label').on(table.user_id, table.label),
    idx_ubc_user: index('idx_ubc_user').on(table.user_id),
  }),
);

export const appSettings = pgTable('app_settings', {
  k: varchar('k', { length: 64 }).primaryKey(),
  v: varchar('v', { length: 2048 }).notNull(),
  updated_at: timestamp6('updated_at').notNull().defaultNow(),
});
