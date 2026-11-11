import { Inject, Injectable, Logger } from '@nestjs/common';
import { trace } from '@opentelemetry/api';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { TransactionContext } from '@/common/types/transaction-context';
import { CORE_DB } from '@/db/db.provider';
import type * as schema from '@/db/schema';

type Db = NodePgDatabase<typeof schema>;

/**
 * Unit of Work — wraps a database transaction with an opaque TransactionContext.
 *
 * Usage:
 * ```typescript
 * const result = await unitOfWork.run(async (ctx) => {
 *   const user = await userRepo.findById(1, ctx);
 *   await walletRepo.credit(user.walletId, amount, ctx);
 *   return { user, amount };
 * });
 * ```
 *
 * The callback runs inside a Drizzle transaction. If the callback throws,
 * the transaction is automatically rolled back. On success, it is committed.
 */
@Injectable()
export class UnitOfWork {
  private readonly logger = new Logger(UnitOfWork.name);

  constructor(@Inject(CORE_DB) private readonly db: Db) {}

  /**
   * Execute a callback within a transaction. The callback receives an opaque
   * TransactionContext that it can pass to repository methods.
   *
   * @returns The return value of the callback.
   * @throws The error thrown by the callback (triggers rollback).
   */
  async run<T>(callback: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    const tracer = trace.getTracer('be-cryptocurrency-trading-app');
    return await tracer.startActiveSpan('UnitOfWork.run', async (span) => {
      try {
        return await this.db.transaction(async (tx) => {
          const ctx: TransactionContext = tx as unknown as TransactionContext;
          return await callback(ctx);
        });
      } catch (error) {
        this.logger.error('UnitOfWork.run transaction failed', error instanceof Error ? error.stack : undefined);
        throw error;
      } finally {
        span.end();
      }
    });
  }
}
