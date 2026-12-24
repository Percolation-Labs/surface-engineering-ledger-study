import type { LedgerStore } from "../contracts/ledger-store.js";
import type { Hold, Result, TransferReceipt } from "../contracts/types.js";
import type { Clock, EnterpriseError } from "../contracts/enterprise-types.js";
import type { PgTxRunner } from "../infra-pg/contract.js";
import type { HoldAllocationRequest, HoldAllocator, ManagedHold } from "./contract.js";

export class DefaultHoldAllocator implements HoldAllocator {
  private readonly managed = new Map<string, ManagedHold>();

  constructor(
    private readonly store: LedgerStore,
    private readonly clock: Clock,
    private readonly pg?: PgTxRunner,
  ) {}

  private async logEvent(holdId: string, kind: string, amountCents: number): Promise<void> {
    if (!this.pg) return;
    await this.pg.query(
      "INSERT INTO hold_audit_events (hold_id, event_kind, amount_cents) VALUES ($1, $2, $3)",
      [holdId, kind, amountCents],
    );
  }

  async authorize(req: HoldAllocationRequest): Promise<Result<ManagedHold, EnterpriseError>> {
    const res = await this.store.placeHold({
      idempotencyKey: req.idempotencyKey,
      accountId: req.accountId,
      destinationAccount: req.destinationAccount,
      amountCents: req.amountCents,
      currency: req.currency,
      memo: req.memo,
    });
    if (!res.ok) return res;
    const expiresAt = new Date(this.clock.now().getTime() + req.ttlSeconds * 1000).toISOString();
    const managed: ManagedHold = { ...res.value, expiresAt };
    this.managed.set(managed.holdId, managed);
    await this.logEvent(managed.holdId, "authorized", managed.amountCents);
    return { ok: true, value: managed };
  }

  async captureFull(holdId: string): Promise<Result<TransferReceipt, EnterpriseError>> {
    const res = await this.store.captureHold(holdId);
    if (!res.ok) return res;
    const prev = this.managed.get(holdId);
    if (prev) this.managed.set(holdId, { ...prev, status: "captured" });
    await this.logEvent(holdId, "captured", res.value.amountCents);
    return res;
  }

  async capturePartial(holdId: string, captureCents: number): Promise<Result<TransferReceipt, EnterpriseError>> {
    const hold = this.managed.get(holdId);
    if (!hold) return { ok: false, error: { kind: "hold_not_found", holdId } };
    if (hold.status !== "open") {
      return { ok: false, error: { kind: "hold_already_settled", holdId, status: hold.status } };
    }
    if (!Number.isInteger(captureCents) || captureCents <= 0 || captureCents > hold.amountCents) {
      return {
        ok: false,
        error: { kind: "invalid_capture_amount", requestedCents: captureCents, holdCents: hold.amountCents },
      };
    }
    if (captureCents === hold.amountCents) {
      return this.captureFull(holdId);
    }
    const rel = await this.store.releaseHold(holdId);
    if (!rel.ok) return rel;
    const posted = await this.store.postTransfer({
      idempotencyKey: `${holdId}:partial` as never,
      fromAccount: hold.accountId,
      toAccount: hold.destinationAccount,
      amountCents: captureCents,
      currency: hold.currency,
      memo: `partial_capture:${hold.memo}`,
    });
    if (!posted.ok) return posted;
    this.managed.set(holdId, { ...hold, status: "captured" });
    await this.logEvent(holdId, "partial_captured", captureCents);
    return posted;
  }

  async release(holdId: string): Promise<Result<Hold, EnterpriseError>> {
    const res = await this.store.releaseHold(holdId);
    if (!res.ok) return res;
    const prev = this.managed.get(holdId);
    if (prev) this.managed.set(holdId, { ...prev, status: "released" });
    await this.logEvent(holdId, "released", res.value.amountCents);
    return res;
  }

  listOpenHolds(): readonly ManagedHold[] {
    return [...this.managed.values()].filter((h) => h.status === "open");
  }
}
