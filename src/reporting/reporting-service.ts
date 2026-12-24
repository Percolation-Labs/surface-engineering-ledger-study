import type { LedgerStore } from "../contracts/ledger-store.js";
import type { AccountStatement, ReportingService } from "../contracts/services.js";
import type { AccountId, Result } from "../contracts/types.js";

export class DefaultReportingService implements ReportingService {
  constructor(private readonly store: LedgerStore) {}

  async getStatement(accountId: AccountId): Promise<Result<AccountStatement>> {
    const bal = await this.store.getBalanceCents(accountId);
    if (!bal.ok) return bal;
    const avail = await this.store.getAvailableBalanceCents(accountId);
    if (!avail.ok) return avail;
    const entries = await this.store.listEntries(accountId);
    return {
      ok: true,
      value: { accountId, balanceCents: bal.value, availableBalanceCents: avail.value, entryCount: entries.length, entries },
    };
  }

  async getWindowedStatement(accountId: AccountId, fromIso: string, toIso: string): Promise<Result<AccountStatement>> {
    const bal = await this.store.getBalanceCents(accountId);
    if (!bal.ok) return bal;
    const avail = await this.store.getAvailableBalanceCents(accountId);
    if (!avail.ok) return avail;
    const entries = await this.store.listEntriesByWindow(accountId, fromIso, toIso);
    return {
      ok: true,
      value: { accountId, balanceCents: bal.value, availableBalanceCents: avail.value, entryCount: entries.length, entries },
    };
  }
}
