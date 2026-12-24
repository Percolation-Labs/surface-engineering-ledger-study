-- Tier 3 treasury-payout-rail owned table (transactional outbox).
CREATE TABLE IF NOT EXISTS payout_outbox (
  payout_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  settlement_id TEXT NOT NULL,
  beneficiary_iban TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'dispatched', 'confirmed', 'failed')),
  attempts INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
