/**
 * Postgres enum types shared across the schema.
 *
 * Type names and value sets mirror the types created by the legacy TypeORM
 * migrations so that the Drizzle baseline produces an identical schema.
 */

export const CHAIN_VALUES = [
  'ARBITRUM_MAINNET',
  'ARBITRUM_SEPOLIA',
  'AVALANCHE_FUJI',
  'AVALANCHE_MAINNET',
  'BASE_MAINNET',
  'BASE_SEPOLIA',
  'BSC_CHAPEL',
  'BSC_MAINNET',
  'ETH_MAINNET',
  'ETH_SEPOLIA',
  'FANTOM_MAINNET',
  'FANTOM_TESTNET',
  'GNOSIS_CHIADO',
  'GNOSIS_MAINNET',
  'LINEA_MAINNET',
  'LINEA_SEPOLIA',
  'OPTIMISM_MAINNET',
  'OPTIMISM_SEPOLIA',
  'POLYGON_AMOY',
  'POLYGON_MAINNET',
  'SOLANA_DEVNET',
  'SOLANA_MAINNET',
  'TON_MAINNET',
  'TON_TESTNET',
  'TRON_MAINNET',
  'TRON_NILE',
  'TRON_SHASTA',
] as const;

/**
 * Chain value accepted by every `*_chain_enum` column in the schema.
 * Structurally identical to `BlockchainChainDbValue` from the domain layer.
 */
export type ChainDbValue = (typeof CHAIN_VALUES)[number];
