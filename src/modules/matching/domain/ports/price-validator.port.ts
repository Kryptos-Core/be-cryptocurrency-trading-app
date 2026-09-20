import type { PriceValidationResult } from './price-validator.port.types';

export interface PriceValidatorPort {
  validate(pairId: string, price: string, side: 'BUY' | 'SELL'): Promise<PriceValidationResult>;
}

export const PRICE_VALIDATOR = Symbol('PRICE_VALIDATOR');
