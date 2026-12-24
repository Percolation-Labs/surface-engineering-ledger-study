import { randomUUID } from "node:crypto";
import type { CurrencyCode } from "../contracts/types.js";
import type { ReconciliationReport } from "../contracts/enterprise-types.js";
import type { SettlementService } from "../treasury-settlement/contract.js";
import type { PayoutRailService } from "../treasury-payout-rail/contract.js";
import type { ReconciliationService } from "./contract.js";

/**
 * RECON-1: Three-way zero-drift reconciliation proof.
 * Verifies that for every currency, sum(settlement.payout + settlement.fee) === expectedGrossTargetCents
 * AND sum(settlement.payout) === sum(payout_outbox.amount).
 */
export class ThreeWayReconciliationService implements ReconciliationService {
  constructor(
    private readonly settlements: SettlementService,
    private readonly rail: PayoutRailService,
  ) {}

  async reconcileCurrency(
    currency: CurrencyCode,
    expectedGrossTargetCents: number,
  ): Promise<ReconciliationReport> {
    const sets = (await this.settlements.listSettlements()).filter(
      (s) => s.targetCurrency === currency,
    );
    const orders = (await this.rail.listOrders()).filter((o) => o.currency === currency);

    const settlementTotalCents = sets.reduce((sum, s) => sum + s.payoutCents + s.feeCents, 0);
    const settlementPayoutOnly = sets.reduce((sum, s) => sum + s.payoutCents, 0);
    const payoutOutboxTotalCents = orders.reduce((sum, o) => sum + o.amountCents, 0);

    const grossDrift = settlementTotalCents - expectedGrossTargetCents;
    const outboxDrift = payoutOutboxTotalCents - settlementPayoutOnly;
    const driftCents = grossDrift + outboxDrift;

    return {
      runId: `rec_${randomUUID().slice(0, 8)}`,
      currency,
      ledgerNetCents: expectedGrossTargetCents,
      settlementTotalCents,
      payoutOutboxTotalCents,
      driftCents,
      balanced: grossDrift === 0 && outboxDrift === 0,
      checkedCount: sets.length,
    };
  }
}
