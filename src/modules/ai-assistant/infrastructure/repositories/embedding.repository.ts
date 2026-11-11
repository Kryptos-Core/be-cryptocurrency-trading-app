import { Inject, Injectable } from '@nestjs/common';
import { asc, count, inArray } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { aiConversationDocChunks } from '@/db/schema/ai-assistant';
import type { AiDocChunk } from '../../domain/entities/conversation';
import type { AiDocChunkRepository } from '../../domain/ports';

type DocChunkRow = typeof aiConversationDocChunks.$inferSelect;

@Injectable()
export class DrizzleAiDocChunkRepository implements AiDocChunkRepository {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async upsertMany(chunks: Array<Omit<AiDocChunk, 'created_at'>>): Promise<number> {
    if (chunks.length === 0) return 0;

    // Delete existing rows that share the same (source, source_id) — primary key
    // for RAG content is the doc source + chunk index, not a UUID.
    const keys = chunks.map((c) => c.source_id);
    await this.db
      .delete(aiConversationDocChunks)
      .where(inArray(aiConversationDocChunks.source_id, keys));

    await this.db.insert(aiConversationDocChunks).values(
      chunks.map((c) => ({
        chunk_id: c.chunk_id ?? uuidv7(),
        source: c.source,
        source_id: c.source_id,
        title: c.title,
        chunk_text: c.chunk_text,
        embedding: c.embedding,
        token_count: c.token_count,
        metadata: c.metadata ?? null,
      })),
    );
    return chunks.length;
  }

  async listAll(): Promise<AiDocChunk[]> {
    const rows = await this.db
      .select()
      .from(aiConversationDocChunks)
      .orderBy(asc(aiConversationDocChunks.created_at));
    return rows.map((row) => this.toDomainChunk(row));
  }

  async countAll(): Promise<number> {
    const [row] = await this.db.select({ cnt: count() }).from(aiConversationDocChunks);
    return row?.cnt ?? 0;
  }

  async deleteAll(): Promise<void> {
    await this.db.delete(aiConversationDocChunks);
  }

  private toDomainChunk(row: DocChunkRow): AiDocChunk {
    return {
      chunk_id: row.chunk_id,
      source: row.source,
      source_id: row.source_id,
      title: row.title,
      chunk_text: row.chunk_text,
      embedding: row.embedding as number[],
      token_count: row.token_count,
      metadata: (row.metadata as Record<string, unknown> | null) ?? null,
      created_at: row.created_at,
    };
  }
}
