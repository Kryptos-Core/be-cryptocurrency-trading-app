/**
 * Shared column helpers for the Drizzle schema.
 *
 * The crypto platform stores every monetary value as `numeric(36,18)` and
 * keeps it as a decimal string in the domain layer. Drizzle's `numeric`
 * column returns a string by default, which keeps that contract intact.
 */
import { char, numeric, timestamp } from 'drizzle-orm/pg-core';

/** Primary key: application-generated UUID (uuidv7) stored as `char(36)`. */
export const pk36 = () => char('id', { length: 36 }).primaryKey();

/** Foreign key column referencing a `char(36)` primary key. */
export const fk36 = (name: string) => char(name, { length: 36 });

/** Monetary value with crypto-grade precision. */
export const numeric3618 = (name: string) => numeric(name, { precision: 36, scale: 18 });

/** Monetary value with crypto-grade precision, defaulting to zero. */
export const numeric3618Default0 = (name: string) =>
  numeric(name, { precision: 36, scale: 18 }).default('0');

/** `timestamp` without timezone, microsecond precision (Postgres default). */
export const timestamp6 = (name: string) => timestamp(name, { withTimezone: false, precision: 6 });

/** `timestamp` without timezone, millisecond precision. */
export const timestamp3 = (name: string) => timestamp(name, { withTimezone: false, precision: 3 });
