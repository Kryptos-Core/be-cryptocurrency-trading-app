import { Inject, Injectable } from '@nestjs/common';
import type { OrderRecord, OrderWithPairRecord } from '@/modules/orders/contracts';
import { ORDER_REPOSITORY, type OrderRepositoryPort } from '@/modules/orders/domain/ports';

export type AdminOrderRow = {
  order_id: string;
  user_id: string;
  pair_id: string;
  side: OrderRecord['side'];
  type: OrderRecord['type'];
  price: OrderRecord['price'];
  amount: string;
  filled_amount: string;
  avg_price: OrderRecord['avg_price'];
  status: OrderRecord['status'];
  time_in_force: OrderRecord['time_in_force'];
  reserved_quote: string;
  reserved_base: string;
  client_order_id: OrderRecord['client_order_id'];
  idempotency_key: string;
  slippage_tolerance: string | null;
  created_at: Date;
  updated_at: Date;
  pair_symbol?: string;
};

@Injectable()
export class FindAllOrdersAdminQuery {
  constructor(
    @Inject(ORDER_REPOSITORY)
    private readonly orderRepository: OrderRepositoryPort,
  ) {}

  async execute(params: {
    userId?: string;
    pairId?: string;
    status?: string;
    page: number;
    limit: number;
  }) {
    const skip = (params.page - 1) * params.limit;
    const { items, total } = await this.orderRepository.findAllForAdmin({
      userId: params.userId,
      pairId: params.pairId,
      status: params.status,
      skip,
      limit: params.limit,
    });
    return {
      data: items.map((o) => this.toAdminPlain(o)),
      total,
      page: params.page,
      limit: params.limit,
    };
  }

  private toAdminPlain(o: OrderWithPairRecord): AdminOrderRow {
    return {
      order_id: o.order_id,
      user_id: o.user_id,
      pair_id: o.pair_id,
      side: o.side,
      type: o.type,
      price: o.price,
      amount: o.amount,
      filled_amount: o.filled_amount,
      avg_price: o.avg_price,
      status: o.status,
      time_in_force: o.time_in_force,
      reserved_quote: o.reserved_quote,
      reserved_base: o.reserved_base,
      client_order_id: o.client_order_id,
      idempotency_key: o.idempotency_key,
      slippage_tolerance: o.slippage_tolerance,
      created_at: o.created_at,
      updated_at: o.updated_at,
      pair_symbol: o.pair?.symbol ?? '',
    };
  }
}
