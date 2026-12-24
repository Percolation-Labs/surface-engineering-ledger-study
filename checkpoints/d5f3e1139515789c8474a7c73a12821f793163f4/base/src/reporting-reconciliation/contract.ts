import type { CurrencyCode } from "../contracts/types.js";
import type { ReconciliationReport } from "../contracts/enterprise-types.js";

/**
 * Tier 5 Three-Way Reconciliation Surface (RECON-1).
 * Cross-checks Tier 2 LedgerStore, Tier 3 Settlement batches, and Tier 3 Payout Outbox.
 */
export interface ReconciliationService {
  reconcileCurrency(currency: CurrencyCode, expectedGrossTargetCents: number): Promise<ReconciliationReport>;
}
