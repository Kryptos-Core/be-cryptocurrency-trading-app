import { Inject, Injectable } from '@nestjs/common';
import { EventsHandler, type IEventHandler } from '@nestjs/cqrs';
import { MarketPairReadModelSyncEvent } from '@/common/integration-events/market-pair-read-model-sync.integration-event';
import { MarketPairReadModelSyncApplierService } from '@/common/read-model/market-pair-read-model-sync-applier.service';
import { CORE_DB, type CoreDb } from '@/db/db.provider';

@EventsHandler(MarketPairReadModelSyncEvent)
@Injectable()
export class MarketPairReadModelProjectionHandler
  implements IEventHandler<MarketPairReadModelSyncEvent>
{
  constructor(
    @Inject(CORE_DB) private readonly db: CoreDb,
    private readonly applier: MarketPairReadModelSyncApplierService,
  ) {}

  async handle(event: MarketPairReadModelSyncEvent): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.applier.apply(tx, event.payload);
    });
  }
}
