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
    const mBal = await store.getBalanceCents(merch);
    const fBal = await store.getBalanceCents(fee);
    assert.equal(mBal.ok && mBal.value, 9750);
    assert.equal(fBal.ok && fBal.value, 250);
  });
});
