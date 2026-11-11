import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import type { ChainDbValue } from '@/db/schema/chain-values';
import type { TreasuryMainWalletStatusValue } from '@/db/schema/enums';
import { treasuryMainWallets } from '@/db/schema/treasury';
import type {
  DomainPartial,
  TreasuryMainWalletChain,
  TreasuryMainWalletRecord,
} from '../../contracts';
import type { TreasuryMainWalletRepositoryPort } from '../../domain/ports';

type TreasuryMainWalletRow = typeof treasuryMainWallets.$inferSelect;

/**
 * Persistence for treasury main wallets — keeps the ORM out of TreasuryMainWalletService.
 * Implements TreasuryMainWalletRepositoryPort for DIP compliance.
 */
@Injectable()
export class TreasuryMainWalletRepository implements TreasuryMainWalletRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async countAll(): Promise<number> {
    const rows = await this.db.select({ value: count() }).from(treasuryMainWallets);
    return Number(rows[0]?.value ?? 0);
  }

  async findByChainForList(chain: TreasuryMainWalletChain): Promise<TreasuryMainWalletRecord[]> {
    const rows = await this.db
      .select()
      .from(treasuryMainWallets)
      .where(
        and(
          eq(treasuryMainWallets.chain, chain),
          inArray(treasuryMainWallets.status, ['ACTIVE', 'PENDING_DELETION']),
        ),
      )
      .orderBy(desc(treasuryMainWallets.is_default), asc(treasuryMainWallets.created_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findPendingApprovalList(): Promise<TreasuryMainWalletRecord[]> {
    const rows = await this.db
      .select()
      .from(treasuryMainWallets)
      .where(inArray(treasuryMainWallets.status, ['PENDING_APPROVAL', 'PENDING_DELETION']))
      .orderBy(asc(treasuryMainWallets.created_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findByMainWalletId(mainWalletId: string): Promise<TreasuryMainWalletRecord | null> {
    const rows = await this.db
      .select()
      .from(treasuryMainWallets)
      .where(eq(treasuryMainWallets.main_wallet_id, mainWalletId))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findByChainAndAddress(
    chain: ChainDbValue,
    address: string,
  ): Promise<TreasuryMainWalletRecord | null> {
    const rows = await this.db
      .select()
      .from(treasuryMainWallets)
      .where(and(eq(treasuryMainWallets.chain, chain), eq(treasuryMainWallets.address, address)))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findActiveDefaultOnChain(
    chain: ChainDbValue,
  ): Promise<TreasuryMainWalletRecord | null> {
    const rows = await this.db
      .select()
      .from(treasuryMainWallets)
      .where(
        and(
          eq(treasuryMainWallets.chain, chain),
          eq(treasuryMainWallets.is_default, true),
          eq(treasuryMainWallets.status, 'ACTIVE'),
        ),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async saveWallet(
    wallet: DomainPartial<TreasuryMainWalletRecord>,
  ): Promise<TreasuryMainWalletRecord> {
    const { main_wallet_id: mainWalletId, ...rest } = wallet;
    if (!mainWalletId) {
      throw new Error('saveWallet requires main_wallet_id');
    }
    const [saved] = await this.db
      .update(treasuryMainWallets)
      .set(rest)
      .where(eq(treasuryMainWallets.main_wallet_id, mainWalletId))
      .returning();
    if (!saved) {
      throw new Error(`Treasury main wallet ${mainWalletId} not found`);
    }
    return this.mapRowToRecord(saved);
  }

  async saveNew(
    partial: DomainPartial<TreasuryMainWalletRecord>,
  ): Promise<TreasuryMainWalletRecord> {
    const [created] = await this.db
      .insert(treasuryMainWallets)
      .values({
        main_wallet_id: partial.main_wallet_id ?? '',
        chain: (partial.chain ?? '') as ChainDbValue,
        address: partial.address ?? '',
        encrypted_private_key: partial.encrypted_private_key ?? '',
        label: partial.label ?? null,
        is_default: partial.is_default ?? false,
        status: (partial.status ?? 'PENDING_APPROVAL') as TreasuryMainWalletStatusValue,
        created_by: partial.created_by ?? null,
        approved_by: partial.approved_by ?? null,
        approved_at: partial.approved_at ?? null,
        rejected_by: partial.rejected_by ?? null,
        rejected_at: partial.rejected_at ?? null,
        last_rotated_at: partial.last_rotated_at ?? null,
        rotation_interval_days: partial.rotation_interval_days ?? null,
      })
      .returning();
    if (!created) {
      throw new Error('Failed to create treasury main wallet');
    }
    return this.mapRowToRecord(created);
  }

  async clearDefaultAndSetMainWallet(
    chain: ChainDbValue,
    mainWalletId: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(treasuryMainWallets)
        .set({ is_default: false })
        .where(and(eq(treasuryMainWallets.chain, chain), eq(treasuryMainWallets.is_default, true)));
      await tx
        .update(treasuryMainWallets)
        .set({ is_default: true })
        .where(eq(treasuryMainWallets.main_wallet_id, mainWalletId));
    });
  }

  async updateLabel(mainWalletId: string, label: string | null): Promise<void> {
    await this.db
      .update(treasuryMainWallets)
      .set({ label })
      .where(eq(treasuryMainWallets.main_wallet_id, mainWalletId));
  }

  async countActiveOthersOnChainExcluding(
    chain: ChainDbValue,
    excludeMainWalletId: string,
  ): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(treasuryMainWallets)
      .where(
        and(
          eq(treasuryMainWallets.chain, chain),
          ne(treasuryMainWallets.main_wallet_id, excludeMainWalletId),
          eq(treasuryMainWallets.status, 'ACTIVE'),
        ),
      );
    return Number(rows[0]?.value ?? 0);
  }

  async deleteByMainWalletId(mainWalletId: string): Promise<void> {
    await this.db
      .delete(treasuryMainWallets)
      .where(eq(treasuryMainWallets.main_wallet_id, mainWalletId));
  }

  async updateLastRotatedAt(mainWalletId: string, at: Date): Promise<void> {
    await this.db
      .update(treasuryMainWallets)
      .set({ last_rotated_at: at })
      .where(eq(treasuryMainWallets.main_wallet_id, mainWalletId));
  }

  async findAllActiveDefaults(): Promise<TreasuryMainWalletRecord[]> {
    const rows = await this.db
      .select()
      .from(treasuryMainWallets)
      .where(
        and(
          eq(treasuryMainWallets.is_default, true),
          eq(treasuryMainWallets.status, 'ACTIVE'),
        ),
      );
    return rows.map((row) => this.mapRowToRecord(row));
  }

  private mapRowToRecord(row: TreasuryMainWalletRow): TreasuryMainWalletRecord {
    return {
      main_wallet_id: row.main_wallet_id,
      chain: row.chain,
      address: row.address,
      encrypted_private_key: row.encrypted_private_key,
      label: row.label ?? null,
      is_default: row.is_default,
      status: row.status,
      created_by: row.created_by ?? null,
      approved_by: row.approved_by ?? null,
      approved_at: row.approved_at ?? null,
      rejected_by: row.rejected_by ?? null,
      rejected_at: row.rejected_at ?? null,
      last_rotated_at: row.last_rotated_at ?? null,
      rotation_interval_days: row.rotation_interval_days ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
