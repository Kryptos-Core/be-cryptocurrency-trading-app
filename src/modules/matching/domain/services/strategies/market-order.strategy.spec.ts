import { MarketOrderStrategy } from './market-order.strategy';

describe('MarketOrderStrategy', () => {
  let strategy: MarketOrderStrategy;

  beforeEach(() => {
    strategy = new MarketOrderStrategy();
  });

  it('is instantiated', () => {
    expect(strategy).toBeInstanceOf(MarketOrderStrategy);
  });
});
