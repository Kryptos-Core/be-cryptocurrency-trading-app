import type { TradeExecutionResult } from '../../interfaces';

export interface TradeObserverPort {
  visit(trade: TradeExecutionResult): Promise<void>;
}

export const TRADE_OBSERVERS = Symbol('TRADE_OBSERVERS');
