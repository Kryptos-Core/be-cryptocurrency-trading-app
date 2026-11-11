import { sql, type SQL } from 'drizzle-orm';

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
