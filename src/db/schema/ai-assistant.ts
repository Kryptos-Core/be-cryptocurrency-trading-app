import { char, index, integer, jsonb, pgTable, text, varchar } from 'drizzle-orm/pg-core';
import { timestamp3 } from './column-helpers';
import {
  aiConversationDocChunksSourceEnum,
  aiConversationsIntentEnum,
  aiMessagesRoleEnum,
} from './enums';
import { users } from './users';

export const aiConversations = pgTable(
  'ai_conversations',
  {
    conversation_id: char('conversation_id', { length: 36 }).primaryKey(),
    user_id: char('user_id', { length: 36 })
      .notNull()
      .references(() => users.user_id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
    intent: aiConversationsIntentEnum('intent').notNull().default('general'),
    last_message_at: timestamp3('last_message_at'),
    message_count: integer('message_count').notNull().default(0),
    total_tokens_in: integer('total_tokens_in').notNull().default(0),
    total_tokens_out: integer('total_tokens_out').notNull().default(0),
    deleted_at: timestamp3('deleted_at'),
    created_at: timestamp3('created_at').notNull().defaultNow(),
    updated_at: timestamp3('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_ai_conv_user: index('idx_ai_conv_user').on(table.user_id),
    idx_ai_conv_last_msg: index('idx_ai_conv_last_msg').on(table.last_message_at),
    idx_ai_conv_user_last_msg: index('idx_ai_conv_user_last_msg').on(
      table.user_id,
      table.last_message_at.desc(),
    ),
  }),
);

export const aiMessages = pgTable(
  'ai_messages',
  {
    message_id: char('message_id', { length: 36 }).primaryKey(),
    conversation_id: char('conversation_id', { length: 36 })
      .notNull()
      .references(() => aiConversations.conversation_id, { onDelete: 'cascade' }),
    role: aiMessagesRoleEnum('role').notNull(),
    content: text('content').notNull(),
    model: varchar('model', { length: 100 }),
    tokens_in: integer('tokens_in').notNull().default(0),
    tokens_out: integer('tokens_out').notNull().default(0),
    tool_calls: jsonb('tool_calls'),
    context_refs: jsonb('context_refs'),
    parent_message_id: char('parent_message_id', { length: 36 }),
    created_at: timestamp3('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_ai_msg_conv: index('idx_ai_msg_conv').on(table.conversation_id),
    idx_ai_msg_created: index('idx_ai_msg_created').on(table.created_at),
    idx_ai_msg_conv_created: index('idx_ai_msg_conv_created').on(
      table.conversation_id,
      table.created_at,
    ),
  }),
);

export const aiConversationDocChunks = pgTable(
  'ai_conversation_doc_chunks',
  {
    chunk_id: char('chunk_id', { length: 36 }).primaryKey(),
    source: aiConversationDocChunksSourceEnum('source').notNull(),
    source_id: varchar('source_id', { length: 255 }).notNull(),
    title: varchar('title', { length: 500 }).notNull(),
    chunk_text: text('chunk_text').notNull(),
    embedding: jsonb('embedding').notNull(),
    token_count: integer('token_count').notNull().default(0),
    metadata: jsonb('metadata'),
    created_at: timestamp3('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_ai_doc_source: index('idx_ai_doc_source').on(table.source),
    idx_ai_doc_source_id: index('idx_ai_doc_source_id').on(table.source, table.source_id),
  }),
);
