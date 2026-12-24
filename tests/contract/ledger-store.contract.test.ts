import assert from "node:assert/strict";
import { describe, it, after } from "node:test";
import { Pool } from "pg";
import type { LedgerStore } from "../../src/contracts/ledger-store.js";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";
import { PgLedgerStore } from "../../src/storage/pg-ledger-store.js";

// SE-9: Both the in-memory projection and real Postgres pass the exact same contract suite.
function runLedgerContractSuite(label: string, makeStore: () => Promise<LedgerStore>) {
  describe(`LedgerStore v2 contract (${label})`, () => {
    it("STORE-1: posts balanced double-entry transfers and preserves balances", async () => {
      const store = await makeStore();
      const treasury = asAccountId("treasury");
      const customer = asAccountId("cust_1");
      await store.createAccount({ id: treasury, name: "Treasury", currency: "USD", allowNegative: true });
      await store.createAccount({ id: customer, name: "Customer 1", currency: "USD", allowNegative: false });

      const r = await store.postTransfer({
        idempotencyKey: asIdempotencyKey("fund-001"),
        fromAccount: treasury, toAccount: customer, amountCents: 10_000, currency: "USD", memo: "Initial funding",
      });
      assert.equal(r.ok, true);
      if (r.ok) assert.equal(r.value.replayed, false);
      const tBal = await store.getBalanceCents(treasury);
      const cBal = await store.getBalanceCents(customer);
      assert.equal(tBal.ok && tBal.value, -10_000);
      assert.equal(cBal.ok && cBal.value, 10_000);
    });

    it("STORE-2: replays identical idempotency keys and rejects conflicting parameters", async () => {
      const store = await makeStore();
      const a = asAccountId("treasury");
      const b = asAccountId("merchant_1");
      await store.createAccount({ id: a, name: "Treasury", currency: "USD", allowNegative: true });
      await store.createAccount({ id: b, name: "Merchant", currency: "USD", allowNegative: false });
      const key = asIdempotencyKey("idem-001");
      const first = await store.postTransfer({ idempotencyKey: key, fromAccount: a, toAccount: b, amountCents: 2500, currency: "USD", memo: "pay" });
      const second = await store.postTransfer({ idempotencyKey: key, fromAccount: a, toAccount: b, amountCents: 2500, currency: "USD", memo: "pay" });
      assert.equal(first.ok && second.ok, true);
      if (first.ok && second.ok) {
        assert.equal(second.value.transferId, first.value.transferId);
        assert.equal(second.value.replayed, true);
      }
      const conflict = await store.postTransfer({ idempotencyKey: key, fromAccount: a, toAccount: b, amountCents: 9999, currency: "USD", memo: "tamper" });
      assert.equal(conflict.ok, false);
      if (!conflict.ok) assert.equal(conflict.error.kind, "idempotency_conflict");
    });

    it("LEDGER-1 + HOLD-1/HOLD-2: holds reduce available funds, capture settles, double-capture fails", async () => {
      const store = await makeStore();
      const t = asAccountId("treasury");
      const c = asAccountId("cust_hold");
      const m = asAccountId("merch_hold");
      await store.createAccount({ id: t, name: "Treasury", currency: "USD", allowNegative: true });
      await store.createAccount({ id: c, name: "Customer", currency: "USD", allowNegative: false });
      await store.createAccount({ id: m, name: "Merchant", currency: "USD", allowNegative: false });
      await store.postTransfer({ idempotencyKey: asIdempotencyKey("seed-h"), fromAccount: t, toAccount: c, amountCents: 10_000, currency: "USD", memo: "seed" });

      const hold = await store.placeHold({ idempotencyKey: asIdempotencyKey("hold-001"), accountId: c, destinationAccount: m, amountCents: 6000, currency: "USD", memo: "auth" });
      assert.equal(hold.ok, true);
      if (!hold.ok) return;

      const avail = await store.getAvailableBalanceCents(c);
      assert.equal(avail.ok && avail.value, 4000);
      const over = await store.postTransfer({ idempotencyKey: asIdempotencyKey("over-h"), fromAccount: c, toAccount: m, amountCents: 5000, currency: "USD", memo: "too much" });
      assert.equal(over.ok, false);
      if (!over.ok) assert.equal(over.error.kind, "insufficient_funds");

      const cap = await store.captureHold(hold.value.holdId);
      assert.equal(cap.ok, true);
      const balAfter = await store.getBalanceCents(c);
      assert.equal(balAfter.ok && balAfter.value, 4000);
      const capAgain = await store.captureHold(hold.value.holdId);
      assert.equal(capAgain.ok, false);
      if (!capAgain.ok) assert.equal(capAgain.error.kind, "hold_already_settled");
    });

    it("REPORT-2: listEntriesByWindow returns inclusive entries ordered by seq ASC", async () => {
      const store = await makeStore();
      const t = asAccountId("treasury");
      const c = asAccountId("cust_win");
      await store.createAccount({ id: t, name: "Treasury", currency: "USD", allowNegative: true });
      await store.createAccount({ id: c, name: "Customer", currency: "USD", allowNegative: false });
      const lo = new Date(Date.now() - 5_000).toISOString();
      await store.postTransfer({ idempotencyKey: asIdempotencyKey("win-001"), fromAccount: t, toAccount: c, amountCents: 100, currency: "USD", memo: "m1" });
      await store.postTransfer({ idempotencyKey: asIdempotencyKey("win-002"), fromAccount: t, toAccount: c, amountCents: 200, currency: "USD", memo: "m2" });
      const hi = new Date(Date.now() + 5_000).toISOString();
      const rows = await store.listEntriesByWindow(c, lo, hi);
      assert.equal(rows.length, 2);
      assert.ok((rows[0]?.seq ?? 0) < (rows[1]?.seq ?? 0));
    });

    it("STORE-4 (logical promise): 5 concurrent $80 debits against $100 allow at most 1 success and never go negative", async () => {
      const store = await makeStore();
      const t = asAccountId("treasury");
      const c = asAccountId("cust_race");
      const m = asAccountId("merch_race");
      await store.createAccount({ id: t, name: "Treasury", currency: "USD", allowNegative: true });
      await store.createAccount({ id: c, name: "Customer Race", currency: "USD", allowNegative: false });
      await store.createAccount({ id: m, name: "Merchant Race", currency: "USD", allowNegative: false });
      await store.postTransfer({
        idempotencyKey: asIdempotencyKey("race-seed-1"),
        fromAccount: t, toAccount: c, amountCents: 10_000, currency: "USD", memo: "seed $100",
      });

      const results = await Promise.all(
        [1, 2, 3, 4, 5].map((i) =>
          store.postTransfer({
            idempotencyKey: asIdempotencyKey(`race-debit-${i}`),
            fromAccount: c, toAccount: m, amountCents: 8000, currency: "USD", memo: `concurrent ${i}`,
          }),
        ),
      );
      const successes = results.filter((r) => r.ok).length;
      const bal = await store.getBalanceCents(c);
      assert.equal(successes, 1, `expected exactly 1 debit to succeed, got ${successes} (final balance=${bal.ok ? bal.value : "err"})`);
      assert.equal(bal.ok && bal.value, 2000);
    });
  });
}

runLedgerContractSuite("MemoryLedgerStore", async () => new MemoryLedgerStore());

const dbUrl = process.env.DATABASE_URL ?? "postgres://ledger:ledger@127.0.0.1:5439/meridian";
const pool = new Pool({ connectionString: dbUrl });

runLedgerContractSuite("PgLedgerStore (Postgres 17)", async () => {
  const store = new PgLedgerStore(pool);
  await store.migrate();
  await store.reset();
  return store;
});

after(async () => {
  await pool.end();
});
