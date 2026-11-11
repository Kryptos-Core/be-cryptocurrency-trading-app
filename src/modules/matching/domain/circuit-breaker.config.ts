/**
 * Configuration for the matching circuit breaker.
 *
 * Lives in the domain layer so `domain/ports/circuit-breaker.port.ts` does not
 * need to reach into the application layer for a plain data shape.
 */
export interface CircuitBreakerConfig {
  thresholdPct: string;
  windowSec: number;
  haltDurationSec: number;
}
