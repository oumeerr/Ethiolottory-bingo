-- =============================================================================
-- EthioLottoryBingo Admin Dashboard & Security Migration
-- Run in Supabase SQL Editor (Project -> SQL Editor -> New Query)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Extend existing player tables with operational & verification columns
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'flagged')),
  ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE IF EXISTS public.transactions
  ADD COLUMN IF NOT EXISTS payment_provider TEXT,
  ADD COLUMN IF NOT EXISTS external_ref TEXT,
  ADD COLUMN IF NOT EXISTS reconciled_by TEXT,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reconciliation_note TEXT;

ALTER TABLE IF EXISTS public.game_history
  ADD COLUMN IF NOT EXISTS round_number INT,
  ADD COLUMN IF NOT EXISTS total_stake_pool DECIMAL(12, 2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS house_fee DECIMAL(12, 2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('playing', 'completed', 'voided'));

-- 2. Dedicated Role-Based Admin Users Table (server-verified RBAC)
CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'support_agent'
    CHECK (role IN ('super_admin', 'admin', 'finance_ops', 'support_agent', 'auditor')),
  permissions JSONB NOT NULL DEFAULT '["overview:read"]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_users_email ON public.admin_users(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_admin_users_active ON public.admin_users(is_active);

-- 3. OTP Telemetry Events (NEVER store plaintext OTP codes or API secrets)
CREATE TABLE IF NOT EXISTS public.otp_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  masked_recipient TEXT NOT NULL,
  recipient_hash TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('vonage', 'local_fallback')),
  request_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('requested', 'verified', 'failed', 'expired')),
  error_code TEXT,
  error_summary TEXT,
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_events_created_at ON public.otp_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_events_status ON public.otp_events(status);

-- 4. Payment Proofs submitted by players for manual Telebirr / CBE Birr review
CREATE TABLE IF NOT EXISTS public.payment_proofs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id BIGINT REFERENCES public.profiles(telegram_id) ON DELETE SET NULL,
  username TEXT,
  provider TEXT NOT NULL DEFAULT 'telebirr',
  ref_id TEXT NOT NULL,
  amount DECIMAL(12, 2) DEFAULT 0.00,
  notes TEXT,
  receipt_filename TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_proofs_status ON public.payment_proofs(status, created_at DESC);

-- 5. Immutable Administrative Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_email);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);

-- 6. Helper function for Supabase RLS admin checks (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    WHERE au.is_active = TRUE
      AND (
        au.auth_user_id = auth.uid()
        OR LOWER(au.email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
      )
  );
$$;

-- 7. Enable Row Level Security (RLS) on all sensitive tables
ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.game_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.current_stakes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.otp_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.otp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.payment_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.ai_logs ENABLE ROW LEVEL SECURITY;

-- Drop old permissive policies if any existed and replace with strict least-privilege policies
DROP POLICY IF EXISTS "admin_read_all_profiles" ON public.profiles;
CREATE POLICY "admin_read_all_profiles" ON public.profiles
  FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_read_all_transactions" ON public.transactions;
CREATE POLICY "admin_read_all_transactions" ON public.transactions
  FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_read_all_games" ON public.game_history;
CREATE POLICY "admin_read_all_games" ON public.game_history
  FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_read_otp_events" ON public.otp_events;
CREATE POLICY "admin_read_otp_events" ON public.otp_events
  FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_read_payment_proofs" ON public.payment_proofs;
CREATE POLICY "admin_read_payment_proofs" ON public.payment_proofs
  FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_read_admin_users" ON public.admin_users;
CREATE POLICY "admin_read_admin_users" ON public.admin_users
  FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_read_audit_logs" ON public.audit_logs;
CREATE POLICY "admin_read_audit_logs" ON public.audit_logs
  FOR SELECT USING (public.is_active_admin());

-- Note: Server API routes use SUPABASE_SERVICE_ROLE_KEY strictly on the server
-- after authenticating & authorizing the admin session.
-- otp_verifications has NO client-side SELECT policy (completely inaccessible from anon key).
-- audit_logs has NO UPDATE/DELETE policy for any client (append-only via server).

-- 8. Seed your initial super_admin row (REPLACE email with your real Supabase Auth user email)
-- INSERT INTO public.admin_users (email, full_name, role, permissions, is_active, created_by)
-- VALUES (
--   'oumerguye09@gmail.com',
--   'Platform Owner',
--   'super_admin',
--   '["overview:read","users:read","users:write","games:read","games:write","otp:read","transactions:read","transactions:reconcile","reports:export","settings:read","settings:write","audit:read"]'::jsonb,
--   TRUE,
--   'migration_seed'
-- )
-- ON CONFLICT (email) DO UPDATE SET role = 'super_admin', is_active = TRUE;
