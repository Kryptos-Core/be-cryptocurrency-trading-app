import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { QueryRunner, Repository } from 'typeorm';
import { SystemConfig } from '@/entities/system-config.entity';
import type {
  SchemaInspector,
  SystemConfigInput,
  SystemConfigRecord,
} from '../../contracts';
import type { SystemConfigRepositoryPort } from '../../domain/ports/system-config-repository.port';

@Injectable()
export class SystemConfigRepositoryImpl implements SystemConfigRepositoryPort {
  constructor(
    @InjectRepository(SystemConfig)
    private readonly repository: Repository<SystemConfig>,
  ) {}

  async findOne(options: { where: { key: string } }): Promise<SystemConfigRecord | null> {
    const row = await this.repository.findOne(options);
    return row ? this.mapEntityToRecord(row) : null;
  }

  async find(options?: { order?: Record<string, 'ASC' | 'DESC'> }): Promise<SystemConfigRecord[]> {
    const rows = await this.repository.find(options);
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  async save(config: SystemConfigInput): Promise<SystemConfigRecord> {
    const saved = await this.repository.save(config as Partial<SystemConfig>);
    return this.mapEntityToRecord(saved);
  }

  createSchemaInspector(): SchemaInspector {
    const runner: QueryRunner = this.repository.manager.connection.createQueryRunner();
    return {
      connect: () => runner.connect(),
      release: () => runner.release(),
      hasTable: (tableName: string) => runner.hasTable(tableName),
    };
  }

  private mapEntityToRecord(entity: SystemConfig): SystemConfigRecord {
    return {
      key: entity.key,
      value: entity.value,
      type: entity.type,
      category: entity.category,
      name: entity.name,
      description: entity.description,
      isReadOnly: entity.isReadOnly,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
    };
  }
}
