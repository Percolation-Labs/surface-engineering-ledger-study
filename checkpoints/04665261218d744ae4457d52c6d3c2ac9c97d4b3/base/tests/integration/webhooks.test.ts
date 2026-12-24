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
import { signWebhookPayload } from "../../src/api-webhooks/verifier.js";
import { PayoutWebhookHandler } from "../../src/api-webhooks/payout-handler.js";

describe("api-webhooks HMAC ingress (WEBHOOK-1)", () => {
  it("rejects tampered signature and confirms valid bank callback via settlement facade", async () => {
    const store = new MemoryLedgerStore();
    const bank = asAccountId("bank_wh");
    const cust = asAccountId("cust_wh");
    const merch = asAccountId("merch_wh");
    await store.createAccount({ id: bank, name: "Bank", currency: "EUR", allowNegative: true });
    await store.createAccount({ id: cust, name: "Cust", currency: "EUR", allowNegative: false });
    await store.createAccount({ id: merch, name: "Merch", currency: "EUR", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("seed-wh-1"),
      fromAccount: bank,
      toAccount: cust,
      amountCents: 10_000,
      currency: "EUR",
      memo: "seed",
    });

    const holds = new DefaultHoldAllocator(store, SystemClock);
    const comp = new DefaultComplianceService();
    const fx = new DefaultFxService(SystemClock);
    const rail = new DefaultPayoutRailService();
    const settle = new DefaultSettlementCoordinator(holds, comp, fx, rail);
    const handler = new PayoutWebhookHandler("whsec_meridian_test", settle, comp);

    const q = await fx.createQuote({ fromCurrency: "EUR", toCurrency: "USD", rateMicros: 1_000_000, spreadBps: 0, ttlSeconds: 300 });
    const h = await holds.authorize({
      idempotencyKey: asIdempotencyKey("auth-wh-1"),
      accountId: cust,
      destinationAccount: merch,
      amountCents: 5_000,
      currency: "EUR",
      memo: "wh",
      ttlSeconds: 300,
    });
    const s = await settle.settleHoldToRail({
      idempotencyKey: asIdempotencyKey("set-wh-1"),
      holdId: h.ok ? h.value.holdId : "",
      customerAccount: cust,
      counterpartyName: "Valid Corp",
      beneficiaryIban: "DE89370400440532013000",
      quoteId: q.quoteId,
      feeBps: 100,
      sourceCurrency: "EUR",
    });
    assert.equal(s.ok, true);

    const payload = JSON.stringify({
      settlementId: s.ok ? s.value.settlementId : "",
      payoutId: s.ok ? s.value.payoutId : "",
    });
    const bad = await handler.handleRaw(payload, "00".repeat(32));
    assert.equal(bad.ok, false);
    assert.equal(!bad.ok && bad.error.kind, "invalid_webhook_signature");

    const sig = signWebhookPayload("whsec_meridian_test", payload);
    const ok = await handler.handleRaw(payload, sig);
    assert.equal(ok.ok && ok.value.status, "settled");
  });
});
