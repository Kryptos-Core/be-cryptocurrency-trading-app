-- PostgreSQL initialization script for production
-- This script runs on first container startup (docker-entrypoint-initdb.d).
--
-- IMPORTANT ORDERING: this script runs BEFORE TypeORM migrations create the
-- application tables. Every index below must therefore be guarded by a
-- to_regclass() check — otherwise the whole init script aborts on the first
-- missing relation (e.g. `ERROR: relation "users" does not exist`).
--
-- Indexes whose tables do not exist yet are simply skipped on first boot;
-- TypeORM migrations create the tables afterwards.

-- Create extensions if not exists
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_stat_statements";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Create custom indexes for performance.
-- These are idempotent (CREATE INDEX IF NOT EXISTS) and table-existence aware.

-- User indexes
DO $$
BEGIN
    IF to_regclass('public.users') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_users_email ON users(lower(email)) WHERE email IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
    END IF;
END $$;

-- Order indexes
DO $$
BEGIN
    IF to_regclass('public.orders') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_orders_user_status ON orders(user_id, status);
        CREATE INDEX IF NOT EXISTS idx_orders_pair_status ON orders(pair, status);
        CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
    END IF;
END $$;

-- Transaction indexes
DO $$
BEGIN
    IF to_regclass('public.transactions') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_transactions_user_created ON transactions(user_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_transactions_hash ON transactions(tx_hash) WHERE tx_hash IS NOT NULL;
    END IF;
END $$;

-- Audit log indexes
DO $$
BEGIN
    IF to_regclass('public.audit_logs') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON audit_logs(user_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action, created_at DESC);
    END IF;
END $$;

-- Session indexes
DO $$
BEGIN
    IF to_regclass('public.sessions') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token);
    END IF;
END $$;

-- Resource cleanup: Remove old sessions (only if the table exists).
DO $$
BEGIN
    IF to_regclass('public.sessions') IS NOT NULL THEN
        DELETE FROM sessions WHERE expires_at < NOW();
    END IF;
END $$;

-- Resource cleanup: Vacuum to reclaim space
VACUUM ANALYZE;
