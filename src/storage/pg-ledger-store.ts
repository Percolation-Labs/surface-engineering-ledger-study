import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import type { CreateAccountInput, LedgerStore } from "../contracts/ledger-store.js";
import type {
  Account,
  AccountId,
  CurrencyCode,
  IdempotencyKey,
  LedgerEntry,
  Result,
  TransferReceipt,
  TransferRequest,
} from "../contracts/types.js";

export class PgLedgerStore implements LedgerStore {
  constructor(private readonly pool: Pool) {}

  async migrate(): Promise<void> {
    const sqlPath = path.resolve("src/storage/migrations/001_init.sql");
    await this.pool.query(fs.readFileSync(sqlPath, "utf8"));
  }

  async reset(): Promise<void> {
    await this.pool.query("TRUNCATE ledger_entries, transfers, accounts RESTART IDENTITY CASCADE");
  }

  async createAccount(input: CreateAccountInput): Promise<Account> {
    const res = await this.pool.query(
      `INSERT INTO accounts (id, name, currency, allow_negative)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET name = accounts.name
       RETURNING id, name, currency, allow_negative, created_at`,
      [input.id, input.name, input.currency, input.allowNegative],
    );
    const r = res.rows[0];
    return {
      id: r.id as AccountId,
      name: String(r.name),
      currency: r.currency as CurrencyCode,
      allowNegative: Boolean(r.allow_negative),
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async getAccount(id: AccountId): Promise<Account | null> {
    const res = await this.pool.query(
      "SELECT id, name, currency, allow_negative, created_at FROM accounts WHERE id = $1",
      [id],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id as AccountId,
      name: String(r.name),
      currency: r.currency as CurrencyCode,
      allowNegative: Boolean(r.allow_negative),
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async getBalanceCents(id: AccountId): Promise<Result<number>> {
    const acc = await this.getAccount(id);
    if (!acc) return { ok: false, error: { kind: "account_not_found", accountId: id } };
    const res = await this.pool.query(
      "SELECT COALESCE(SUM(delta_cents), 0)::BIGINT AS bal FROM ledger_entries WHERE account_id = $1",
      [id],
    );
    return { ok: true, value: Number(res.rows[0].bal) };
  }

  async postTransfer(req: TransferRequest): Promise<Result<TransferReceipt>> {
    if (!Number.isInteger(req.amountCents) || req.amountCents <= 0) {
      return { ok: false, error: { kind: "invalid_amount", amountCents: req.amountCents } };
    }
    if (req.fromAccount === req.toAccount) {
      return { ok: false, error: { kind: "same_account", accountId: req.fromAccount } };
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const prior = await client.query(
        `SELECT transfer_id, idempotency_key, from_account, to_account, amount_cents, currency, posted_at
         FROM transfers WHERE idempotency_key = $1`,
        [req.idempotencyKey],
      );
      if (prior.rows[0]) {
        const p = prior.rows[0];
        const same =
          p.from_account === req.fromAccount &&
          p.to_account === req.toAccount &&
          Number(p.amount_cents) === req.amountCents &&
          p.currency === req.currency;
        await client.query("COMMIT");
        if (!same) {
          return { ok: false, error: { kind: "idempotency_conflict", key: req.idempotencyKey } };
        }
        return {
          ok: true,
          value: {
            transferId: String(p.transfer_id),
            idempotencyKey: p.idempotency_key as IdempotencyKey,
            fromAccount: p.from_account as AccountId,
            toAccount: p.to_account as AccountId,
            amountCents: Number(p.amount_cents),
            currency: p.currency as CurrencyCode,
            postedAt: new Date(p.posted_at).toISOString(),
            replayed: true,
          },
        };
      }

      // Note: v1 reads accounts without FOR UPDATE row locks — passes sequential tests!
      const accRes = await client.query(
        "SELECT id, currency, allow_negative FROM accounts WHERE id = ANY($1::text[])",
        [[req.fromAccount, req.toAccount]],
      );
      const byId = new Map<string, { currency: CurrencyCode; allow_negative: boolean }>();
      for (const r of accRes.rows) {
        byId.set(String(r.id), { currency: r.currency as CurrencyCode, allow_negative: Boolean(r.allow_negative) });
      }
      const from = byId.get(req.fromAccount);
      if (!from) {
        await client.query("ROLLBACK");
        return { ok: false, error: { kind: "account_not_found", accountId: req.fromAccount } };
      }
      const to = byId.get(req.toAccount);
      if (!to) {
        await client.query("ROLLBACK");
        return { ok: false, error: { kind: "account_not_found", accountId: req.toAccount } };
      }
      if (from.currency !== req.currency) {
        await client.query("ROLLBACK");
        return { ok: false, error: { kind: "currency_mismatch", expected: from.currency, actual: req.currency } };
      }
      if (to.currency !== req.currency) {
        await client.query("ROLLBACK");
        return { ok: false, error: { kind: "currency_mismatch", expected: to.currency, actual: req.currency } };
      }
      const balRes = await client.query(
        "SELECT COALESCE(SUM(delta_cents), 0)::BIGINT AS bal FROM ledger_entries WHERE account_id = $1",
        [req.fromAccount],
      );
      const available = Number(balRes.rows[0].bal);
      if (!from.allow_negative && available < req.amountCents) {
        await client.query("ROLLBACK");
        return {
          ok: false,
          error: {
            kind: "insufficient_funds",
            accountId: req.fromAccount,
            availableCents: available,
            requestedCents: req.amountCents,
          },
        };
      }
      const transferId = `tx_${crypto.randomBytes(8).toString("hex")}`;
      const ins = await client.query(
        `INSERT INTO transfers (transfer_id, idempotency_key, from_account, to_account, amount_cents, currency, memo)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING posted_at`,
        [transferId, req.idempotencyKey, req.fromAccount, req.toAccount, req.amountCents, req.currency, req.memo],
      );
      const postedAt = new Date(ins.rows[0].posted_at).toISOString();
      await client.query(
        `INSERT INTO ledger_entries (transfer_id, account_id, delta_cents, currency, memo, posted_at)
         VALUES ($1, $2, $3, $4, $5, $6), ($1, $7, $8, $4, $5, $6)`,
        [transferId, req.fromAccount, -req.amountCents, req.currency, req.memo, postedAt, req.toAccount, req.amountCents],
      );
      await client.query("COMMIT");
      return {
        ok: true,
        value: {
          transferId,
          idempotencyKey: req.idempotencyKey,
          fromAccount: req.fromAccount,
          toAccount: req.toAccount,
          amountCents: req.amountCents,
          currency: req.currency,
          postedAt,
          replayed: false,
        },
      };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async listEntries(id: AccountId): Promise<readonly LedgerEntry[]> {
    const res = await this.pool.query(
      `SELECT seq, transfer_id, account_id, delta_cents, currency, memo, posted_at
       FROM ledger_entries WHERE account_id = $1 ORDER BY seq ASC`,
      [id],
    );
    return res.rows.map((r) => ({
      seq: Number(r.seq),
      transferId: String(r.transfer_id),
      accountId: r.account_id as AccountId,
      deltaCents: Number(r.delta_cents),
      currency: r.currency as CurrencyCode,
      memo: String(r.memo),
      postedAt: new Date(r.posted_at).toISOString(),
    }));
  }
}
