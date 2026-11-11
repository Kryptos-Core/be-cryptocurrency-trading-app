/**
 * Domain enums for the system-config context.
 *
 * These live in the domain layer so application services, use-cases and ports
 * can reference them without importing the TypeORM entity
 * (`@/entities/system-config.entity`), which would violate domain purity.
 */

export enum ConfigCategory {
  TECH = 'tech', // RPC URLs, Intervals
  FINANCE = 'finance', // Withdraw Max, Transfer Limits, Rate fallbacks
  OPS = 'ops', // Matching engine, Go aggregator, outbox alerts, rollout, market read
  CORE = 'core', // Default symbols, market sources, wallet config
  /** Auth / security toggles: email verification requirement, future auth switches. */
  AUTH_SECURITY = 'auth_security',
}

export enum ConfigDataType {
  STRING = 'string',
  INTEGER = 'int',
  FLOAT = 'float',
  BOOLEAN = 'bool',
}
