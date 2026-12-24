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

describe("treasury-settlement facade (SETTLE-1)", () => {
  it("captures hold, screens compliance, converts FX, enqueues payout, and confirms webhook", async () => {
    const store = new MemoryLedgerStore();
    const bank = asAccountId("bank_eur");
    const cust = asAccountId("cust_eur");
    const merch = asAccountId("merch_eur");
    await store.createAccount({ id: bank, name: "Bank EUR", currency: "EUR", allowNegative: true });
    await store.createAccount({ id: cust, name: "Cust EUR", currency: "EUR", allowNegative: false });
    await store.createAccount({ id: merch, name: "Merch EUR", currency: "EUR", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("fund-eur-1"),
      fromAccount: bank,
      toAccount: cust,
      amountCents: 20_000,
      currency: "EUR",
      memo: "seed",
    });

    const holds = new DefaultHoldAllocator(store, SystemClock);
    const compliance = new DefaultComplianceService();
    const fx = new DefaultFxService(SystemClock);
    const rail = new DefaultPayoutRailService();
    const coord = new DefaultSettlementCoordinator(holds, compliance, fx, rail);

    const hold = await holds.authorize({
      idempotencyKey: asIdempotencyKey("auth-eur-1"),
      accountId: cust,
      destinationAccount: merch,
      amountCents: 10_000,
      currency: "EUR",
      memo: "inv-fx",
      ttlSeconds: 600,
    });
    assert.equal(hold.ok, true);

    const quote = await fx.createQuote({
      fromCurrency: "EUR",
      toCurrency: "USD",
      rateMicros: 1_080_000,
      spreadBps: 0,
      ttlSeconds: 300,
    });

    const res = await coord.settleHoldToRail({
      idempotencyKey: asIdempotencyKey("settle-eur-1"),
      holdId: hold.ok ? hold.value.holdId : "",
      customerAccount: cust,
      counterpartyName: "Nordic SaaS GmbH",
      beneficiaryIban: "DE89370400440532013000",
      quoteId: quote.quoteId,
      feeBps: 200,
      sourceCurrency: "EUR",
    });
    assert.equal(res.ok, true);
    assert.equal(res.ok && res.value.payoutCents, 10_584);
    assert.equal(res.ok && res.value.feeCents, 216);

    const conf = await coord.confirmRailWebhook(res.ok ? res.value.settlementId : ("" as never), res.ok ? res.value.payoutId : "");
    assert.equal(conf.ok && conf.value.status, "settled");
    assert.equal((await compliance.verifyAuditChain()).valid, true);

    // Partial-capture multi-currency settlement (HOLD-3 + FX-2)
    const hold2 = await holds.authorize({
      idempotencyKey: asIdempotencyKey("auth-eur-2"),
      accountId: cust,
      destinationAccount: merch,
      amountCents: 10_000,
      currency: "EUR",
      memo: "inv-partial",
      ttlSeconds: 600,
    });
    assert.equal(hold2.ok, true);
    const res2 = await coord.settleHoldToRail({
      idempotencyKey: asIdempotencyKey("settle-eur-2"),
      holdId: hold2.ok ? hold2.value.holdId : "",
      captureCents: 6_000,
      customerAccount: cust,
      counterpartyName: "Nordic SaaS GmbH",
      beneficiaryIban: "DE89370400440532013000",
      quoteId: quote.quoteId,
      feeBps: 200,
      sourceCurrency: "EUR",
    });
    assert.equal(res2.ok, true);
    assert.equal(res2.ok && res2.value.capturedSourceCents, 6_000);
    const remainingAvail = await store.getAvailableBalanceCents(cust);
    assert.equal(remainingAvail.ok && remainingAvail.value, 4_000);
  });
});
