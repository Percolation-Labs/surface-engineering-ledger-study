import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { DefaultReportingService } from "../../src/reporting/reporting-service.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";

describe("DefaultReportingService", () => {
  it("returns statement with balance and ordered entries", async () => {
    const store = new MemoryLedgerStore();
    const t = asAccountId("treasury");
    const c = asAccountId("cust_r");
    await store.createAccount({ id: t, name: "Treasury", currency: "USD", allowNegative: true });
    await store.createAccount({ id: c, name: "Customer", currency: "USD", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("rep-1"),
      fromAccount: t, toAccount: c, amountCents: 4200, currency: "USD", memo: "deposit",
    });
    const reporting = new DefaultReportingService(store);
    const stmt = await reporting.getStatement(c);
    assert.equal(stmt.ok, true);
    if (stmt.ok) {
      assert.equal(stmt.value.balanceCents, 4200);
      assert.equal(stmt.value.entryCount, 1);
    }
  });
});
