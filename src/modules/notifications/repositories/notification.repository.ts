import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { notifications, userNotifications } from '@/db/schema/notifications';
import { users } from '@/db/schema/users';
import type { DbExecutor } from '@/db/transaction-context';
import type { NotificationRow } from '../domain/ports/notification-repository.port';

type NotificationTypeValue = (typeof notifications.type.enumValues)[number];

@Injectable()
export class NotificationRepository {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async createViaProcedure(params: {
    notificationId: string;
    title: string;
    body: string;
    type: string;
    createdBy: string;
    data: Record<string, unknown> | null;
  }): Promise<{ notification_id: string } | null> {
    const rows = await this.db
      .insert(notifications)
      .values({
        notification_id: params.notificationId,
        title: params.title,
        body: params.body,
        type: params.type as NotificationTypeValue,
        created_by: params.createdBy,
        data: params.data,
      })
      .returning({ notification_id: notifications.notification_id });
    return rows[0] ?? null;
  }

  async findByUser(userId: string, limit: number, offset: number): Promise<NotificationRow[]> {
    const rows = await this.db
      .select({
        id: userNotifications.id,
        user_id: userNotifications.user_id,
        notification_id: userNotifications.notification_id,
        is_read: userNotifications.is_read,
        read_at: userNotifications.read_at,
        created_at: userNotifications.created_at,
        title: notifications.title,
        body: notifications.body,
        type: notifications.type,
        created_by: notifications.created_by,
        data: notifications.data,
        notification_created_at: notifications.created_at,
      })
      .from(userNotifications)
      .innerJoin(
        notifications,
        eq(userNotifications.notification_id, notifications.notification_id),
      )
      .where(eq(userNotifications.user_id, userId))
      .orderBy(desc(userNotifications.created_at))
      .limit(limit)
      .offset(offset);

    return rows.map((row) => ({
      id: String(row.id ?? ''),
      user_id: String(row.user_id ?? ''),
      notification_id: String(row.notification_id ?? ''),
      is_read: Number(row.is_read ?? 0),
      read_at: row.read_at ?? null,
      created_at: row.created_at,
      title: String(row.title ?? ''),
      body: String(row.body ?? ''),
      type: String(row.type ?? ''),
      created_by: String(row.created_by ?? ''),
      data: (row.data as Record<string, unknown> | null | undefined) ?? null,
      notification_created_at: row.notification_created_at,
    }));
  }

  async countUnread(userId: string): Promise<number> {
    const [row] = await this.db
      .select({ cnt: count() })
      .from(userNotifications)
      .where(and(eq(userNotifications.user_id, userId), eq(userNotifications.is_read, 0)));
    return row?.cnt ?? 0;
  }

  async markRead(notificationId: string, userId: string): Promise<void> {
    await this.db
      .update(userNotifications)
      .set({ is_read: 1, read_at: sql`COALESCE(${userNotifications.read_at}, NOW())` })
      .where(
        and(
          eq(userNotifications.notification_id, notificationId),
          eq(userNotifications.user_id, userId),
        ),
      );
  }

  async markAllRead(userId: string): Promise<void> {
    await this.db
      .update(userNotifications)
      .set({ is_read: 1, read_at: sql`COALESCE(${userNotifications.read_at}, NOW())` })
      .where(and(eq(userNotifications.user_id, userId), eq(userNotifications.is_read, 0)));
  }

  async findAllFcmTokens(): Promise<string[]> {
    const rows = await this.db
      .select({ fcm_token: users.fcm_token })
      .from(users)
      .where(
        and(sql`${users.fcm_token} IS NOT NULL`, eq(users.status, 'ACTIVE')),
      );
    return rows.map((row) => row.fcm_token).filter((token): token is string => Boolean(token));
  }

  async getFcmTokenByUserId(userId: string): Promise<string | null> {
    const rows = await this.db
      .select({ fcm_token: users.fcm_token })
      .from(users)
      .where(
        and(
          eq(users.user_id, userId),
          sql`${users.fcm_token} IS NOT NULL`,
          eq(users.status, 'ACTIVE'),
        ),
      )
      .limit(1);
    const token = rows[0]?.fcm_token;
    return token?.trim() || null;
  }

  async createForUser(params: {
    notificationId: string;
    title: string;
    body: string;
    type: string;
    createdBy: string;
    targetUserId: string;
    data: Record<string, unknown> | null;
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(notifications)
        .values({
          notification_id: params.notificationId,
          title: params.title,
          body: params.body,
          type: params.type as NotificationTypeValue,
          created_by: params.createdBy,
          data: params.data,
        });

      await tx.insert(userNotifications).values({
        id: newUuid(),
        user_id: params.targetUserId,
        notification_id: params.notificationId,
        is_read: 0,
      });
    });
  }

  /**
   * Idempotent insert driven by a Drizzle executor (used by the outbox
   * projection path, which runs inside the relay's Drizzle transaction).
   */
  async createForUserWithExecutorIdempotent(
    executor: DbExecutor,
    params: {
      notificationId: string;
      title: string;
      body: string;
      type: string;
      createdBy: string;
      targetUserId: string;
      data: Record<string, unknown> | null;
    },
  ): Promise<void> {
    await executor
      .insert(notifications)
      .values({
        notification_id: params.notificationId,
        title: params.title,
        body: params.body,
        type: params.type as NotificationTypeValue,
        created_by: params.createdBy,
        data: params.data,
      })
      .onConflictDoNothing();

    await executor
      .insert(userNotifications)
      .values({
        id: newUuid(),
        user_id: params.targetUserId,
        notification_id: params.notificationId,
        is_read: 0,
      })
      .onConflictDoNothing();
  }
}
