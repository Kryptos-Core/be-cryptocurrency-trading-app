/**
 * Domain contracts for the market-maker context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/market-maker-config.entity`). Infrastructure maps
 * entity → record at the repository boundary.
 */

export interface MarketMakerConfigRecord {
  config_id: string;
  user_id: string;
  pair_id: string;
  spread_bps: number;
  spread_alert_threshold_bps: number;
  order_amount: string;
  is_active: boolean;
  stop_loss_pct: string | null;
  max_position_base: string | null;
  created_at: Date;
  updated_at: Date;
}

export type MarketMakerConfigInput = Partial<
  Omit<MarketMakerConfigRecord, 'created_at' | 'updated_at'>
> & {
  created_at?: Date;
  updated_at?: Date;
};
