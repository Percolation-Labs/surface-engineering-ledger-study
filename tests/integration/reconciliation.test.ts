import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { SystemClock } from "../../src/contracts/enterprise-types.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";
import { DefaultHoldAllocator } from "../../src/ledger-holds/allocator.js";
import { DefaultComplianceService } from "../../src/compliance/audit-chain.js";
import { DefaultFxService } from "../../src/treasury-fx/pricer.js";
import { DefaultPayoutRailService } from "../../src/treasury-payout-rail/dispatcher.js";
import { DefaultSettlementCoordinator } from "../../src/treasury-settlement/coordinator.js";
import { ThreeWayReconciliationService } from "../../src/reporting-reconciliation/three-way.js";

describe("reporting-reconciliation three-way proof (RECON-1)", () => {
  it("verifies zero drift across ledger holds, settlement facade, and payout outbox", async () => {
    const store = new MemoryLedgerStore();
    const bank = asAccountId("bank_rec");
    const cust = asAccountId("cust_rec");
    const merch = asAccountId("merch_rec");
    await store.createAccount({ id: bank, name: "Bank", currency: "EUR", allowNegative: true });
    await store.createAccount({ id: cust, name: "Cust", currency: "EUR", allowNegative: false });
    await store.createAccount({ id: merch, name: "Merch", currency: "EUR", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("seed-rec-1"),
      fromAccount: bank,
      toAccount: cust,
      amountCents: 50_000,
      currency: "EUR",
      memo: "seed",
    });

    const holds = new DefaultHoldAllocator(store, SystemClock);
    const comp = new DefaultComplianceService();
    const fx = new DefaultFxService(SystemClock);
    const rail = new DefaultPayoutRailService();
    const settle = new DefaultSettlementCoordinator(holds, comp, fx, rail);
    const recon = new ThreeWayReconciliationService(settle, rail);

    const q = await fx.createQuote({
      fromCurrency: "EUR",
      toCurrency: "USD",
      rateMicros: 1_100_000,
      spreadBps: 0,
      ttlSeconds: 300,
    });
    const h = await holds.authorize({
      idempotencyKey: asIdempotencyKey("auth-rec-1"),
      accountId: cust,
      destinationAccount: merch,
      amountCents: 10_000,
      currency: "EUR",
      memo: "rec-1",
      ttlSeconds: 300,
    });
    assert.equal(h.ok, true);
    const s = await settle.settleHoldToRail({
      idempotencyKey: asIdempotencyKey("set-rec-1"),
      holdId: h.ok ? h.value.holdId : "",
      customerAccount: cust,
      counterpartyName: "Verified Partner AG",
      beneficiaryIban: "DE89370400440532013000",
      quoteId: q.quoteId,
      feeBps: 250,
      sourceCurrency: "EUR",
    });
    assert.equal(s.ok, true);

    const report = await recon.reconcileCurrency("USD", 11_000);
    assert.equal(report.balanced, true);
    assert.equal(report.driftCents, 0);
  });
});
