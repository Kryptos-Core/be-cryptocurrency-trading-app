/**
 * Domain contracts for the user-binance-credentials context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/user-binance-credentials.entity`). Infrastructure maps
 * entity → record at the repository boundary.
 */

export enum BinancePermission {
  SPOT = 'SPOT',
  FUTURES = 'FUTURES',
}
