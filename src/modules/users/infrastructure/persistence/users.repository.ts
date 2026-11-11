import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { UserRole } from '@/common/enums';
import { calcSkip } from '@/common/utils/pagination.util';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { userSecurityChangeRequests, users } from '@/db/schema/users';
import type { UserRecord } from '@/modules/users/contracts';
import type { BlockchainOnchainTransactionRecord } from '@/modules/blockchain';
import type { UserFilterDto } from '@/modules/users/dto/user-filter.dto';

type SortColumn = 'created_at' | 'email' | 'first_name';

type UserSecurityChangeItem = {
  request_id: string;
  change_type: string;
  status: string;
  requested_at: Date;
  reviewed_at: Date | null;
  reviewed_by: string | null;
  review_note: string | null;
};

type PendingSecurityChangeRequest = {
  request_id: string;
  user_id: string;
  change_type: string;
  payload_json: string;
  requested_at: Date;
  user_email: string;
  first_name: string | null;
  last_name: string | null;
};

type ReviewedSecurityChangeRequest = {
  request_id: string;
  user_id: string;
  status: string;
};

/**
 * Users Repository - PostgreSQL-native data access layer.
 */
@Injectable()
export class UsersRepository {
  private readonly logger = new Logger(UsersRepository.name);

  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findById(userId: string): Promise<UserRecord | null> {
    const rows = await this.db.select().from(users).where(eq(users.user_id, userId)).limit(1);
    return (rows[0] as UserRecord | undefined) ?? null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const rows = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return (rows[0] as UserRecord | undefined) ?? null;
  }

  async findActiveForSandbox(): Promise<
    Array<{
      user_id: string;
      email: string;
      first_name: string | null;
      last_name: string | null;
      role: UserRole;
      status: 'ACTIVE' | 'BANNED' | 'PENDING';
      avatar_url: string | null;
      created_at: Date;
    }>
  > {
    const rows = await this.db
      .select({
        user_id: users.user_id,
        email: users.email,
        first_name: users.first_name,
        last_name: users.last_name,
        role: users.role,
        status: users.status,
        avatar_url: users.avatar_url,
        created_at: users.created_at,
      })
      .from(users)
      .where(eq(users.status, 'ACTIVE'))
      .orderBy(sql`${users.role} ASC, ${users.created_at} DESC`);

    return rows as unknown as Array<{
      user_id: string;
      email: string;
      first_name: string | null;
      last_name: string | null;
      role: UserRole;
      status: 'ACTIVE' | 'BANNED' | 'PENDING';
      avatar_url: string | null;
      created_at: Date;
    }>;
  }

  async findAll(page: number = 1, limit: number = 10): Promise<{ users: UserRecord[]; total: number }> {
    const result = await this.findAllWithFilters({ page, limit });
    return { users: result.users, total: result.total };
  }

  async findAllWithFilters(
    filters: UserFilterDto,
  ): Promise<{ users: UserRecord[]; total: number; page: number; limit: number }> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const skip = calcSkip(page, limit);

    const conditions = [];

    const search = filters.search?.trim();
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        sql`(${users.email} ILIKE ${pattern} OR ${users.first_name} ILIKE ${pattern} OR ${users.last_name} ILIKE ${pattern})`,
      );
    }

    if (filters.email?.trim()) {
      conditions.push(eq(users.email, filters.email.toLowerCase().trim()));
    }

    if (filters.role) {
      conditions.push(eq(users.role, filters.role));
    }

    if (filters.status) {
      conditions.push(eq(users.status, filters.status));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const sortColumn = this.resolveSortColumn(filters.sortBy);
    const sortDir = filters.sortOrder === 'ASC' ? 'ASC' : 'DESC';

    const countRows = await this.db
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(users)
      .where(where);

    const result = await this.db
      .select()
      .from(users)
      .where(where)
      .orderBy(sql.raw(`${sortColumn} ${sortDir}`))
      .limit(limit)
      .offset(skip);

    return {
      users: result as unknown as UserRecord[],
      total: Number(countRows[0]?.total ?? 0),
      page,
      limit,
    };
  }

  async findTestUsersByRole(role: UserRole, search?: string, limit: number = 20): Promise<UserRecord[]> {
    const conditions = [eq(users.role, role), eq(users.status, 'ACTIVE')];

    const trimmedSearch = search?.trim();
    if (trimmedSearch) {
      const pattern = `%${trimmedSearch}%`;
      conditions.push(
        sql`(${users.email} ILIKE ${pattern} OR ${users.first_name} ILIKE ${pattern} OR ${users.last_name} ILIKE ${pattern})`,
      );
    }

    const rows = await this.db
      .select()
      .from(users)
      .where(and(...conditions))
      .orderBy(sql`${users.created_at} DESC`)
      .limit(limit);

    return rows as unknown as UserRecord[];
  }

  async findSecurityChangesByUserId(
    userId: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{ items: UserSecurityChangeItem[]; total: number }> {
    const skip = calcSkip(page, limit);
    const rows = await this.db
      .select({
        request_id: userSecurityChangeRequests.request_id,
        change_type: userSecurityChangeRequests.change_type,
        status: userSecurityChangeRequests.status,
        requested_at: userSecurityChangeRequests.requested_at,
        reviewed_at: userSecurityChangeRequests.reviewed_at,
        reviewed_by: userSecurityChangeRequests.reviewed_by,
        review_note: userSecurityChangeRequests.review_note,
      })
      .from(userSecurityChangeRequests)
      .where(eq(userSecurityChangeRequests.user_id, userId))
      .orderBy(sql`${userSecurityChangeRequests.requested_at} DESC`)
      .limit(limit)
      .offset(skip);

    const countRows = await this.db
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(userSecurityChangeRequests)
      .where(eq(userSecurityChangeRequests.user_id, userId));

    return {
      items: rows as unknown as UserSecurityChangeItem[],
      total: Number(countRows[0]?.total ?? 0),
    };
  }

  async findOnchainTransactionsByUser(
    userId: string,
    skip: number,
    limit: number,
  ): Promise<{ items: BlockchainOnchainTransactionRecord[]; total: number }> {
    const result = await this.db.execute(sql`
      SELECT tx_id, user_id, linked_wallet_id, chain, type, asset, tx_hash, log_index,
              from_address, to_address, amount, confirmations, status, confirmed_at,
              credited_currency_id, credited_amount, conversion_rate, treasury_operation_id, created_at
         FROM onchain_transactions
        WHERE user_id = ${userId}
        ORDER BY created_at DESC
        LIMIT ${limit} OFFSET ${skip}
    `);

    const total = await this.db.execute(sql`
      SELECT COUNT(*)::int AS total FROM onchain_transactions WHERE user_id = ${userId}
    `);

    return {
      items: result.rows as unknown as BlockchainOnchainTransactionRecord[],
      total: Number(total.rows[0]?.total ?? 0),
    };
  }

  async createUser(
    email: string,
    passwordHash: string,
    firstName?: string | null,
    lastName?: string | null,
    role: UserRole = UserRole.TRADER,
  ): Promise<UserRecord> {
    const userId = newUuid();
    await this.db.insert(users).values({
      user_id: userId,
      email: email.toLowerCase(),
      password_hash: passwordHash,
      first_name: firstName ?? null,
      last_name: lastName ?? null,
      status: 'ACTIVE',
      role,
      two_fa_enabled: 0,
      identity_verified: 0,
      email_verified: 0,
    });

    const createdUser = await this.findById(userId);
    if (!createdUser) {
      throw new Error(`Created user ${userId} was not found`);
    }
    return createdUser;
  }

  async create(email: string, passwordHash: string): Promise<UserRecord> {
    return this.createUser(email, passwordHash, null, null, UserRole.TRADER);
  }

  async update(
    userId: string,
    updates: { email?: string; status?: string; role?: UserRole; identityVerified?: boolean },
  ): Promise<void> {
    const patch: Partial<typeof users.$inferInsert> = {};
    if (updates.email !== undefined) patch.email = updates.email ? updates.email.toLowerCase() : '';
    if (updates.status !== undefined) patch.status = updates.status as typeof users.$inferInsert.status;
    if (updates.role !== undefined) patch.role = updates.role;
    if (updates.identityVerified !== undefined) patch.identity_verified = updates.identityVerified ? 1 : 0;

    if (Object.keys(patch).length === 0) {
      return;
    }

    await this.db.update(users).set(patch).where(eq(users.user_id, userId));

    this.logger.log(`User updated: ${userId}`);
  }

  async delete(userId: string): Promise<void> {
    await this.db.update(users).set({ status: 'BANNED' }).where(eq(users.user_id, userId));
    this.logger.log(`User deleted (soft): ${userId}`);
  }

  async getStatistics(): Promise<{
    total: number;
    active: number;
    banned: number;
    pending: number;
  }> {
    const rows = await this.db.execute(sql`
      SELECT
        COUNT(*)::int AS total,
        SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END)::int AS active,
        SUM(CASE WHEN status = 'BANNED' THEN 1 ELSE 0 END)::int AS banned,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END)::int AS pending
      FROM users
    `);

    const row = rows.rows[0] ?? {};
    return {
      total: Number(row.total ?? 0),
      active: Number(row.active ?? 0),
      banned: Number(row.banned ?? 0),
      pending: Number(row.pending ?? 0),
    };
  }

  async emailExists(email: string, excludeUserId?: string): Promise<boolean> {
    const rows = await this.db.execute(sql`
      SELECT COUNT(*)::int AS count
        FROM users
       WHERE email = ${email.toLowerCase()}
         AND (${excludeUserId ?? null}::text IS NULL OR user_id <> ${excludeUserId ?? null})
    `);

    return Number(rows.rows[0]?.count ?? 0) > 0;
  }

  async setEmailVerified(userId: string, verified: boolean): Promise<void> {
    await this.db
      .update(users)
      .set({ email_verified: verified ? 1 : 0 })
      .where(eq(users.user_id, userId));
  }

  async updateProfileBasic(
    userId: string,
    firstName: string | null,
    lastName: string | null,
  ): Promise<number> {
    const rows = await this.db
      .update(users)
      .set({
        first_name: sql`COALESCE(NULLIF(BTRIM(${firstName ?? ''}), ''), ${users.first_name})`,
        last_name: sql`COALESCE(NULLIF(BTRIM(${lastName ?? ''}), ''), ${users.last_name})`,
      })
      .where(eq(users.user_id, userId))
      .returning({ user_id: users.user_id });
    return rows.length;
  }

  async updateAvatar(
    userId: string,
    avatarUrl: string | null,
    avatarPublicId: string | null,
  ): Promise<number> {
    const rows = await this.db
      .update(users)
      .set({
        avatar_url: avatarUrl,
        avatar_public_id: avatarPublicId,
      })
      .where(eq(users.user_id, userId))
      .returning({ user_id: users.user_id });
    return rows.length;
  }

  async createSecurityChangeRequest(
    requestId: string,
    userId: string,
    changeType: string,
    payload: Record<string, unknown>,
  ): Promise<string> {
    await this.db.insert(userSecurityChangeRequests).values({
      request_id: requestId,
      user_id: userId,
      change_type: changeType,
      payload_json: payload,
      status: 'PENDING',
    });
    return requestId;
  }

  async findPendingSecurityChangeRequests(): Promise<PendingSecurityChangeRequest[]> {
    const rows = await this.db
      .select({
        request_id: userSecurityChangeRequests.request_id,
        user_id: userSecurityChangeRequests.user_id,
        change_type: userSecurityChangeRequests.change_type,
        payload_json: sql<string>`${userSecurityChangeRequests.payload_json}::text`,
        requested_at: userSecurityChangeRequests.requested_at,
        user_email: users.email,
        first_name: users.first_name,
        last_name: users.last_name,
      })
      .from(userSecurityChangeRequests)
      .innerJoin(users, eq(users.user_id, userSecurityChangeRequests.user_id))
      .where(eq(userSecurityChangeRequests.status, 'PENDING'))
      .orderBy(sql`${userSecurityChangeRequests.requested_at} ASC`);

    return rows as unknown as PendingSecurityChangeRequest[];
  }

  async reviewSecurityChangeRequest(
    requestId: string,
    reviewedBy: string,
    approve: boolean,
    reviewNote: string | null,
  ): Promise<ReviewedSecurityChangeRequest | null> {
    return this.db.transaction(async (tx) => {
      const requestRows = await tx.execute(sql`
        SELECT request_id, user_id, change_type, payload_json::text AS payload_json, status
          FROM user_security_change_requests
         WHERE request_id = ${requestId} AND status = 'PENDING'
         LIMIT 1
         FOR UPDATE
      `);

      const request = (requestRows.rows[0] as
        | {
            request_id: string;
            user_id: string;
            change_type: string;
            payload_json: string;
            status: string;
          }
        | undefined) ?? null;

      if (!request) {
        return null;
      }

      if (approve) {
        const payload = JSON.parse(request.payload_json) as Record<string, unknown>;

        if (request.change_type === 'EMAIL_CHANGE') {
          const nextEmail =
            typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
          if (nextEmail) {
            await tx.update(users).set({ email: nextEmail }).where(eq(users.user_id, request.user_id));
          }
        } else if (request.change_type === 'PASSWORD_CHANGE') {
          const nextPasswordHash =
            typeof payload.password_hash === 'string' ? payload.password_hash.trim() : '';
          if (nextPasswordHash) {
            await tx
              .update(users)
              .set({ password_hash: nextPasswordHash })
              .where(eq(users.user_id, request.user_id));
          }
        }
      }

      const resultRows = await tx
        .update(userSecurityChangeRequests)
        .set({
          status: approve ? 'APPROVED' : 'REJECTED',
          reviewed_at: new Date(),
          reviewed_by: reviewedBy,
          review_note: reviewNote?.trim() ? reviewNote.trim() : null,
        })
        .where(eq(userSecurityChangeRequests.request_id, requestId))
        .returning({
          request_id: userSecurityChangeRequests.request_id,
          user_id: userSecurityChangeRequests.user_id,
          status: userSecurityChangeRequests.status,
        });

      return (resultRows[0] as ReviewedSecurityChangeRequest | undefined) ?? null;
    });
  }

  async saveFcmToken(userId: string, fcmToken: string | null): Promise<void> {
    await this.db.update(users).set({ fcm_token: fcmToken }).where(eq(users.user_id, userId));
  }

  private resolveSortColumn(sortBy?: SortColumn): SortColumn {
    switch (sortBy) {
      case 'email':
        return 'email';
      case 'first_name':
        return 'first_name';
      default:
        return 'created_at';
    }
  }
}
