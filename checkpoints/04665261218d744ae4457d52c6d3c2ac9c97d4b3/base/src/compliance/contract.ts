import type { AccountId, CurrencyCode, Result } from "../contracts/types.js";
import type { AuditRecord, EnterpriseError } from "../contracts/enterprise-types.js";

/**
 * Tier 2 Compliance & Hash-Chained Audit Aspect (COMP-1, AUDIT-1, AUDIT-2).
 * Owns tables: compliance_limits, audit_chain.
 */
export interface ScreeningRequest {
  readonly accountId: AccountId;
  readonly counterpartyName: string;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
}

export interface AuditInput {
  readonly actor: string;
  readonly action: string;
  readonly subjectId: string;
  readonly payload: Record<string, unknown>;
}

export interface ChainVerification {
  readonly valid: boolean;
  readonly checkedEntries: number;
  readonly failureReason?: string;
}

export interface ComplianceService {
  screenAndReserveVelocity(req: ScreeningRequest): Promise<Result<{ approved: true }, EnterpriseError>>;
  recordAudit(input: AuditInput): Promise<AuditRecord>;
  verifyAuditChain(): Promise<ChainVerification>;
  listAudit(): Promise<readonly AuditRecord[]>;
}
