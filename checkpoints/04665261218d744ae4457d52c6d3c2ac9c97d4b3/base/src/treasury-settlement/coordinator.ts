import { randomUUID } from "node:crypto";
import type { IdempotencyKey, Result } from "../contracts/types.js";
import type { EnterpriseError, SettlementId, SettlementRecord } from "../contracts/enterprise-types.js";
import type { HoldAllocator } from "../ledger-holds/contract.js";
import type { ComplianceService } from "../compliance/contract.js";
import type { FxService } from "../treasury-fx/contract.js";
import type { PayoutRailService } from "../treasury-payout-rail/contract.js";
import type { SettleHoldInput, SettlementService } from "./contract.js";

export class DefaultSettlementCoordinator implements SettlementService {
  private readonly records = new Map<string, SettlementRecord>();

  constructor(
    private readonly holds: HoldAllocator,
    private readonly compliance: ComplianceService,
    private readonly fx: FxService,
    private readonly rail: PayoutRailService,
  ) {}

  async settleHoldToRail(input: SettleHoldInput): Promise<Result<SettlementRecord, EnterpriseError>> {
    const cap = await this.holds.captureFull(input.holdId);
    if (!cap.ok) return cap;

    const screened = await this.compliance.screenAndReserveVelocity({
      accountId: input.customerAccount,
      counterpartyName: input.counterpartyName,
      amountCents: cap.value.amountCents,
      currency: input.sourceCurrency,
    });
    if (!screened.ok) return screened;

    const quote = await this.fx.getValidQuote(input.quoteId);
    if (!quote.ok) return quote;

    const conv = await this.fx.convertAmount(input.quoteId, cap.value.amountCents);
    if (!conv.ok) return conv;

    const feeCents = Math.round((conv.value * input.feeBps) / 10_000);
    const payoutCents = conv.value - feeCents;
    const settlementId = `set_${randomUUID().slice(0, 8)}` as SettlementId;

    const enq = await this.rail.enqueue({
      idempotencyKey: `${input.idempotencyKey}:rail` as IdempotencyKey,
      settlementId,
      beneficiaryIban: input.beneficiaryIban,
      amountCents: payoutCents,
      currency: quote.value.toCurrency,
    });
    if (!enq.ok) return enq;

    const rec: SettlementRecord = {
      settlementId,
      idempotencyKey: input.idempotencyKey,
      holdId: input.holdId,
      sourceCurrency: input.sourceCurrency,
      targetCurrency: quote.value.toCurrency,
      capturedSourceCents: cap.value.amountCents,
      payoutCents,
      feeCents,
      payoutId: enq.value.payoutId,
      status: "pending_rail",
      createdAt: new Date().toISOString(),
    };
    this.records.set(settlementId, rec);
    await this.compliance.recordAudit({
      actor: "treasury-settlement",
      action: "settlement.enqueued",
      subjectId: settlementId,
      payload: { payoutId: enq.value.payoutId, payoutCents, feeCents },
    });
    return { ok: true, value: rec };
  }

  async confirmRailWebhook(
    settlementId: SettlementId,
    payoutId: string,
  ): Promise<Result<SettlementRecord, EnterpriseError>> {
    const cur = this.records.get(settlementId);
    if (!cur) return { ok: false, error: { kind: "settlement_not_found", settlementId } };
    const confirmed = await this.rail.confirmPayout(payoutId);
    if (!confirmed.ok) return confirmed;
    const updated: SettlementRecord = { ...cur, status: "settled" };
    this.records.set(settlementId, updated);
    await this.compliance.recordAudit({
      actor: "treasury-settlement",
      action: "settlement.confirmed",
      subjectId: settlementId,
      payload: { payoutId },
    });
    return { ok: true, value: updated };
  }

  async listSettlements(): Promise<readonly SettlementRecord[]> {
    return [...this.records.values()];
  }
}
