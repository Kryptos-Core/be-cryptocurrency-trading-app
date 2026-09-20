import { BullModule } from '@nestjs/bull';
import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxModule } from '@/common/outbox/outbox.module';
import { TradeAuditLog } from '@/entities/trade-audit-log.entity';
import { ExchangeRateModule } from '@/modules/exchange-rate/exchange-rate.module';
import { ORDER_MATCHING_GATEWAY } from '@/modules/orders/domain/ports/order-matching-gateway.port';
import { SystemConfigModule } from '@/modules/system-config/system-config.module';
import {
  EnqueueMatchUseCase,
  ReconcileOpenOrdersForPairUseCase,
  RemoveOrderFromBookUseCase,
  RunMatchUseCase,
} from './application/use-cases';
import {
  CIRCUIT_BREAKER,
  MATCHING_REPOSITORY,
  MATCHING_STRATEGY_MARKET,
  MATCHING_STRATEGY_PRICE_TIME,
  PRICE_VALIDATOR,
  TRADE_AUDIT_LOG_REPOSITORY,
  TRADE_OBSERVERS,
} from './domain/ports';
import {
  BuyQueueService,
  MarketOrderStrategy,
  OrderBookService,
  PriceTimePriorityStrategy,
  SellQueueService,
} from './domain/services';
import { OrderMatchingGatewayAdapter } from './infrastructure/adapters';
import { AuditTradeVisitor, MetricsTradeVisitor } from './infrastructure/observers';
import { MatchingRepository, TradeAuditLogRepository } from './infrastructure/persistence';
import { MATCHING_QUEUE, MatchingProcessor, MatchingQueueService } from './infrastructure/queue';
import { CircuitBreakerService, MatchingService, TradingPriceValidatorService } from './application/services';

@Module({
  imports: [
    TypeOrmModule.forFeature([TradeAuditLog]),
    forwardRef(() => OutboxModule),
    BullModule.registerQueue({ name: MATCHING_QUEUE }),
    SystemConfigModule,
    ExchangeRateModule,
  ],
  providers: [
    BuyQueueService,
    SellQueueService,
    OrderBookService,
    { provide: MATCHING_REPOSITORY, useClass: MatchingRepository },
    { provide: TRADE_AUDIT_LOG_REPOSITORY, useClass: TradeAuditLogRepository },
    PriceTimePriorityStrategy,
    MarketOrderStrategy,
    { provide: MATCHING_STRATEGY_PRICE_TIME, useClass: PriceTimePriorityStrategy },
    { provide: MATCHING_STRATEGY_MARKET, useClass: MarketOrderStrategy },
    // Application services (framework-bound)
    CircuitBreakerService,
    TradingPriceValidatorService,
    // Observers bound as multi-provider via TRADE_OBSERVERS token
    AuditTradeVisitor,
    MetricsTradeVisitor,
    {
      provide: TRADE_OBSERVERS,
      useClass: AuditTradeVisitor,
    },
    {
      provide: TRADE_OBSERVERS,
      useClass: MetricsTradeVisitor,
    },
    // Port bindings
    { provide: CIRCUIT_BREAKER, useClass: CircuitBreakerService },
    { provide: PRICE_VALIDATOR, useClass: TradingPriceValidatorService },
    // Core service
    MatchingService,
    MatchingQueueService,
    EnqueueMatchUseCase,
    RunMatchUseCase,
    RemoveOrderFromBookUseCase,
    ReconcileOpenOrdersForPairUseCase,
    OrderMatchingGatewayAdapter,
    {
      provide: ORDER_MATCHING_GATEWAY,
      useClass: OrderMatchingGatewayAdapter,
    },
    MatchingProcessor,
  ],
  exports: [
    ORDER_MATCHING_GATEWAY,
    EnqueueMatchUseCase,
    RunMatchUseCase,
    RemoveOrderFromBookUseCase,
    ReconcileOpenOrdersForPairUseCase,
    MetricsTradeVisitor,
    CircuitBreakerService,
    OrderBookService,
    TRADE_OBSERVERS,
    CIRCUIT_BREAKER,
    PRICE_VALIDATOR,
  ],
})
export class MatchingModule {}
