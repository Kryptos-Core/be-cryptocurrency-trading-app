import { customType } from 'drizzle-orm/pg-core';

/**
 * Postgres `bytea` column.
 *
 * Drizzle does not ship a native `bytea` builder, so the type is declared
 * through `customType`. Values are exchanged as a `Buffer`.
 */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});
