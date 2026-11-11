import { forwardRef, Module } from '@nestjs/common';
import { BlockchainConfirmationScheduler } from './blockchain-confirmation.scheduler';
import { ReconciliationController } from './reconciliation.controller';
import { ReconciliationScheduler } from './reconciliation.scheduler';
import { ReconciliationService } from './reconciliation.service';
import { TelemetryModule } from '@/telemetry';
import { BlockchainModule } from '@/modules/blockchain/blockchain.module';

/**
 * Reconciliation Module (Phase 10)
 *
 * Moved to blockchain module — see docs/ARCHITECTURE.md.
 * Provides reconciliation checks for:
 * - Balance drift detection
 * - Trades mismatch
 * - Outbox/Kafka backlog
 * - Orderbook checksum
 * - OHLCV consistency
 * - Blockchain confirmations (withdrawals)
 */
@Module({
  imports: [TelemetryModule, forwardRef(() => BlockchainModule)],
  controllers: [ReconciliationController],
  providers: [ReconciliationService, ReconciliationScheduler, BlockchainConfirmationScheduler],
  exports: [ReconciliationService],
})
export class ReconciliationModule {}
