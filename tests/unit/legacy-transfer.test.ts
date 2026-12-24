import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { legacySimpleTransfer } from "../../src/domain/legacy-transfer.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";

// Redundant white-box test over pass-through shim (scheduled for Cycle 4 apoptosis).
describe("legacySimpleTransfer", () => {
  it("forwards transfer to store", async () => {
    const store = new MemoryLedgerStore();
    const a = asAccountId("src_a");
    const b = asAccountId("dst_b");
    await store.createAccount({ id: a, name: "A", currency: "USD", allowNegative: true });
    await store.createAccount({ id: b, name: "B", currency: "USD", allowNegative: false });
    const r = await legacySimpleTransfer(store, {
      idempotencyKey: asIdempotencyKey("leg-1"),
      fromAccount: a, toAccount: b, amountCents: 100, currency: "USD", memo: "leg",
    });
    assert.equal(r.ok, true);
  });
});
