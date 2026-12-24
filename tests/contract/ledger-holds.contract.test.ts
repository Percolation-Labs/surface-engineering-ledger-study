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

  it("HOLD-3: captures partial amount and returns remainder to available balance", async () => {
    const store = new MemoryLedgerStore();
    const bank = asAccountId("bank_p");
    const cust = asAccountId("cust_p");
    const merch = asAccountId("merch_p");
    await store.createAccount({ id: bank, name: "Bank", currency: "USD", allowNegative: true });
    await store.createAccount({ id: cust, name: "Cust", currency: "USD", allowNegative: false });
    await store.createAccount({ id: merch, name: "Merch", currency: "USD", allowNegative: false });
    await store.postTransfer({
      idempotencyKey: asIdempotencyKey("fund-partial-1"),
      fromAccount: bank,
      toAccount: cust,
      amountCents: 10_000,
      currency: "USD",
      memo: "seed",
    });

    const allocator = new DefaultHoldAllocator(store, { now: () => new Date() });
    const h = await allocator.authorize({
      idempotencyKey: asIdempotencyKey("auth-partial-1"),
      accountId: cust,
      destinationAccount: merch,
      amountCents: 8_000,
      currency: "USD",
      memo: "hotel",
      ttlSeconds: 300,
    });
    assert.equal(h.ok, true);

    const over = await allocator.capturePartial(h.ok ? h.value.holdId : "", 9_000);
    assert.equal(over.ok, false);
    assert.equal(!over.ok && over.error.kind, "invalid_capture_amount");

    const cap = await allocator.capturePartial(h.ok ? h.value.holdId : "", 5_500);
    assert.equal(cap.ok, true);
    const avail = await store.getAvailableBalanceCents(cust);
    assert.equal(avail.ok && avail.value, 4_500);
  });
});
