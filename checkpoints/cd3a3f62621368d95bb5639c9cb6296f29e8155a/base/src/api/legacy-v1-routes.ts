import type { IncomingMessage, ServerResponse } from "node:http";
import type { LedgerStore } from "../contracts/ledger-store.js";
import { asAccountId, asIdempotencyKey } from "../contracts/types.js";
import { statusForError } from "./http-errors.js";

// Temporary v1 compatibility endpoint kept during initial rollout (candidate for PURGE-1).
export async function handleLegacyTransfer(
  store: LedgerStore,
  body: Record<string, unknown>,
  res: ServerResponse<IncomingMessage>,
): Promise<void> {
  const result = await store.postTransfer({
    idempotencyKey: asIdempotencyKey(String(body.idempotencyKey ?? "")),
    fromAccount: asAccountId(String(body.fromAccount ?? "")),
    toAccount: asAccountId(String(body.toAccount ?? "")),
    amountCents: Number(body.amountCents ?? 0),
    currency: (body.currency as "USD" | "EUR" | "GBP") ?? "USD",
    memo: String(body.memo ?? "legacy"),
  });
  if (!result.ok) {
    res.writeHead(statusForError(result.error), { "content-type": "application/json" });
    res.end(JSON.stringify({ error: result.error }));
    return;
  }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(result.value));
}
