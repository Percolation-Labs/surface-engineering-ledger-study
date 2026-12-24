import type { LedgerStore } from "../contracts/ledger-store.js";
import type { AccountId, Result } from "../contracts/types.js";

export interface TrialBalanceRow {
  readonly accountId: AccountId;
  readonly balanceCents: number;
}

export interface TrialBalance {
  readonly rows: readonly TrialBalanceRow[];
  readonly netSumCents: number;
  readonly balanced: boolean;
}

// REPORT-4 (supersedes REPORT-3): fail closed on any missing account instead of silently omitting it.
export async function computeTrialBalance(
  store: LedgerStore,
  accountIds: readonly AccountId[],
): Promise<Result<TrialBalance>> {
  const rows: TrialBalanceRow[] = [];
  let netSumCents = 0;
  for (const accountId of accountIds) {
    const b = await store.getBalanceCents(accountId);
    if (!b.ok) return b;
    rows.push({ accountId, balanceCents: b.value });
    netSumCents += b.value;
  }
  return { ok: true, value: { rows, netSumCents, balanced: netSumCents === 0 } };
}
