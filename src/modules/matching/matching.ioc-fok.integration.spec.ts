import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { AppModule } from '@/app.module';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { CreateOrderCommand } from '@/modules/orders/commands/create-order.command';
import { OrdersService } from '@/modules/orders/orders.service';

function nowTag(): string {
  return Date.now().toString().slice(-8);
}

/** Poll until the order status is no longer OPEN (queue job processed), or timeout. */
async function waitForOrderProcessed(
  db: CoreDb,
  orderId: string,
  timeoutMs = 10000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = await db.execute<{ status: string }>(
      sql`SELECT status FROM orders WHERE order_id = ${orderId} LIMIT 1`,
    );
    const row = rows.rows[0];
    if (!row) {
      await new Promise((r) => setTimeout(r, 100));
      continue;
    }
    if (row.status !== 'OPEN') return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`waitForOrderProcessed timed out for order ${orderId}`);
}

const describeIntegration =
  process.env.RUN_APP_BOOT_INTEGRATION === 'true' ? describe : describe.skip;

describeIntegration('Matching IOC/FOK Integration', () => {
  let db: CoreDb;
  let ordersService: OrdersService;
  let app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>;

  beforeAll(async () => {
    jest.setTimeout(120000);
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
    db = app.get<CoreDb>(CORE_DB);
    ordersService = app.get(OrdersService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('should reject FOK insufficient liquidity, cancel IOC residual, and write 4 trade ledger entries', async () => {
    const ids = {
      baseCurrencyId: uuidv7(),
      quoteCurrencyId: uuidv7(),
      pairId: uuidv7(),
      makerUserId: uuidv7(),
      fokUserId: uuidv7(),
      iocUserId: uuidv7(),
    };

    const tag = nowTag();
    const baseSymbol = `QAB${tag}`;
    const quoteSymbol = `QAQ${tag}`;
    const pairSymbol = `${baseSymbol}/${quoteSymbol}`;

    const createdOrderIds: string[] = [];
    const createdTradeIds: string[] = [];
    const testUserIds = [ids.makerUserId, ids.fokUserId, ids.iocUserId];

    const createWallet = async (
      userId: string,
      currencyId: string,
      available: string,
      frozen: string = '0',
    ) => {
      await db.execute(
        sql`INSERT INTO wallets (wallet_id, user_id, currency_id, available, frozen, updated_at)
         VALUES (${uuidv7()}, ${userId}, ${currencyId}, ${available}, ${frozen}, NOW())`,
      );
    };

    try {
      await db.execute(
        sql`INSERT INTO currencies (currency_id, symbol, name, precision_scale, min_withdraw, is_tradable, is_active)
         VALUES (${ids.baseCurrencyId}, ${baseSymbol}, ${`${baseSymbol} Coin`}, 8, 0, true, true),
                (${ids.quoteCurrencyId}, ${quoteSymbol}, ${`${quoteSymbol} Coin`}, 8, 0, true, true)`,
      );

      await db.execute(
        sql`INSERT INTO market_pairs (
           pair_id, base_currency_id, quote_currency_id, symbol,
           price_scale, amount_scale, min_order_amount, maker_fee_rate, taker_fee_rate, is_active
         ) VALUES (${ids.pairId}, ${ids.baseCurrencyId}, ${ids.quoteCurrencyId}, ${pairSymbol}, 8, 8, 0.0001, 0.001, 0.001, true)`,
      );

      await db.execute(
        sql`INSERT INTO users (user_id, email, password_hash, status, role, created_at)
         VALUES
         (${ids.makerUserId}, ${`maker_${tag}@qa.local`}, 'x', 'ACTIVE', 'TRADER', NOW()),
         (${ids.fokUserId}, ${`fok_${tag}@qa.local`}, 'x', 'ACTIVE', 'TRADER', NOW()),
         (${ids.iocUserId}, ${`ioc_${tag}@qa.local`}, 'x', 'ACTIVE', 'TRADER', NOW())`,
      );

      await createWallet(ids.makerUserId, ids.baseCurrencyId, '10');
      await createWallet(ids.makerUserId, ids.quoteCurrencyId, '0');

      await createWallet(ids.fokUserId, ids.baseCurrencyId, '0');
      await createWallet(ids.fokUserId, ids.quoteCurrencyId, '1000');

      await createWallet(ids.iocUserId, ids.baseCurrencyId, '0');
      await createWallet(ids.iocUserId, ids.quoteCurrencyId, '1000');

      const makerOrder = await ordersService.create(
        new CreateOrderCommand(ids.makerUserId, {
          pairId: ids.pairId,
          side: 'SELL',
          type: 'LIMIT',
          price: '100',
          amount: '1',
          timeInForce: 'GTC',
          idempotencyKey: `maker-${tag}`,
        }),
      );
      createdOrderIds.push(makerOrder.order_id);

      const fokOrder = await ordersService.create(
        new CreateOrderCommand(ids.fokUserId, {
          pairId: ids.pairId,
          side: 'BUY',
          type: 'LIMIT',
          price: '100',
          amount: '2',
          timeInForce: 'FOK',
          idempotencyKey: `fok-${tag}`,
        }),
      );
      createdOrderIds.push(fokOrder.order_id);

      const iocOrder = await ordersService.create(
        new CreateOrderCommand(ids.iocUserId, {
          pairId: ids.pairId,
          side: 'BUY',
          type: 'LIMIT',
          price: '100',
          amount: '1.5',
          timeInForce: 'IOC',
          idempotencyKey: `ioc-${tag}`,
        }),
      );
      createdOrderIds.push(iocOrder.order_id);

      // Wait for the async Bull queue jobs to process both orders before asserting DB state.
      await waitForOrderProcessed(db, fokOrder.order_id);
      await waitForOrderProcessed(db, iocOrder.order_id);

      const orderRows = await db.execute<{
        order_id: string;
        status: string;
        amount: string;
        filled_amount: string;
      }>(
        sql`SELECT order_id, status, amount, filled_amount
            FROM orders WHERE order_id IN (${sql.join(
              createdOrderIds.map((id) => sql`${id}`),
              sql`, `,
            )})`,
      );
      const ordersById = new Map(orderRows.rows.map((row) => [row.order_id, row]));
      const fokRow = ordersById.get(fokOrder.order_id);
      const iocRow = ordersById.get(iocOrder.order_id);
      const makerRow = ordersById.get(makerOrder.order_id);

      const tradeRows = await db.execute<{ trade_id: string }>(
        sql`SELECT trade_id FROM trades
            WHERE maker_order_id = ${makerOrder.order_id} AND taker_order_id = ${iocOrder.order_id}
            ORDER BY created_at DESC LIMIT 1`,
      );
      const tradeRow = tradeRows.rows[0];

      expect(fokRow?.status).toBe('CANCELLED');
      expect(Number(fokRow?.filled_amount)).toBe(0);

      expect(iocRow?.status).toBe('CANCELLED');
      expect(Number(iocRow?.filled_amount)).toBeGreaterThan(0);
      expect(Number(iocRow?.filled_amount)).toBeLessThan(Number(iocRow?.amount));

      expect(makerRow?.status).toBe('FILLED');
      expect(Number(makerRow?.filled_amount)).toBe(1);

      expect(tradeRow?.trade_id).toBeTruthy();
      if (tradeRow?.trade_id) {
        createdTradeIds.push(tradeRow.trade_id);
      }

      const ledgerRows = tradeRow?.trade_id
        ? await db.execute<{ direction: string; amount: string; currency_id: string }>(
            sql`SELECT direction, amount, currency_id
                FROM wallet_ledger
                WHERE ref_type = 'TRADE' AND ref_id = ${tradeRow.trade_id}
                ORDER BY created_at ASC`,
          )
        : { rows: [] as { direction: string; amount: string; currency_id: string }[] };

      expect(ledgerRows.rows.length).toBe(4);
    } finally {
      await db.execute(
        sql`DELETE FROM wallet_ledger WHERE user_id IN (${sql.join(
          testUserIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      );

      if (createdTradeIds.length > 0) {
        await db.execute(
          sql`DELETE FROM trades WHERE trade_id IN (${sql.join(
            createdTradeIds.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        );
      }

      if (createdOrderIds.length > 0) {
        await db.execute(
          sql`DELETE FROM orders WHERE order_id IN (${sql.join(
            createdOrderIds.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        );
      }

      await db.execute(
        sql`DELETE FROM wallets WHERE user_id IN (${sql.join(
          testUserIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      );

      await db.execute(sql`DELETE FROM market_pairs WHERE pair_id = ${ids.pairId}`);

      await db.execute(
        sql`DELETE FROM currencies WHERE currency_id IN (${ids.baseCurrencyId}, ${ids.quoteCurrencyId})`,
      );

      await db.execute(
        sql`DELETE FROM users WHERE user_id IN (${sql.join(
          testUserIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      );
    }
  });
});
