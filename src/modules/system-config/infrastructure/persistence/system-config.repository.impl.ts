import { Inject, Injectable } from '@nestjs/common';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { systemConfigs } from '@/db/schema/config';
import type {
  SchemaInspector,
  SystemConfigInput,
  SystemConfigRecord,
} from '../../contracts';
import { ConfigCategory, ConfigDataType } from '../../domain/config.enums';
import type { SystemConfigRepositoryPort } from '../../domain/ports/system-config-repository.port';

type SystemConfigRow = typeof systemConfigs.$inferSelect;

type SystemConfigTypeValue = (typeof systemConfigs.type.enumValues)[number];
type SystemConfigCategoryValue = (typeof systemConfigs.category.enumValues)[number];

@Injectable()
export class SystemConfigRepositoryImpl implements SystemConfigRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findOne(options: { where: { key: string } }): Promise<SystemConfigRecord | null> {
    const rows = await this.db
      .select()
      .from(systemConfigs)
      .where(eq(systemConfigs.key, options.where.key))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async find(options?: { order?: Record<string, 'ASC' | 'DESC'> }): Promise<SystemConfigRecord[]> {
    const orderKey = options?.order?.created_at;
    const orderFn = orderKey === 'DESC' ? desc : asc;
    const rows = await this.db
      .select()
      .from(systemConfigs)
      .orderBy(orderFn(systemConfigs.created_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async save(config: SystemConfigInput): Promise<SystemConfigRecord> {
    if (!config.key) throw new Error('system config key is required');
    if (config.value === undefined) throw new Error('system config value is required');

    const values = {
      key: config.key,
      value: config.value,
      type: (config.type ?? ConfigDataType.STRING) as SystemConfigTypeValue,
      category: (config.category ?? ConfigCategory.CORE) as SystemConfigCategoryValue,
      name: config.name ?? config.key,
      description: config.description ?? null,
      isReadOnly: config.isReadOnly ?? false,
      updated_at: new Date(),
    };

    const rows = await this.db
      .insert(systemConfigs)
      .values(values)
      .onConflictDoUpdate({
        target: systemConfigs.key,
        set: {
          value: values.value,
          type: values.type,
          category: values.category,
          name: values.name,
          description: values.description,
          isReadOnly: values.isReadOnly,
          updated_at: values.updated_at,
        },
      })
      .returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to save system config');
    return this.mapRowToRecord(row);
  }

  createSchemaInspector(): SchemaInspector {
    return {
      connect: async () => {},
      release: async () => {},
      hasTable: (tableName: string) => this.hasTable(tableName),
    };
  }

  private async hasTable(tableName: string): Promise<boolean> {
    const result = await this.db.execute<{ exists: boolean }>(sql`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = current_schema()
          AND table_name = ${tableName}
      ) AS exists
    `);
    const row = result.rows[0];
    return row ? Boolean(row.exists) : false;
  }

  private mapRowToRecord(row: SystemConfigRow): SystemConfigRecord {
    return {
      key: row.key,
      value: row.value,
      type: row.type as ConfigDataType,
      category: row.category as ConfigCategory,
      name: row.name,
      description: row.description ?? undefined,
      isReadOnly: row.isReadOnly,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
