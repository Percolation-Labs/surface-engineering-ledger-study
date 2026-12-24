import type { AccountId, CurrencyCode, IdempotencyKey, LedgerError } from "./types.js";

// Tier 0 kernel types for deeply nested enterprise surfaces (SE-1, SE-6).

export type QuoteId = string & { readonly __brand: "QuoteId" };
export type SettlementId = string & { readonly __brand: "SettlementId" };
export type SubscriptionId = string & { readonly __brand: "SubscriptionId" };

export interface Clock {
  now(): Date;
}

export const SystemClock: Clock = {
  now: () => new Date(),
};

export interface FxQuote {
  readonly quoteId: QuoteId;
  readonly fromCurrency: CurrencyCode;
  readonly toCurrency: CurrencyCode;
  readonly rateMicros: number; // e.g. 1_083_700 = 1.083700
  readonly spreadBps: number;
  readonly expiresAt: string;
}

export interface FxConversion {
  readonly quoteId: QuoteId;
  readonly sourceCents: number;
  readonly targetGrossCents: number;
  readonly targetMerchantCents: number;
  readonly targetFeeCents: number;
  readonly residualCents: number;
  readonly fromCurrency: CurrencyCode;
  readonly toCurrency: CurrencyCode;
}

export type PayoutStatus = "queued" | "dispatched" | "confirmed" | "failed";

export interface PayoutOrder {
  readonly payoutId: string;
  readonly idempotencyKey: IdempotencyKey;
  readonly settlementId: SettlementId;
  readonly beneficiaryIban: string;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
  readonly status: PayoutStatus;
  readonly attempts: number;
  readonly createdAt: string;
}

export interface SettlementRecord {
  readonly settlementId: SettlementId;
  readonly idempotencyKey: IdempotencyKey;
  readonly holdId: string;
  readonly sourceCurrency: CurrencyCode;
  readonly targetCurrency: CurrencyCode;
  readonly capturedSourceCents: number;
  readonly payoutCents: number;
  readonly feeCents: number;
  readonly payoutId: string;
  readonly status: "pending_rail" | "settled" | "failed";
  readonly createdAt: string;
}

export interface AuditRecord {
  readonly seq: number;
  readonly actor: string;
  readonly action: string;
  readonly subjectId: string;
  readonly payloadHash: string;
  readonly prevHash: string;
  readonly entryHash: string;
  readonly recordedAt: string;
}

export interface SubscriptionPlan {
  readonly subscriptionId: SubscriptionId;
  readonly customerAccount: AccountId;
  readonly merchantAccount: AccountId;
  readonly feeAccount: AccountId;
  readonly monthlyPriceCents: number;
  readonly currency: CurrencyCode;
  readonly feeBps: number;
  readonly jurisdiction: "US" | "EU" | "UK";
  readonly status: "active" | "past_due" | "canceled";
  readonly failedCycles: number;
}

export interface ReconciliationReport {
  readonly runId: string;
  readonly currency: CurrencyCode;
  readonly ledgerNetCents: number;
  readonly settlementTotalCents: number;
  readonly payoutOutboxTotalCents: number;
  readonly driftCents: number;
  readonly balanced: boolean;
  readonly checkedCount: number;
}

export type EnterpriseError =
  | LedgerError
  | { readonly kind: "compliance_blocked"; readonly reason: string }
  | { readonly kind: "velocity_limit_exceeded"; readonly accountId: string; readonly limitCents: number }
  | { readonly kind: "quote_not_found"; readonly quoteId: string }
  | { readonly kind: "quote_expired"; readonly quoteId: string; readonly expiredAt: string }
  | { readonly kind: "invalid_capture_amount"; readonly requestedCents: number; readonly holdCents: number }
  | { readonly kind: "payout_not_found"; readonly payoutId: string }
  | { readonly kind: "settlement_not_found"; readonly settlementId: string }
  | { readonly kind: "subscription_not_found"; readonly subscriptionId: string }
  | { readonly kind: "invalid_webhook_signature" }
  | { readonly kind: "unauthorized"; readonly role: string };
