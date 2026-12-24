import { randomUUID } from "node:crypto";
import type { CurrencyCode, IdempotencyKey, Result } from "../contracts/types.js";
import type { EnterpriseError, PayoutOrder, PayoutStatus, SettlementId } from "../contracts/enterprise-types.js";
import type { PgTxRunner } from "../infra-pg/contract.js";
import type { EnqueuePayoutInput } from "./contract.js";

function mapRow(r: Record<string, unknown>): PayoutOrder {
  return {
    payoutId: String(r.payout_id),
    idempotencyKey: String(r.idempotency_key) as IdempotencyKey,
    settlementId: String(r.settlement_id) as SettlementId,
    beneficiaryIban: String(r.beneficiary_iban),
    amountCents: Number(r.amount_cents),
    currency: String(r.currency) as CurrencyCode,
    status: String(r.status) as PayoutStatus,
    attempts: Number(r.attempts),
    createdAt: new Date(String(r.created_at)).toISOString(),
  };
}

export class PayoutOutboxStore {
  private readonly mem = new Map<string, PayoutOrder>();
  private readonly memByKey = new Map<string, string>();

  constructor(private readonly pg?: PgTxRunner) {}

  async enqueue(input: EnqueuePayoutInput): Promise<Result<PayoutOrder, EnterpriseError>> {
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
      return { ok: false, error: { kind: "invalid_amount", amountCents: input.amountCents } };
    }
    if (!this.pg) {
      const existingId = this.memByKey.get(input.idempotencyKey);
      if (existingId) {
        const existing = this.mem.get(existingId)!;
        if (existing.amountCents !== input.amountCents || existing.settlementId !== input.settlementId) {
          return { ok: false, error: { kind: "idempotency_conflict", key: input.idempotencyKey } };
        }
        return { ok: true, value: existing };
      }
      const order: PayoutOrder = {
        payoutId: `po_${randomUUID().slice(0, 8)}`,
        idempotencyKey: input.idempotencyKey,
        settlementId: input.settlementId,
        beneficiaryIban: input.beneficiaryIban,
        amountCents: input.amountCents,
        currency: input.currency,
        status: "queued",
        attempts: 0,
        createdAt: new Date().toISOString(),
      };
      this.mem.set(order.payoutId, order);
      this.memByKey.set(order.idempotencyKey, order.payoutId);
      return { ok: true, value: order };
    }

    const existingRows = await this.pg.query<Record<string, unknown>>(
      "SELECT * FROM payout_outbox WHERE idempotency_key = $1",
      [input.idempotencyKey],
    );
    if (existingRows[0]) {
      const existing = mapRow(existingRows[0]);
      if (existing.amountCents !== input.amountCents || existing.settlementId !== input.settlementId) {
        return { ok: false, error: { kind: "idempotency_conflict", key: input.idempotencyKey } };
      }
      return { ok: true, value: existing };
    }
    const payoutId = `po_${randomUUID().slice(0, 8)}`;
    const ins = await this.pg.query<Record<string, unknown>>(
      `INSERT INTO payout_outbox (payout_id, idempotency_key, settlement_id, beneficiary_iban, amount_cents, currency, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'queued') RETURNING *`,
      [payoutId, input.idempotencyKey, input.settlementId, input.beneficiaryIban, input.amountCents, input.currency],
    );
    return { ok: true, value: mapRow(ins[0]!) };
  }

  async confirm(payoutId: string): Promise<Result<PayoutOrder, EnterpriseError>> {
    if (!this.pg) {
      const cur = this.mem.get(payoutId);
      if (!cur) return { ok: false, error: { kind: "payout_not_found", payoutId } };
      const updated: PayoutOrder = { ...cur, status: "confirmed" };
      this.mem.set(payoutId, updated);
      return { ok: true, value: updated };
    }
    const rows = await this.pg.query<Record<string, unknown>>(
      "UPDATE payout_outbox SET status = 'confirmed' WHERE payout_id = $1 RETURNING *",
      [payoutId],
    );
    if (!rows[0]) return { ok: false, error: { kind: "payout_not_found", payoutId } };
    return { ok: true, value: mapRow(rows[0]) };
  }

  async list(): Promise<readonly PayoutOrder[]> {
    if (!this.pg) return [...this.mem.values()];
    const rows = await this.pg.query<Record<string, unknown>>(
      "SELECT * FROM payout_outbox ORDER BY created_at ASC",
    );
    return rows.map(mapRow);
  }

  async markDispatchedMemory(limit: number): Promise<readonly PayoutOrder[]> {
    const out: PayoutOrder[] = [];
    for (const [id, order] of this.mem.entries()) {
      if (order.status === "queued" && out.length < limit) {
        const next: PayoutOrder = { ...order, status: "dispatched", attempts: order.attempts + 1 };
        this.mem.set(id, next);
        out.push(next);
      }
    }
    return out;
  }

  getPg(): PgTxRunner | undefined {
    return this.pg;
  }
}
