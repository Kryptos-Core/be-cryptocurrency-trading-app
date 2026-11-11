import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { TransactionContext } from '@/common/types/transaction-context';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { adminWalletAdjustments } from '@/db/schema/config';
import { currencies } from '@/db/schema/currencies';
import { users } from '@/db/schema/users';
import { getTransaction } from '@/db/transaction-context';
import type {
  AdminAdjustmentRepositoryPort,
  CreateAdjustmentParams,
} from '@/modules/wallets/domain/ports';
import type { AdminAdjustWalletResponseDto } from '@/modules/wallets/dto/admin-adjust-wallet.dto';

/**
 * Infrastructure: Admin wallet adjustment persistence on Drizzle.
 */
@Injectable()
export class AdminWalletAdjustmentRepositoryImpl implements AdminAdjustmentRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async createAdjustment(
    params: CreateAdjustmentParams,
    ctx?: TransactionContext,
  ): Promise<AdminAdjustWalletResponseDto> {
    const executor = ctx ? getTransaction(ctx) : this.db;
    const created = await executor
      .insert(adminWalletAdjustments)
      .values({
        adjustment_id: params.adjustmentId,
        actor_user_id: params.actorUserId,
        target_user_id: params.targetUserId,
        currency_id: params.currencyId,
        amount: params.amount,
        type: params.type,
        note: params.note ?? null,
      })
      .returning();

    const row = created[0];
    if (!row) {
      throw new Error('create admin wallet adjustment returned no row');
    }
    return this.mapRow(row);
  }

  async findByTarget(
    targetUserId: string,
    limit: number = 50,
    offset: number = 0,
  ): Promise<AdminAdjustWalletResponseDto[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    const safeOffset = Math.max(offset, 0);

    // The actor and the target are both users, so the table is joined twice
    // through explicit aliases.
    const actorUsers = alias(users, 'actor_users');
    const targetUsers = alias(users, 'target_users');

    const rows = await this.db
      .select({
        adjustment_id: adminWalletAdjustments.adjustment_id,
        actor_user_id: adminWalletAdjustments.actor_user_id,
        target_user_id: adminWalletAdjustments.target_user_id,
        currency_id: adminWalletAdjustments.currency_id,
        amount: adminWalletAdjustments.amount,
        type: adminWalletAdjustments.type,
        note: adminWalletAdjustments.note,
        created_at: adminWalletAdjustments.created_at,
        actor_email: actorUsers.email,
        target_email: targetUsers.email,
        currency_symbol: currencies.symbol,
      })
      .from(adminWalletAdjustments)
      .leftJoin(actorUsers, eq(actorUsers.user_id, adminWalletAdjustments.actor_user_id))
      .leftJoin(targetUsers, eq(targetUsers.user_id, adminWalletAdjustments.target_user_id))
      .leftJoin(currencies, eq(currencies.currency_id, adminWalletAdjustments.currency_id))
      .where(eq(adminWalletAdjustments.target_user_id, targetUserId))
      .orderBy(desc(adminWalletAdjustments.created_at))
      .limit(safeLimit)
      .offset(safeOffset);

    return rows.map((row) => this.mapRow(row));
  }

  private mapRow(row: Record<string, unknown>): AdminAdjustWalletResponseDto {
    return {
      adjustmentId: String(row.adjustment_id ?? ''),
      actorUserId: String(row.actor_user_id ?? ''),
      targetUserId: String(row.target_user_id ?? ''),
      currencyId: String(row.currency_id ?? ''),
      amount: String(row.amount ?? '0'),
      type: row.type as 'DEPOSIT' | 'WITHDRAW',
      note: row.note != null ? String(row.note) : null,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at ?? ''),
      actorEmail: row.actor_email != null ? String(row.actor_email) : undefined,
      targetEmail: row.target_email != null ? String(row.target_email) : undefined,
      currencySymbol: row.currency_symbol != null ? String(row.currency_symbol) : undefined,
    };
  }
}
