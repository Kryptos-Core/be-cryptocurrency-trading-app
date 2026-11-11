/**
 * Domain contracts for the notifications context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/notification.entity`). Infrastructure maps
 * entity → record at the repository boundary.
 */

export type NotificationType =
  | 'system'
  | 'alert'
  | 'promo'
  | 'withdrawal_request'
  | 'withdrawal_approved'
  | 'withdrawal_rejected';
