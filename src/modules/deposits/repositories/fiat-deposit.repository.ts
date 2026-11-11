import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq } from 'drizzle-orm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { fiatDeposits } from '@/db/schema/deposits';
import { resolveExecutor } from '@/db/transaction-context';
import type { FiatDepositRecord, FiatDepositStatus } from '../contracts';
import type { FiatDepositRepositoryPort } from '../domain/ports';

type FiatDepositRow = typeof fiatDeposits.$inferSelect;

@Injectable()
export class FiatDepositRepository implements FiatDepositRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async createDeposit(
    depositId: string,
    userId: string,
    amount: string,
    orderCode: number,
    checkoutUrl: string,
    ctx?: TransactionContext,
  ): Promise<FiatDepositRecord> {
    const exec = resolveExecutor(this.db, ctx);
    const rows = await exec
      .insert(fiatDeposits)
      .values({
        deposit_id: depositId,
        user_id: userId,
        amount,
        status: 'PENDING',
        order_code: orderCode,
        checkout_url: checkoutUrl,
      })
      .returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to create fiat deposit');
    return this.mapRowToRecord(row);
  }

  async updateStatus(
    orderCode: number,
    status: FiatDepositStatus,
    ctx?: TransactionContext,
  ): Promise<FiatDepositRecord> {
    const exec = resolveExecutor(this.db, ctx);
    const rows = await exec
      .update(fiatDeposits)
      .set({ status, updated_at: new Date() })
      .where(eq(fiatDeposits.order_code, orderCode))
      .returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to update fiat deposit status or not found');
    return this.mapRowToRecord(row);
  }

  async findByOrderCode(orderCode: number): Promise<FiatDepositRecord | null> {
    const rows = await this.db
      .select()
      .from(fiatDeposits)
      .where(eq(fiatDeposits.order_code, orderCode))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findByUser(userId: string): Promise<FiatDepositRecord[]> {
    const rows = await this.db
      .select()
      .from(fiatDeposits)
      .where(eq(fiatDeposits.user_id, userId))
      .orderBy(desc(fiatDeposits.created_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findAllForAdmin(params: {
    userId?: string;
    status?: string;
    skip: number;
    limit: number;
  }): Promise<{ items: FiatDepositRecord[]; total: number }> {
    const filters = [];
    if (params.userId) filters.push(eq(fiatDeposits.user_id, params.userId));
    if (params.status) filters.push(eq(fiatDeposits.status, params.status));

    const where = filters.length > 0 ? and(...filters) : undefined;

    const rows = await this.db
      .select()
      .from(fiatDeposits)
      .where(where)
      .orderBy(desc(fiatDeposits.created_at))
      .limit(params.limit)
      .offset(params.skip);

    const [totalRow] = await this.db
      .select({ cnt: count() })
      .from(fiatDeposits)
      .where(where);

    return {
      items: rows.map((row) => this.mapRowToRecord(row)),
      total: totalRow?.cnt ?? 0,
    };
  }

  async transaction<R>(fn: (ctx: TransactionContext) => Promise<R>): Promise<R> {
    return this.db.transaction(async (tx) => {
      const ctx: TransactionContext = tx as unknown as TransactionContext;
      return await fn(ctx);
    });
  }

  private mapRowToRecord(row: FiatDepositRow): FiatDepositRecord {
    return {
      deposit_id: row.deposit_id,
      user_id: row.user_id,
      amount: row.amount,
      status: row.status as FiatDepositStatus,
      order_code: row.order_code,
      checkout_url: row.checkout_url ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
