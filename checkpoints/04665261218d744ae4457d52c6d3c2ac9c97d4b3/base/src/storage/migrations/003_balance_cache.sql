CREATE TABLE IF NOT EXISTS account_balances (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  balance_cents BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO account_balances (account_id, balance_cents)
SELECT a.id, COALESCE(SUM(e.delta_cents), 0)
FROM accounts a
LEFT JOIN ledger_entries e ON e.account_id = a.id
GROUP BY a.id
ON CONFLICT (account_id) DO NOTHING;
