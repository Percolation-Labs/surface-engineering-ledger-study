import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { asAccountId } from "../../src/contracts/types.js";
import { PgPoolRunner } from "../../src/infra-pg/pool.js";
import { DefaultComplianceService } from "../../src/compliance/audit-chain.js";

const DB_URL = process.env.DATABASE_URL ?? "postgres://ledger:ledger@127.0.0.1:5439/meridian";

describe("compliance & audit-chain contract (COMP-1, AUDIT-1)", () => {
  it("blocks sanctioned entities, enforces velocity cap, and verifies SHA-256 audit chain in Postgres", async () => {
    const pg = new PgPoolRunner(DB_URL);
    try {
      const sql = fs.readFileSync("src/compliance/migrations/005_compliance.sql", "utf8");
      await pg.query(sql);
      await pg.query("TRUNCATE compliance_limits, audit_chain RESTART IDENTITY");

      const compliance = new DefaultComplianceService(pg, 10_000);
      const acct = asAccountId("cust_comp");

      const blocked = await compliance.screenAndReserveVelocity({
        accountId: acct,
        counterpartyName: "Offshore Shell-Syndicate LLC",
        amountCents: 1_000,
        currency: "USD",
      });
      assert.equal(blocked.ok, false);
      assert.equal(!blocked.ok && blocked.error.kind, "compliance_blocked");

      const ok1 = await compliance.screenAndReserveVelocity({
        accountId: acct,
        counterpartyName: "Acme Cloud Corp",
        amountCents: 6_000,
        currency: "USD",
      });
      assert.equal(ok1.ok, true);

      const over = await compliance.screenAndReserveVelocity({
        accountId: acct,
        counterpartyName: "Acme Cloud Corp",
        amountCents: 5_000,
        currency: "USD",
      });
      assert.equal(over.ok, false);
      assert.equal(!over.ok && over.error.kind, "velocity_limit_exceeded");

      await compliance.recordAudit({ actor: "claude-sec", action: "screen.approved", subjectId: acct, payload: { amountCents: 6000 } });
      await compliance.recordAudit({ actor: "claude-sec", action: "velocity.blocked", subjectId: acct, payload: { amountCents: 5000 } });

      const verified = await compliance.verifyAuditChain();
      assert.equal(verified.valid, true);
      assert.equal(verified.checkedEntries, 2);

      // AUDIT-2: prove fail-closed tamper detection on mutated payload hash & deleted row
      await pg.query("UPDATE audit_chain SET payload_hash = 'tampered' WHERE seq = 2");
      const tampered = await compliance.verifyAuditChain();
      assert.equal(tampered.valid, false);

      await pg.query("DELETE FROM audit_chain WHERE seq = 1");
      const gapped = await compliance.verifyAuditChain();
      assert.equal(gapped.valid, false);
      assert.match(gapped.failureReason ?? "", /AUDIT-2 sequence gap/);
    } finally {
      await pg.close();
    }
  });
});
