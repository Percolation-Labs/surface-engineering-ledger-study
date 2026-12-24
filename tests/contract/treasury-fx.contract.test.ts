import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PgPoolRunner } from "../../src/infra-pg/pool.js";
import { DefaultFxService } from "../../src/treasury-fx/pricer.js";

const DB_URL = process.env.DATABASE_URL ?? "postgres://ledger:ledger@127.0.0.1:5439/meridian";

describe("treasury-fx contract (FX-1)", () => {
  it("persists quotes in Postgres, converts with spread, and rejects expired quotes", async () => {
    const pg = new PgPoolRunner(DB_URL);
    try {
      await pg.query(fs.readFileSync("src/treasury-fx/migrations/006_fx.sql", "utf8"));
      await pg.query("TRUNCATE fx_quotes");
      let nowMs = Date.parse("2026-12-24T12:00:00Z");
      const fx = new DefaultFxService({ now: () => new Date(nowMs) }, pg);

      const q = await fx.createQuote({
        fromCurrency: "EUR",
        toCurrency: "USD",
        rateMicros: 1_083_700,
        spreadBps: 50,
        ttlSeconds: 60,
      });
      const conv = await fx.convertAmount(q.quoteId, 10_000);
      assert.equal(conv.ok, true);
      assert.equal(conv.ok && conv.value, 10_783);

      const split = await fx.convertWithFeeSplit(q.quoteId, 10_000, 200);
      assert.equal(split.ok, true);
      assert.equal(split.ok && split.value.targetMerchantCents + split.value.targetFeeCents, 10_783);

      nowMs += 65_000;
      const expired = await fx.convertAmount(q.quoteId, 10_000);
      assert.equal(expired.ok, false);
      assert.equal(!expired.ok && expired.error.kind, "quote_expired");
    } finally {
      await pg.close();
    }
  });

  it("FX-3 (pushed down from Tier-5 escape): exact minor-unit conservation across 200 price x bps combinations", async () => {
    const fx = new DefaultFxService({ now: () => new Date("2026-12-24T12:00:00Z") });
    const q = await fx.createQuote({
      fromCurrency: "EUR",
      toCurrency: "USD",
      rateMicros: 1_083_700,
      spreadBps: 35,
      ttlSeconds: 300,
    });
    const bpsList = [0, 15, 155, 250, 290, 333, 500, 1000];
    for (let i = 1; i <= 25; i++) {
      const amt = i * 40 + 20; // hits every half-cent tie at 250 bps
      for (const bps of bpsList) {
        const res = await fx.convertWithFeeSplit(q.quoteId, amt, bps);
        assert.equal(res.ok, true);
        if (res.ok) {
          assert.equal(res.value.targetMerchantCents + res.value.targetFeeCents, res.value.targetGrossCents);
          assert.equal(res.value.residualCents, 0);
        }
      }
    }
  });
});
