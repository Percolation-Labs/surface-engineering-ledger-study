import type { LedgerError } from "../contracts/types.js";

export function statusForError(err: LedgerError): number {
  switch (err.kind) {
    case "account_not_found":
    case "hold_not_found":
      return 404;
    case "currency_mismatch":
    case "invalid_amount":
    case "same_account":
      return 400;
    case "idempotency_conflict":
    case "insufficient_funds":
    case "hold_already_settled":
      return 409;
  }
}
