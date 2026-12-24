import assert from "node:assert/strict";
import { describe, it, after } from "node:test";
import { Pool } from "pg";
import type { LedgerStore } from "../../src/contracts/ledger-store.js";
import { asAccountId, asIdempotencyKey } from "../../src/contracts/types.js";
import { MemoryLedgerStore } from "../../src/storage/memory-ledger-store.js";
import { PgLedgerStore } from "../../src/storage/pg-ledger-store.js";

// SE-9: Both the in-memory projection and real Postgres pass the exact same contract suite.
function runLedgerContractSuite(label: string, makeStore: () => Promise<LedgerStore>) {
  describe(`LedgerStore contract (${label})`, () => {
    it("STORE-1: posts balanced double-entry transfers and preserves balances", async () => {
      const store = await makeStore();
      const treasury = asAccountId("treasury");
      const customer = asAccountId("cust_1");
      await store.createAccount({ id: treasury, name: "Treasury", currency: "USD", allowNegative: true });
      await store.createAccount({ id: customer, name: "Customer 1", currency: "USD", allowNegative: false });

      const r = await store.postTransfer({
        idempotencyKey: asIdempotencyKey("fund-001"),
        fromAccount: treasury,
        toAccount: customer,
        amountCents: 10_000,
        currency: "USD",
        memo: "Initial funding",
      });
      assert.equal(r.ok, true);
      assert.equal(r.value.replayed, false);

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
      const first = await store.postTransfer({
        idempotencyKey: key, fromAccount: a, toAccount: b, amountCents: 2500, currency: "USD", memo: "pay",
      });
      const second = await store.postTransfer({
        idempotencyKey: key, fromAccount: a, toAccount: b, amountCents: 2500, currency: "USD", memo: "pay",
      });
      assert.equal(first.ok && second.ok, true);
      if (first.ok && second.ok) {
        assert.equal(second.value.transferId, first.value.transferId);
        assert.equal(second.value.replayed, true);
      }

      const conflict = await store.postTransfer({
        idempotencyKey: key, fromAccount: a, toAccount: b, amountCents: 9999, currency: "USD", memo: "tamper",
      });
      assert.equal(conflict.ok, false);
      if (!conflict.ok) assert.equal(conflict.error.kind, "idempotency_conflict");
    });

    it("LEDGER-1: rejects debit exceeding available balance when allowNegative is false", async () => {
      const store = await makeStore();
      const a = asAccountId("cust_broke");
      const b = asAccountId("merchant_2");
      await store.createAccount({ id: a, name: "Broke", currency: "USD", allowNegative: false });
      await store.createAccount({ id: b, name: "Merchant", currency: "USD", allowNegative: false });

      const r = await store.postTransfer({
        idempotencyKey: asIdempotencyKey("overdraft-1"),
        fromAccount: a, toAccount: b, amountCents: 500, currency: "USD", memo: "overdraft",
      });
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.error.kind, "insufficient_funds");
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
