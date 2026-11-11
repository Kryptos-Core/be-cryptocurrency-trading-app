/**
 * Domain contracts for the treasury-e2e-config context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/treasury-e2e-config.entity`). Infrastructure maps
 * entity → record at the repository boundary.
 */

import type { BlockchainChainDbValue } from '@/common/constants/blockchain-chain-db';

export type TreasuryE2EConfigEnvironment = 'development' | 'staging' | 'test' | 'production';
export type TreasuryE2EConfigStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export interface TreasuryE2EConfigRecord {
  treasury_e2e_config_id: string;
  environment: TreasuryE2EConfigEnvironment;
  display_name: string;
  api_base_url: string;
  chain: BlockchainChainDbValue;
  linked_wallet_id: string | null;
  withdraw_amount_auto: string;
  withdraw_amount_manual: string;
  deposit_tx_hash: string | null;
  deposit_amount: string | null;
  allow_skip: boolean;
  health_fail_on_critical: boolean;
  stale_manual_minutes: number;
  stale_confirming_minutes: number;
  failed_withdrawals_24h: number;
  reconcile_pair_limit: number;
  reconciliation_threshold: string;
  encrypted_secrets: string | null;
  trader_user_id: string | null;
  risk_user_id: string | null;
  config_version: number;
  status: TreasuryE2EConfigStatus;
  created_by: string;
  updated_by: string;
  created_at: Date;
  updated_at: Date;
  activated_at: Date | null;
  archived_at: Date | null;
}

/** Public projection of a treasury E2E config — encrypted secrets never leave the repository. */
export type TreasuryE2EConfigSummary = Omit<TreasuryE2EConfigRecord, 'encrypted_secrets'>;

export interface TreasuryE2EConfigUpsertPayload {
  configId: string;
  environment: string;
  displayName: string;
  apiBaseUrl: string;
  chain: string;
  linkedWalletId: string | null;
  withdrawAmountAuto: string;
  withdrawAmountManual: string;
  depositTxHash: string | null;
  depositAmount: string | null;
  allowSkip: boolean;
  healthFailOnCritical: boolean;
  staleManualMinutes: number;
  staleConfirmingMinutes: number;
  failedWithdrawals24h: number;
  reconcilePairLimit: number;
  reconciliationThreshold: string;
  encryptedSecrets: string | null;
  traderUserId: string | null;
  riskUserId: string | null;
  userId: string;
}
