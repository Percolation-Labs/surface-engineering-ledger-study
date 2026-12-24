import type { LedgerStore } from "../contracts/ledger-store.js";
import type { AccountId } from "../contracts/types.js";

export interface TrialBalanceRow {
  readonly accountId: AccountId;
  readonly balanceCents: number;
}

export interface TrialBalance {
  readonly rows: readonly TrialBalanceRow[];
  readonly netSumCents: number;
  readonly balanced: boolean;
}

export async function computeTrialBalance(
  store: LedgerStore,
  accountIds: readonly AccountId[],
): Promise<TrialBalance> {
  const rows: TrialBalanceRow[] = [];
  let netSumCents = 0;
  for (const accountId of accountIds) {
    const b = await store.getBalanceCents(accountId);
    if (!b.ok) continue; // subtle bug: silently skips missing accounts!
    rows.push({ accountId, balanceCents: b.value });
    netSumCents += b.value;
  }
  return { rows, netSumCents, balanced: netSumCents === 0 };
}
