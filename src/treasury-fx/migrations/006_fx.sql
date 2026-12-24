-- Tier 3 treasury-fx owned table.
CREATE TABLE IF NOT EXISTS fx_quotes (
  quote_id TEXT PRIMARY KEY,
  from_currency TEXT NOT NULL,
  to_currency TEXT NOT NULL,
  rate_micros BIGINT NOT NULL CHECK (rate_micros > 0),
  spread_bps INT NOT NULL CHECK (spread_bps >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
