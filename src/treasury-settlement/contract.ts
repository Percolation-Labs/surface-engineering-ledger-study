import type { AccountId, CurrencyCode, IdempotencyKey, Result } from "../contracts/types.js";
import type { EnterpriseError, QuoteId, SettlementId, SettlementRecord } from "../contracts/enterprise-types.js";

/**
 * Tier 3 Settlement Facade Surface (SETTLE-1, SETTLE-2).
 * Absorbs hold capture, FX conversion, compliance screening, and payout outbox
 * so upper tiers (billing, reporting, api) stay insulated from internal changes.
 */
export interface SettleHoldInput {
  readonly idempotencyKey: IdempotencyKey;
  readonly holdId: string;
  readonly captureCents?: number;
  readonly customerAccount: AccountId;
  readonly counterpartyName: string;
  readonly beneficiaryIban: string;
  readonly quoteId: QuoteId;
  readonly feeBps: number;
  readonly sourceCurrency: CurrencyCode;
}

export interface SettlementService {
  settleHoldToRail(input: SettleHoldInput): Promise<Result<SettlementRecord, EnterpriseError>>;
  confirmRailWebhook(settlementId: SettlementId, payoutId: string): Promise<Result<SettlementRecord, EnterpriseError>>;
  listSettlements(): Promise<readonly SettlementRecord[]>;
}
