/**
 * Pure domain record types for the wallets bounded context.
 *
 * These replace TypeORM entity types inside `domain/ports/*` so the domain
 * layer stays framework-free (see `.dependency-cruiser.cjs` rule
 * `no-domain-import-typeorm-entities`). Entity <-> record mapping lives in
 * the infrastructure persistence adapters.
 */

export interface WalletRecord {
  wallet_id: string;
  user_id: string;
  currency_id: string;
  available: string;
  frozen: string;
  updated_at: Date;
}

export interface WalletWithCurrencyRecord extends WalletRecord {
  currency_symbol: string;
  currency_name: string;
}

export type WalletLedgerRefType =
  | 'DEPOSIT'
  | 'WITHDRAW'
  | 'ORDER'
  | 'TRADE'
  | 'ADJUST'
  | 'TRANSFER'
  | 'EXTERNAL_DEPOSIT'
  | 'EXTERNAL_WITHDRAWAL'
  | 'EXTERNAL_SYNC'
  | 'RECONCILIATION';

export type WalletLedgerDirection = 'CREDIT' | 'DEBIT';

export interface WalletLedgerRecord {
  ledger_id: string;
  user_id: string;
  currency_id: string;
  wallet_id: string;
  ref_type: WalletLedgerRefType;
  ref_id: string;
  direction: WalletLedgerDirection;
  amount: string;
  balance_after: string;
  created_at: Date;
}
