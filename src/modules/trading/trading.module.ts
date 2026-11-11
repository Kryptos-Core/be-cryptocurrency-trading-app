import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, type JwtModuleOptions } from '@nestjs/jwt';
import type { StringValue } from 'ms';
import { parseJwtExpiration } from '@/config/jwt-expiration.util';
import { OutboxModule } from '@/common/outbox/outbox.module';
import { MarketsModule } from '@/modules/markets/markets.module';
import { GetWorkspaceStateQuery } from './application/queries/get-workspace-state.query';
import { BinancePriceFeedService } from './services/binance-price-feed.service';
import { DashboardBroadcastService } from './services/dashboard-broadcast.service';
import { TradingPriceStreamService } from './services/trading-price-stream.service';
import { TradingSubscriptionService } from './services/trading-subscription.service';
import { WorkspaceService } from './services/workspace.service';
import { TradingGateway } from './websocket/trading.gateway';

@Module({
  imports: [
    OutboxModule,
    forwardRef(() => MarketsModule),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService): JwtModuleOptions => {
        const secret = configService.get<string>('JWT_SECRET');
        if (!secret) {
          throw new Error('JWT_SECRET is required but was not provided via environment / ConfigService.');
        }
        return {
          secret,
          // Trading-facing tokens are short-lived by policy; default mirrors
          // the auth module. Callers can override via JWT_EXPIRATION.
          signOptions: {
            expiresIn: parseJwtExpiration(configService.get<string>('JWT_EXPIRATION')) as StringValue,
          },
        };
      },
    }),
  ],
  controllers: [],
  providers: [
    TradingGateway,
    TradingSubscriptionService,
    TradingPriceStreamService,
    BinancePriceFeedService,
    DashboardBroadcastService,
    WorkspaceService,
    GetWorkspaceStateQuery,
  ],
  exports: [TradingPriceStreamService, BinancePriceFeedService],
})
export class TradingModule {}
