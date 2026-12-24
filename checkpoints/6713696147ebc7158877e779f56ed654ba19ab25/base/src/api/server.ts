import http, { type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { LedgerStore } from "../contracts/ledger-store.js";
import type { BillingService, ReportingService } from "../contracts/services.js";
import { asAccountId, asIdempotencyKey, type CurrencyCode } from "../contracts/types.js";
import { statusForError } from "./http-errors.js";

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(Buffer.from(c));
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

export function createLedgerServer(deps: {
  store: LedgerStore;
  billing: BillingService;
  reporting: ReportingService;
}): Server {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (req.method === "POST" && url.pathname === "/v1/accounts") {
        const b = await readJson(req);
        const acc = await deps.store.createAccount({
          id: asAccountId(String(b.id ?? "")),
          name: String(b.name ?? ""),
          currency: (b.currency as CurrencyCode) ?? "USD",
          allowNegative: Boolean(b.allowNegative),
        });
        return sendJson(res, 201, acc);
      }
      if (req.method === "POST" && url.pathname === "/v1/transfers") {
        const b = await readJson(req);
        const out = await deps.store.postTransfer({
          idempotencyKey: asIdempotencyKey(String(b.idempotencyKey ?? "")),
          fromAccount: asAccountId(String(b.fromAccount ?? "")),
          toAccount: asAccountId(String(b.toAccount ?? "")),
          amountCents: Number(b.amountCents ?? 0),
          currency: (b.currency as CurrencyCode) ?? "USD",
          memo: String(b.memo ?? ""),
        });
        return out.ok ? sendJson(res, 200, out.value) : sendJson(res, statusForError(out.error), { error: out.error });
      }
      if (req.method === "POST" && url.pathname === "/v2/invoices/settle") {
        const b = await readJson(req);
        const out = await deps.billing.settleInvoice({
          idempotencyKey: asIdempotencyKey(String(b.idempotencyKey ?? "")),
          customerAccount: asAccountId(String(b.customerAccount ?? "")),
          merchantAccount: asAccountId(String(b.merchantAccount ?? "")),
          feeAccount: asAccountId(String(b.feeAccount ?? "")),
          grossCents: Number(b.grossCents ?? 0),
          feeBps: Number(b.feeBps ?? 0),
          currency: (b.currency as CurrencyCode) ?? "USD",
          invoiceId: String(b.invoiceId ?? ""),
        });
        return out.ok ? sendJson(res, 200, out.value) : sendJson(res, statusForError(out.error), { error: out.error });
      }
      const stmtMatch = req.method === "GET" && url.pathname.match(/^\/v1\/accounts\/([^/]+)\/statement$/);
      if (stmtMatch && stmtMatch[1]) {
        const out = await deps.reporting.getStatement(asAccountId(stmtMatch[1]));
        return out.ok ? sendJson(res, 200, out.value) : sendJson(res, statusForError(out.error), { error: out.error });
      }
      sendJson(res, 404, { error: "not_found" });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : "bad_request" });
    }
  });
}
