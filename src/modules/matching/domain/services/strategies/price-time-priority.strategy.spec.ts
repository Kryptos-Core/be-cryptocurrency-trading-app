import { PriceTimePriorityStrategy } from './price-time-priority.strategy';

describe('PriceTimePriorityStrategy', () => {
  let strategy: PriceTimePriorityStrategy;

  beforeEach(() => {
    strategy = new PriceTimePriorityStrategy();
  });

  it('is instantiated', () => {
    expect(strategy).toBeInstanceOf(PriceTimePriorityStrategy);
  });
});
