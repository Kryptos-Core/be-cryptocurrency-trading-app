import { Inject, Injectable } from '@nestjs/common';
import { asc, eq, sql } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { depositWatcherCursors } from '@/db/schema/blockchain';

type DepositWatcherCursorRow = typeof depositWatcherCursors.$inferSelect;

export interface DepositWatcherCursorRecord {
  chain: string;
  cursor_value: string;
  cursor_kind: 'TIMESTAMP_MS' | 'BLOCK_NUMBER';
  updated_at: Date;
}

@Injectable()
export class DepositWatcherCursorRepository {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findByChain(chain: string): Promise<DepositWatcherCursorRecord | null> {
    const rows = await this.db
      .select()
      .from(depositWatcherCursors)
      .where(eq(depositWatcherCursors.chain, chain))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findAll(): Promise<DepositWatcherCursorRecord[]> {
    const rows = await this.db
      .select()
      .from(depositWatcherCursors)
      .orderBy(asc(depositWatcherCursors.chain));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async upsertCursor(
    chain: string,
    cursorValue: bigint,
    kind: 'TIMESTAMP_MS' | 'BLOCK_NUMBER',
  ): Promise<void> {
    // Raw SQL with an explicit `::bigint` cast: the cursor can exceed 2^53 in
    // theory, and binding it as a JS number would silently narrow it.
    await this.db.execute(sql`
      INSERT INTO deposit_watcher_cursors (chain, cursor_value, cursor_kind, updated_at)
      VALUES (${chain}, ${cursorValue.toString()}::bigint, ${kind}, NOW())
      ON CONFLICT (chain) DO UPDATE
        SET cursor_value = EXCLUDED.cursor_value,
            cursor_kind = EXCLUDED.cursor_kind,
            updated_at = NOW()
    `);
  }

  async deleteByChain(chain: string): Promise<void> {
    await this.db
      .delete(depositWatcherCursors)
      .where(eq(depositWatcherCursors.chain, chain));
  }

  async deleteAll(): Promise<number> {
    const deleted = await this.db
      .delete(depositWatcherCursors)
      .returning({ chain: depositWatcherCursors.chain });
    return deleted.length;
  }

  private mapRowToRecord(row: DepositWatcherCursorRow): DepositWatcherCursorRecord {
    return {
      chain: row.chain,
      cursor_value: row.cursor_value.toString(),
      cursor_kind: row.cursor_kind as 'TIMESTAMP_MS' | 'BLOCK_NUMBER',
      updated_at: row.updated_at,
    };
  }
}
