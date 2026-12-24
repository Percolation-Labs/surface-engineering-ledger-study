import type { LedgerStore } from "../contracts/ledger-store.js";
import type { Result, TransferReceipt, TransferRequest } from "../contracts/types.js";

// Early v1 pass-through wrapper — candidate for apoptosis (PURGE-1) once API calls BillingService/LedgerStore cleanly.
export async function legacySimpleTransfer(
  store: LedgerStore,
  req: TransferRequest,
): Promise<Result<TransferReceipt>> {
  return store.postTransfer(req);
}
