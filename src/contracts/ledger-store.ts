import type {
  Account,
  AccountId,
  CurrencyCode,
  LedgerEntry,
  Result,
  TransferReceipt,
  TransferRequest,
} from "./types.js";

/**
 * Storage boundary contract (SE-1, SE-2).
 *
 * Compiled promises: method signatures, parameter types, Result<T, LedgerError>.
 * Logical promises (verified by contract tests against BOTH fake & Postgres):
 * - STORE-1: Conservation — every transfer writes balanced debit (-N) and credit (+N) entries atomically.
 * - STORE-2: Idempotency — replaying the same idempotencyKey with identical parameters returns the original receipt (replayed=true) without double-posting; different parameters return idempotency_conflict.
 * - LEDGER-1: Non-negative balances — when fromAccount.allowNegative is false, postTransfer rejects debits exceeding available balance with insufficient_funds.
 */
export interface CreateAccountInput {
  readonly id: AccountId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly allowNegative: boolean;
}

export interface LedgerStore {
  createAccount(input: CreateAccountInput): Promise<Account>;
  getAccount(id: AccountId): Promise<Account | null>;
  getBalanceCents(id: AccountId): Promise<Result<number>>;
  postTransfer(req: TransferRequest): Promise<Result<TransferReceipt>>;
  listEntries(id: AccountId): Promise<readonly LedgerEntry[]>;
}
