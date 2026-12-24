CREATE TABLE IF NOT EXISTS holds (
  hold_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  destination_account TEXT NOT NULL REFERENCES accounts(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP')),
  status TEXT NOT NULL CHECK (status IN ('open', 'captured', 'released')) DEFAULT 'open',
  memo TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_holds_account_open
  ON holds(account_id) WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_ledger_entries_account_posted
  ON ledger_entries(account_id, posted_at, seq);
