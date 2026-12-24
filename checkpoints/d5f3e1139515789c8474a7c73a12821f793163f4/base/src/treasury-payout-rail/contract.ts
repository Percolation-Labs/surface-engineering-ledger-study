import type { CurrencyCode, IdempotencyKey, Result } from "../contracts/types.js";
import type { EnterpriseError, PayoutOrder, SettlementId } from "../contracts/enterprise-types.js";

/**
 * Tier 3 Payout Rail & Transactional Outbox Surface (RAIL-1, RAIL-2).
 * Owns table: payout_outbox.
 */
export interface EnqueuePayoutInput {
  readonly idempotencyKey: IdempotencyKey;
  readonly settlementId: SettlementId;
  readonly beneficiaryIban: string;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
}

export interface PayoutRailService {
  enqueue(input: EnqueuePayoutInput): Promise<Result<PayoutOrder, EnterpriseError>>;
  dispatchQueued(limit?: number): Promise<readonly PayoutOrder[]>;
  confirmPayout(payoutId: string): Promise<Result<PayoutOrder, EnterpriseError>>;
  listOrders(): Promise<readonly PayoutOrder[]>;
}
