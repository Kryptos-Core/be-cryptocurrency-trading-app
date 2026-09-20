import type { CircuitBreakerConfig } from '../../application/services/circuit-breaker.service';

export interface CircuitBreakerPort {
  isHalted(pairId: string): Promise<boolean>;
  recordPriceAndCheck(pairId: string, price: string, config: CircuitBreakerConfig): Promise<boolean>;
  resumeTrading(pairId: string): Promise<void>;
}

export const CIRCUIT_BREAKER = Symbol('CIRCUIT_BREAKER');
