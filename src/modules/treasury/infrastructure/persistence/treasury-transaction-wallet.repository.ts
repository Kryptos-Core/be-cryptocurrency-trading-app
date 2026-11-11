import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { NotFoundException } from '@/common/exceptions';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import type { ChainDbValue } from '@/db/schema/chain-values';
import type { TransactionWalletPurposeValue } from '@/db/schema/enums';
import { transactionWallets } from '@/db/schema/treasury';
import type {
  DomainPartial,
  TransactionWalletFilter,
  TransactionWalletRecord,
} from '../../contracts';
import type { TreasuryTransactionWalletRepositoryPort } from '../../domain/ports';

export const TRON_DEPOSIT_UI_CHAINS = ['TRON_MAINNET', 'TRON_NILE', 'TRON_SHASTA'] as const;
export type TronDepositUiChain = (typeof TRON_DEPOSIT_UI_CHAINS)[number];

/** EVM chains that support user deposit addresses via transaction wallets. */
export const EVM_DEPOSIT_UI_CHAINS = [
  'ETH_MAINNET',
  'ETH_SEPOLIA',
  'BSC_MAINNET',
  'BSC_CHAPEL',
  'BASE_MAINNET',
  'BASE_SEPOLIA',
  'ARBITRUM_MAINNET',
  'ARBITRUM_SEPOLIA',
  'OPTIMISM_MAINNET',
  'OPTIMISM_SEPOLIA',
  'POLYGON_MAINNET',
  'POLYGON_AMOY',
  'AVALANCHE_MAINNET',
  'AVALANCHE_FUJI',
  'GNOSIS_MAINNET',
  'GNOSIS_CHIADO',
  'LINEA_MAINNET',
  'LINEA_SEPOLIA',
  'FANTOM_MAINNET',
  'FANTOM_TESTNET',
] as const;
export type EvmDepositUiChain = (typeof EVM_DEPOSIT_UI_CHAINS)[number];

type TransactionWalletRow = typeof transactionWallets.$inferSelect;

@Injectable()
export class TreasuryTransactionWalletRepository
  implements TreasuryTransactionWalletRepositoryPort
{
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async countAll(): Promise<number> {
    const rows = await this.db.select({ value: count() }).from(transactionWallets);
    return Number(rows[0]?.value ?? 0);
  }

  async createAndSave(
    partial: DomainPartial<TransactionWalletRecord>,
  ): Promise<TransactionWalletRecord> {
    const [created] = await this.db
      .insert(transactionWallets)
      .values({
        wallet_id: partial.wallet_id ?? '',
        chain: (partial.chain ?? '') as ChainDbValue,
        address: partial.address ?? '',
        purpose: (partial.purpose ?? 'BOTH') as TransactionWalletPurposeValue,
        encrypted_private_key: partial.encrypted_private_key ?? '',
        label: partial.label ?? null,
        is_active: partial.is_active ?? true,
        is_default_user_deposit: partial.is_default_user_deposit ?? false,
        default_set_at: partial.default_set_at ?? null,
      })
      .returning();
    if (!created) {
      throw new Error('Failed to create transaction wallet');
    }
    return this.mapRowToRecord(created);
  }

  async save(wallet: TransactionWalletRecord): Promise<TransactionWalletRecord> {
    const [saved] = await this.db
      .update(transactionWallets)
      .set({
        chain: wallet.chain as ChainDbValue,
        address: wallet.address,
        purpose: wallet.purpose as TransactionWalletPurposeValue,
        encrypted_private_key: wallet.encrypted_private_key,
        label: wallet.label ?? null,
        is_active: wallet.is_active,
        is_default_user_deposit: wallet.is_default_user_deposit,
        default_set_at: wallet.default_set_at ?? null,
      })
      .where(eq(transactionWallets.wallet_id, wallet.wallet_id))
      .returning();
    if (!saved) {
      throw new NotFoundException('Transaction wallet', wallet.wallet_id);
    }
    return this.mapRowToRecord(saved);
  }

  async findByWalletId(walletId: string): Promise<TransactionWalletRecord | null> {
    const rows = await this.db
      .select()
      .from(transactionWallets)
      .where(eq(transactionWallets.wallet_id, walletId))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findManyOrdered(where: TransactionWalletFilter): Promise<TransactionWalletRecord[]> {
    const conditions: SQL[] = [];
    if (where.chain) conditions.push(eq(transactionWallets.chain, where.chain));
    if (where.purpose) conditions.push(eq(transactionWallets.purpose, where.purpose));
    if (where.is_active !== undefined) {
      conditions.push(eq(transactionWallets.is_active, where.is_active));
    }
    if (where.is_default_user_deposit !== undefined) {
      conditions.push(
        eq(transactionWallets.is_default_user_deposit, where.is_default_user_deposit),
      );
    }

    const rows = await this.db
      .select()
      .from(transactionWallets)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(transactionWallets.created_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findForDepositConfiguration(): Promise<TransactionWalletRecord[]> {
    const rows = await this.db
      .select()
      .from(transactionWallets)
      .where(
        and(
          inArray(transactionWallets.chain, [
            ...TRON_DEPOSIT_UI_CHAINS,
            ...EVM_DEPOSIT_UI_CHAINS,
          ] as unknown as ChainDbValue[]),
          inArray(transactionWallets.purpose, ['DEPOSIT', 'BOTH']),
        ),
      )
      .orderBy(
        desc(transactionWallets.is_default_user_deposit),
        desc(transactionWallets.default_set_at),
        desc(transactionWallets.created_at),
      );
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findDefaultUserDepositWallet(
    chain: ChainDbValue,
  ): Promise<TransactionWalletRecord | null> {
    const rows = await this.db
      .select()
      .from(transactionWallets)
      .where(
        and(
          eq(transactionWallets.chain, chain),
          eq(transactionWallets.is_default_user_deposit, true),
          eq(transactionWallets.is_active, true),
          inArray(transactionWallets.purpose, ['DEPOSIT', 'BOTH']),
        ),
      )
      .orderBy(desc(transactionWallets.default_set_at), desc(transactionWallets.created_at))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  /**
   * Clears default flag for same chain, then marks `wallet` as default (caller validated business rules).
   */
  async setDefaultUserDepositInTransaction(
    wallet: TransactionWalletRecord,
  ): Promise<TransactionWalletRecord> {
    return this.db.transaction(async (tx) => {
      const freshRows = await tx
        .select()
        .from(transactionWallets)
        .where(eq(transactionWallets.wallet_id, wallet.wallet_id))
        .limit(1);
      const fresh = freshRows[0];
      if (!fresh) {
        throw new NotFoundException('Transaction wallet', wallet.wallet_id);
      }

      await tx
        .update(transactionWallets)
        .set({ is_default_user_deposit: false, default_set_at: null })
        .where(
          and(
            eq(transactionWallets.chain, fresh.chain),
            eq(transactionWallets.is_default_user_deposit, true),
          ),
        );

      const [updated] = await tx
        .update(transactionWallets)
        .set({ is_default_user_deposit: true, default_set_at: new Date() })
        .where(eq(transactionWallets.wallet_id, wallet.wallet_id))
        .returning();
      if (!updated) {
        throw new NotFoundException('Transaction wallet', wallet.wallet_id);
      }
      return this.mapRowToRecord(updated);
    });
  }

  async findActiveWithdrawalCandidates(
    chain: ChainDbValue,
  ): Promise<TransactionWalletRecord[]> {
    const rows = await this.db
      .select()
      .from(transactionWallets)
      .where(
        and(
          eq(transactionWallets.chain, chain),
          eq(transactionWallets.is_active, true),
          inArray(transactionWallets.purpose, ['WITHDRAWAL', 'BOTH']),
        ),
      );
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async deleteByWalletId(walletId: string): Promise<void> {
    const deleted = await this.db
      .delete(transactionWallets)
      .where(eq(transactionWallets.wallet_id, walletId))
      .returning({ wallet_id: transactionWallets.wallet_id });
    if (deleted.length === 0) {
      throw new NotFoundException('Transaction wallet', walletId);
    }
  }

  private mapRowToRecord(row: TransactionWalletRow): TransactionWalletRecord {
    return {
      wallet_id: row.wallet_id,
      chain: row.chain,
      address: row.address,
      purpose: row.purpose,
      encrypted_private_key: row.encrypted_private_key,
      label: row.label ?? null,
      is_active: row.is_active,
      is_default_user_deposit: row.is_default_user_deposit,
      default_set_at: row.default_set_at ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
