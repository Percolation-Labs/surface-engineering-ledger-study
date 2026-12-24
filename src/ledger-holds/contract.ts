import type {
  AccountId,
  CurrencyCode,
  Hold,
  IdempotencyKey,
  Result,
  TransferReceipt,
} from "../contracts/types.js";
import type { EnterpriseError } from "../contracts/enterprise-types.js";

/**
 * Tier 2 Authorization Holds Surface (v1: HOLD-1, HOLD-2).
 * Encapsulates FIFO hold allocation, TTL expiry, and hold_audit_events.
 */
export interface HoldAllocationRequest {
  readonly idempotencyKey: IdempotencyKey;
  readonly accountId: AccountId;
  readonly destinationAccount: AccountId;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
  readonly memo: string;
  readonly ttlSeconds: number;
}

export interface ManagedHold extends Hold {
  readonly expiresAt: string;
}

export interface HoldAllocator {
  authorize(req: HoldAllocationRequest): Promise<Result<ManagedHold, EnterpriseError>>;
  captureFull(holdId: string): Promise<Result<TransferReceipt, EnterpriseError>>;
  /** HOLD-3: capture <= hold amount and atomically release unused remainder. */
  capturePartial(holdId: string, captureCents: number): Promise<Result<TransferReceipt, EnterpriseError>>;
  release(holdId: string): Promise<Result<Hold, EnterpriseError>>;
  listOpenHolds(): readonly ManagedHold[];
}
