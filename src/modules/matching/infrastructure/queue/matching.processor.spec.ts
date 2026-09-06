import { Test } from '@nestjs/testing';
import { RunMatchUseCase } from '../../application/use-cases';
import { MatchingProcessor } from './matching.processor';

describe('MatchingProcessor', () => {
  it('executes primary matching for the given job', async () => {
    const runMatchUseCase = {
      execute: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        MatchingProcessor,
        { provide: RunMatchUseCase, useValue: runMatchUseCase },
      ],
    }).compile();

    const processor = moduleRef.get(MatchingProcessor);
    await processor.handleMatch({
      id: 'job-1',
      data: {
        takerOrder: {
          order_id: 'order-1',
        },
        pairId: 'pair-1',
        feeCurrencyId: 'fee-1',
        makerFeeRate: '0.001',
        takerFeeRate: '0.002',
      },
    } as never);

    expect(runMatchUseCase.execute).toHaveBeenCalledTimes(1);
  });
});
