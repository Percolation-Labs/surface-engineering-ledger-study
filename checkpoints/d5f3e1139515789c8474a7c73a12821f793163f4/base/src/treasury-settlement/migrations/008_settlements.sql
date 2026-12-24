-- Tier 3 treasury-settlement owned table.
CREATE TABLE IF NOT EXISTS settlement_batches (
  settlement_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  hold_id TEXT NOT NULL,
  source_currency TEXT NOT NULL,
  target_currency TEXT NOT NULL,
  captured_source_cents BIGINT NOT NULL,
  payout_cents BIGINT NOT NULL,
  fee_cents BIGINT NOT NULL,
  payout_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending_rail', 'settled', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
