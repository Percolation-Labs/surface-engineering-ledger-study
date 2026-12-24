import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";
import { DefaultBillingService } from "../../src/domain/billing-service.js";
import { DefaultSubscriptionService } from "../../src/billing-subscriptions/service.js";

describe("billing-subscriptions (SUB-1 proration, SUB-2 dunning)", () => {
  it("prorates mid-cycle invoice with EU VAT and escalates to past_due after 2 failed cycles", async () => {
    const store = new MemoryLedgerStore();
    const bank = asAccountId("bank_sub");
    const cust = asAccountId("cust_sub");
    const merch = asAccountId("merch_sub");
    const fee = asAccountId("fee_sub");
    await store.createAccount({ id: bank, name: "Bank", currency: "EUR", allowNegative: true });
    await store.createAccount({ id: cust, name: "Cust", currency: "EUR", allowNegative: false });
    await store.createAccount({ id: merch, name: "Merch", currency: "EUR", allowNegative: false });
    await store.createAccount({ id: fee, name: "Fee", currency: "EUR", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("seed-sub-1"),
      fromAccount: bank,
      toAccount: cust,
      amountCents: 2_000,
      currency: "EUR",
      memo: "seed",
    });

    const subs = new DefaultSubscriptionService(new DefaultBillingService(store));
    const plan = await subs.create({
      customerAccount: cust,
      merchantAccount: merch,
      feeAccount: fee,
      monthlyPriceCents: 3_000,
      currency: "EUR",
      feeBps: 500,
      jurisdiction: "EU",
    });

    // 15/30 days = 1500 + 20% VAT (300) = 1800 -> paid!
    const c1 = await subs.billCycle(plan.subscriptionId, asIdempotencyKey("sub-cyc-1"), 15, 30);
    assert.equal(c1.ok && c1.value.paid, true);
    assert.equal(c1.ok && c1.value.billedCents, 1_800);

    // Next two full cycles exceed remaining 200 cents -> past_due!
    const c2 = await subs.billCycle(plan.subscriptionId, asIdempotencyKey("sub-cyc-2"), 30, 30);
    assert.equal(c2.ok && c2.value.paid, false);
    assert.equal(c2.ok && c2.value.subscription.status, "active");

    const c3 = await subs.billCycle(plan.subscriptionId, asIdempotencyKey("sub-cyc-3"), 30, 30);
    assert.equal(c3.ok && c3.value.paid, false);
    assert.equal(c3.ok && c3.value.subscription.status, "past_due");
  });
});
