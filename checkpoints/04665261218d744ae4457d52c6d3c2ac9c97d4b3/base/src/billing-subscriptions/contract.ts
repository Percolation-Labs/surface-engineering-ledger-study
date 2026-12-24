import type { AccountId, CurrencyCode, IdempotencyKey, Result } from "../contracts/types.js";
import type { EnterpriseError, SubscriptionId, SubscriptionPlan } from "../contracts/enterprise-types.js";

/**
 * Tier 4 Recurring Subscriptions Surface (SUB-1, SUB-2).
 * Strictly encapsulated behind Tier 4 domain: may NOT import storage, holds, or FX directly.
 */
export interface CreateSubscriptionInput {
  readonly customerAccount: AccountId;
  readonly merchantAccount: AccountId;
  readonly feeAccount: AccountId;
  readonly monthlyPriceCents: number;
  readonly currency: CurrencyCode;
  readonly feeBps: number;
  readonly jurisdiction: "US" | "EU" | "UK";
}

export interface CycleBillingOutcome {
  readonly subscription: SubscriptionPlan;
  readonly billedCents: number;
  readonly taxCents: number;
  readonly paid: boolean;
}

export interface SubscriptionService {
  create(input: CreateSubscriptionInput): Promise<SubscriptionPlan>;
  billCycle(
    subscriptionId: SubscriptionId,
    idempotencyKey: IdempotencyKey,
    activeDays: number,
    totalDays: number,
  ): Promise<Result<CycleBillingOutcome, EnterpriseError>>;
}
