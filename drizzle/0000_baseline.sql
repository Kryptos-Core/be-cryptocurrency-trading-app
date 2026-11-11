CREATE TYPE "public"."admin_wallet_adjustments_type_enum" AS ENUM('DEPOSIT', 'WITHDRAW');--> statement-breakpoint
CREATE TYPE "public"."ai_conversation_doc_chunks_source_enum" AS ENUM('help_center', 'faq', 'docs', 'manual');--> statement-breakpoint
CREATE TYPE "public"."ai_conversations_intent_enum" AS ENUM('guide', 'market', 'trading', 'rag', 'general');--> statement-breakpoint
CREATE TYPE "public"."ai_messages_role_enum" AS ENUM('system', 'user', 'assistant', 'tool');--> statement-breakpoint
CREATE TYPE "public"."linked_wallets_status_enum" AS ENUM('PENDING', 'VERIFIED', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."managed_wallets_chain_enum" AS ENUM('ARBITRUM_MAINNET', 'ARBITRUM_SEPOLIA', 'AVALANCHE_FUJI', 'AVALANCHE_MAINNET', 'BASE_MAINNET', 'BASE_SEPOLIA', 'BSC_CHAPEL', 'BSC_MAINNET', 'ETH_MAINNET', 'ETH_SEPOLIA', 'FANTOM_MAINNET', 'FANTOM_TESTNET', 'GNOSIS_CHIADO', 'GNOSIS_MAINNET', 'LINEA_MAINNET', 'LINEA_SEPOLIA', 'OPTIMISM_MAINNET', 'OPTIMISM_SEPOLIA', 'POLYGON_AMOY', 'POLYGON_MAINNET', 'SOLANA_DEVNET', 'SOLANA_MAINNET', 'TON_MAINNET', 'TON_TESTNET', 'TRON_MAINNET', 'TRON_NILE', 'TRON_SHASTA');--> statement-breakpoint
CREATE TYPE "public"."notifications_type_enum" AS ENUM('system', 'alert', 'promo', 'withdrawal_request', 'withdrawal_approved', 'withdrawal_rejected');--> statement-breakpoint
CREATE TYPE "public"."onchain_transactions_asset_enum" AS ENUM('NATIVE', 'USDT_TRC20');--> statement-breakpoint
CREATE TYPE "public"."onchain_transactions_status_enum" AS ENUM('UNMATCHED', 'PENDING', 'CONFIRMING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."onchain_transactions_type_enum" AS ENUM('DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'SWEEP', 'FUND');--> statement-breakpoint
CREATE TYPE "public"."orders_side_enum" AS ENUM('BUY', 'SELL');--> statement-breakpoint
CREATE TYPE "public"."orders_status_enum" AS ENUM('OPEN', 'PARTIAL', 'FILLED', 'CANCELLED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."orders_time_in_force_enum" AS ENUM('GTC', 'IOC', 'FOK');--> statement-breakpoint
CREATE TYPE "public"."orders_type_enum" AS ENUM('LIMIT', 'MARKET');--> statement-breakpoint
CREATE TYPE "public"."payment_method_configs_status_enum" AS ENUM('ACTIVE', 'TRANSITIONING', 'INACTIVE');--> statement-breakpoint
CREATE TYPE "public"."payment_method_configs_type_enum" AS ENUM('PAYOS', 'ETH', 'TRON', 'SOL', 'BSC');--> statement-breakpoint
CREATE TYPE "public"."system_configs_category_enum" AS ENUM('tech', 'finance', 'core', 'ops', 'auth_security');--> statement-breakpoint
CREATE TYPE "public"."system_configs_type_enum" AS ENUM('string', 'int', 'float', 'bool');--> statement-breakpoint
CREATE TYPE "public"."transaction_wallets_chain_enum" AS ENUM('ARBITRUM_MAINNET', 'ARBITRUM_SEPOLIA', 'AVALANCHE_FUJI', 'AVALANCHE_MAINNET', 'BASE_MAINNET', 'BASE_SEPOLIA', 'BSC_CHAPEL', 'BSC_MAINNET', 'ETH_MAINNET', 'ETH_SEPOLIA', 'FANTOM_MAINNET', 'FANTOM_TESTNET', 'GNOSIS_CHIADO', 'GNOSIS_MAINNET', 'LINEA_MAINNET', 'LINEA_SEPOLIA', 'OPTIMISM_MAINNET', 'OPTIMISM_SEPOLIA', 'POLYGON_AMOY', 'POLYGON_MAINNET', 'SOLANA_DEVNET', 'SOLANA_MAINNET', 'TON_MAINNET', 'TON_TESTNET', 'TRON_MAINNET', 'TRON_NILE', 'TRON_SHASTA');--> statement-breakpoint
CREATE TYPE "public"."transaction_wallets_purpose_enum" AS ENUM('DEPOSIT', 'WITHDRAWAL', 'BOTH');--> statement-breakpoint
CREATE TYPE "public"."treasury_e2e_configs_chain_enum" AS ENUM('ARBITRUM_MAINNET', 'ARBITRUM_SEPOLIA', 'AVALANCHE_FUJI', 'AVALANCHE_MAINNET', 'BASE_MAINNET', 'BASE_SEPOLIA', 'BSC_CHAPEL', 'BSC_MAINNET', 'ETH_MAINNET', 'ETH_SEPOLIA', 'FANTOM_MAINNET', 'FANTOM_TESTNET', 'GNOSIS_CHIADO', 'GNOSIS_MAINNET', 'LINEA_MAINNET', 'LINEA_SEPOLIA', 'OPTIMISM_MAINNET', 'OPTIMISM_SEPOLIA', 'POLYGON_AMOY', 'POLYGON_MAINNET', 'SOLANA_DEVNET', 'SOLANA_MAINNET', 'TON_MAINNET', 'TON_TESTNET', 'TRON_MAINNET', 'TRON_NILE', 'TRON_SHASTA');--> statement-breakpoint
CREATE TYPE "public"."treasury_main_wallets_chain_enum" AS ENUM('ARBITRUM_MAINNET', 'ARBITRUM_SEPOLIA', 'AVALANCHE_FUJI', 'AVALANCHE_MAINNET', 'BASE_MAINNET', 'BASE_SEPOLIA', 'BSC_CHAPEL', 'BSC_MAINNET', 'ETH_MAINNET', 'ETH_SEPOLIA', 'FANTOM_MAINNET', 'FANTOM_TESTNET', 'GNOSIS_CHIADO', 'GNOSIS_MAINNET', 'LINEA_MAINNET', 'LINEA_SEPOLIA', 'OPTIMISM_MAINNET', 'OPTIMISM_SEPOLIA', 'POLYGON_AMOY', 'POLYGON_MAINNET', 'SOLANA_DEVNET', 'SOLANA_MAINNET', 'TON_MAINNET', 'TON_TESTNET', 'TRON_MAINNET', 'TRON_NILE', 'TRON_SHASTA');--> statement-breakpoint
CREATE TYPE "public"."treasury_main_wallets_status_enum" AS ENUM('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'PENDING_DELETION');--> statement-breakpoint
CREATE TYPE "public"."treasury_operations_chain_enum" AS ENUM('ARBITRUM_MAINNET', 'ARBITRUM_SEPOLIA', 'AVALANCHE_FUJI', 'AVALANCHE_MAINNET', 'BASE_MAINNET', 'BASE_SEPOLIA', 'BSC_CHAPEL', 'BSC_MAINNET', 'ETH_MAINNET', 'ETH_SEPOLIA', 'FANTOM_MAINNET', 'FANTOM_TESTNET', 'GNOSIS_CHIADO', 'GNOSIS_MAINNET', 'LINEA_MAINNET', 'LINEA_SEPOLIA', 'OPTIMISM_MAINNET', 'OPTIMISM_SEPOLIA', 'POLYGON_AMOY', 'POLYGON_MAINNET', 'SOLANA_DEVNET', 'SOLANA_MAINNET', 'TON_MAINNET', 'TON_TESTNET', 'TRON_MAINNET', 'TRON_NILE', 'TRON_SHASTA');--> statement-breakpoint
CREATE TYPE "public"."treasury_operations_status_enum" AS ENUM('PENDING', 'PROCESSING', 'TX_BROADCAST', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."treasury_operations_type_enum" AS ENUM('SWEEP', 'FUND');--> statement-breakpoint
CREATE TYPE "public"."user_security_change_requests_status_enum" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."users_role_enum" AS ENUM('TRADER', 'ADMIN', 'RISK_OFFICER', 'SUPPORT_AGENT', 'MARKET_MAKER', 'FINANCE_MANAGER');--> statement-breakpoint
CREATE TYPE "public"."users_status_enum" AS ENUM('ACTIVE', 'BANNED', 'PENDING');--> statement-breakpoint
CREATE TYPE "public"."wallet_ledger_direction_enum" AS ENUM('CREDIT', 'DEBIT');--> statement-breakpoint
CREATE TYPE "public"."wallet_ledger_ref_type_enum" AS ENUM('DEPOSIT', 'WITHDRAW', 'ORDER', 'TRADE', 'ADJUST', 'TRANSFER', 'EXTERNAL_DEPOSIT', 'EXTERNAL_WITHDRAWAL', 'EXTERNAL_SYNC');--> statement-breakpoint
CREATE TYPE "public"."withdrawals_status_enum" AS ENUM('REQUESTED', 'APPROVED', 'SENT', 'COMPLETED', 'REJECTED', 'FAILED');--> statement-breakpoint
CREATE TABLE "ai_conversation_doc_chunks" (
	"chunk_id" char(36) PRIMARY KEY NOT NULL,
	"source" "ai_conversation_doc_chunks_source_enum" NOT NULL,
	"source_id" varchar(255) NOT NULL,
	"title" varchar(500) NOT NULL,
	"chunk_text" text NOT NULL,
	"embedding" jsonb NOT NULL,
	"token_count" integer DEFAULT 0 NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_conversations" (
	"conversation_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"title" varchar(255) NOT NULL,
	"intent" "ai_conversations_intent_enum" DEFAULT 'general' NOT NULL,
	"last_message_at" timestamp (3),
	"message_count" integer DEFAULT 0 NOT NULL,
	"total_tokens_in" integer DEFAULT 0 NOT NULL,
	"total_tokens_out" integer DEFAULT 0 NOT NULL,
	"deleted_at" timestamp (3),
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_messages" (
	"message_id" char(36) PRIMARY KEY NOT NULL,
	"conversation_id" char(36) NOT NULL,
	"role" "ai_messages_role_enum" NOT NULL,
	"content" text NOT NULL,
	"model" varchar(100),
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"tool_calls" jsonb,
	"context_refs" jsonb,
	"parent_message_id" char(36),
	"created_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deposit_match_requests" (
	"match_id" char(36) PRIMARY KEY NOT NULL,
	"tx_id" char(36) NOT NULL,
	"requested_user_id" char(36) NOT NULL,
	"proposer_id" char(36) NOT NULL,
	"proposer_role" varchar(50) NOT NULL,
	"approver_id" char(36),
	"approver_role" varchar(50),
	"status" varchar(32) DEFAULT 'PENDING' NOT NULL,
	"idempotency_key" varchar(64) NOT NULL,
	"proposed_at" timestamp (6) DEFAULT now() NOT NULL,
	"resolved_at" timestamp (6),
	"audit_log" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deposit_watcher_cursors" (
	"chain" varchar(64) PRIMARY KEY NOT NULL,
	"cursor_value" bigint DEFAULT 0 NOT NULL,
	"cursor_kind" varchar(32) DEFAULT 'TIMESTAMP_MS' NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "linked_wallets" (
	"link_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"chain" "transaction_wallets_chain_enum" NOT NULL,
	"address" varchar(255) NOT NULL,
	"label" varchar(100),
	"status" "linked_wallets_status_enum" DEFAULT 'PENDING' NOT NULL,
	"linked_at" timestamp (6),
	"created_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "onchain_transactions" (
	"tx_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36),
	"linked_wallet_id" char(36),
	"treasury_operation_id" char(36),
	"chain" "transaction_wallets_chain_enum" NOT NULL,
	"type" "onchain_transactions_type_enum" NOT NULL,
	"asset" "onchain_transactions_asset_enum" DEFAULT 'NATIVE' NOT NULL,
	"tx_hash" varchar(255),
	"log_index" integer DEFAULT 0 NOT NULL,
	"from_address" varchar(255),
	"to_address" varchar(255) NOT NULL,
	"amount" numeric(36, 18) NOT NULL,
	"confirmations" integer DEFAULT 0 NOT NULL,
	"status" "onchain_transactions_status_enum" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"confirmed_at" timestamp (6),
	"credited_currency_id" char(36),
	"credited_amount" numeric(36, 18),
	"conversion_rate" numeric(36, 18),
	"high_risk_flag" varchar(100),
	"risk_flags_set_at" timestamp (6)
);
--> statement-breakpoint
CREATE TABLE "admin_wallet_adjustments" (
	"adjustment_id" char(36) PRIMARY KEY NOT NULL,
	"actor_user_id" char(36) NOT NULL,
	"target_user_id" char(36) NOT NULL,
	"currency_id" char(36) NOT NULL,
	"amount" numeric(36, 18) NOT NULL,
	"type" "admin_wallet_adjustments_type_enum" NOT NULL,
	"note" varchar(500),
	"created_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exchange_rate_audit_log" (
	"audit_id" char(36) PRIMARY KEY NOT NULL,
	"changed_by" char(36) NOT NULL,
	"action" varchar(32) NOT NULL,
	"previous_rate" numeric(20, 8) NOT NULL,
	"new_rate" numeric(20, 8) NOT NULL,
	"previous_spread_bps" integer NOT NULL,
	"new_spread_bps" integer NOT NULL,
	"market_rate" numeric(20, 8) NOT NULL,
	"source" varchar(32) NOT NULL,
	"reason" varchar(255),
	"created_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_maker_configs" (
	"config_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"pair_id" char(36) NOT NULL,
	"spread_bps" integer NOT NULL,
	"spread_alert_threshold_bps" integer DEFAULT 0 NOT NULL,
	"order_amount" numeric(36, 18) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"stop_loss_pct" numeric(10, 4),
	"max_position_base" numeric(36, 18),
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_method_configs" (
	"config_id" char(36) PRIMARY KEY NOT NULL,
	"type" "payment_method_configs_type_enum" NOT NULL,
	"network" varchar(64) NOT NULL,
	"display_name" varchar(128) NOT NULL,
	"encrypted_config" text NOT NULL,
	"config_version" integer DEFAULT 1 NOT NULL,
	"status" "payment_method_configs_status_enum" DEFAULT 'INACTIVE' NOT NULL,
	"grace_period_minutes" integer DEFAULT 15 NOT NULL,
	"transition_started_at" timestamp (3),
	"activated_at" timestamp (3),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by" char(36) NOT NULL,
	"updated_by" char(36) NOT NULL,
	"created_at" timestamp (3) DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_configs" (
	"key" varchar(100) PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"type" "system_configs_type_enum" DEFAULT 'string' NOT NULL,
	"category" "system_configs_category_enum" DEFAULT 'core' NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" text,
	"isReadOnly" boolean DEFAULT false NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "currencies" (
	"currency_id" char(36) PRIMARY KEY NOT NULL,
	"symbol" varchar(16) NOT NULL,
	"name" varchar(64) NOT NULL,
	"precision_scale" smallint DEFAULT 8 NOT NULL,
	"min_withdraw" numeric(36, 18) DEFAULT '0' NOT NULL,
	"is_tradable" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "currency_networks" (
	"network_id" char(36) PRIMARY KEY NOT NULL,
	"currency_id" char(36) NOT NULL,
	"network_code" varchar(32) NOT NULL,
	"deposit_enabled" boolean DEFAULT true NOT NULL,
	"withdraw_enabled" boolean DEFAULT true NOT NULL,
	"min_confirmations" integer DEFAULT 12 NOT NULL,
	"withdraw_fee" numeric(36, 18) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deposits" (
	"deposit_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"currency_id" char(36) NOT NULL,
	"network_id" char(36),
	"amount" numeric(36, 18) NOT NULL,
	"tx_hash" varchar(255) NOT NULL,
	"confirmations" integer DEFAULT 0 NOT NULL,
	"status" varchar(32) DEFAULT 'PENDING' NOT NULL,
	"detected_at" timestamp (6) DEFAULT now() NOT NULL,
	"credited_at" timestamp (6)
);
--> statement-breakpoint
CREATE TABLE "fiat_deposits" (
	"deposit_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"amount" numeric(36, 18) NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"order_code" bigint NOT NULL,
	"checkout_url" varchar(512),
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "withdrawals" (
	"withdraw_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"currency_id" char(36) NOT NULL,
	"network_id" char(36),
	"amount" numeric(36, 18) NOT NULL,
	"fee" numeric(36, 18) DEFAULT '0' NOT NULL,
	"to_address" varchar(255) NOT NULL,
	"tx_hash" varchar(255),
	"status" "withdrawals_status_enum" DEFAULT 'REQUESTED' NOT NULL,
	"idempotency_key" varchar(64) NOT NULL,
	"requested_at" timestamp (6) DEFAULT now() NOT NULL,
	"processed_at" timestamp (6)
);
--> statement-breakpoint
CREATE TABLE "market_pairs" (
	"pair_id" char(36) PRIMARY KEY NOT NULL,
	"base_currency_id" char(36) NOT NULL,
	"quote_currency_id" char(36) NOT NULL,
	"symbol" varchar(32) NOT NULL,
	"price_scale" smallint DEFAULT 2 NOT NULL,
	"amount_scale" smallint DEFAULT 6 NOT NULL,
	"min_order_amount" numeric(36, 18) DEFAULT '0.0001' NOT NULL,
	"maker_fee_rate" numeric(10, 8) DEFAULT '0.001' NOT NULL,
	"taker_fee_rate" numeric(10, 8) DEFAULT '0.001' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"notification_id" char(36) PRIMARY KEY NOT NULL,
	"title" varchar(255) NOT NULL,
	"body" text NOT NULL,
	"type" "notifications_type_enum" DEFAULT 'system' NOT NULL,
	"created_by" char(36) NOT NULL,
	"data" json,
	"created_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_notifications" (
	"id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"notification_id" char(36) NOT NULL,
	"is_read" smallint DEFAULT 0 NOT NULL,
	"read_at" timestamp (3),
	"created_at" timestamp (3) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"order_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"pair_id" char(36) NOT NULL,
	"side" "orders_side_enum" NOT NULL,
	"type" "orders_type_enum" NOT NULL,
	"price" numeric(36, 18),
	"amount" numeric(36, 18) NOT NULL,
	"filled_amount" numeric(36, 18) DEFAULT '0' NOT NULL,
	"avg_price" numeric(36, 18),
	"status" "orders_status_enum" DEFAULT 'OPEN' NOT NULL,
	"time_in_force" "orders_time_in_force_enum" DEFAULT 'GTC' NOT NULL,
	"reserved_quote" numeric(36, 18) DEFAULT '0' NOT NULL,
	"reserved_base" numeric(36, 18) DEFAULT '0' NOT NULL,
	"client_order_id" varchar(64),
	"idempotency_key" varchar(64) NOT NULL,
	"slippage_tolerance" numeric(36, 18),
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trade_audit_log" (
	"trade_id" char(36) PRIMARY KEY NOT NULL,
	"pair_id" char(36) NOT NULL,
	"maker_order_id" char(36) NOT NULL,
	"taker_order_id" char(36) NOT NULL,
	"price" numeric(36, 18) NOT NULL,
	"amount" numeric(36, 18) NOT NULL,
	"taker_fee" numeric(36, 18) NOT NULL,
	"maker_fee" numeric(36, 18) NOT NULL,
	"fee_currency_id" char(36) NOT NULL,
	"logged_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"trade_id" char(36) PRIMARY KEY NOT NULL,
	"pair_id" char(36) NOT NULL,
	"taker_order_id" char(36) NOT NULL,
	"maker_order_id" char(36) NOT NULL,
	"price" numeric(36, 18) NOT NULL,
	"amount" numeric(36, 18) NOT NULL,
	"taker_fee" numeric(36, 18) DEFAULT '0' NOT NULL,
	"maker_fee" numeric(36, 18) DEFAULT '0' NOT NULL,
	"fee_currency_id" char(36) NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integration_outbox" (
	"id" char(36) PRIMARY KEY NOT NULL,
	"aggregate_type" varchar(64) NOT NULL,
	"aggregate_id" varchar(64) NOT NULL,
	"event_type" varchar(128) NOT NULL,
	"payload" json NOT NULL,
	"occurred_at" timestamp (6) DEFAULT now() NOT NULL,
	"published_at" timestamp (6),
	"dedupe_key" varchar(191),
	"schema_version" integer DEFAULT 1 NOT NULL,
	"correlation_id" varchar(191),
	"causation_id" varchar(191),
	"partition_key" varchar(191),
	"kafka_topic" varchar(191),
	"kafka_partition" integer,
	"kafka_offset" bigint,
	"kafka_published_at" timestamp (6),
	"publish_attempts" integer DEFAULT 0 NOT NULL,
	"last_publish_error" text,
	"next_retry_at" timestamp (6),
	"dead_lettered_at" timestamp (6),
	"dlq_retry_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "processed_integration_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"consumer_name" varchar(128),
	"event_id" char(36),
	"event_type" varchar(128) DEFAULT '' NOT NULL,
	"processed_at" timestamp (6)
);
--> statement-breakpoint
CREATE TABLE "read_market_ohlcv" (
	"pair_id" char(36) NOT NULL,
	"interval_sec" integer NOT NULL,
	"open_time" timestamp (6) NOT NULL,
	"open" numeric(36, 18) NOT NULL,
	"high" numeric(36, 18) NOT NULL,
	"low" numeric(36, 18) NOT NULL,
	"close" numeric(36, 18) NOT NULL,
	"volume" numeric(36, 18) DEFAULT '0' NOT NULL,
	"quote_volume" numeric(36, 18) DEFAULT '0' NOT NULL,
	"trades_count" integer DEFAULT 0 NOT NULL,
	"last_trade_id" char(36),
	"last_outbox_id" char(36),
	CONSTRAINT "pk_read_market_ohlcv" PRIMARY KEY("pair_id","interval_sec","open_time")
);
--> statement-breakpoint
CREATE TABLE "read_market_pairs" (
	"pair_id" char(36) PRIMARY KEY NOT NULL,
	"symbol" varchar(32) NOT NULL,
	"base_currency_id" char(36) NOT NULL,
	"quote_currency_id" char(36) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"price_scale" smallint DEFAULT 2 NOT NULL,
	"amount_scale" smallint DEFAULT 6 NOT NULL,
	"min_order_amount" numeric(36, 18) DEFAULT '0.0001' NOT NULL,
	"maker_fee_rate" numeric(10, 8) DEFAULT '0.001' NOT NULL,
	"taker_fee_rate" numeric(10, 8) DEFAULT '0.001' NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "read_market_tickers" (
	"pair_id" char(36) PRIMARY KEY NOT NULL,
	"symbol" varchar(32) NOT NULL,
	"last_price" numeric(36, 18) NOT NULL,
	"best_bid" numeric(36, 18) NOT NULL,
	"best_ask" numeric(36, 18) NOT NULL,
	"volume_24h" numeric(36, 18) DEFAULT '0' NOT NULL,
	"volume_24h_usd" numeric(36, 18) DEFAULT '0' NOT NULL,
	"change_24h" numeric(36, 18) DEFAULT '0' NOT NULL,
	"change_percent_24h" numeric(36, 18) DEFAULT '0' NOT NULL,
	"high_24h" numeric(36, 18) NOT NULL,
	"low_24h" numeric(36, 18) NOT NULL,
	"open_24h" numeric(36, 18) NOT NULL,
	"ticker_timestamp" timestamp (6) NOT NULL,
	"last_outbox_id" char(36)
);
--> statement-breakpoint
CREATE TABLE "read_market_trades" (
	"trade_id" char(36) PRIMARY KEY NOT NULL,
	"pair_id" char(36) NOT NULL,
	"maker_order_id" char(36) NOT NULL,
	"taker_order_id" char(36) NOT NULL,
	"price" numeric(36, 18) NOT NULL,
	"amount" numeric(36, 18) NOT NULL,
	"maker_fee" numeric(36, 18) DEFAULT '0' NOT NULL,
	"taker_fee" numeric(36, 18) DEFAULT '0' NOT NULL,
	"fee_currency_id" char(36) NOT NULL,
	"executed_at" timestamp (6) NOT NULL,
	"last_outbox_id" char(36)
);
--> statement-breakpoint
CREATE TABLE "read_onchain_deposits" (
	"tx_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"chain" varchar(64) NOT NULL,
	"type" varchar(32) DEFAULT 'DEPOSIT' NOT NULL,
	"tx_hash" varchar(255),
	"from_address" varchar(255) DEFAULT '' NOT NULL,
	"to_address" varchar(255) DEFAULT '' NOT NULL,
	"amount" numeric(36, 18) NOT NULL,
	"status" varchar(32) NOT NULL,
	"confirmations" integer DEFAULT 0 NOT NULL,
	"settled" boolean DEFAULT false NOT NULL,
	"credited_currency_id" char(36),
	"credited_amount" numeric(36, 18),
	"conversion_rate" numeric(36, 18),
	"created_at" timestamp (6) NOT NULL,
	"confirmed_at" timestamp (6),
	"last_outbox_id" char(36) NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "managed_wallets" (
	"wallet_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"chain" "managed_wallets_chain_enum" NOT NULL,
	"address" varchar(255) NOT NULL,
	"public_key" varchar(255) NOT NULL,
	"encrypted_private_key" text NOT NULL,
	"encrypted_seed_phrase" text,
	"label" varchar(100),
	"is_default_deposit" boolean DEFAULT false NOT NULL,
	"default_set_at" timestamp (6),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transaction_wallets" (
	"wallet_id" char(36) PRIMARY KEY NOT NULL,
	"chain" "transaction_wallets_chain_enum" NOT NULL,
	"address" varchar(255) NOT NULL,
	"purpose" "transaction_wallets_purpose_enum" DEFAULT 'BOTH' NOT NULL,
	"encrypted_private_key" text NOT NULL,
	"label" varchar(100),
	"is_active" boolean DEFAULT true NOT NULL,
	"is_default_user_deposit" boolean DEFAULT false NOT NULL,
	"default_set_at" timestamp (6),
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "treasury_e2e_configs" (
	"treasury_e2e_config_id" char(36) PRIMARY KEY NOT NULL,
	"environment" varchar(32) NOT NULL,
	"display_name" varchar(128) NOT NULL,
	"api_base_url" varchar(512) NOT NULL,
	"chain" "treasury_e2e_configs_chain_enum" NOT NULL,
	"linked_wallet_id" char(36),
	"withdraw_amount_auto" numeric(36, 18) DEFAULT '0' NOT NULL,
	"withdraw_amount_manual" numeric(36, 18) DEFAULT '0' NOT NULL,
	"deposit_tx_hash" varchar(255),
	"deposit_amount" numeric(36, 18),
	"allow_skip" boolean DEFAULT true NOT NULL,
	"health_fail_on_critical" boolean DEFAULT false NOT NULL,
	"stale_manual_minutes" integer DEFAULT 15 NOT NULL,
	"stale_confirming_minutes" integer DEFAULT 30 NOT NULL,
	"failed_withdrawals_24h" integer DEFAULT 10 NOT NULL,
	"reconcile_pair_limit" integer DEFAULT 100 NOT NULL,
	"reconciliation_threshold" numeric(36, 18) DEFAULT '0' NOT NULL,
	"encrypted_secrets" text,
	"trader_user_id" char(36),
	"risk_user_id" char(36),
	"config_version" integer DEFAULT 1 NOT NULL,
	"status" varchar(16) DEFAULT 'INACTIVE' NOT NULL,
	"created_by" char(36) NOT NULL,
	"updated_by" char(36) NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL,
	"activated_at" timestamp (6),
	"archived_at" timestamp (6),
	"last_health_check_at" timestamp (6)
);
--> statement-breakpoint
CREATE TABLE "treasury_main_wallets" (
	"main_wallet_id" char(36) PRIMARY KEY NOT NULL,
	"chain" "treasury_main_wallets_chain_enum" NOT NULL,
	"address" varchar(255) NOT NULL,
	"encrypted_private_key" text NOT NULL,
	"label" varchar(100),
	"is_default" boolean DEFAULT false NOT NULL,
	"status" "treasury_main_wallets_status_enum" DEFAULT 'ACTIVE' NOT NULL,
	"created_by" char(36),
	"approved_by" char(36),
	"approved_at" timestamp (6),
	"rejected_by" char(36),
	"rejected_at" timestamp (6),
	"last_rotated_at" timestamp (6),
	"rotation_interval_days" integer,
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "treasury_operations" (
	"operation_id" char(36) PRIMARY KEY NOT NULL,
	"type" "treasury_operations_type_enum" NOT NULL,
	"chain" "treasury_operations_chain_enum" NOT NULL,
	"from_wallet_id" char(36),
	"to_wallet_id" char(36),
	"amount" numeric(36, 18) DEFAULT '0' NOT NULL,
	"asset" varchar(24) DEFAULT 'NATIVE' NOT NULL,
	"tx_hash" varchar(255),
	"onchain_tx_id" char(36),
	"status" "treasury_operations_status_enum" DEFAULT 'PENDING' NOT NULL,
	"broadcast_idempotency_key" varchar(255),
	"actor_user_id" char(36) NOT NULL,
	"failure_reason" varchar(512),
	"created_at" timestamp (6) DEFAULT now() NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL,
	"completed_at" timestamp (6)
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"k" varchar(64) PRIMARY KEY NOT NULL,
	"v" varchar(2048) NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_binance_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" char(36) NOT NULL,
	"credentials_encrypted" text NOT NULL,
	"label" varchar(100),
	"permissions" text DEFAULT 'SPOT',
	"testnet" boolean DEFAULT false,
	"is_active" boolean DEFAULT true,
	"last_used_at" timestamp (6),
	"created_at" timestamp (6) DEFAULT now(),
	"updated_at" timestamp (6) DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "user_security_change_requests" (
	"request_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"change_type" varchar(50) NOT NULL,
	"payload_json" jsonb NOT NULL,
	"status" "user_security_change_requests_status_enum" DEFAULT 'PENDING' NOT NULL,
	"requested_at" timestamp (6) DEFAULT now() NOT NULL,
	"reviewed_at" timestamp (6),
	"reviewed_by" char(36),
	"review_note" varchar(500),
	"created_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"user_id" char(36) PRIMARY KEY NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" varchar(255) NOT NULL,
	"first_name" varchar(100),
	"last_name" varchar(100),
	"two_fa_secret" "bytea",
	"status" "users_status_enum" DEFAULT 'ACTIVE' NOT NULL,
	"role" "users_role_enum" DEFAULT 'TRADER' NOT NULL,
	"identity_verified" smallint DEFAULT 0 NOT NULL,
	"email_verified" smallint DEFAULT 0 NOT NULL,
	"avatar_url" varchar(512),
	"avatar_public_id" varchar(255),
	"fcm_token" varchar(512),
	"two_fa_enabled" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_ledger" (
	"ledger_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"currency_id" char(36) NOT NULL,
	"wallet_id" char(36) NOT NULL,
	"ref_type" "wallet_ledger_ref_type_enum" NOT NULL,
	"ref_id" char(36) NOT NULL,
	"direction" "wallet_ledger_direction_enum" NOT NULL,
	"amount" numeric(36, 18) NOT NULL,
	"balance_after" numeric(36, 18) NOT NULL,
	"created_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"wallet_id" char(36) PRIMARY KEY NOT NULL,
	"user_id" char(36) NOT NULL,
	"currency_id" char(36) NOT NULL,
	"available" numeric(36, 18) DEFAULT '0' NOT NULL,
	"frozen" numeric(36, 18) DEFAULT '0' NOT NULL,
	"updated_at" timestamp (6) DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_ai_conversations_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."ai_conversations"("conversation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "linked_wallets" ADD CONSTRAINT "linked_wallets_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onchain_transactions" ADD CONSTRAINT "onchain_transactions_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onchain_transactions" ADD CONSTRAINT "onchain_transactions_linked_wallet_id_linked_wallets_link_id_fk" FOREIGN KEY ("linked_wallet_id") REFERENCES "public"."linked_wallets"("link_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_wallet_adjustments" ADD CONSTRAINT "admin_wallet_adjustments_actor_user_id_users_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_wallet_adjustments" ADD CONSTRAINT "admin_wallet_adjustments_target_user_id_users_user_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_maker_configs" ADD CONSTRAINT "market_maker_configs_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_maker_configs" ADD CONSTRAINT "market_maker_configs_pair_id_market_pairs_pair_id_fk" FOREIGN KEY ("pair_id") REFERENCES "public"."market_pairs"("pair_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "currency_networks" ADD CONSTRAINT "currency_networks_currency_id_currencies_currency_id_fk" FOREIGN KEY ("currency_id") REFERENCES "public"."currencies"("currency_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_currency_id_currencies_currency_id_fk" FOREIGN KEY ("currency_id") REFERENCES "public"."currencies"("currency_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_network_id_currency_networks_network_id_fk" FOREIGN KEY ("network_id") REFERENCES "public"."currency_networks"("network_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fiat_deposits" ADD CONSTRAINT "fiat_deposits_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_currency_id_currencies_currency_id_fk" FOREIGN KEY ("currency_id") REFERENCES "public"."currencies"("currency_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_network_id_currency_networks_network_id_fk" FOREIGN KEY ("network_id") REFERENCES "public"."currency_networks"("network_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_pairs" ADD CONSTRAINT "market_pairs_base_currency_id_currencies_currency_id_fk" FOREIGN KEY ("base_currency_id") REFERENCES "public"."currencies"("currency_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_pairs" ADD CONSTRAINT "market_pairs_quote_currency_id_currencies_currency_id_fk" FOREIGN KEY ("quote_currency_id") REFERENCES "public"."currencies"("currency_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_created_by_users_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_notification_id_notifications_notification_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("notification_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_pair_id_market_pairs_pair_id_fk" FOREIGN KEY ("pair_id") REFERENCES "public"."market_pairs"("pair_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_pair_id_market_pairs_pair_id_fk" FOREIGN KEY ("pair_id") REFERENCES "public"."market_pairs"("pair_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_taker_order_id_orders_order_id_fk" FOREIGN KEY ("taker_order_id") REFERENCES "public"."orders"("order_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_maker_order_id_orders_order_id_fk" FOREIGN KEY ("maker_order_id") REFERENCES "public"."orders"("order_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_fee_currency_id_currencies_currency_id_fk" FOREIGN KEY ("fee_currency_id") REFERENCES "public"."currencies"("currency_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "managed_wallets" ADD CONSTRAINT "managed_wallets_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treasury_operations" ADD CONSTRAINT "treasury_operations_from_wallet_id_transaction_wallets_wallet_id_fk" FOREIGN KEY ("from_wallet_id") REFERENCES "public"."transaction_wallets"("wallet_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treasury_operations" ADD CONSTRAINT "treasury_operations_to_wallet_id_transaction_wallets_wallet_id_fk" FOREIGN KEY ("to_wallet_id") REFERENCES "public"."transaction_wallets"("wallet_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treasury_operations" ADD CONSTRAINT "treasury_operations_actor_user_id_users_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_binance_credentials" ADD CONSTRAINT "user_binance_credentials_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_security_change_requests" ADD CONSTRAINT "user_security_change_requests_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_ledger" ADD CONSTRAINT "wallet_ledger_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_ledger" ADD CONSTRAINT "wallet_ledger_currency_id_currencies_currency_id_fk" FOREIGN KEY ("currency_id") REFERENCES "public"."currencies"("currency_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_ledger" ADD CONSTRAINT "wallet_ledger_wallet_id_wallets_wallet_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("wallet_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_currency_id_currencies_currency_id_fk" FOREIGN KEY ("currency_id") REFERENCES "public"."currencies"("currency_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ai_doc_source" ON "ai_conversation_doc_chunks" USING btree ("source");--> statement-breakpoint
CREATE INDEX "idx_ai_doc_source_id" ON "ai_conversation_doc_chunks" USING btree ("source","source_id");--> statement-breakpoint
CREATE INDEX "idx_ai_conv_user" ON "ai_conversations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_ai_conv_last_msg" ON "ai_conversations" USING btree ("last_message_at");--> statement-breakpoint
CREATE INDEX "idx_ai_conv_user_last_msg" ON "ai_conversations" USING btree ("user_id","last_message_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_ai_msg_conv" ON "ai_messages" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "idx_ai_msg_created" ON "ai_messages" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_ai_msg_conv_created" ON "ai_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_deposit_match_tx" ON "deposit_match_requests" USING btree ("tx_id");--> statement-breakpoint
CREATE INDEX "idx_deposit_match_proposer_date" ON "deposit_match_requests" USING btree ("proposer_id","proposed_at");--> statement-breakpoint
CREATE INDEX "idx_deposit_match_approver_date" ON "deposit_match_requests" USING btree ("approver_id","resolved_at");--> statement-breakpoint
CREATE INDEX "idx_deposit_watcher_cursors_updated_at" ON "deposit_watcher_cursors" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_linked_wallet_user_chain_addr" ON "linked_wallets" USING btree ("user_id","chain","address");--> statement-breakpoint
CREATE INDEX "idx_linked_wallet_user" ON "linked_wallets" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_onchain_tx_chain_hash_log" ON "onchain_transactions" USING btree ("chain","tx_hash","log_index");--> statement-breakpoint
CREATE INDEX "idx_onchain_tx_user" ON "onchain_transactions" USING btree ("user_id","type","status");--> statement-breakpoint
CREATE INDEX "idx_onchain_tx_created" ON "onchain_transactions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_onchain_tx_treasury_operation" ON "onchain_transactions" USING btree ("treasury_operation_id");--> statement-breakpoint
CREATE INDEX "idx_onchain_tx_asset" ON "onchain_transactions" USING btree ("asset");--> statement-breakpoint
CREATE INDEX "idx_onchain_tx_high_risk_flag" ON "onchain_transactions" USING btree ("high_risk_flag") WHERE "onchain_transactions"."high_risk_flag" is not null;--> statement-breakpoint
CREATE INDEX "idx_adj_actor" ON "admin_wallet_adjustments" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "idx_adj_target" ON "admin_wallet_adjustments" USING btree ("target_user_id");--> statement-breakpoint
CREATE INDEX "idx_adj_created" ON "admin_wallet_adjustments" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_exchange_rate_audit_changed_by" ON "exchange_rate_audit_log" USING btree ("changed_by");--> statement-breakpoint
CREATE INDEX "idx_exchange_rate_audit_created_at" ON "exchange_rate_audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_mm_cfg_user_pair" ON "market_maker_configs" USING btree ("user_id","pair_id");--> statement-breakpoint
CREATE INDEX "idx_mm_cfg_active" ON "market_maker_configs" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "idx_pmc_type_network_status" ON "payment_method_configs" USING btree ("type","network","status");--> statement-breakpoint
CREATE INDEX "idx_pmc_status" ON "payment_method_configs" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_currency_symbol" ON "currencies" USING btree ("symbol");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_currency_network" ON "currency_networks" USING btree ("currency_id","network_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_deposit_tx" ON "deposits" USING btree ("currency_id","tx_hash");--> statement-breakpoint
CREATE INDEX "idx_deposit_user" ON "deposits" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "idx_fiat_deposits_user" ON "fiat_deposits" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_fiat_deposits_order_code" ON "fiat_deposits" USING btree ("order_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_withdraw_idem" ON "withdrawals" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "idx_withdraw_user" ON "withdrawals" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_pair_symbol" ON "market_pairs" USING btree ("symbol");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_pair_base_quote" ON "market_pairs" USING btree ("base_currency_id","quote_currency_id");--> statement-breakpoint
CREATE INDEX "idx_pair_active" ON "market_pairs" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "idx_notifications_created_at" ON "notifications" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_user_notif" ON "user_notifications" USING btree ("user_id","notification_id");--> statement-breakpoint
CREATE INDEX "idx_un_user_unread" ON "user_notifications" USING btree ("user_id","is_read");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_order_idem" ON "orders" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "idx_orders_user" ON "orders" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_pair_status" ON "orders" USING btree ("pair_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_book" ON "orders" USING btree ("pair_id","side","status","price","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_pair_time" ON "trade_audit_log" USING btree ("pair_id","logged_at");--> statement-breakpoint
CREATE INDEX "idx_audit_trade" ON "trade_audit_log" USING btree ("trade_id");--> statement-breakpoint
CREATE INDEX "idx_trades_pair_time" ON "trades" USING btree ("pair_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_trades_taker" ON "trades" USING btree ("taker_order_id");--> statement-breakpoint
CREATE INDEX "idx_trades_maker" ON "trades" USING btree ("maker_order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_integration_outbox_dedupe_key" ON "integration_outbox" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "idx_integration_outbox_unpublished" ON "integration_outbox" USING btree ("published_at","occurred_at");--> statement-breakpoint
CREATE INDEX "idx_integration_outbox_topic_unpublished" ON "integration_outbox" USING btree ("kafka_topic","published_at","occurred_at");--> statement-breakpoint
CREATE INDEX "idx_integration_outbox_retry" ON "integration_outbox" USING btree ("published_at","dead_lettered_at","next_retry_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_processed_integration_events_consumer_event" ON "processed_integration_events" USING btree ("consumer_name","event_id");--> statement-breakpoint
CREATE INDEX "idx_read_market_ohlcv_pair_interval_time" ON "read_market_ohlcv" USING btree ("pair_id","interval_sec","open_time");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_read_market_pairs_symbol" ON "read_market_pairs" USING btree ("symbol");--> statement-breakpoint
CREATE INDEX "idx_read_market_pairs_base_quote" ON "read_market_pairs" USING btree ("base_currency_id","quote_currency_id");--> statement-breakpoint
CREATE INDEX "idx_read_market_tickers_symbol" ON "read_market_tickers" USING btree ("symbol");--> statement-breakpoint
CREATE INDEX "idx_read_market_trades_pair_executed" ON "read_market_trades" USING btree ("pair_id","executed_at");--> statement-breakpoint
CREATE INDEX "idx_read_onchain_deposits_user_created" ON "read_onchain_deposits" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_managed_wallet_user_chain_addr" ON "managed_wallets" USING btree ("user_id","chain","address");--> statement-breakpoint
CREATE INDEX "idx_managed_wallet_chain_default" ON "managed_wallets" USING btree ("chain","is_default_deposit");--> statement-breakpoint
CREATE INDEX "idx_managed_wallet_user_active" ON "managed_wallets" USING btree ("user_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_tx_wallet_chain_address" ON "transaction_wallets" USING btree ("chain","address");--> statement-breakpoint
CREATE INDEX "idx_tx_wallet_chain_purpose" ON "transaction_wallets" USING btree ("chain","purpose");--> statement-breakpoint
CREATE INDEX "idx_tx_wallet_chain_active" ON "transaction_wallets" USING btree ("chain","is_active");--> statement-breakpoint
CREATE INDEX "idx_treasury_e2e_env_status" ON "treasury_e2e_configs" USING btree ("environment","status");--> statement-breakpoint
CREATE INDEX "idx_treasury_e2e_chain" ON "treasury_e2e_configs" USING btree ("chain");--> statement-breakpoint
CREATE INDEX "idx_treasury_e2e_updated" ON "treasury_e2e_configs" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_tmw_chain_address" ON "treasury_main_wallets" USING btree ("chain","address");--> statement-breakpoint
CREATE INDEX "idx_tmw_chain" ON "treasury_main_wallets" USING btree ("chain");--> statement-breakpoint
CREATE INDEX "idx_tmw_chain_default" ON "treasury_main_wallets" USING btree ("chain","is_default");--> statement-breakpoint
CREATE INDEX "idx_tmw_status" ON "treasury_main_wallets" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_treasury_op_chain_type_status" ON "treasury_operations" USING btree ("chain","type","status");--> statement-breakpoint
CREATE INDEX "idx_treasury_op_created" ON "treasury_operations" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_ubc_user_label" ON "user_binance_credentials" USING btree ("user_id","label");--> statement-breakpoint
CREATE INDEX "idx_ubc_user" ON "user_binance_credentials" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_user_security_requests_user" ON "user_security_change_requests" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_user_security_requests_status" ON "user_security_change_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_user_security_requests_requested_at" ON "user_security_change_requests" USING btree ("requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_users_email" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_ledger_ref" ON "wallet_ledger" USING btree ("ref_type","ref_id","user_id","currency_id","direction");--> statement-breakpoint
CREATE INDEX "idx_ledger_user_time" ON "wallet_ledger" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_ledger_ref" ON "wallet_ledger" USING btree ("ref_type","ref_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uk_wallet_user_currency" ON "wallets" USING btree ("user_id","currency_id");--> statement-breakpoint
CREATE INDEX "idx_wallet_user" ON "wallets" USING btree ("user_id");