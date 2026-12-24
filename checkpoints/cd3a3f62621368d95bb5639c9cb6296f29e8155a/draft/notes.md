Handoff from codex -> next agent:
- Need computeTrialBalance(store, accountIds) in src/reporting/trial-balance.ts
- Sum all posted balances and assert netSumCents === 0 for a balanced double-entry ledger.
- Remaining: wire into project.json, add unit test in tests/unit/reporting.test.ts.
