-- Tier 2 ledger-holds owned table (operational surface crossing).
CREATE TABLE IF NOT EXISTS hold_audit_events (
  seq BIGSERIAL PRIMARY KEY,
  hold_id TEXT NOT NULL,
  event_kind TEXT NOT NULL CHECK (event_kind IN ('authorized', 'captured', 'partial_captured', 'released', 'expired')),
  amount_cents BIGINT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
