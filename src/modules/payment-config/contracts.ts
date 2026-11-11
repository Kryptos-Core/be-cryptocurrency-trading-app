/**
 * Domain contracts for the payment-config context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/payment-method-config.entity`) nor on `EntityManager`.
 * Infrastructure maps entity → record at the repository boundary.
 */

export type PaymentMethodType = 'PAYOS' | 'ETH' | 'TRON' | 'SOL' | 'BSC';
export type PaymentMethodStatus = 'ACTIVE' | 'TRANSITIONING' | 'INACTIVE';

export interface PaymentMethodConfigRecord {
  config_id: string;
  type: PaymentMethodType;
  network: string;
  display_name: string;
  encrypted_config: string;
  config_version: number;
  status: PaymentMethodStatus;
  grace_period_minutes: number;
  transition_started_at: Date | null;
  activated_at: Date | null;
  sort_order: number;
  created_by: string;
  updated_by: string;
  created_at: Date;
  updated_at: Date;
}

/** Public projection of a payment config — the encrypted payload never leaves the repository. */
export type PaymentMethodConfigSummary = Omit<
  PaymentMethodConfigRecord,
  'encrypted_config'
>;

export interface PaymentConfigTransitioningRow {
  config_id: string;
  type: PaymentMethodType;
  network: string;
  updated_by: string;
}
