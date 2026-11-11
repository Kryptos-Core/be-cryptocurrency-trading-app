import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReadMarketPairsPricingColumns1800000001021 implements MigrationInterface {
  name = 'AddReadMarketPairsPricingColumns1800000001021';

  public async up(queryRunner: QueryRunner): Promise<void> {
    /**
     * The `read_market_pairs` projection only carried identity + active flag, so the
     * read-model path had to hardcode amount_scale / price_scale / fee rates and
     * reuse `updated_at` as `created_at`. These columns mirror `market_pairs` so
     * the projection can serve the same payload as the primary table.
     */
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs"
      ADD COLUMN IF NOT EXISTS "price_scale" smallint NOT NULL DEFAULT 2
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs"
      ADD COLUMN IF NOT EXISTS "amount_scale" smallint NOT NULL DEFAULT 6
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs"
      ADD COLUMN IF NOT EXISTS "min_order_amount" decimal(36, 18) NOT NULL DEFAULT 0.0001
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs"
      ADD COLUMN IF NOT EXISTS "maker_fee_rate" decimal(10, 8) NOT NULL DEFAULT 0.001
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs"
      ADD COLUMN IF NOT EXISTS "taker_fee_rate" decimal(10, 8) NOT NULL DEFAULT 0.001
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs"
      ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
    `);

    // Backfill existing projection rows from the primary table so already-projected
    // pairs immediately serve real scales/fees instead of the column defaults.
    await queryRunner.query(`
      UPDATE "read_market_pairs" r
         SET price_scale = mp.price_scale,
             amount_scale = mp.amount_scale,
             min_order_amount = mp.min_order_amount,
             maker_fee_rate = mp.maker_fee_rate,
             taker_fee_rate = mp.taker_fee_rate,
             created_at = mp.created_at
        FROM market_pairs mp
       WHERE mp.pair_id = r.pair_id
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs" DROP COLUMN IF EXISTS "created_at"
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs" DROP COLUMN IF EXISTS "taker_fee_rate"
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs" DROP COLUMN IF EXISTS "maker_fee_rate"
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs" DROP COLUMN IF EXISTS "min_order_amount"
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs" DROP COLUMN IF EXISTS "amount_scale"
    `);
    await queryRunner.query(`
      ALTER TABLE "read_market_pairs" DROP COLUMN IF EXISTS "price_scale"
    `);
  }
}
