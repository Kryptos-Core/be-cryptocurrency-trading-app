export interface PriceValidationResult {
  valid: boolean;
  marketPrice: string;
  tradePrice: string;
  deviationPct: string;
  maxAllowedPct: string;
  stale: boolean;
  staleMs?: number;
  reason?: string;
}
