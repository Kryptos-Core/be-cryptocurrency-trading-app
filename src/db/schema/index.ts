/**
 * Drizzle schema barrel.
 *
 * Every table exposed by the application is re-exported here so that the
 * `NodePgDatabase` instance can be typed as `typeof schema`.
 */

export * from './ai-assistant';
export * from './blockchain';
export * from './config';
export * from './currencies';
export * from './deposits';
export * from './enums';
export * from './markets';
export * from './notifications';
export * from './orders';
export * from './outbox';
export * from './read-models';
export * from './treasury';
export * from './users';
export * from './wallets';
