import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { DefaultBillingService } from "../../src/domain/billing-service.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";

describe("DefaultBillingService", () => {
  it("splits invoice gross into merchant net and platform fee bps", async () => {
    const store = new MemoryLedgerStore();
    const treasury = asAccountId("treasury");
    const cust = asAccountId("cust_a");
    const merch = asAccountId("merch_a");
    const fee = asAccountId("platform_fee");
    await store.createAccount({ id: treasury, name: "Treasury", currency: "USD", allowNegative: true });
    await store.createAccount({ id: cust, name: "Customer", currency: "USD", allowNegative: false });
    await store.createAccount({ id: merch, name: "Merchant", currency: "USD", allowNegative: false });
    await store.createAccount({ id: fee, name: "Fees", currency: "USD", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("seed-cust-a"),
      fromAccount: treasury, toAccount: cust, amountCents: 10_000, currency: "USD", memo: "seed",
    });

    const billing = new DefaultBillingService(store);
    const res = await billing.settleInvoice({
      idempotencyKey: asIdempotencyKey("inv-100"),
      customerAccount: cust, merchantAccount: merch, feeAccount: fee,
      grossCents: 10_000, feeBps: 250, currency: "USD", invoiceId: "INV-100",
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.value.feeCents, 250);
      assert.equal(res.value.netMerchantCents, 9750);
    }
  });

  it("HOLD-1/HOLD-2: authorizes a hold reducing available funds and captures cleanly", async () => {
    const store = new MemoryLedgerStore();
    const treasury = asAccountId("treasury");
    const cust = asAccountId("cust_h");
    const merch = asAccountId("merch_h");
    await store.createAccount({ id: treasury, name: "Treasury", currency: "USD", allowNegative: true });
    await store.createAccount({ id: cust, name: "Customer", currency: "USD", allowNegative: false });
    await store.createAccount({ id: merch, name: "Merchant", currency: "USD", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("seed-h"),
      fromAccount: treasury, toAccount: cust, amountCents: 10_000, currency: "USD", memo: "seed",
    });
    const billing = new DefaultBillingService(store);
    const hold = await billing.authorizeInvoice({
      idempotencyKey: asIdempotencyKey("auth-inv-1"),
      customerAccount: cust, merchantAccount: merch, amountCents: 7000, currency: "USD", invoiceId: "INV-AUTH-1",
    });
    assert.equal(hold.ok, true);
    if (!hold.ok) return;

    // Attempting to spend 4000 while 7000 is held must fail with insufficient_funds
    const extra = await store.postTransfer({
      idempotencyKey: asIdempotencyKey("extra-spend"),
      fromAccount: cust, toAccount: merch, amountCents: 4000, currency: "USD", memo: "extra",
    });
    assert.equal(extra.ok, false);
    if (!extra.ok) assert.equal(extra.error.kind, "insufficient_funds");

    const cap = await billing.captureAuthorization(hold.value.holdId);
    assert.equal(cap.ok, true);
    const doubleCap = await billing.captureAuthorization(hold.value.holdId);
    assert.equal(doubleCap.ok, false);
    if (!doubleCap.ok) assert.equal(doubleCap.error.kind, "hold_already_settled");
  });
});
