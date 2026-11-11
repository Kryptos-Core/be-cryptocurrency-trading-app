import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { linkedWallets } from '@/db/schema/blockchain';
import type { ChainDbValue } from '@/db/schema/chain-values';
import type { LinkedWalletStatusValue } from '@/db/schema/enums';
import type { BlockchainLinkedWalletRecord } from '@/modules/blockchain/contracts';
import type { LinkedWalletRepositoryPort } from '@/modules/blockchain/domain/ports';

type LinkedWalletRow = typeof linkedWallets.$inferSelect;

/**
 * Infrastructure: Linked Wallet Repository (Drizzle)
 * Implements LinkedWalletRepositoryPort — contains all persistence logic
 * for linked_wallets table that was previously scattered across services.
 */
@Injectable()
export class LinkedWalletRepository implements LinkedWalletRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  private static normalizeLookupAddress(address: string): string {
    return address.trim();
  }

  private static isEvmStyleAddress(address: string): boolean {
    const normalized = address.trim();
    return normalized.startsWith('0x') || normalized.startsWith('0X');
  }

  async findByUserAndChain(userId: string, chain: ChainDbValue): Promise<BlockchainLinkedWalletRecord | null> {
    const rows = await this.db
      .select()
      .from(linkedWallets)
      .where(and(eq(linkedWallets.user_id, userId), eq(linkedWallets.chain, chain)))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findByAddress(chain: ChainDbValue, address: string): Promise<BlockchainLinkedWalletRecord | null> {
    const normalized = LinkedWalletRepository.normalizeLookupAddress(address);
    if (LinkedWalletRepository.isEvmStyleAddress(normalized)) {
      const rows = await this.db
        .select()
        .from(linkedWallets)
        .where(
          and(
            eq(linkedWallets.chain, chain),
            sql`LOWER(${linkedWallets.address}) = LOWER(${normalized})`,
          ),
        )
        .limit(1);
      return rows[0] ? this.mapRowToRecord(rows[0]) : null;
    }

    const rows = await this.db
      .select()
      .from(linkedWallets)
      .where(and(eq(linkedWallets.chain, chain), eq(linkedWallets.address, normalized)))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findByUser(userId: string): Promise<BlockchainLinkedWalletRecord[]> {
    const rows = await this.db
      .select()
      .from(linkedWallets)
      .where(eq(linkedWallets.user_id, userId))
      .orderBy(desc(linkedWallets.created_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findActiveByUser(userId: string): Promise<
    Array<{
      link_id: string;
      chain: ChainDbValue;
      address: string;
      label: string | null;
      status: string;
      linked_at: Date | null;
    }>
  > {
    const rows = await this.db
      .select({
        link_id: linkedWallets.link_id,
        chain: linkedWallets.chain,
        address: linkedWallets.address,
        label: linkedWallets.label,
        status: linkedWallets.status,
        linked_at: linkedWallets.linked_at,
      })
      .from(linkedWallets)
      .where(and(eq(linkedWallets.user_id, userId), ne(linkedWallets.status, 'REVOKED')))
      .orderBy(desc(linkedWallets.created_at));

    return rows.map((row) => ({
      link_id: row.link_id,
      chain: row.chain,
      address: row.address,
      label: row.label ?? null,
      status: row.status,
      linked_at: row.linked_at ?? null,
    }));
  }

  async findVerifiedByUserChainAddress(
    userId: string,
    chain: ChainDbValue,
    address: string,
  ): Promise<BlockchainLinkedWalletRecord | null> {
    const normalized = LinkedWalletRepository.normalizeLookupAddress(address);
    if (LinkedWalletRepository.isEvmStyleAddress(normalized)) {
      const rows = await this.db
        .select()
        .from(linkedWallets)
        .where(
          and(
            eq(linkedWallets.user_id, userId),
            eq(linkedWallets.chain, chain),
            sql`LOWER(${linkedWallets.address}) = LOWER(${normalized})`,
            eq(linkedWallets.status, 'VERIFIED'),
          ),
        )
        .limit(1);
      return rows[0] ? this.mapRowToRecord(rows[0]) : null;
    }

    const rows = await this.db
      .select()
      .from(linkedWallets)
      .where(
        and(
          eq(linkedWallets.user_id, userId),
          eq(linkedWallets.chain, chain),
          eq(linkedWallets.address, normalized),
          eq(linkedWallets.status, 'VERIFIED'),
        ),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findVerifiedByChainAndAddress(
    chain: ChainDbValue,
    address: string,
  ): Promise<BlockchainLinkedWalletRecord | null> {
    const normalized = LinkedWalletRepository.normalizeLookupAddress(address);
    const addressCondition = LinkedWalletRepository.isEvmStyleAddress(normalized)
      ? sql`LOWER(${linkedWallets.address}) = LOWER(${normalized})`
      : eq(linkedWallets.address, normalized);

    const rows = await this.db
      .select()
      .from(linkedWallets)
      .where(
        and(
          eq(linkedWallets.chain, chain),
          addressCondition,
          eq(linkedWallets.status, 'VERIFIED'),
        ),
      )
      .orderBy(asc(linkedWallets.linked_at), asc(linkedWallets.created_at))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findByLinkIdAndUserId(
    linkId: string,
    userId: string,
  ): Promise<BlockchainLinkedWalletRecord | null> {
    const rows = await this.db
      .select()
      .from(linkedWallets)
      .where(and(eq(linkedWallets.link_id, linkId), eq(linkedWallets.user_id, userId)))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async create(data: Partial<BlockchainLinkedWalletRecord>): Promise<BlockchainLinkedWalletRecord> {
    const [created] = await this.db
      .insert(linkedWallets)
      .values({
        link_id: data.link_id ?? '',
        user_id: data.user_id ?? '',
        chain: data.chain as ChainDbValue ?? '',
        address: data.address ?? '',
        label: data.label ?? null,
        status: (data.status ?? 'PENDING') as LinkedWalletStatusValue,
        linked_at: data.linked_at ?? null,
      })
      .returning();
    if (!created) {
      throw new Error('Failed to create linked wallet');
    }
    return this.mapRowToRecord(created);
  }

  async updateStatus(linkId: string, status: string): Promise<void> {
    await this.db
      .update(linkedWallets)
      .set({ status: status as LinkedWalletStatusValue })
      .where(eq(linkedWallets.link_id, linkId));
  }

  /**
   * Upsert ví VERIFIED bằng PostgreSQL ON CONFLICT.
   * Trả về link_id thực tế được giữ trong DB.
   */
  async upsertVerified(params: {
    linkId: string;
    userId: string;
    chain: ChainDbValue;
    address: string;
    label: string | null;
    now: Date;
  }): Promise<string> {
    const { linkId, userId, chain, address, label, now } = params;
    const rows = await this.db
      .insert(linkedWallets)
      .values({
        link_id: linkId,
        user_id: userId,
        chain,
        address,
        label,
        status: 'VERIFIED',
        linked_at: now,
        created_at: now,
      })
      .onConflictDoUpdate({
        target: [linkedWallets.user_id, linkedWallets.chain, linkedWallets.address],
        set: {
          status: 'VERIFIED',
          linked_at: now,
          label: sql`COALESCE(${label}, ${linkedWallets.label})`,
        },
      })
      .returning({ link_id: linkedWallets.link_id });

    return rows[0]?.link_id ?? linkId;
  }

  async findVerifiedByChain(chain: ChainDbValue): Promise<
    Array<{
      link_id: string;
      user_id: string;
      chain: ChainDbValue;
      address: string;
      label: string | null;
      status: string;
      linked_at: Date | null;
    }>
  > {
    const rows = await this.db
      .select({
        link_id: linkedWallets.link_id,
        user_id: linkedWallets.user_id,
        chain: linkedWallets.chain,
        address: linkedWallets.address,
        label: linkedWallets.label,
        status: linkedWallets.status,
        linked_at: linkedWallets.linked_at,
      })
      .from(linkedWallets)
      .where(and(eq(linkedWallets.chain, chain), eq(linkedWallets.status, 'VERIFIED')))
      .orderBy(desc(linkedWallets.linked_at), desc(linkedWallets.created_at));

    return rows.map((row) => ({
      link_id: row.link_id,
      user_id: row.user_id,
      chain: row.chain,
      address: row.address,
      label: row.label ?? null,
      status: row.status,
      linked_at: row.linked_at ?? null,
    }));
  }

  async revokeByLinkIdAndUserId(linkId: string, userId: string): Promise<number> {
    const rows = await this.db
      .update(linkedWallets)
      .set({ status: 'REVOKED' })
      .where(
        and(
          eq(linkedWallets.link_id, linkId),
          eq(linkedWallets.user_id, userId),
          eq(linkedWallets.status, 'VERIFIED'),
        ),
      )
      .returning({ link_id: linkedWallets.link_id });

    return rows.length;
  }

  private mapRowToRecord(row: LinkedWalletRow): BlockchainLinkedWalletRecord {
    return {
      link_id: row.link_id,
      user_id: row.user_id,
      chain: row.chain,
      address: row.address,
      label: row.label ?? null,
      status: row.status,
      linked_at: row.linked_at ?? null,
      created_at: row.created_at,
    };
  }
}
