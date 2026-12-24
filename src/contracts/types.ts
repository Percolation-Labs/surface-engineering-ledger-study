// Narrow domain types and discriminated error union (SE-6).

export type AccountId = string & { readonly __brand: "AccountId" };
export type IdempotencyKey = string & { readonly __brand: "IdempotencyKey" };
export type CurrencyCode = "USD" | "EUR" | "GBP";

export function asAccountId(raw: string): AccountId {
  if (!/^[a-z0-9][a-z0-9_-]{1,62}$/.test(raw)) {
    throw new Error(`invalid_account_id:${raw}`);
  }
  return raw as AccountId;
}

export function asIdempotencyKey(raw: string): IdempotencyKey {
  if (raw.trim().length < 4 || raw.length > 128) {
    throw new Error(`invalid_idempotency_key:${raw}`);
  }
  return raw as IdempotencyKey;
}

export interface Account {
  readonly id: AccountId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly allowNegative: boolean;
  readonly createdAt: string;
}

export interface TransferRequest {
  readonly idempotencyKey: IdempotencyKey;
  readonly fromAccount: AccountId;
  readonly toAccount: AccountId;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
  readonly memo: string;
}

export interface TransferReceipt {
  readonly transferId: string;
  readonly idempotencyKey: IdempotencyKey;
  readonly fromAccount: AccountId;
  readonly toAccount: AccountId;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
  readonly postedAt: string;
  readonly replayed: boolean;
}

export interface LedgerEntry {
  readonly seq: number;
  readonly transferId: string;
  readonly accountId: AccountId;
  readonly deltaCents: number;
  readonly currency: CurrencyCode;
  readonly memo: string;
  readonly postedAt: string;
}

export interface Hold {
  readonly holdId: string;
  readonly idempotencyKey: IdempotencyKey;
  readonly accountId: AccountId;
  readonly destinationAccount: AccountId;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
  readonly status: "open" | "captured" | "released";
  readonly memo: string;
  readonly createdAt: string;
}

export type LedgerError =
  | { readonly kind: "account_not_found"; readonly accountId: string }
  | { readonly kind: "currency_mismatch"; readonly expected: CurrencyCode; readonly actual: CurrencyCode }
  | { readonly kind: "invalid_amount"; readonly amountCents: number }
  | { readonly kind: "same_account"; readonly accountId: string }
  | { readonly kind: "idempotency_conflict"; readonly key: string }
  | { readonly kind: "insufficient_funds"; readonly accountId: string; readonly availableCents: number; readonly requestedCents: number }
  | { readonly kind: "hold_not_found"; readonly holdId: string }
  | { readonly kind: "hold_already_settled"; readonly holdId: string; readonly status: "captured" | "released" };

export type Result<T, E = LedgerError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };
