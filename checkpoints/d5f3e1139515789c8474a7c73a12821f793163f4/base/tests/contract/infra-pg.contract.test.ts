import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgPoolRunner } from "../../src/infra-pg/pool.js";
import { PgAdvisoryLocks } from "../../src/infra-pg/locks.js";
import { runOrderedMigrations } from "../../src/infra-pg/migrations.js";

const DB_URL = process.env.DATABASE_URL ?? "postgres://ledger:ledger@127.0.0.1:5439/meridian";

describe("infra-pg contract (PG-LOCK-1, PG-MIG-1)", () => {
  it("PG-MIG-1: applies ordered migrations idempotently", async () => {
    const runner = new PgPoolRunner(DB_URL);
    try {
      await runner.query("DROP TABLE IF EXISTS schema_migrations");
      const specs = [
        { id: "test_001", sql: "SELECT 1" },
        { id: "test_002", sql: "SELECT 2" },
      ];
      const first = await runOrderedMigrations(runner, specs);
      const second = await runOrderedMigrations(runner, specs);
      assert.deepEqual(first, ["test_001", "test_002"]);
      assert.deepEqual(second, []);
    } finally {
      await runner.close();
    }
  });

  it("PG-LOCK-1: serializes concurrent advisory-locked transactions", async () => {
    const runner = new PgPoolRunner(DB_URL);
    const locks = new PgAdvisoryLocks();
    try {
      const order: string[] = [];
      await Promise.all([
        runner.withTransaction(async (client) => {
          await locks.lockInTx(client, "test-ns", "shared-key");
          order.push("a-start");
          await new Promise((r) => setTimeout(r, 35));
          order.push("a-end");
        }),
        runner.withTransaction(async (client) => {
          await new Promise((r) => setTimeout(r, 5));
          await locks.lockInTx(client, "test-ns", "shared-key");
          order.push("b-start");
          order.push("b-end");
        }),
      ]);
      // Neither transaction interleaves inside the critical section.
      const aSpan = order.indexOf("a-end") - order.indexOf("a-start");
      const bSpan = order.indexOf("b-end") - order.indexOf("b-start");
      assert.equal(aSpan, 1);
      assert.equal(bSpan, 1);
    } finally {
      await runner.close();
    }
  });
});
