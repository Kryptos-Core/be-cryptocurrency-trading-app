import { pgEnum } from 'drizzle-orm/pg-core';
import { CHAIN_VALUES } from './chain-values';

/**
 * Enum value unions for the columns whose Drizzle type is a `pgEnum`.
 * They are the literal value sets accepted by the corresponding Postgres enum.
 */
export type LinkedWalletStatusValue = 'PENDING' | 'VERIFIED' | 'REVOKED';
export type OnchainTransactionTypeValue =
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'TRANSFER'
  | 'SWEEP'
  | 'FUND';
export type OnchainTransactionStatusValue =
  | 'UNMATCHED'
  | 'PENDING'
  | 'CONFIRMING'
  | 'COMPLETED'
  | 'FAILED';
export type OnchainTransactionAssetValue = 'NATIVE' | 'USDT_TRC20';
export type TreasuryOperationTypeValue = 'SWEEP' | 'FUND';
export type TreasuryOperationStatusValue =
  | 'PENDING'
  | 'PROCESSING'
  | 'TX_BROADCAST'
  | 'COMPLETED'
  | 'FAILED';
export type TreasuryMainWalletStatusValue =
  | 'PENDING_APPROVAL'
  | 'ACTIVE'
  | 'REJECTED'
  | 'PENDING_DELETION';
export type TransactionWalletPurposeValue = 'DEPOSIT' | 'WITHDRAWAL' | 'BOTH';
export type WalletLedgerRefTypeValue =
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
export type WalletLedgerDirectionValue = 'CREDIT' | 'DEBIT';

export const managedWalletsChainEnum = pgEnum('managed_wallets_chain_enum', CHAIN_VALUES);
export const transactionWalletsChainEnum = pgEnum('transaction_wallets_chain_enum', CHAIN_VALUES);
export const treasuryOperationsChainEnum = pgEnum('treasury_operations_chain_enum', CHAIN_VALUES);
export const treasuryMainWalletsChainEnum = pgEnum(
  'treasury_main_wallets_chain_enum',
  CHAIN_VALUES,
);
export const treasuryE2eConfigsChainEnum = pgEnum('treasury_e2e_configs_chain_enum', CHAIN_VALUES);

export const transactionWalletsPurposeEnum = pgEnum('transaction_wallets_purpose_enum', [
  'DEPOSIT',
  'WITHDRAWAL',
  'BOTH',
]);

export const treasuryOperationsTypeEnum = pgEnum('treasury_operations_type_enum', [
  'SWEEP',
  'FUND',
]);

export const treasuryOperationsStatusEnum = pgEnum('treasury_operations_status_enum', [
  'PENDING',
  'PROCESSING',
  'TX_BROADCAST',
  'COMPLETED',
  'FAILED',
]);

export const treasuryMainWalletsStatusEnum = pgEnum('treasury_main_wallets_status_enum', [
  'PENDING_APPROVAL',
  'ACTIVE',
  'REJECTED',
  'PENDING_DELETION',
]);

export const usersStatusEnum = pgEnum('users_status_enum', ['ACTIVE', 'BANNED', 'PENDING']);

export const usersRoleEnum = pgEnum('users_role_enum', [
  'TRADER',
  'ADMIN',
  'RISK_OFFICER',
  'SUPPORT_AGENT',
  'MARKET_MAKER',
  'FINANCE_MANAGER',
]);

export const withdrawalsStatusEnum = pgEnum('withdrawals_status_enum', [
  'REQUESTED',
  'APPROVED',
  'SENT',
  'COMPLETED',
  'REJECTED',
  'FAILED',
]);

export const walletLedgerRefTypeEnum = pgEnum('wallet_ledger_ref_type_enum', [
  'DEPOSIT',
  'WITHDRAW',
  'ORDER',
  'TRADE',
  'ADJUST',
  'TRANSFER',
  'EXTERNAL_DEPOSIT',
  'EXTERNAL_WITHDRAWAL',
  'EXTERNAL_SYNC',
  'RECONCILIATION',
]);

export const walletLedgerDirectionEnum = pgEnum('wallet_ledger_direction_enum', [
  'CREDIT',
  'DEBIT',
]);

export const notificationsTypeEnum = pgEnum('notifications_type_enum', [
  'system',
  'alert',
  'promo',
  'withdrawal_request',
  'withdrawal_approved',
  'withdrawal_rejected',
]);

export const ordersSideEnum = pgEnum('orders_side_enum', ['BUY', 'SELL']);
export const ordersTypeEnum = pgEnum('orders_type_enum', ['LIMIT', 'MARKET']);
export const ordersStatusEnum = pgEnum('orders_status_enum', [
  'OPEN',
  'PARTIAL',
  'FILLED',
  'CANCELLED',
  'REJECTED',
]);
export const ordersTimeInForceEnum = pgEnum('orders_time_in_force_enum', ['GTC', 'IOC', 'FOK']);

export const systemConfigsTypeEnum = pgEnum('system_configs_type_enum', [
  'string',
  'int',
  'float',
  'bool',
]);

export const systemConfigsCategoryEnum = pgEnum('system_configs_category_enum', [
  'tech',
  'finance',
  'core',
  'ops',
  'auth_security',
]);

export const linkedWalletsStatusEnum = pgEnum('linked_wallets_status_enum', [
  'PENDING',
  'VERIFIED',
  'REVOKED',
]);

export const onchainTransactionsTypeEnum = pgEnum('onchain_transactions_type_enum', [
  'DEPOSIT',
  'WITHDRAWAL',
  'TRANSFER',
  'SWEEP',
  'FUND',
]);

export const onchainTransactionsStatusEnum = pgEnum('onchain_transactions_status_enum', [
  'UNMATCHED',
  'PENDING',
  'CONFIRMING',
  'COMPLETED',
  'FAILED',
]);

export const onchainTransactionsAssetEnum = pgEnum('onchain_transactions_asset_enum', [
  'NATIVE',
  'USDT_TRC20',
]);

export const paymentMethodConfigsTypeEnum = pgEnum('payment_method_configs_type_enum', [
  'PAYOS',
  'ETH',
  'TRON',
  'SOL',
  'BSC',
]);

export const paymentMethodConfigsStatusEnum = pgEnum('payment_method_configs_status_enum', [
  'ACTIVE',
  'TRANSITIONING',
  'INACTIVE',
]);

export const aiConversationsIntentEnum = pgEnum('ai_conversations_intent_enum', [
  'guide',
  'market',
  'trading',
  'rag',
  'general',
]);

export const aiMessagesRoleEnum = pgEnum('ai_messages_role_enum', [
  'system',
  'user',
  'assistant',
  'tool',
]);

export const aiConversationDocChunksSourceEnum = pgEnum('ai_conversation_doc_chunks_source_enum', [
  'help_center',
  'faq',
  'docs',
  'manual',
]);

export const adminWalletAdjustmentsTypeEnum = pgEnum('admin_wallet_adjustments_type_enum', [
  'DEPOSIT',
  'WITHDRAW',
]);

export const userSecurityChangeRequestsStatusEnum = pgEnum(
  'user_security_change_requests_status_enum',
  ['PENDING', 'APPROVED', 'REJECTED'],
);
