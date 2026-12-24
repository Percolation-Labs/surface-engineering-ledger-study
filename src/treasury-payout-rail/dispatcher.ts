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
      const queued = await client.query(
        "SELECT * FROM payout_outbox WHERE status = 'queued' ORDER BY created_at ASC LIMIT $1",
        [limit],
      );
      const dispatched: PayoutOrder[] = [];
      for (const r of queued.rows) {
        const upd = await client.query(
          "UPDATE payout_outbox SET status = 'dispatched', attempts = attempts + 1 WHERE payout_id = $1 RETURNING *",
          [r.payout_id],
        );
        const row = upd.rows[0];
        dispatched.push({
          payoutId: String(row.payout_id),
          idempotencyKey: String(row.idempotency_key) as IdempotencyKey,
          settlementId: String(row.settlement_id) as SettlementId,
          beneficiaryIban: String(row.beneficiary_iban),
          amountCents: Number(row.amount_cents),
          currency: String(row.currency) as CurrencyCode,
          status: String(row.status) as PayoutStatus,
          attempts: Number(row.attempts),
          createdAt: new Date(String(row.created_at)).toISOString(),
        });
      }
      return dispatched;
    });
  }

  confirmPayout(payoutId: string): Promise<Result<PayoutOrder, EnterpriseError>> {
    return this.store.confirm(payoutId);
  }

  listOrders(): Promise<readonly PayoutOrder[]> {
    return this.store.list();
  }
}
