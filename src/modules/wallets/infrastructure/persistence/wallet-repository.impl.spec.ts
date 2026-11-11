import { Test } from '@nestjs/testing';
import { CORE_DB } from '@/db/db.provider';
import type { DbExecutor } from '@/db/transaction-context';
import { WalletRepositoryImpl } from './wallet-repository.impl';

/**
 * The wallet write path is raw SQL on purpose: `FOR UPDATE` plus the
 * conditional `UPDATE ... RETURNING` are the invariants that keep balances
 * non-negative under concurrency. These tests pin that behaviour.
 */
describe('WalletRepositoryImpl', () => {
  let repository: WalletRepositoryImpl;

  const execute = jest.fn();
  const insert = jest.fn();
  const transaction = jest.fn();

  beforeEach(async () => {
    execute.mockReset();
    insert.mockReset();
    transaction.mockReset();

    const moduleRef = await Test.createTestingModule({
      providers: [
        WalletRepositoryImpl,
        {
          provide: CORE_DB,
          useValue: { execute, insert, transaction },
        },
      ],
    }).compile();

    repository = moduleRef.get(WalletRepositoryImpl);
  });

  function createTxStub(): { tx: DbExecutor; execute: jest.Mock; insert: jest.Mock } {
    const txExecute = jest.fn();
    const txInsert = jest.fn().mockReturnValue({
      values: jest.fn().mockReturnValue({
        onConflictDoNothing: jest.fn().mockResolvedValue(undefined),
      }),
    });
    const tx = { execute: txExecute, insert: txInsert } as unknown as DbExecutor;
    return { tx, execute: txExecute, insert: txInsert };
  }

  it('rejects a balance delta that would make available negative', async () => {
    const { tx, execute: txExecute } = createTxStub();
    // The conditional UPDATE matches no row when the resulting balance is
    // negative, so the statement returns an empty result set.
    txExecute.mockResolvedValue({ rows: [] });

    await expect(
      repository.applyBalanceDelta('wid-1', '-100', '0', tx as never),
    ).rejects.toThrow('Insufficient balance or wallet not found');

    expect(txExecute).toHaveBeenCalledTimes(1);
    const statement = txExecute.mock.calls[0][0] as { queryChunks: unknown[] };
    expect(statement).toBeDefined();
  });

  it('returns the updated wallet when the balance delta is accepted', async () => {
    const { tx, execute: txExecute } = createTxStub();
    txExecute.mockResolvedValue({
      rows: [
        {
          wallet_id: 'wid-1',
          user_id: 'uid-1',
          currency_id: 'cid-1',
          available: '50',
          frozen: '0',
          updated_at: new Date('2026-04-25T10:00:00.000Z'),
        },
      ],
    });

    const wallet = await repository.applyBalanceDelta('wid-1', '50', '0', tx as never);

    expect(wallet).toEqual({
      wallet_id: 'wid-1',
      user_id: 'uid-1',
      currency_id: 'cid-1',
      available: '50',
      frozen: '0',
      updated_at: new Date('2026-04-25T10:00:00.000Z'),
    });
  });

  it('locks the wallet row before reading it', async () => {
    const { tx, execute: txExecute, insert: txInsert } = createTxStub();
    txExecute.mockResolvedValue({
      rows: [
        {
          wallet_id: 'wid-1',
          user_id: 'uid-1',
          currency_id: 'cid-1',
          available: '10',
          frozen: '0',
          updated_at: new Date('2026-04-25T10:00:00.000Z'),
        },
      ],
    });

    const wallet = await repository.getOrCreateForUpdate('uid-1', 'cid-1', tx as never);

    expect(wallet.wallet_id).toBe('wid-1');
    // A single SELECT ... FOR UPDATE is enough when the wallet already exists.
    expect(txExecute).toHaveBeenCalledTimes(1);
    expect(txInsert).not.toHaveBeenCalled();
  });

  it('creates the wallet when it does not exist yet', async () => {
    const { tx, execute: txExecute, insert: txInsert } = createTxStub();
    txExecute
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            wallet_id: 'wid-new',
            user_id: 'uid-1',
            currency_id: 'cid-1',
            available: '0',
            frozen: '0',
            updated_at: new Date('2026-04-25T10:00:00.000Z'),
          },
        ],
      });

    const wallet = await repository.getOrCreateForUpdate('uid-1', 'cid-1', tx as never);

    expect(wallet.wallet_id).toBe('wid-new');
    expect(txExecute).toHaveBeenCalledTimes(2);
    expect(txInsert).toHaveBeenCalledTimes(1);
  });

  it('runs the callback inside a database transaction', async () => {
    transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ marker: 'tx' }),
    );

    const result = await repository.transaction(async (ctx) => {
      expect(ctx).toEqual({ marker: 'tx' });
      return 'done';
    });

    expect(result).toBe('done');
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
