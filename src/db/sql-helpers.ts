import { sql, type SQL, type SQLChunk } from 'drizzle-orm';
import type { DbTransaction } from './transaction-context';

/**
 * Helpers for the raw-SQL escape hatch.
 *
 * Most repositories use the Drizzle query builder. Complex statements
 * (row locking, `RETURNING`, `ON CONFLICT`, aggregate order books) stay in
 * SQL and go through these helpers so that parameter binding is always
 * done by the driver — never by string interpolation.
 */

/**
 * Build a `SELECT` statement returning rows as plain records.
 *
 * The result is typed as `Record<string, unknown>[]` because raw SQL
 * bypasses the column type inference of the query builder; each repository
 * maps the rows into its domain contract explicitly.
 */
export function rawRows(statement: SQL): Promise<Record<string, unknown>[]> {
    return statement as unknown as Promise<Record<string, unknown>[]>;
}

/**
 * Build a `SELECT 1` probe used by health checks.
 */
export function pingStatement(): SQL {
  return sql`select 1`;
}

/**
 * Adapt a Drizzle transaction to the legacy `query(sql, params)` shape.
 *
 * Several repositories still issue positional-parameter raw SQL. This
 * adapter rewrites the `?` placeholders into Drizzle's numbered binding
 * (`$1`, `$2`, …) and binds the values through the driver, so no value is
 * ever concatenated into the statement text.
 *
 * It is a transitional shim: repositories migrate to `sql` templates with
 * bound values as their bounded context is migrated.
 */
export function createQueryExecutor(tx: DbTransaction): {
  query: (statement: string, params?: readonly unknown[]) => Promise<Record<string, unknown>[]>;
} {
  return {
    async query(statement: string, params: readonly unknown[] = []): Promise<
      Record<string, unknown>[]
    > {
      const placeholders = params.map((_, index) => `$${index + 1}`);
      let cursor = 0;
      const parameterized = statement.replace(/\?/g, () => placeholders[cursor++]);
      const chunks: SQLChunk[] = [sql.raw(parameterized)];
      for (const value of params) {
        chunks.push(sql`${value}`);
      }
      const result = await tx.execute(sql.join(chunks, sql.raw('')));
      return result.rows as Record<string, unknown>[];
    },
  };
}
