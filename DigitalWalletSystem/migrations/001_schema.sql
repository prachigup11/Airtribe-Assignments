CREATE TABLE users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  kyc_status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (email = lower(email))
);

CREATE TABLE wallets (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (currency = 'INR')
);

CREATE TABLE accounts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  wallet_id BIGINT UNIQUE REFERENCES wallets(id),
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  balance BIGINT NOT NULL DEFAULT 0,
  CHECK (currency = 'INR'),
  CHECK ((wallet_id IS NULL) OR balance >= 0),
  CHECK ((wallet_id IS NULL AND kind IN ('cash_in','cash_out','fee_revenue','suspense')) OR
         (wallet_id IS NOT NULL AND kind = 'wallet'))
);

CREATE TABLE transfers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  amount BIGINT NOT NULL CHECK (amount > 0),
  source_wallet_id BIGINT REFERENCES wallets(id),
  destination_wallet_id BIGINT REFERENCES wallets(id),
  reverses_transfer_id BIGINT REFERENCES transfers(id),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (type IN ('top_up','peer_transfer','withdrawal','fee','reversal')),
  CHECK (status IN ('pending','completed','held','rejected','reversed'))
);

CREATE TABLE ledger_entries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transfer_id BIGINT NOT NULL REFERENCES transfers(id),
  account_id BIGINT NOT NULL REFERENCES accounts(id),
  direction TEXT NOT NULL CHECK (direction IN ('debit','credit')),
  amount BIGINT NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (transfer_id, account_id, direction)
);

CREATE TABLE idempotency_keys (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  key UUID NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing',
  response_code INTEGER,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, key)
);

CREATE TABLE reconciliation_runs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  status TEXT NOT NULL,
  transfer_count INTEGER NOT NULL DEFAULT 0,
  ledger_count INTEGER NOT NULL DEFAULT 0,
  problem_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE reconciliation_problems (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id BIGINT NOT NULL REFERENCES reconciliation_runs(id) ON DELETE CASCADE,
  check_name TEXT NOT NULL,
  entity_id TEXT,
  expected TEXT,
  actual TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE job_locks (
  name TEXT PRIMARY KEY,
  locked_at TIMESTAMPTZ
);
INSERT INTO job_locks(name) VALUES ('reconciliation');

CREATE TABLE risk_rules (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  threshold BIGINT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('hold','allow_flag')),
  enabled BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO risk_rules(code,name,threshold,action) VALUES
  ('large_transfer','Transfer above threshold',100000,'hold'),
  ('high_velocity','More than 10 transfers in 10 minutes',10,'allow_flag');

INSERT INTO accounts(kind,name,currency,balance) VALUES
  ('cash_in','Cash In','INR',0),
  ('cash_out','Cash Out','INR',0),
  ('fee_revenue','Fee Revenue','INR',0),
  ('suspense','Suspense','INR',0);

CREATE TABLE risk_flags (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transfer_id BIGINT NOT NULL REFERENCES transfers(id),
  rule_id BIGINT NOT NULL REFERENCES risk_rules(id),
  status TEXT NOT NULL DEFAULT 'held',
  llm_label TEXT,
  llm_explanation TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE transfer_status_audit (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transfer_id BIGINT NOT NULL REFERENCES transfers(id),
  old_status TEXT,
  new_status TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_wallets_user ON wallets(user_id);
CREATE INDEX idx_accounts_wallet ON accounts(wallet_id);
CREATE INDEX idx_ledger_transfer ON ledger_entries(transfer_id);
CREATE INDEX idx_ledger_account_created ON ledger_entries(account_id, created_at DESC, id DESC);
CREATE INDEX idx_transfers_created ON transfers(created_at DESC, id DESC);
CREATE INDEX idx_transfers_source_created ON transfers(source_wallet_id, created_at DESC);
CREATE INDEX idx_risk_flags_created ON risk_flags(created_at DESC);
CREATE UNIQUE INDEX idx_one_reversal_per_transfer
  ON transfers(reverses_transfer_id)
  WHERE type = 'reversal';

CREATE OR REPLACE FUNCTION forbid_ledger_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger entries are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entries_append_only_update
BEFORE UPDATE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

CREATE TRIGGER ledger_entries_append_only_delete
BEFORE DELETE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();
