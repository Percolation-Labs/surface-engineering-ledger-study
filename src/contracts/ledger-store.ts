import type {
  Account,
  AccountId,
  CurrencyCode,
  Hold,
  IdempotencyKey,
  LedgerEntry,
  Result,
  TransferReceipt,
  TransferRequest,
} from "./types.js";

/**
 * Storage boundary contract v2 (SE-1, SE-2, SE-10).
 *
 * Compiled promises: method signatures, branded IDs, exhaustive LedgerError union.
 * Logical promises (verified by contract tests against BOTH fake & Postgres):
 * - STORE-1: Conservation — balanced debit (-N) and credit (+N) entries atomically.
 * - STORE-2: Idempotency — identical key replays; mismatched parameters conflict.
 * - LEDGER-1: Non-negative available balance (posted balance minus open holds).
 * - HOLD-1: Placing a hold reduces available balance immediately so concurrent debits cannot spend held cents.
 * - HOLD-2: Capturing a hold settles atomically into a posted transfer; double-capture or capture-after-release returns hold_already_settled.
 * - REPORT-2: listEntriesByWindow returns inclusive [fromIso, toIso] entries ordered deterministically by seq ASC.
 */
export interface CreateAccountInput {
  readonly id: AccountId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly allowNegative: boolean;
}

export interface PlaceHoldRequest {
  readonly idempotencyKey: IdempotencyKey;
  readonly accountId: AccountId;
  readonly destinationAccount: AccountId;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
  readonly memo: string;
}

export interface LedgerStore {
  createAccount(input: CreateAccountInput): Promise<Account>;
  getAccount(id: AccountId): Promise<Account | null>;
  getBalanceCents(id: AccountId): Promise<Result<number>>;
  getAvailableBalanceCents(id: AccountId): Promise<Result<number>>;
  postTransfer(req: TransferRequest): Promise<Result<TransferReceipt>>;
  placeHold(req: PlaceHoldRequest): Promise<Result<Hold>>;
  captureHold(holdId: string): Promise<Result<TransferReceipt>>;
  releaseHold(holdId: string): Promise<Result<Hold>>;
  listEntries(id: AccountId): Promise<readonly LedgerEntry[]>;
  listEntriesByWindow(id: AccountId, fromIso: string, toIso: string): Promise<readonly LedgerEntry[]>;
}
