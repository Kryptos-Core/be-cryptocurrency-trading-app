import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { ExchangeRateAuditLog } from '@/entities/exchange-rate-audit-log.entity';
import type {
  ExchangeRateAuditInput,
  ExchangeRateAuditRecord,
} from '../../contracts';
import type { ExchangeRateAuditRepositoryPort } from '../../domain/ports/exchange-rate-audit-repository.port';

@Injectable()
export class ExchangeRateAuditRepositoryImpl implements ExchangeRateAuditRepositoryPort {
  constructor(
    @InjectRepository(ExchangeRateAuditLog)
    private readonly repository: Repository<ExchangeRateAuditLog>,
  ) {}

  async save(audit: ExchangeRateAuditInput): Promise<ExchangeRateAuditRecord> {
    const saved = await this.repository.save(audit as Partial<ExchangeRateAuditLog>);
    return this.mapEntityToRecord(saved);
  }

  async findLatest(limit: number): Promise<ExchangeRateAuditRecord[]> {
    const rows = await this.repository.find({
      order: { created_at: 'DESC' },
      take: limit,
    });
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  private mapEntityToRecord(entity: ExchangeRateAuditLog): ExchangeRateAuditRecord {
    return {
      audit_id: entity.audit_id,
      changed_by: entity.changed_by,
      action: entity.action,
      previous_rate: entity.previous_rate,
      new_rate: entity.new_rate,
      previous_spread_bps: entity.previous_spread_bps,
      new_spread_bps: entity.new_spread_bps,
      market_rate: entity.market_rate,
      source: entity.source,
      reason: entity.reason ?? null,
      created_at: entity.created_at,
    };
  }
}
