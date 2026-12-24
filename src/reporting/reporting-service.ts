import type { LedgerStore } from "../contracts/ledger-store.js";
import type { AccountStatement, ReportingService } from "../contracts/services.js";
import type { AccountId, Result } from "../contracts/types.js";

export class DefaultReportingService implements ReportingService {
  constructor(private readonly store: LedgerStore) {}

  async getStatement(accountId: AccountId): Promise<Result<AccountStatement>> {
    const bal = await this.store.getBalanceCents(accountId);
    if (!bal.ok) return bal;
    const entries = await this.store.listEntries(accountId);
    return {
      ok: true,
      value: {
        accountId,
        balanceCents: bal.value,
        entryCount: entries.length,
        entries,
      },
    };
  }
}
