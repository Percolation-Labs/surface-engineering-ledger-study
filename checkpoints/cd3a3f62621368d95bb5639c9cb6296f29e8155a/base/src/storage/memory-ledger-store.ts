import crypto from "node:crypto";
import type { CreateAccountInput, LedgerStore, PlaceHoldRequest } from "../contracts/ledger-store.js";
import type {
  Account,
  AccountId,
  Hold,
  LedgerEntry,
  Result,
  TransferReceipt,
  TransferRequest,
} from "../contracts/types.js";
import { asIdempotencyKey } from "../contracts/types.js";

export class MemoryLedgerStore implements LedgerStore {
  private readonly accounts = new Map<string, Account>();
  private readonly entries: LedgerEntry[] = [];
  private readonly receipts = new Map<string, { req: TransferRequest; receipt: TransferReceipt }>();
  private readonly holds = new Map<string, Hold>();
  private readonly holdsByKey = new Map<string, string>();
  private seq = 0;

  async createAccount(input: CreateAccountInput): Promise<Account> {
    const existing = this.accounts.get(input.id);
    if (existing) return existing;
    const acc: Account = { ...input, createdAt: new Date().toISOString() };
    this.accounts.set(acc.id, acc);
    return acc;
  }

  async getAccount(id: AccountId): Promise<Account | null> {
    return this.accounts.get(id) ?? null;
  }

  private balanceSync(id: string): number {
    let sum = 0;
    for (const e of this.entries) if (e.accountId === id) sum += e.deltaCents;
    return sum;
  }

  private availableSync(id: string): number {
    let openHolds = 0;
    for (const h of this.holds.values()) {
      if (h.accountId === id && h.status === "open") openHolds += h.amountCents;
    }
    return this.balanceSync(id) - openHolds;
  }

  async getBalanceCents(id: AccountId): Promise<Result<number>> {
    if (!this.accounts.has(id)) return { ok: false, error: { kind: "account_not_found", accountId: id } };
    return { ok: true, value: this.balanceSync(id) };
  }

  async getAvailableBalanceCents(id: AccountId): Promise<Result<number>> {
    if (!this.accounts.has(id)) return { ok: false, error: { kind: "account_not_found", accountId: id } };
    return { ok: true, value: this.availableSync(id) };
  }

  async postTransfer(req: TransferRequest): Promise<Result<TransferReceipt>> {
    if (!Number.isInteger(req.amountCents) || req.amountCents <= 0) {
      return { ok: false, error: { kind: "invalid_amount", amountCents: req.amountCents } };
    }
    if (req.fromAccount === req.toAccount) {
      return { ok: false, error: { kind: "same_account", accountId: req.fromAccount } };
    }
    const prior = this.receipts.get(req.idempotencyKey);
    if (prior) {
      const same =
        prior.req.fromAccount === req.fromAccount &&
        prior.req.toAccount === req.toAccount &&
        prior.req.amountCents === req.amountCents &&
        prior.req.currency === req.currency;
      if (!same) return { ok: false, error: { kind: "idempotency_conflict", key: req.idempotencyKey } };
      return { ok: true, value: { ...prior.receipt, replayed: true } };
    }
    const from = this.accounts.get(req.fromAccount);
    if (!from) return { ok: false, error: { kind: "account_not_found", accountId: req.fromAccount } };
    const to = this.accounts.get(req.toAccount);
    if (!to) return { ok: false, error: { kind: "account_not_found", accountId: req.toAccount } };
    if (from.currency !== req.currency) {
      return { ok: false, error: { kind: "currency_mismatch", expected: from.currency, actual: req.currency } };
    }
    if (to.currency !== req.currency) {
      return { ok: false, error: { kind: "currency_mismatch", expected: to.currency, actual: req.currency } };
    }
    const avail = this.availableSync(req.fromAccount);
    if (!from.allowNegative && avail < req.amountCents) {
      return {
        ok: false,
        error: { kind: "insufficient_funds", accountId: req.fromAccount, availableCents: avail, requestedCents: req.amountCents },
      };
    }
    return { ok: true, value: this.commitTransfer(req) };
  }

  private commitTransfer(req: TransferRequest): TransferReceipt {
    const transferId = `tx_${crypto.randomBytes(8).toString("hex")}`;
    const postedAt = new Date().toISOString();
    this.entries.push(
      { seq: ++this.seq, transferId, accountId: req.fromAccount, deltaCents: -req.amountCents, currency: req.currency, memo: req.memo, postedAt },
      { seq: ++this.seq, transferId, accountId: req.toAccount, deltaCents: req.amountCents, currency: req.currency, memo: req.memo, postedAt },
    );
    const receipt: TransferReceipt = {
      transferId, idempotencyKey: req.idempotencyKey, fromAccount: req.fromAccount,
      toAccount: req.toAccount, amountCents: req.amountCents, currency: req.currency, postedAt, replayed: false,
    };
    this.receipts.set(req.idempotencyKey, { req, receipt });
    return receipt;
  }

  async placeHold(req: PlaceHoldRequest): Promise<Result<Hold>> {
    if (!Number.isInteger(req.amountCents) || req.amountCents <= 0) {
      return { ok: false, error: { kind: "invalid_amount", amountCents: req.amountCents } };
    }
    if (req.accountId === req.destinationAccount) {
      return { ok: false, error: { kind: "same_account", accountId: req.accountId } };
    }
    const existingId = this.holdsByKey.get(req.idempotencyKey);
    if (existingId) {
      const h = this.holds.get(existingId)!;
      const same = h.accountId === req.accountId && h.destinationAccount === req.destinationAccount && h.amountCents === req.amountCents && h.currency === req.currency;
      return same ? { ok: true, value: h } : { ok: false, error: { kind: "idempotency_conflict", key: req.idempotencyKey } };
    }
    const from = this.accounts.get(req.accountId);
    if (!from) return { ok: false, error: { kind: "account_not_found", accountId: req.accountId } };
    const to = this.accounts.get(req.destinationAccount);
    if (!to) return { ok: false, error: { kind: "account_not_found", accountId: req.destinationAccount } };
    if (from.currency !== req.currency) return { ok: false, error: { kind: "currency_mismatch", expected: from.currency, actual: req.currency } };
    if (to.currency !== req.currency) return { ok: false, error: { kind: "currency_mismatch", expected: to.currency, actual: req.currency } };
    const avail = this.availableSync(req.accountId);
    if (!from.allowNegative && avail < req.amountCents) {
      return { ok: false, error: { kind: "insufficient_funds", accountId: req.accountId, availableCents: avail, requestedCents: req.amountCents } };
    }
    const hold: Hold = {
      holdId: `hold_${crypto.randomBytes(8).toString("hex")}`,
      idempotencyKey: req.idempotencyKey, accountId: req.accountId, destinationAccount: req.destinationAccount,
      amountCents: req.amountCents, currency: req.currency, status: "open", memo: req.memo, createdAt: new Date().toISOString(),
    };
    this.holds.set(hold.holdId, hold);
    this.holdsByKey.set(req.idempotencyKey, hold.holdId);
    return { ok: true, value: hold };
  }

  async captureHold(holdId: string): Promise<Result<TransferReceipt>> {
    const h = this.holds.get(holdId);
    if (!h) return { ok: false, error: { kind: "hold_not_found", holdId } };
    if (h.status !== "open") return { ok: false, error: { kind: "hold_already_settled", holdId, status: h.status } };
    this.holds.set(holdId, { ...h, status: "captured" });
    return {
      ok: true,
      value: this.commitTransfer({
        idempotencyKey: asIdempotencyKey(`capture:${holdId}`),
        fromAccount: h.accountId, toAccount: h.destinationAccount,
        amountCents: h.amountCents, currency: h.currency, memo: h.memo,
      }),
    };
  }

  async releaseHold(holdId: string): Promise<Result<Hold>> {
    const h = this.holds.get(holdId);
    if (!h) return { ok: false, error: { kind: "hold_not_found", holdId } };
    if (h.status !== "open") return { ok: false, error: { kind: "hold_already_settled", holdId, status: h.status } };
    const next: Hold = { ...h, status: "released" };
    this.holds.set(holdId, next);
    return { ok: true, value: next };
  }

  async listEntries(id: AccountId): Promise<readonly LedgerEntry[]> {
    return this.entries.filter((e) => e.accountId === id);
  }

  async listEntriesByWindow(id: AccountId, fromIso: string, toIso: string): Promise<readonly LedgerEntry[]> {
    const lo = Date.parse(fromIso);
    const hi = Date.parse(toIso);
    return this.entries.filter((e) => {
      if (e.accountId !== id) return false;
      const t = Date.parse(e.postedAt);
      return t >= lo && t <= hi;
    });
  }
}
