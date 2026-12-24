import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { DefaultReportingService } from "../../src/reporting/reporting-service.js";
import { computeTrialBalance } from "../../src/reporting/trial-balance.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";

describe("DefaultReportingService", () => {
  it("REPORT-1/REPORT-2: returns statement with available balance and windowed entries", async () => {
    const store = new MemoryLedgerStore();
    const t = asAccountId("treasury");
    const c = asAccountId("cust_r");
    const m = asAccountId("merch_r");
    await store.createAccount({ id: t, name: "Treasury", currency: "USD", allowNegative: true });
    await store.createAccount({ id: c, name: "Customer", currency: "USD", allowNegative: false });
    await store.createAccount({ id: m, name: "Merchant", currency: "USD", allowNegative: false });
    const start = new Date(Date.now() - 5_000).toISOString();
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("rep-1"),
      fromAccount: t, toAccount: c, amountCents: 4200, currency: "USD", memo: "deposit",
    });
    await store.placeHold({
      idempotencyKey: asIdempotencyKey("rep-hold-1"),
      accountId: c, destinationAccount: m, amountCents: 1200, currency: "USD", memo: "hold",
    });
    const end = new Date(Date.now() + 5_000).toISOString();

    const reporting = new DefaultReportingService(store);
    const stmt = await reporting.getWindowedStatement(c, start, end);
    assert.equal(stmt.ok, true);
    if (stmt.ok) {
      assert.equal(stmt.value.balanceCents, 4200);
      assert.equal(stmt.value.availableBalanceCents, 3000);
      assert.equal(stmt.value.entryCount, 1);
    }
  });

  it("REPORT-3: trial balance sums to zero across funded accounts", async () => {
    const store = new MemoryLedgerStore();
    const t = asAccountId("treasury");
    const c = asAccountId("cust_tb");
    await store.createAccount({ id: t, name: "Treasury", currency: "USD", allowNegative: true });
    await store.createAccount({ id: c, name: "Customer", currency: "USD", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("tb-seed-1"),
      fromAccount: t, toAccount: c, amountCents: 7500, currency: "USD", memo: "seed",
    });
    const tb = await computeTrialBalance(store, [t, c]);
    assert.equal(tb.balanced, true);
    assert.equal(tb.netSumCents, 0);
  });
});
