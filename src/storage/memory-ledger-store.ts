import crypto from "node:crypto";
import type { CreateAccountInput, LedgerStore } from "../contracts/ledger-store.js";
import type {
  Account,
  AccountId,
  LedgerEntry,
  Result,
  TransferReceipt,
  TransferRequest,
} from "../contracts/types.js";

export class MemoryLedgerStore implements LedgerStore {
  private readonly accounts = new Map<string, Account>();
  private readonly entries: LedgerEntry[] = [];
  private readonly receipts = new Map<string, { req: TransferRequest; receipt: TransferReceipt }>();
  private seq = 0;

  async createAccount(input: CreateAccountInput): Promise<Account> {
    const existing = this.accounts.get(input.id);
    if (existing) return existing;
    const acc: Account = {
      id: input.id,
      name: input.name,
      currency: input.currency,
      allowNegative: input.allowNegative,
      createdAt: new Date().toISOString(),
    };
    this.accounts.set(acc.id, acc);
    return acc;
  }

  async getAccount(id: AccountId): Promise<Account | null> {
    return this.accounts.get(id) ?? null;
  }

  async getBalanceCents(id: AccountId): Promise<Result<number>> {
    if (!this.accounts.has(id)) {
      return { ok: false, error: { kind: "account_not_found", accountId: id } };
    }
    let sum = 0;
    for (const e of this.entries) {
      if (e.accountId === id) sum += e.deltaCents;
    }
    return { ok: true, value: sum };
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
      if (!same) {
        return { ok: false, error: { kind: "idempotency_conflict", key: req.idempotencyKey } };
      }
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
    const bal = await this.getBalanceCents(req.fromAccount);
    if (!bal.ok) return bal;
    if (!from.allowNegative && bal.value < req.amountCents) {
      return {
        ok: false,
        error: {
          kind: "insufficient_funds",
          accountId: req.fromAccount,
          availableCents: bal.value,
          requestedCents: req.amountCents,
        },
      };
    }
    const transferId = `tx_${crypto.randomBytes(8).toString("hex")}`;
    const postedAt = new Date().toISOString();
    this.entries.push(
      {
        seq: ++this.seq,
        transferId,
        accountId: req.fromAccount,
        deltaCents: -req.amountCents,
        currency: req.currency,
        memo: req.memo,
        postedAt,
      },
      {
        seq: ++this.seq,
        transferId,
        accountId: req.toAccount,
        deltaCents: req.amountCents,
        currency: req.currency,
        memo: req.memo,
        postedAt,
      },
    );
    const receipt: TransferReceipt = {
      transferId,
      idempotencyKey: req.idempotencyKey,
      fromAccount: req.fromAccount,
      toAccount: req.toAccount,
      amountCents: req.amountCents,
      currency: req.currency,
      postedAt,
      replayed: false,
    };
    this.receipts.set(req.idempotencyKey, { req, receipt });
    return { ok: true, value: receipt };
  }

  async listEntries(id: AccountId): Promise<readonly LedgerEntry[]> {
    return this.entries.filter((e) => e.accountId === id);
  }
}
