import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { asIdempotencyKey } from "../../src/contracts/types.js";
import type { SettlementId } from "../../src/contracts/enterprise-types.js";
import { PgPoolRunner } from "../../src/infra-pg/pool.js";
import { DefaultPayoutRailService } from "../../src/treasury-payout-rail/dispatcher.js";

const DB_URL = process.env.DATABASE_URL ?? "postgres://ledger:ledger@127.0.0.1:5439/meridian";

describe("treasury-payout-rail contract (RAIL-1, RAIL-2)", () => {
  it("enqueues idempotently, dispatches, and confirms bank payout in Postgres", async () => {
    const pg = new PgPoolRunner(DB_URL);
    try {
      await pg.query(fs.readFileSync("src/treasury-payout-rail/migrations/007_payouts.sql", "utf8"));
      await pg.query("TRUNCATE payout_outbox");
      const rail = new DefaultPayoutRailService(pg);

      const first = await rail.enqueue({
        idempotencyKey: asIdempotencyKey("payout-k1"),
        settlementId: "set_001" as SettlementId,
        beneficiaryIban: "DE89370400440532013000",
        amountCents: 9_850,
        currency: "USD",
      });
      assert.equal(first.ok, true);

      // Replay identical key
      const replay = await rail.enqueue({
        idempotencyKey: asIdempotencyKey("payout-k1"),
        settlementId: "set_001" as SettlementId,
        beneficiaryIban: "DE89370400440532013000",
        amountCents: 9_850,
        currency: "USD",
      });
      assert.equal(replay.ok && first.ok && replay.value.payoutId, first.ok && first.value.payoutId);

      const dispatched = await rail.dispatchQueued(5);
      assert.equal(dispatched.length, 1);
      assert.equal(dispatched[0]?.status, "dispatched");

      const confirmed = await rail.confirmPayout(dispatched[0]!.payoutId);
      assert.equal(confirmed.ok && confirmed.value.status, "confirmed");
    } finally {
      await pg.close();
    }
  });

  it("RAIL-2 (SKIP LOCKED): 4 concurrent dispatchers claim 6 queued payouts exactly once in Postgres", async () => {
    const pg = new PgPoolRunner(DB_URL);
    try {
      await pg.query(fs.readFileSync("src/treasury-payout-rail/migrations/007_payouts.sql", "utf8"));
      await pg.query("TRUNCATE payout_outbox");
      const rail = new DefaultPayoutRailService(pg);

      for (let i = 0; i < 6; i++) {
        const enq = await rail.enqueue({
          idempotencyKey: asIdempotencyKey(`skip-lock-${i}`),
          settlementId: `set_sl_${i}` as SettlementId,
          beneficiaryIban: "DE89370400440532013000",
          amountCents: 1_000 + i * 100,
          currency: "USD",
        });
        assert.equal(enq.ok, true);
      }

      const batches = await Promise.all([
        rail.dispatchQueued(2),
        rail.dispatchQueued(2),
        rail.dispatchQueued(2),
        rail.dispatchQueued(2),
      ]);
      const all = batches.flat();
      const uniqueIds = new Set(all.map((o) => o.payoutId));
      assert.equal(all.length, 6);
      assert.equal(uniqueIds.size, 6);
    } finally {
      await pg.close();
    }
  });
});
