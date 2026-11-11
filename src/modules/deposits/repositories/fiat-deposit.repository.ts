import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { FiatDeposit } from '@/entities/fiat-deposit.entity';
import type { FiatDepositRecord, FiatDepositStatus } from '../contracts';
import type { FiatDepositRepositoryPort } from '../domain/ports';

type DepositRow = Record<string, unknown>;

@Injectable()
export class FiatDepositRepository implements FiatDepositRepositoryPort {
  constructor(private readonly dataSource: DataSource) {}

  async createDeposit(
    depositId: string,
    userId: string,
    amount: string,
    orderCode: number,
    checkoutUrl: string,
    ctx?: TransactionContext,
  ): Promise<FiatDepositRecord> {
    const rows = await this.queryer(ctx).query(
      `INSERT INTO fiat_deposits (
         deposit_id, user_id, amount, status, order_code, checkout_url, created_at, updated_at
       ) VALUES (
         $1, $2, $3, 'PENDING', $4, $5, NOW(), NOW()
       )
       RETURNING deposit_id, user_id, amount, status, order_code, checkout_url, created_at, updated_at`,
      [depositId, userId, amount, orderCode, checkoutUrl],
    );
    const row = rows?.[0];
    if (!row) throw new Error('Failed to create fiat deposit');
    return this.mapRow(row);
  }

  async updateStatus(
    orderCode: number,
    status: FiatDepositStatus,
    ctx?: TransactionContext,
  ): Promise<FiatDepositRecord> {
    const rows = await this.queryer(ctx).query(
      `UPDATE fiat_deposits
       SET status = $2,
           updated_at = NOW()
       WHERE order_code = $1
       RETURNING deposit_id, user_id, amount, status, order_code, checkout_url, created_at, updated_at`,
      [orderCode, status],
    );
    const row = rows?.[0];
    if (!row) throw new Error('Failed to update fiat deposit status or not found');
    return this.mapRow(row);
  }

  async findByOrderCode(orderCode: number): Promise<FiatDepositRecord | null> {
    const rows = await this.dataSource.query(
      `SELECT deposit_id, user_id, amount, status, order_code, checkout_url, created_at, updated_at
       FROM fiat_deposits
       WHERE order_code = $1
       LIMIT 1`,
      [orderCode],
    );
    return rows?.[0] ? this.mapRow(rows[0]) : null;
  }

  async findByUser(userId: string): Promise<FiatDepositRecord[]> {
    const rows = await this.dataSource.query(
      `SELECT deposit_id, user_id, amount, status, order_code, checkout_url, created_at, updated_at
       FROM fiat_deposits
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId],
    );
    return (rows ?? []).map((row: DepositRow) => this.mapRow(row));
  }

  async findAllForAdmin(params: {
    userId?: string;
    status?: string;
    skip: number;
    limit: number;
  }): Promise<{ items: FiatDepositRecord[]; total: number }> {
    const repo = this.dataSource.getRepository(FiatDeposit);
    const qb = repo.createQueryBuilder('d').orderBy('d.created_at', 'DESC');

    if (params.userId) qb.andWhere('d.user_id = :userId', { userId: params.userId });
    if (params.status) qb.andWhere('d.status = :status', { status: params.status });

    const [items, total] = await qb.skip(params.skip).take(params.limit).getManyAndCount();
    return { items: items.map((item) => this.mapEntityToRecord(item)), total };
  }

  async transaction<R>(fn: (ctx: TransactionContext) => Promise<R>): Promise<R> {
    return this.dataSource.transaction((manager: EntityManager) =>
      fn(manager as unknown as TransactionContext),
    );
  }

  private queryer(ctx?: TransactionContext): DataSource | EntityManager {
    return (ctx as EntityManager | undefined) ?? this.dataSource;
  }

  private mapRow(row: DepositRow): FiatDepositRecord {
    return {
      deposit_id: String(row.deposit_id ?? ''),
      user_id: String(row.user_id ?? ''),
      amount: String(row.amount ?? '0'),
      status: row.status as FiatDepositStatus,
      order_code: Number(row.order_code ?? 0),
      checkout_url: row.checkout_url != null ? String(row.checkout_url) : null,
      created_at: row.created_at as Date,
      updated_at: row.updated_at as Date,
    };
  }

  private mapEntityToRecord(entity: FiatDeposit): FiatDepositRecord {
    return {
      deposit_id: entity.deposit_id,
      user_id: entity.user_id,
      amount: entity.amount,
      status: entity.status,
      order_code: entity.order_code,
      checkout_url: entity.checkout_url ?? null,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
    };
  }
}
