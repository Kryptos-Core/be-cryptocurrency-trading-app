import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { NodePgDatabase, NodePgTransaction } from 'drizzle-orm/node-postgres';
import type { TransactionContext } from '@/common/types/transaction-context';
import * as schema from './schema';

/**
 * Concrete database handle used by the infrastructure layer.
 *
 * A transaction handle is either the root database instance (when no
 * transaction is active) or the transaction-scoped executor.
 */
export type DbTransaction = NodePgTransaction<
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

export type DbExecutor = NodePgDatabase<typeof schema> | DbTransaction;

/**
 * Extract the active transaction from an opaque `TransactionContext`.
 *
 * The domain layer treats `TransactionContext` as an opaque token; only the
 * infrastructure layer knows that it carries a Drizzle transaction handle.
 */
export function getTransaction(ctx: TransactionContext): DbTransaction {
  return ctx as unknown as DbTransaction;
}

/**
 * Resolve the executor to use for a query: the transaction when the caller
 * supplies a context, the root database otherwise.
 */
export function resolveExecutor(
  db: NodePgDatabase<typeof schema>,
  ctx?: TransactionContext,
): DbExecutor {
  return ctx ? getTransaction(ctx) : db;
}
