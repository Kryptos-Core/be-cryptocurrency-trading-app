/**
 * Domain contracts for the deposits context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/fiat-deposit.entity`) nor on `EntityManager`. Infrastructure maps
 * entity → record at the repository boundary.
 */

export type FiatDepositStatus = 'PENDING' | 'PAID' | 'CANCELLED';

export interface FiatDepositRecord {
  deposit_id: string;
  user_id: string;
  amount: string;
  status: FiatDepositStatus;
  order_code: number;
  checkout_url: string | null;
  created_at: Date;
  updated_at: Date;
}
