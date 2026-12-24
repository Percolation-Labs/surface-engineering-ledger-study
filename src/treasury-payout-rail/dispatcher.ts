import type { CurrencyCode, IdempotencyKey, Result } from "../contracts/types.js";
import type { EnterpriseError, PayoutOrder, PayoutStatus, SettlementId } from "../contracts/enterprise-types.js";
import type { PgTxRunner } from "../infra-pg/contract.js";
import type { EnqueuePayoutInput, PayoutRailService } from "./contract.js";
import { PayoutOutboxStore } from "./outbox.js";

export class DefaultPayoutRailService implements PayoutRailService {
  private readonly store: PayoutOutboxStore;

  constructor(private readonly pg?: PgTxRunner) {
    this.store = new PayoutOutboxStore(pg);
  }

  enqueue(input: EnqueuePayoutInput): Promise<Result<PayoutOrder, EnterpriseError>> {
    return this.store.enqueue(input);
  }

  async dispatchQueued(limit = 10): Promise<readonly PayoutOrder[]> {
    if (!this.pg) return this.store.markDispatchedMemory(limit);
    return this.pg.withTransaction(async (client) => {
      // RAIL-2: atomic FOR UPDATE SKIP LOCKED claim prevents concurrent worker double-dispatch.
      const upd = await client.query(
        `WITH claimed AS (
           SELECT payout_id FROM payout_outbox
           WHERE status = 'queued'
           ORDER BY created_at ASC, payout_id ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE payout_outbox p
         SET status = 'dispatched', attempts = p.attempts + 1
         FROM claimed c
         WHERE p.payout_id = c.payout_id
         RETURNING p.*`,
        [limit],
      );
      return upd.rows.map((row) => ({
        payoutId: String(row.payout_id),
        idempotencyKey: String(row.idempotency_key) as IdempotencyKey,
        settlementId: String(row.settlement_id) as SettlementId,
        beneficiaryIban: String(row.beneficiary_iban),
        amountCents: Number(row.amount_cents),
        currency: String(row.currency) as CurrencyCode,
        status: String(row.status) as PayoutStatus,
        attempts: Number(row.attempts),
        createdAt: new Date(String(row.created_at)).toISOString(),
      }));
    });
  }

  confirmPayout(payoutId: string): Promise<Result<PayoutOrder, EnterpriseError>> {
    return this.store.confirm(payoutId);
  }

  listOrders(): Promise<readonly PayoutOrder[]> {
    return this.store.list();
  }
}
