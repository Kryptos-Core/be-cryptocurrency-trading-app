import { Injectable } from '@nestjs/common';
import { DataSource, In, Not } from 'typeorm';
import { TreasuryMainWallet } from '@/entities/treasury-main-wallet.entity';
import type {
  DomainPartial,
  TreasuryMainWalletChain,
  TreasuryMainWalletRecord,
} from '../../contracts';
import type { TreasuryMainWalletRepositoryPort } from '../../domain/ports';

/**
 * Persistence for treasury main wallets - keeps TypeORM usage out of TreasuryMainWalletService.
 * Implements TreasuryMainWalletRepositoryPort for DIP compliance.
 */
@Injectable()
export class TreasuryMainWalletRepository implements TreasuryMainWalletRepositoryPort {
  constructor(private readonly dataSource: DataSource) {}

  private repo() {
    return this.dataSource.getRepository(TreasuryMainWallet);
  }

  async countAll(): Promise<number> {
    return this.repo().count();
  }

  async findByChainForList(chain: TreasuryMainWalletChain): Promise<TreasuryMainWalletRecord[]> {
    const rows = await this.repo().find({
      where: { chain, status: In(['ACTIVE', 'PENDING_DELETION']) },
      order: { is_default: 'DESC', created_at: 'ASC' },
    });
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  async findPendingApprovalList(): Promise<TreasuryMainWalletRecord[]> {
    const rows = await this.repo().find({
      where: { status: In(['PENDING_APPROVAL', 'PENDING_DELETION']) },
      order: { created_at: 'ASC' },
    });
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  async findByMainWalletId(mainWalletId: string): Promise<TreasuryMainWalletRecord | null> {
    const row = await this.repo().findOne({ where: { main_wallet_id: mainWalletId } });
    return row ? this.mapEntityToRecord(row) : null;
  }

  async findByChainAndAddress(
    chain: TreasuryMainWalletChain,
    address: string,
  ): Promise<TreasuryMainWalletRecord | null> {
    const row = await this.repo().findOne({ where: { chain, address } });
    return row ? this.mapEntityToRecord(row) : null;
  }

  async findActiveDefaultOnChain(
    chain: TreasuryMainWalletChain,
  ): Promise<TreasuryMainWalletRecord | null> {
    const row = await this.repo().findOne({
      where: { chain, is_default: true, status: 'ACTIVE' },
    });
    return row ? this.mapEntityToRecord(row) : null;
  }

  async saveWallet(
    wallet: DomainPartial<TreasuryMainWalletRecord>,
  ): Promise<TreasuryMainWalletRecord> {
    const saved = await this.repo().save(wallet as Partial<TreasuryMainWallet>);
    return this.mapEntityToRecord(saved);
  }

  async saveNew(
    partial: DomainPartial<TreasuryMainWalletRecord>,
  ): Promise<TreasuryMainWalletRecord> {
    const entity = this.repo().create(partial as Partial<TreasuryMainWallet>);
    return this.mapEntityToRecord(await this.repo().save(entity));
  }

  async clearDefaultAndSetMainWallet(
    chain: TreasuryMainWalletChain,
    mainWalletId: string,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.update(TreasuryMainWallet, { chain, is_default: true }, { is_default: false });
      await manager.update(
        TreasuryMainWallet,
        { main_wallet_id: mainWalletId },
        { is_default: true },
      );
    });
  }

  async updateLabel(mainWalletId: string, label: string | null): Promise<void> {
    await this.repo().update({ main_wallet_id: mainWalletId }, { label });
  }

  async countActiveOthersOnChainExcluding(
    chain: TreasuryMainWalletChain,
    excludeMainWalletId: string,
  ): Promise<number> {
    return this.repo().count({
      where: { chain, main_wallet_id: Not(excludeMainWalletId), status: 'ACTIVE' },
    });
  }

  async deleteByMainWalletId(mainWalletId: string): Promise<void> {
    await this.repo().delete({ main_wallet_id: mainWalletId });
  }

  async updateLastRotatedAt(mainWalletId: string, at: Date): Promise<void> {
    await this.repo().update({ main_wallet_id: mainWalletId }, { last_rotated_at: at });
  }

  async findAllActiveDefaults(): Promise<TreasuryMainWalletRecord[]> {
    const rows = await this.repo().find({
      where: { is_default: true, status: 'ACTIVE' },
    });
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  private mapEntityToRecord(entity: TreasuryMainWallet): TreasuryMainWalletRecord {
    return {
      main_wallet_id: entity.main_wallet_id,
      chain: entity.chain,
      address: entity.address,
      encrypted_private_key: entity.encrypted_private_key,
      label: entity.label ?? null,
      is_default: entity.is_default,
      status: entity.status,
      created_by: entity.created_by ?? null,
      approved_by: entity.approved_by ?? null,
      approved_at: entity.approved_at ?? null,
      rejected_by: entity.rejected_by ?? null,
      rejected_at: entity.rejected_at ?? null,
      last_rotated_at: entity.last_rotated_at ?? null,
      rotation_interval_days: entity.rotation_interval_days ?? null,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
    };
  }
}
