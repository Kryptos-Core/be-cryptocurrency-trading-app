import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { uuidv7 } from 'uuidv7';
import type { BlockchainChainDbValue } from '@/common/constants/blockchain-chain-db';
import { OnchainTxStatus } from '@/common/enums';
import { calcSkip } from '@/common/utils/pagination.util';
import { TreasuryOperation } from '@/entities/treasury-operation.entity';
import { OnchainTransaction } from '@/modules/blockchain';
import type {
  DomainPartial,
  TreasuryMainWalletChain,
  TreasuryOperationRecord,
} from '@/modules/treasury';
import type { TreasuryOperationRepositoryPort } from '../../domain/ports';
import type { ListTreasuryOperationsDto } from '../../dto';

type TreasuryOperationType = 'SWEEP' | 'FUND';

@Injectable()
export class TreasuryOperationRepository implements TreasuryOperationRepositoryPort {
  constructor(private readonly dataSource: DataSource) {}

  async createPendingOperation(params: {
    type: TreasuryOperationType;
    chain: TreasuryMainWalletChain;
    fromWalletId: string | null;
    toWalletId: string | null;
    amount: string;
    asset?: 'NATIVE' | 'USDT_TRC20';
    actorUserId: string;
  }): Promise<TreasuryOperationRecord> {
    const repo = this.dataSource.getRepository(TreasuryOperation);
    const operation = repo.create({
      operation_id: uuidv7(),
      type: params.type,
      chain: params.chain,
      from_wallet_id: params.fromWalletId,
      to_wallet_id: params.toWalletId,
      amount: params.amount,
      asset: params.asset ?? 'NATIVE',
      tx_hash: null,
      onchain_tx_id: null,
      status: 'PENDING',
      actor_user_id: params.actorUserId,
      failure_reason: null,
      completed_at: null,
    });
    return this.mapEntityToRecord(await repo.save(operation));
  }

  async findByOperationIdWithWallets(
    operationId: string,
  ): Promise<TreasuryOperationRecord | null> {
    const row = await this.dataSource.getRepository(TreasuryOperation).findOne({
      where: { operation_id: operationId },
      relations: ['from_wallet', 'to_wallet'],
    });
    return row ? this.mapEntityToRecord(row) : null;
  }

  async findByOperationId(operationId: string): Promise<TreasuryOperationRecord | null> {
    const row = await this.dataSource.getRepository(TreasuryOperation).findOne({
      where: { operation_id: operationId },
    });
    return row ? this.mapEntityToRecord(row) : null;
  }

  /** Also update findActiveDuplicateOperation to include TX_BROADCAST in non-terminal states */
  async findActiveDuplicateOperation(params: {
    type: TreasuryOperationType;
    walletId: string;
    asset: 'NATIVE' | 'USDT_TRC20';
    amount: string;
    actorUserId: string;
  }): Promise<TreasuryOperationRecord | null> {
    const repo = this.dataSource.getRepository(TreasuryOperation);
    const base = {
      type: params.type,
      asset: params.asset,
      amount: params.amount,
      actor_user_id: params.actorUserId,
      status: In(['PENDING', 'PROCESSING', 'TX_BROADCAST'] as const),
    };
    if (params.type === 'FUND') {
      const row = await repo.findOne({
        where: { ...base, to_wallet_id: params.walletId },
      });
      return row ? this.mapEntityToRecord(row) : null;
    }
    const row = await repo.findOne({
      where: { ...base, from_wallet_id: params.walletId },
    });
    return row ? this.mapEntityToRecord(row) : null;
  }

  /** Count Fund/Sweep rows still in-flight for this transaction wallet (either side). */
  async countNonTerminalForWallet(walletId: string): Promise<number> {
    const active = ['PENDING', 'PROCESSING', 'TX_BROADCAST'] as const;
    return this.dataSource.getRepository(TreasuryOperation).count({
      where: [
        { from_wallet_id: walletId, status: In([...active]) },
        { to_wallet_id: walletId, status: In([...active]) },
      ],
    });
  }

  async updateByOperationId(
    operationId: string,
    partial: DomainPartial<TreasuryOperationRecord>,
  ): Promise<void> {
    await this.dataSource
      .getRepository(TreasuryOperation)
      .update({ operation_id: operationId }, partial);
  }

  async listWithFilters(filter: ListTreasuryOperationsDto): Promise<{
    items: TreasuryOperationRecord[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const offset = calcSkip(page, limit);

    const qb = this.dataSource
      .getRepository(TreasuryOperation)
      .createQueryBuilder('op')
      .leftJoinAndSelect('op.from_wallet', 'from_wallet')
      .leftJoinAndSelect('op.to_wallet', 'to_wallet')
      // Operations that have a tx_hash are already shown as on-chain transactions.
      // Exclude them here to prevent duplicate display between "Operations" and "Transactions" tabs.
      .where('NOT (op.status = :completedStatus AND op.tx_hash IS NOT NULL)', {
        completedStatus: 'COMPLETED',
      })
      .orderBy('op.created_at', 'DESC')
      .skip(offset)
      .take(limit);

    if (filter.chain) qb.andWhere('op.chain = :chain', { chain: filter.chain });
    if (filter.type) qb.andWhere('op.type = :type', { type: filter.type });
    if (filter.status) qb.andWhere('op.status = :status', { status: filter.status });
    if (filter.q) {
      qb.andWhere('(op.tx_hash LIKE :q OR op.operation_id LIKE :q)', { q: `%${filter.q}%` });
    }

    const [items, total] = await qb.getManyAndCount();
    return { items: items.map((item) => this.mapEntityToRecord(item)), total, page, limit };
  }

  /**
   * Atomic persist: new on-chain row + operation completed fields (treasury Fund/Sweep success path).
   * Idempotent: skips onchain_tx insert if the row already exists (e.g. Bull retry after successful finalize).
   */
  async finalizeSuccessWithOnchainTx(params: {
    operation: TreasuryOperationRecord;
    fromAddress: string;
    toAddress: string;
    txHash: string;
    amount: string;
  }): Promise<void> {
    const { operation, fromAddress, toAddress, txHash, amount } = params;
    await this.dataSource.transaction(async (manager) => {
      const onchainRepo = manager.getRepository(OnchainTransaction);
      const opRepo = manager.getRepository(TreasuryOperation);

      const existing = await onchainRepo.findOne({
        where: { chain: operation.chain, tx_hash: txHash, log_index: 0 },
        select: ['tx_id'],
      });

      if (existing) {
        await opRepo.update(
          { operation_id: operation.operation_id },
          {
            status: 'COMPLETED',
            amount,
            tx_hash: txHash,
            onchain_tx_id: existing.tx_id,
            completed_at: new Date(),
            failure_reason: null,
          },
        );
        return;
      }

      const txId = uuidv7();
      const now = new Date();
      await onchainRepo.save({
        tx_id: txId,
        user_id: operation.actor_user_id,
        linked_wallet_id: null,
        treasury_operation_id: operation.operation_id,
        chain: operation.chain,
        type: operation.type,
        tx_hash: txHash,
        log_index: 0,
        from_address: fromAddress,
        to_address: toAddress,
        amount,
        confirmations: 1,
        status: OnchainTxStatus.COMPLETED,
        confirmed_at: now,
        credited_currency_id: null,
        credited_amount: null,
        conversion_rate: null,
      });

      await opRepo.update(
        { operation_id: operation.operation_id },
        {
          status: 'COMPLETED',
          amount,
          tx_hash: txHash,
          onchain_tx_id: txId,
          completed_at: new Date(),
          failure_reason: null,
        },
      );
    });
  }

  async findOnchainTreasuryLeg(
    chain: BlockchainChainDbValue,
    txHash: string,
    logIndex: number,
  ): Promise<{ treasury_operation_id: string | null } | null> {
    const row = await this.dataSource.getRepository(OnchainTransaction).findOne({
      where: {
        chain,
        tx_hash: txHash,
        log_index: logIndex,
      },
      select: ['treasury_operation_id'],
    });
    if (!row) {
      return null;
    }
    return { treasury_operation_id: row.treasury_operation_id };
  }

  /**
   * Atomic: set broadcast_idempotency_key + status=TX_BROADCAST only if currently
   * in PENDING or PROCESSING state (prevents double-broadcast on concurrent retries).
   * Returns true if the row was updated, false if already past this stage.
   */
  async setBroadcastIdempotencyKey(operationId: string, key: string): Promise<boolean> {
    const result = await this.dataSource
      .getRepository(TreasuryOperation)
      .update(
        { operation_id: operationId, status: In(['PENDING', 'PROCESSING'] as const) },
        { status: 'TX_BROADCAST', broadcast_idempotency_key: key },
      );
    return (result.affected ?? 0) > 0;
  }

  /** Find operations stuck in TX_BROADCAST for longer than olderThanMinutes. */
  async findStaleTxBroadcastOperations(
    olderThanMinutes: number,
  ): Promise<TreasuryOperationRecord[]> {
    const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);
    const rows = await this.dataSource
      .getRepository(TreasuryOperation)
      .createQueryBuilder('op')
      .where('op.status = :status', { status: 'TX_BROADCAST' })
      .andWhere('op.updated_at < :cutoff', { cutoff })
      .getMany();
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  private mapEntityToRecord(entity: TreasuryOperation): TreasuryOperationRecord {
    return {
      operation_id: entity.operation_id,
      type: entity.type,
      chain: entity.chain,
      from_wallet_id: entity.from_wallet_id ?? null,
      to_wallet_id: entity.to_wallet_id ?? null,
      amount: entity.amount,
      asset: entity.asset,
      tx_hash: entity.tx_hash ?? null,
      onchain_tx_id: entity.onchain_tx_id ?? null,
      status: entity.status,
      broadcast_idempotency_key: entity.broadcast_idempotency_key ?? null,
      actor_user_id: entity.actor_user_id,
      failure_reason: entity.failure_reason ?? null,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
      completed_at: entity.completed_at ?? null,
      from_wallet: entity.from_wallet
        ? this.mapRelation(entity.from_wallet)
        : (entity.from_wallet ?? null),
      to_wallet: entity.to_wallet ? this.mapRelation(entity.to_wallet) : (entity.to_wallet ?? null),
    };
  }

  private mapRelation(wallet: TreasuryOperation['from_wallet']): TreasuryOperationRecord['from_wallet'] {
    if (!wallet) return null;
    return {
      wallet_id: wallet.wallet_id,
      chain: wallet.chain,
      address: wallet.address,
      purpose: wallet.purpose,
      encrypted_private_key: wallet.encrypted_private_key,
      label: wallet.label ?? null,
      is_active: wallet.is_active,
      is_default_user_deposit: wallet.is_default_user_deposit,
      default_set_at: wallet.default_set_at ?? null,
      created_at: wallet.created_at,
      updated_at: wallet.updated_at,
    };
  }
}
