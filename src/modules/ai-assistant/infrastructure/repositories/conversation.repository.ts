import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { aiConversations, aiMessages } from '@/db/schema/ai-assistant';
import type {
  AiConversation as DomainConversation,
  AiMessage as DomainMessage,
} from '../../domain/entities/conversation';
import type {
  AiConversationRepository,
  AppendMessageInput,
  CreateConversationInput,
  ListConversationsOptions,
  ListMessagesOptions,
} from '../../domain/ports';

type ConversationRow = typeof aiConversations.$inferSelect;
type MessageRow = typeof aiMessages.$inferSelect;

@Injectable()
export class DrizzleAiConversationRepository implements AiConversationRepository {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async create(input: CreateConversationInput): Promise<DomainConversation> {
    const rows = await this.db
      .insert(aiConversations)
      .values({
        conversation_id: uuidv7(),
        user_id: input.userId,
        title: input.title ?? 'Cuộc hội thoại mới',
        intent: input.intent ?? 'general',
      })
      .returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to create AI conversation');
    return this.toDomainConversation(row);
  }

  async listByUser(opts: ListConversationsOptions): Promise<DomainConversation[]> {
    const filters = [eq(aiConversations.user_id, opts.userId)];
    if (!opts.includeDeleted) {
      filters.push(isNull(aiConversations.deleted_at));
    }

    const rows = await this.db
      .select()
      .from(aiConversations)
      .where(and(...filters))
      .orderBy(
        sql`${aiConversations.last_message_at} DESC NULLS LAST`,
        desc(aiConversations.created_at),
      )
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit);

    return rows.map((row) => this.toDomainConversation(row));
  }

  async countByUser(opts: ListConversationsOptions): Promise<number> {
    const filters = [eq(aiConversations.user_id, opts.userId)];
    if (!opts.includeDeleted) {
      filters.push(isNull(aiConversations.deleted_at));
    }

    const [row] = await this.db
      .select({ cnt: count() })
      .from(aiConversations)
      .where(and(...filters));
    return row?.cnt ?? 0;
  }

  async findById(conversationId: string): Promise<DomainConversation | null> {
    const rows = await this.db
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.conversation_id, conversationId))
      .limit(1);
    return rows[0] ? this.toDomainConversation(rows[0]) : null;
  }

  async updateTitle(conversationId: string, title: string): Promise<DomainConversation | null> {
    await this.db
      .update(aiConversations)
      .set({ title, updated_at: new Date() })
      .where(eq(aiConversations.conversation_id, conversationId));
    return this.findById(conversationId);
  }

  async updateLastMessage(
    conversationId: string,
    tokensIn: number,
    tokensOut: number,
  ): Promise<void> {
    await this.db
      .update(aiConversations)
      .set({
        last_message_at: new Date(),
        updated_at: new Date(),
        message_count: sql`${aiConversations.message_count} + 1`,
        total_tokens_in: sql`${aiConversations.total_tokens_in} + ${Math.max(0, tokensIn | 0)}`,
        total_tokens_out: sql`${aiConversations.total_tokens_out} + ${Math.max(0, tokensOut | 0)}`,
      })
      .where(eq(aiConversations.conversation_id, conversationId));
  }

  async softDelete(conversationId: string, userId: string): Promise<boolean> {
    const rows = await this.db
      .update(aiConversations)
      .set({ deleted_at: new Date(), updated_at: new Date() })
      .where(
        and(
          eq(aiConversations.conversation_id, conversationId),
          eq(aiConversations.user_id, userId),
          isNull(aiConversations.deleted_at),
        ),
      )
      .returning({ conversation_id: aiConversations.conversation_id });
    return rows.length > 0;
  }

  async appendMessage(input: AppendMessageInput): Promise<DomainMessage> {
    const rows = await this.db
      .insert(aiMessages)
      .values({
        message_id: uuidv7(),
        conversation_id: input.conversationId,
        role: input.role,
        content: input.content,
        model: input.model ?? null,
        tokens_in: input.tokensIn ?? 0,
        tokens_out: input.tokensOut ?? 0,
        tool_calls: input.toolCalls ?? null,
        context_refs: input.contextRefs ?? null,
        parent_message_id: input.parentMessageId ?? null,
      })
      .returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to append AI message');
    return this.toDomainMessage(row);
  }

  async listMessages(opts: ListMessagesOptions): Promise<DomainMessage[]> {
    const rows = await this.db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.conversation_id, opts.conversationId))
      .orderBy(asc(aiMessages.created_at))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit);
    return rows.map((row) => this.toDomainMessage(row));
  }

  async countMessages(opts: ListMessagesOptions): Promise<number> {
    const [row] = await this.db
      .select({ cnt: count() })
      .from(aiMessages)
      .where(eq(aiMessages.conversation_id, opts.conversationId));
    return row?.cnt ?? 0;
  }

  private toDomainConversation(row: ConversationRow): DomainConversation {
    return {
      conversation_id: row.conversation_id,
      user_id: row.user_id,
      title: row.title,
      intent: row.intent,
      last_message_at: row.last_message_at ?? null,
      message_count: row.message_count,
      total_tokens_in: row.total_tokens_in,
      total_tokens_out: row.total_tokens_out,
      deleted_at: row.deleted_at ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private toDomainMessage(row: MessageRow): DomainMessage {
    return {
      message_id: row.message_id,
      conversation_id: row.conversation_id,
      role: row.role,
      content: row.content,
      model: row.model ?? null,
      tokens_in: row.tokens_in,
      tokens_out: row.tokens_out,
      tool_calls: (row.tool_calls as Array<Record<string, unknown>> | null) ?? null,
      context_refs: (row.context_refs as Array<Record<string, unknown>> | null) ?? null,
      parent_message_id: row.parent_message_id ?? null,
      created_at: row.created_at,
    };
  }
}
