import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";
import { DefaultHoldAllocator } from "../../src/ledger-holds/allocator.js";
import { HoldExpirySweeper } from "../../src/ledger-holds/sweeper.js";

describe("ledger-holds contract (HOLD-1, HOLD-2, TTL sweeper)", () => {
  it("authorizes, reduces available balance, and sweeps expired holds", async () => {
    const store = new MemoryLedgerStore();
    const bank = asAccountId("bank_usd");
    const cust = asAccountId("cust_hold");
    const merch = asAccountId("merch_hold");
    await store.createAccount({ id: bank, name: "Bank", currency: "USD", allowNegative: true });
    await store.createAccount({ id: cust, name: "Cust", currency: "USD", allowNegative: false });
    await store.createAccount({ id: merch, name: "Merch", currency: "USD", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("fund-hold-1"),
      fromAccount: bank,
      toAccount: cust,
      amountCents: 10_000,
      currency: "USD",
      memo: "seed",
    });

    let nowMs = Date.parse("2026-12-24T12:00:00Z");
    const clock = { now: () => new Date(nowMs) };
    const allocator = new DefaultHoldAllocator(store, clock);
    const sweeper = new HoldExpirySweeper(allocator, clock);

    const auth = await allocator.authorize({
      idempotencyKey: asIdempotencyKey("auth-hold-1"),
      accountId: cust,
      destinationAccount: merch,
      amountCents: 6_000,
      currency: "USD",
      memo: "order-1",
      ttlSeconds: 300,
    });
    assert.equal(auth.ok, true);
    const availBefore = await store.getAvailableBalanceCents(cust);
    assert.equal(availBefore.ok && availBefore.value, 4_000);

    // Before TTL: nothing swept.
    nowMs += 100_000;
    assert.deepEqual(await sweeper.sweepExpired(), []);

    // Past TTL: hold is released and funds restored.
    nowMs += 250_000;
    const swept = await sweeper.sweepExpired();
    assert.equal(swept.length, 1);
    const availAfter = await store.getAvailableBalanceCents(cust);
    assert.equal(availAfter.ok && availAfter.value, 10_000);
  });
});
