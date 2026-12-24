import { randomUUID } from "node:crypto";
import type { IdempotencyKey, Result } from "../contracts/types.js";
import type { BillingService } from "../contracts/services.js";
import type { EnterpriseError, SubscriptionId, SubscriptionPlan } from "../contracts/enterprise-types.js";
import { computeTaxCents } from "../domain/tax-engine.js";
import type {
  CreateSubscriptionInput,
  CycleBillingOutcome,
  SubscriptionService,
} from "./contract.js";
import { prorateCents } from "./proration.js";

export class DefaultSubscriptionService implements SubscriptionService {
  private readonly plans = new Map<string, SubscriptionPlan>();

  constructor(private readonly billing: BillingService) {}

  async create(input: CreateSubscriptionInput): Promise<SubscriptionPlan> {
    const plan: SubscriptionPlan = {
      subscriptionId: `sub_${randomUUID().slice(0, 8)}` as SubscriptionId,
      customerAccount: input.customerAccount,
      merchantAccount: input.merchantAccount,
      feeAccount: input.feeAccount,
      monthlyPriceCents: input.monthlyPriceCents,
      currency: input.currency,
      feeBps: input.feeBps,
      jurisdiction: input.jurisdiction,
      status: "active",
      failedCycles: 0,
    };
    this.plans.set(plan.subscriptionId, plan);
    return plan;
  }

  async billCycle(
    subscriptionId: SubscriptionId,
    idempotencyKey: IdempotencyKey,
    activeDays: number,
    totalDays: number,
  ): Promise<Result<CycleBillingOutcome, EnterpriseError>> {
    const plan = this.plans.get(subscriptionId);
    if (!plan) return { ok: false, error: { kind: "subscription_not_found", subscriptionId } };

    const subtotal = prorateCents(plan.monthlyPriceCents, activeDays, totalDays);
    const taxCents = computeTaxCents(subtotal, plan.jurisdiction);
    const grossCents = subtotal + taxCents;

    const settled = await this.billing.settleInvoice({
      idempotencyKey,
      customerAccount: plan.customerAccount,
      merchantAccount: plan.merchantAccount,
      feeAccount: plan.feeAccount,
      grossCents,
      feeBps: plan.feeBps,
      currency: plan.currency,
      invoiceId: `inv_${subscriptionId}_${activeDays}`,
    });

    if (!settled.ok) {
      const nextFailed = plan.failedCycles + 1;
      const updated: SubscriptionPlan = {
        ...plan,
        failedCycles: nextFailed,
        status: nextFailed >= 2 ? "past_due" : plan.status,
      };
      this.plans.set(subscriptionId, updated);
      return {
        ok: true,
        value: { subscription: updated, billedCents: grossCents, taxCents, paid: false },
      };
    }

    const updated: SubscriptionPlan = { ...plan, failedCycles: 0, status: "active" };
    this.plans.set(subscriptionId, updated);
    return {
      ok: true,
      value: { subscription: updated, billedCents: grossCents, taxCents, paid: true },
    };
  }
}
