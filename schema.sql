CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(30) UNIQUE NOT NULL CHECK (username ~ '^[a-z0-9._]{3,30}$'),
  full_name VARCHAR(80) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  role VARCHAR(16) NOT NULL DEFAULT 'consumer' CHECK (role IN ('consumer', 'admin')),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  wallet_balance_usd NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (wallet_balance_usd >= 0),
  is_adult_confirmed BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_adult_confirmed = TRUE),
  marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. EMAIL OTP CHALLENGES
CREATE TABLE IF NOT EXISTS otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL,
  purpose VARCHAR(24) NOT NULL CHECK (purpose IN ('signup', 'login', 'reset')),
  code_hmac TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  verified_token TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. TRADES TABLE
CREATE TABLE IF NOT EXISTS trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_id VARCHAR(32) NOT NULL,
  symbol VARCHAR(24) NOT NULL,
  side VARCHAR(8) NOT NULL CHECK (side IN ('BUY', 'SELL')),
  stake_usd NUMERIC(14, 2) NOT NULL CHECK (stake_usd >= 1.00),
  entry_price NUMERIC(18, 6) NOT NULL CHECK (entry_price > 0),
  close_price NUMERIC(18, 6),
  pnl_usd NUMERIC(14, 2) DEFAULT 0.00,
  payout_usd NUMERIC(14, 2) DEFAULT 0.00,
  status VARCHAR(32) NOT NULL DEFAULT 'Pending Authorization'
    CHECK (status IN ('Pending Authorization', 'Open', 'Closed', 'Rejected')),
  authorized_by UUID REFERENCES users(id) ON DELETE SET NULL,
  authorized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

-- 4. BOTS & HARVESTERS (30-Day Maturity Lock)
CREATE TABLE IF NOT EXISTS yield_positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category VARCHAR(16) NOT NULL CHECK (category IN ('bot', 'harvester')),
  plan_id VARCHAR(32) NOT NULL,
  plan_name VARCHAR(64) NOT NULL,
  cost_usd NUMERIC(14, 2) NOT NULL CHECK (cost_usd > 0),
  return_usd NUMERIC(14, 2) NOT NULL CHECK (return_usd > 0),
  status VARCHAR(16) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Completed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  matures_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  claimed_at TIMESTAMPTZ
);

-- 5. WALLET LEDGER
CREATE TABLE IF NOT EXISTS ledger_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tx_type VARCHAR(16) NOT NULL CHECK (tx_type IN ('deposit', 'withdraw')),
  amount_usd NUMERIC(14, 2) NOT NULL CHECK (amount_usd > 0),
  note TEXT NOT NULL,
  status VARCHAR(48) NOT NULL
    CHECK (status IN ('Pending Backend Confirmation', 'Backend Confirmed', 'Pending Admin Review', 'Released by Admin', 'Rejected')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. PLATFORM SETTINGS
CREATE TABLE IF NOT EXISTS platform_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  auto_confirm_trades BOOLEAN NOT NULL DEFAULT FALSE,
  min_deposit_usd NUMERIC(10, 2) NOT NULL DEFAULT 1.00,
  max_deposit_usd NUMERIC(10, 2) NOT NULL DEFAULT 2500.00,
  min_withdraw_usd NUMERIC(10, 2) NOT NULL DEFAULT 2.00,
  withdraw_hold_hours INT NOT NULL DEFAULT 72,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 7. IMMUTABLE AUDIT LOGS
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(32) NOT NULL,
  target_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);