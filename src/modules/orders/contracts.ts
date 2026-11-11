/**
 * Pure domain record types for the orders bounded context.
 *
 * These replace the TypeORM `Order` entity inside `domain/ports/*` and the
 * application layer so the domain stays framework-free (see
 * `.dependency-cruiser.cjs` rules `no-domain-import-typeorm-entities` and
 * `no-typeorm-entity-import-in-application-or-controllers`).
 */

export type OrderSide = 'BUY' | 'SELL';
export type OrderType = 'LIMIT' | 'MARKET';
export type OrderStatus = 'OPEN' | 'PARTIAL' | 'FILLED' | 'CANCELLED' | 'REJECTED';
export type OrderTimeInForce = 'GTC' | 'IOC' | 'FOK';

export interface OrderRecord {
  order_id: string;
  user_id: string;
  pair_id: string;
  side: OrderSide;
  type: OrderType;
  price: string | null;
  amount: string;
  filled_amount: string;
  avg_price: string | null;
  status: OrderStatus;
  time_in_force: OrderTimeInForce;
  reserved_quote: string;
  reserved_base: string;
  client_order_id: string | null;
  idempotency_key: string;
  slippage_tolerance: string | null;
  created_at: Date;
  updated_at: Date;
}

/** Order joined with its market pair metadata (admin listing). */
export interface OrderWithPairRecord extends OrderRecord {
  pair: {
    pair_id: string;
    symbol: string;
    base_currency_id: string;
    quote_currency_id: string;
  };
}
