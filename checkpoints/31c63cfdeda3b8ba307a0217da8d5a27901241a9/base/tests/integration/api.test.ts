import assert from "node:assert/strict";
import { describe, it, after } from "node:test";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { createLedgerServer } from "../../src/api/server.js";
import { DefaultBillingService } from "../../src/domain/billing-service.js";
import { DefaultReportingService } from "../../src/reporting/reporting-service.js";
import { PgLedgerStore } from "../../src/storage/pg-ledger-store.js";

const dbUrl = process.env.DATABASE_URL ?? "postgres://ledger:ledger@127.0.0.1:5439/meridian";
const pool = new Pool({ connectionString: dbUrl });

describe("HTTP API -> Domain -> Postgres integration", () => {
  it("creates accounts, funds customer, settles invoice, and reads statement over HTTP", async () => {
    const store = new PgLedgerStore(pool);
    await store.migrate();
    await store.reset();
    const server = createLedgerServer({
      store,
      billing: new DefaultBillingService(store),
      reporting: new DefaultReportingService(store),
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    try {
      const post = async (p: string, body: unknown) => {
        const res = await fetch(base + p, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        return { status: res.status, json: await res.json() };
      };
      assert.equal((await post("/v1/accounts", { id: "treasury", name: "Treasury", currency: "USD", allowNegative: true })).status, 201);
      assert.equal((await post("/v1/accounts", { id: "cust_http", name: "Cust", currency: "USD", allowNegative: false })).status, 201);
      assert.equal((await post("/v1/accounts", { id: "merch_http", name: "Merch", currency: "USD", allowNegative: false })).status, 201);
      assert.equal((await post("/v1/accounts", { id: "fee_http", name: "Fee", currency: "USD", allowNegative: false })).status, 201);

      const fund = await post("/v1/transfers", {
        idempotencyKey: "http-fund-1", fromAccount: "treasury", toAccount: "cust_http", amountCents: 20_000, currency: "USD", memo: "wire",
      });
      assert.equal(fund.status, 200);

      const settle = await post("/v2/invoices/settle", {
        idempotencyKey: "http-inv-1", customerAccount: "cust_http", merchantAccount: "merch_http", feeAccount: "fee_http",
        grossCents: 10_000, feeBps: 300, currency: "USD", invoiceId: "INV-HTTP-1",
      });
      assert.equal(settle.status, 200);

      const stmtRes = await fetch(`${base}/v1/accounts/merch_http/statement`);
      const stmt = (await stmtRes.json()) as { balanceCents: number; entryCount: number };
      assert.equal(stmtRes.status, 200);
      assert.equal(stmt.balanceCents, 9700);
      assert.equal(stmt.entryCount, 1);
    } finally {
      server.close();
    }
  });
});

after(async () => {
  await pool.end();
});
