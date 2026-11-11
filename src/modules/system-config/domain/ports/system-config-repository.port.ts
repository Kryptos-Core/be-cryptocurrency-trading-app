import type {
  SchemaInspector,
  SystemConfigInput,
  SystemConfigRecord,
} from '../../contracts';

export interface SystemConfigRepositoryPort {
  findOne(options: { where: { key: string } }): Promise<SystemConfigRecord | null>;
  find(options?: { order?: Record<string, 'ASC' | 'DESC'> }): Promise<SystemConfigRecord[]>;
  save(config: SystemConfigInput): Promise<SystemConfigRecord>;
  createSchemaInspector(): SchemaInspector;
}
