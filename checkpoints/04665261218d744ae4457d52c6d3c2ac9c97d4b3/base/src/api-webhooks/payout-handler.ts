import type { Result } from "../contracts/types.js";
import type { EnterpriseError, SettlementId, SettlementRecord } from "../contracts/enterprise-types.js";
import type { SettlementService } from "../treasury-settlement/contract.js";
import type { ComplianceService } from "../compliance/contract.js";
import { verifyWebhookSignature } from "./verifier.js";

export interface BankPayoutWebhookBody {
  readonly settlementId: SettlementId;
  readonly payoutId: string;
}

/**
 * Tier 6 Bank Webhook Ingress: verifies HMAC signature and routes solely
 * through treasury-settlement + compliance facades (never mutates outbox/storage).
 */
export class PayoutWebhookHandler {
  constructor(
    private readonly secret: string,
    private readonly settlements: SettlementService,
    private readonly compliance: ComplianceService,
  ) {}

  async handleRaw(
    rawBody: string,
    signatureHex: string,
  ): Promise<Result<SettlementRecord, EnterpriseError>> {
    if (!verifyWebhookSignature(this.secret, rawBody, signatureHex)) {
      await this.compliance.recordAudit({
        actor: "api-webhooks",
        action: "webhook.rejected_sig",
        subjectId: "unknown",
        payload: { bytes: rawBody.length },
      });
      return { ok: false, error: { kind: "invalid_webhook_signature" } };
    }
    const body = JSON.parse(rawBody) as BankPayoutWebhookBody;
    return this.settlements.confirmRailWebhook(body.settlementId, body.payoutId);
  }
}
