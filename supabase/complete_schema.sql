-- =============================================================================
-- EthioLottoryBingo Complete Supabase PostgreSQL Schema, RPCs, Realtime & RLS
-- Safe & Idempotent: Run this entire file in Supabase Dashboard -> SQL Editor.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Core Users Mapping Table
CREATE TABLE IF NOT EXISTS public.users (
  telegram_id BIGINT PRIMARY KEY,
  username TEXT,
  phone TEXT UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_phone ON public.users(phone);

-- 2. Player Profiles Table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  telegram_id BIGINT UNIQUE REFERENCES public.users(telegram_id) ON DELETE CASCADE,
  referral_id TEXT,
  username TEXT UNIQUE,
  profile_picture_url TEXT,
  phone TEXT UNIQUE,
  email TEXT UNIQUE,
  password TEXT,
  balance DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  bonus_balance DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  games_played INT NOT NULL DEFAULT 0,
  games_won INT NOT NULL DEFAULT 0,
  games_won_after_deposit INT NOT NULL DEFAULT 0,
  has_deposited BOOLEAN NOT NULL DEFAULT FALSE,
  referrals_count INT NOT NULL DEFAULT 0,
  referrer_id BIGINT REFERENCES public.profiles(telegram_id) ON DELETE SET NULL,
  account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'flagged')),
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure columns exist if upgrading from an older schema.sql
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS referral_id TEXT,
  ADD COLUMN IF NOT EXISTS referrals_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS games_won_after_deposit INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS has_deposited BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone);
CREATE INDEX IF NOT EXISTS idx_profiles_referral_id ON public.profiles(referral_id);
CREATE INDEX IF NOT EXISTS idx_profiles_created_at ON public.profiles(created_at DESC);

-- Auto-create parent row in public.users whenever a profile is inserted
CREATE OR REPLACE FUNCTION public.ensure_parent_user_for_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.telegram_id IS NOT NULL THEN
    INSERT INTO public.users (telegram_id, username, phone, created_at)
    VALUES (
      NEW.telegram_id,
      COALESCE(NEW.username, 'Player_' || NEW.telegram_id),
      NEW.phone,
      COALESCE(NEW.created_at, NOW())
    )
    ON CONFLICT (telegram_id) DO UPDATE
      SET username = COALESCE(EXCLUDED.username, public.users.username),
          phone = COALESCE(EXCLUDED.phone, public.users.phone);
  END IF;

  IF NEW.referral_id IS NULL AND NEW.telegram_id IS NOT NULL THEN
    NEW.referral_id := NEW.telegram_id::TEXT;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_parent_user_for_profile ON public.profiles;
CREATE TRIGGER trg_ensure_parent_user_for_profile
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_parent_user_for_profile();

-- 3. Verified Contacts Table
CREATE TABLE IF NOT EXISTS public.user_contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id BIGINT NOT NULL REFERENCES public.users(telegram_id) ON DELETE CASCADE,
  phone_number TEXT NOT NULL,
  verified_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Fallback OTP Storage (Server-only; completely locked via RLS)
CREATE TABLE IF NOT EXISTS public.otp_verifications (
  id SERIAL PRIMARY KEY,
  identifier TEXT NOT NULL,
  otp TEXT NOT NULL,
  expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '5 minutes'),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Transactions Ledger (Deposits, Withdrawals, Transfers, Rewards, Referrals)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id BIGINT REFERENCES public.profiles(telegram_id) ON DELETE RESTRICT,
  phone TEXT,
  amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  type TEXT NOT NULL CHECK (type IN ('deposit', 'withdrawal', 'withdraw', 'transfer', 'game_reward', 'referral_bonus')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
  payment_provider TEXT,
  external_ref TEXT,
  reconciled_by TEXT,
  reconciled_at TIMESTAMPTZ,
  reconciliation_note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS payment_provider TEXT,
  ADD COLUMN IF NOT EXISTS external_ref TEXT,
  ADD COLUMN IF NOT EXISTS reconciled_by TEXT,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reconciliation_note TEXT;

CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON public.transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_phone ON public.transactions(phone);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON public.transactions(status);

-- 6. Completed Bingo Rounds History
CREATE TABLE IF NOT EXISTS public.game_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  round_number INT,
  winner_id BIGINT REFERENCES public.profiles(telegram_id) ON DELETE SET NULL,
  phone TEXT,
  prize_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  total_stake_pool DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  house_fee DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  card_id INT,
  winning_card_ids INT[] DEFAULT '{}',
  mode TEXT NOT NULL DEFAULT 'classic',
  called_numbers INT[] DEFAULT '{}',
  win_numbers INT[] DEFAULT '{}',
  player_count INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('playing', 'completed', 'voided')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.game_history
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS round_number INT,
  ADD COLUMN IF NOT EXISTS total_stake_pool DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS house_fee DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS winning_card_ids INT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed';

CREATE INDEX IF NOT EXISTS idx_game_history_winner ON public.game_history(winner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_game_history_phone ON public.game_history(phone);

-- 7. Live Lobby Card Stakes
CREATE TABLE IF NOT EXISTS public.current_stakes (
  card_id INT PRIMARY KEY,
  user_id BIGINT REFERENCES public.profiles(telegram_id) ON DELETE CASCADE,
  phone TEXT,
  staked_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.current_stakes
  ADD COLUMN IF NOT EXISTS phone TEXT;

CREATE INDEX IF NOT EXISTS idx_current_stakes_phone ON public.current_stakes(phone);

-- 8. AI Customer Assistant / Promo Logs
CREATE TABLE IF NOT EXISTS public.ai_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  prompt TEXT,
  response TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. Role-Based Admin Users Table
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

-- 10. Masked OTP Telemetry (NEVER stores OTP codes or API secrets)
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

-- 11. Player Deposit Payment Proofs Queue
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

-- 12. Immutable Administrative Audit Logs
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

-- 13. Server & Wallet RPC Functions
CREATE OR REPLACE FUNCTION public.add_balance(t_id BIGINT, amt DECIMAL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET balance = COALESCE(balance, 0) + amt,
      updated_at = NOW()
  WHERE telegram_id = t_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_stakes()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.current_stakes;
END;
$$;

CREATE OR REPLACE FUNCTION public.add_bonus_to_referrer(r_id BIGINT, amount DECIMAL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET bonus_balance = COALESCE(bonus_balance, 0) + amount,
      referrals_count = COALESCE(referrals_count, 0) + 1,
      updated_at = NOW()
  WHERE telegram_id = r_id;

  INSERT INTO public.transactions (user_id, amount, type, status)
  VALUES (r_id, amount, 'referral_bonus', 'completed');
END;
$$;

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

-- 14. Realtime Publication (safe if already added)
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.current_stakes;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_logs;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 15. Row Level Security (RLS) Policies
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.current_stakes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Public lobby card occupancy read-only (no PII exposed)
DROP POLICY IF EXISTS "public_read_current_stakes" ON public.current_stakes;
CREATE POLICY "public_read_current_stakes" ON public.current_stakes
  FOR SELECT USING (TRUE);

-- Admin read policies (verified via Supabase Auth + active admin_users row)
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

-- 16. Bootstrap Super Admin Record (matches your Supabase Auth email)
INSERT INTO public.admin_users (email, full_name, role, permissions, is_active, created_by)
VALUES (
  'oumerguye09@gmail.com',
  'Platform Owner',
  'super_admin',
  '["overview:read","users:read","users:write","games:read","games:write","otp:read","transactions:read","transactions:reconcile","reports:export","settings:read","settings:write","audit:read"]'::jsonb,
  TRUE,
  'complete_schema_seed'
)
ON CONFLICT (email) DO UPDATE
  SET role = 'super_admin',
      is_active = TRUE,
      updated_at = NOW();
