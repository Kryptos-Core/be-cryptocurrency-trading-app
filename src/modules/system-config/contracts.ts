import type { ConfigCategory, ConfigDataType } from './domain/config.enums';

/**
 * Domain contracts for the system-config context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/system-config.entity`) nor on `QueryRunner`. Infrastructure maps
 * entity → record at the repository boundary.
 */

export interface SystemConfigRecord {
  key: string;
  value: string;
  type: ConfigDataType;
  category: ConfigCategory;
  name: string;
  description?: string;
  isReadOnly: boolean;
  created_at: Date;
  updated_at: Date;
}

export type SystemConfigInput = Partial<
  Omit<SystemConfigRecord, 'created_at' | 'updated_at'>
> & {
  created_at?: Date;
  updated_at?: Date;
};

/**
 * Minimal table-introspection contract needed by the system-config bootstrap.
 * Implemented over a direct `information_schema` query in the infrastructure
 * layer so the domain stays free of any ORM dependency.
 */
export interface SchemaInspector {
  connect(): Promise<void>;
  release(): Promise<void>;
  hasTable(tableName: string): Promise<boolean>;
}
