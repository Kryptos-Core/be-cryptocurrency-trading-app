import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { userBinanceCredentials } from '@/db/schema/users';

export type UserBinanceCredentialsRecord = {
  id: string;
  user_id: string;
  credentials_encrypted: string;
  label: string | null;
  permissions: string[];
  testnet: boolean;
  is_active: boolean;
  last_used_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type CredentialRow = typeof userBinanceCredentials.$inferSelect;

@Injectable()
export class UserBinanceCredentialsRepository {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findByUserId(userId: string): Promise<UserBinanceCredentialsRecord[]> {
    const rows = await this.db
      .select()
      .from(userBinanceCredentials)
      .where(eq(userBinanceCredentials.user_id, userId))
      .orderBy(desc(userBinanceCredentials.created_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findByIdAndUserId(
    id: string,
    userId: string,
  ): Promise<UserBinanceCredentialsRecord | null> {
    const rows = await this.db
      .select()
      .from(userBinanceCredentials)
      .where(
        and(eq(userBinanceCredentials.id, id), eq(userBinanceCredentials.user_id, userId)),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findActiveByIdAndUserId(
    id: string,
    userId: string,
  ): Promise<UserBinanceCredentialsRecord | null> {
    const rows = await this.db
      .select()
      .from(userBinanceCredentials)
      .where(
        and(
          eq(userBinanceCredentials.id, id),
          eq(userBinanceCredentials.user_id, userId),
          eq(userBinanceCredentials.is_active, true),
        ),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async create(data: {
    userId: string;
    credentialsEncrypted: string;
    label: string | null;
    permissions: string[];
    testnet: boolean;
  }): Promise<UserBinanceCredentialsRecord> {
    const rows = await this.db
      .insert(userBinanceCredentials)
      .values({
        user_id: data.userId,
        credentials_encrypted: data.credentialsEncrypted,
        label: data.label,
        permissions: data.permissions.join(','),
        testnet: data.testnet,
        is_active: true,
      })
      .returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to create user binance credentials');
    return this.mapRowToRecord(row);
  }

  async updateLastUsed(id: string): Promise<void> {
    await this.db
      .update(userBinanceCredentials)
      .set({ last_used_at: new Date(), updated_at: new Date() })
      .where(eq(userBinanceCredentials.id, id));
  }

  async softDelete(id: string, userId: string): Promise<void> {
    await this.db
      .update(userBinanceCredentials)
      .set({ is_active: false, updated_at: new Date() })
      .where(
        and(eq(userBinanceCredentials.id, id), eq(userBinanceCredentials.user_id, userId)),
      );
  }

  private mapRowToRecord(row: CredentialRow): UserBinanceCredentialsRecord {
    return {
      id: row.id,
      user_id: row.user_id,
      credentials_encrypted: row.credentials_encrypted,
      label: row.label ?? null,
      permissions: row.permissions ? row.permissions.split(',') : [],
      testnet: row.testnet ?? false,
      is_active: row.is_active ?? true,
      last_used_at: row.last_used_at ?? null,
      created_at: row.created_at ?? new Date(),
      updated_at: row.updated_at ?? new Date(),
    };
  }
}
