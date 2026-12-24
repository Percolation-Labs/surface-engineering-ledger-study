-- Tier 2 compliance owned tables.
CREATE TABLE IF NOT EXISTS compliance_limits (
  account_id TEXT PRIMARY KEY,
  max_window_cents BIGINT NOT NULL CHECK (max_window_cents > 0),
  spent_cents BIGINT NOT NULL DEFAULT 0 CHECK (spent_cents >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_chain (
  seq BIGSERIAL PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
