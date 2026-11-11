import {
  char,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamp3 } from './column-helpers';
import { notificationsTypeEnum } from './enums';
import { users } from './users';

export const notifications = pgTable(
  'notifications',
  {
    notification_id: char('notification_id', { length: 36 }).primaryKey(),
    title: varchar('title', { length: 255 }).notNull(),
    body: text('body').notNull(),
    type: notificationsTypeEnum('type').notNull().default('system'),
    created_by: char('created_by', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    data: jsonb('data'),
    created_at: timestamp3('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_notifications_created_at: index('idx_notifications_created_at').on(table.created_at),
  }),
);

export const userNotifications = pgTable(
  'user_notifications',
  {
    id: char('id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    notification_id: char('notification_id', { length: 36 })
      .notNull()
      .references(() => notifications.notification_id, { onDelete: 'cascade' }),
    is_read: smallint('is_read').notNull().default(0),
    read_at: timestamp3('read_at'),
    created_at: timestamp3('created_at').notNull().defaultNow(),
  },
  (table) => ({
    uk_user_notif: uniqueIndex('uk_user_notif').on(table.user_id, table.notification_id),
    idx_un_user_unread: index('idx_un_user_unread').on(table.user_id, table.is_read),
  }),
);
