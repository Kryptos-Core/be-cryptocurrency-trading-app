import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { TransactionContext } from '@/common/types/transaction-context';
import type * as schema from '@/db/schema';
import { UnitOfWork } from './unit-of-work';

type Db = NodePgDatabase<typeof schema>;

function createMockDb() {
  const tx = jest.fn().mockImplementation(async (fn: (t: unknown) => Promise<unknown>) => fn({}));
  return { transaction: tx } as unknown as Db & { transaction: jest.Mock };
}

describe('UnitOfWork', () => {
  let uow: UnitOfWork;
  let mockDb: Db & { transaction: jest.Mock };

  beforeEach(() => {
    mockDb = createMockDb();
    uow = new UnitOfWork(mockDb);
  });

  it('should execute a function within a transaction', async () => {
    const result = await uow.run(async (_ctx: TransactionContext) => 42);

    expect(result).toBe(42);
    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
  });

  it('should pass an opaque TransactionContext to the callback', async () => {
    let receivedCtx: TransactionContext | null = null;

    await uow.run(async (ctx: TransactionContext) => {
      receivedCtx = ctx;
      return 'done';
    });

    expect(receivedCtx).not.toBeNull();
    expect(typeof receivedCtx).toBe('object');
  });

  it('should propagate errors from within the callback', async () => {
    await expect(
      uow.run(async () => {
        throw new Error('Callback error');
      }),
    ).rejects.toThrow('Callback error');

    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
  });

  it('should reject when the transaction itself fails', async () => {
    mockDb.transaction = jest.fn().mockRejectedValue(new Error('Rollback error'));

    await expect(
      uow.run(async () => {
        throw new Error('Rollback error');
      }),
    ).rejects.toThrow('Rollback error');
  });

  it('should return the correct type from run()', async () => {
    const result = await uow.run(async () => ({ userId: 'u1', amount: '100' }));
    expect(result).toEqual({ userId: 'u1', amount: '100' });
  });

  it('should handle null return values', async () => {
    const result = await uow.run(async () => null);
    expect(result).toBeNull();
  });

  it('should handle undefined return values', async () => {
    const result = await uow.run(async () => undefined);
    expect(result).toBeUndefined();
  });

  it('should handle multiple sequential run() calls', async () => {
    await uow.run(async () => 1);
    await uow.run(async () => 2);
    await uow.run(async () => 3);

    expect(mockDb.transaction).toHaveBeenCalledTimes(3);
  });
});
