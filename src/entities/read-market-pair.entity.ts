import { Column, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * CQRS read model for market pair list / lookups (maintained by projection).
 */
@Entity('read_market_pairs')
@Index('idx_read_market_pairs_symbol', ['symbol'], { unique: true })
export class ReadMarketPair {
  @PrimaryColumn({ type: 'char', length: 36 })
  pair_id!: string;

  @Column({ type: 'varchar', length: 32 })
  symbol!: string;

  @Column({ type: 'char', length: 36 })
  base_currency_id!: string;

  @Column({ type: 'char', length: 36 })
  quote_currency_id!: string;

  @Column({ type: 'boolean', default: true })
  is_active!: boolean;

  @Column({ type: 'smallint', default: 2 })
  price_scale!: number;

  @Column({ type: 'smallint', default: 6 })
  amount_scale!: number;

  @Column({ type: 'decimal', precision: 36, scale: 18, default: 0.0001 })
  min_order_amount!: string;

  @Column({ type: 'decimal', precision: 10, scale: 8, default: 0.001 })
  maker_fee_rate!: string;

  @Column({ type: 'decimal', precision: 10, scale: 8, default: 0.001 })
  taker_fee_rate!: string;

  @Column({ type: 'timestamp', precision: 6, default: () => 'CURRENT_TIMESTAMP(6)' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamp', precision: 6 })
  updated_at!: Date;
}
