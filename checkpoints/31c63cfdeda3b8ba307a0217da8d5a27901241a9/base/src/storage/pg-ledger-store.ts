import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import type { CreateAccountInput, LedgerStore, PlaceHoldRequest } from "../contracts/ledger-store.js";
import type {
  Account,
  AccountId,
  CurrencyCode,
  Hold,
  IdempotencyKey,
  LedgerEntry,
  Result,
  TransferReceipt,
  TransferRequest,
} from "../contracts/types.js";
import { asIdempotencyKey } from "../contracts/types.js";

export class PgLedgerStore implements LedgerStore {
  constructor(private readonly pool: Pool) {}

  async migrate(): Promise<void> {
    for (const f of ["001_init.sql", "002_holds.sql", "003_balance_cache.sql"]) {
      await this.pool.query(fs.readFileSync(path.resolve("src/storage/migrations", f), "utf8"));
    }
  }

  async reset(): Promise<void> {
    await this.pool.query("TRUNCATE account_balances, holds, ledger_entries, transfers, accounts RESTART IDENTITY CASCADE");
  }

  async createAccount(input: CreateAccountInput): Promise<Account> {
    const res = await this.pool.query(
      `INSERT INTO accounts (id, name, currency, allow_negative)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET name = accounts.name
       RETURNING id, name, currency, allow_negative, created_at`,
      [input.id, input.name, input.currency, input.allowNegative],
    );
    await this.pool.query(
      "INSERT INTO account_balances (account_id, balance_cents) VALUES ($1, 0) ON CONFLICT (account_id) DO NOTHING",
      [input.id],
    );
    const r = res.rows[0];
    return {
      id: r.id as AccountId, name: String(r.name), currency: r.currency as CurrencyCode,
      allowNegative: Boolean(r.allow_negative), createdAt: new Date(r.created_at).toISOString(),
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
      id: r.id as AccountId, name: String(r.name), currency: r.currency as CurrencyCode,
      allowNegative: Boolean(r.allow_negative), createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async getBalanceCents(id: AccountId): Promise<Result<number>> {
    const res = await this.pool.query(
      "SELECT balance_cents AS bal FROM account_balances WHERE account_id = $1",
      [id],
    );
    if (!res.rows[0]) return { ok: false, error: { kind: "account_not_found", accountId: id } };
    return { ok: true, value: Number(res.rows[0].bal) };
  }

  async getAvailableBalanceCents(id: AccountId): Promise<Result<number>> {
    const posted = await this.getBalanceCents(id);
    if (!posted.ok) return posted;
    const hRes = await this.pool.query(
      "SELECT COALESCE(SUM(amount_cents), 0)::BIGINT AS held FROM holds WHERE account_id = $1 AND status = 'open'",
      [id],
    );
    return { ok: true, value: posted.value - Number(hRes.rows[0].held) };
  }

  private async availableInTx(client: PoolClient, id: string): Promise<number> {
    const b = await client.query("SELECT balance_cents AS bal FROM account_balances WHERE account_id = $1", [id]);
    const h = await client.query("SELECT COALESCE(SUM(amount_cents), 0)::BIGINT AS held FROM holds WHERE account_id = $1 AND status = 'open'", [id]);
    return Number(b.rows[0]?.bal ?? 0) - Number(h.rows[0].held);
  }

  private async insertTransferInTx(client: PoolClient, req: TransferRequest): Promise<TransferReceipt> {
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
    await client.query(
      "UPDATE account_balances SET balance_cents = balance_cents - $2, updated_at = NOW() WHERE account_id = $1",
      [req.fromAccount, req.amountCents],
    );
    await client.query(
      "UPDATE account_balances SET balance_cents = balance_cents + $2, updated_at = NOW() WHERE account_id = $1",
      [req.toAccount, req.amountCents],
    );
    return {
      transferId, idempotencyKey: req.idempotencyKey, fromAccount: req.fromAccount,
      toAccount: req.toAccount, amountCents: req.amountCents, currency: req.currency, postedAt, replayed: false,
    };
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
        "SELECT transfer_id, idempotency_key, from_account, to_account, amount_cents, currency, posted_at FROM transfers WHERE idempotency_key = $1",
        [req.idempotencyKey],
      );
      if (prior.rows[0]) {
        const p = prior.rows[0];
        const same = p.from_account === req.fromAccount && p.to_account === req.toAccount && Number(p.amount_cents) === req.amountCents && p.currency === req.currency;
        await client.query("COMMIT");
        if (!same) return { ok: false, error: { kind: "idempotency_conflict", key: req.idempotencyKey } };
        return {
          ok: true,
          value: {
            transferId: String(p.transfer_id), idempotencyKey: p.idempotency_key as IdempotencyKey,
            fromAccount: p.from_account as AccountId, toAccount: p.to_account as AccountId,
            amountCents: Number(p.amount_cents), currency: p.currency as CurrencyCode,
            postedAt: new Date(p.posted_at).toISOString(), replayed: true,
          },
        };
      }
      // STORE-4: serialize account mutations in canonical ID order to prevent double-spend and deadlocks.
      const accRes = await client.query(
        "SELECT id, currency, allow_negative FROM accounts WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE",
        [[req.fromAccount, req.toAccount]],
      );
      const byId = new Map<string, { currency: CurrencyCode; allow_negative: boolean }>();
      for (const r of accRes.rows) byId.set(String(r.id), { currency: r.currency as CurrencyCode, allow_negative: Boolean(r.allow_negative) });
      const from = byId.get(req.fromAccount);
      const to = byId.get(req.toAccount);
      if (!from) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "account_not_found", accountId: req.fromAccount } }; }
      if (!to) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "account_not_found", accountId: req.toAccount } }; }
      if (from.currency !== req.currency) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "currency_mismatch", expected: from.currency, actual: req.currency } }; }
      if (to.currency !== req.currency) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "currency_mismatch", expected: to.currency, actual: req.currency } }; }
      const available = await this.availableInTx(client, req.fromAccount);
      if (!from.allow_negative && available < req.amountCents) {
        await client.query("ROLLBACK");
        return { ok: false, error: { kind: "insufficient_funds", accountId: req.fromAccount, availableCents: available, requestedCents: req.amountCents } };
      }
      const receipt = await this.insertTransferInTx(client, req);
      await client.query("COMMIT");
      return { ok: true, value: receipt };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async placeHold(req: PlaceHoldRequest): Promise<Result<Hold>> {
    if (!Number.isInteger(req.amountCents) || req.amountCents <= 0) return { ok: false, error: { kind: "invalid_amount", amountCents: req.amountCents } };
    if (req.accountId === req.destinationAccount) return { ok: false, error: { kind: "same_account", accountId: req.accountId } };
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const prev = await client.query("SELECT * FROM holds WHERE idempotency_key = $1", [req.idempotencyKey]);
      if (prev.rows[0]) {
        const h = prev.rows[0];
        await client.query("COMMIT");
        const same = h.account_id === req.accountId && h.destination_account === req.destinationAccount && Number(h.amount_cents) === req.amountCents && h.currency === req.currency;
        return same ? { ok: true, value: this.mapHold(h) } : { ok: false, error: { kind: "idempotency_conflict", key: req.idempotencyKey } };
      }
      const accRes = await client.query(
        "SELECT id, currency, allow_negative FROM accounts WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE",
        [[req.accountId, req.destinationAccount]],
      );
      const byId = new Map<string, { currency: CurrencyCode; allow_negative: boolean }>();
      for (const r of accRes.rows) byId.set(String(r.id), { currency: r.currency as CurrencyCode, allow_negative: Boolean(r.allow_negative) });
      const from = byId.get(req.accountId);
      const to = byId.get(req.destinationAccount);
      if (!from) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "account_not_found", accountId: req.accountId } }; }
      if (!to) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "account_not_found", accountId: req.destinationAccount } }; }
      if (from.currency !== req.currency) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "currency_mismatch", expected: from.currency, actual: req.currency } }; }
      if (to.currency !== req.currency) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "currency_mismatch", expected: to.currency, actual: req.currency } }; }
      const available = await this.availableInTx(client, req.accountId);
      if (!from.allow_negative && available < req.amountCents) {
        await client.query("ROLLBACK");
        return { ok: false, error: { kind: "insufficient_funds", accountId: req.accountId, availableCents: available, requestedCents: req.amountCents } };
      }
      const holdId = `hold_${crypto.randomBytes(8).toString("hex")}`;
      const ins = await client.query(
        `INSERT INTO holds (hold_id, idempotency_key, account_id, destination_account, amount_cents, currency, status, memo)
         VALUES ($1, $2, $3, $4, $5, $6, 'open', $7) RETURNING *`,
        [holdId, req.idempotencyKey, req.accountId, req.destinationAccount, req.amountCents, req.currency, req.memo],
      );
      await client.query("COMMIT");
      return { ok: true, value: this.mapHold(ins.rows[0]) };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async captureHold(holdId: string): Promise<Result<TransferReceipt>> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query("SELECT * FROM holds WHERE hold_id = $1 FOR UPDATE", [holdId]);
      const h = res.rows[0];
      if (!h) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "hold_not_found", holdId } }; }
      if (h.status !== "open") { await client.query("ROLLBACK"); return { ok: false, error: { kind: "hold_already_settled", holdId, status: h.status } }; }
      await client.query("UPDATE holds SET status = 'captured' WHERE hold_id = $1", [holdId]);
      const receipt = await this.insertTransferInTx(client, {
        idempotencyKey: asIdempotencyKey(`capture:${holdId}`),
        fromAccount: h.account_id as AccountId, toAccount: h.destination_account as AccountId,
        amountCents: Number(h.amount_cents), currency: h.currency as CurrencyCode, memo: String(h.memo),
      });
      await client.query("COMMIT");
      return { ok: true, value: receipt };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async releaseHold(holdId: string): Promise<Result<Hold>> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query("SELECT * FROM holds WHERE hold_id = $1 FOR UPDATE", [holdId]);
      const h = res.rows[0];
      if (!h) { await client.query("ROLLBACK"); return { ok: false, error: { kind: "hold_not_found", holdId } }; }
      if (h.status !== "open") { await client.query("ROLLBACK"); return { ok: false, error: { kind: "hold_already_settled", holdId, status: h.status } }; }
      const upd = await client.query("UPDATE holds SET status = 'released' WHERE hold_id = $1 RETURNING *", [holdId]);
      await client.query("COMMIT");
      return { ok: true, value: this.mapHold(upd.rows[0]) };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async listEntries(id: AccountId): Promise<readonly LedgerEntry[]> {
    const res = await this.pool.query(
      "SELECT seq, transfer_id, account_id, delta_cents, currency, memo, posted_at FROM ledger_entries WHERE account_id = $1 ORDER BY seq ASC",
      [id],
    );
    return res.rows.map((r) => this.mapEntry(r));
  }

  async listEntriesByWindow(id: AccountId, fromIso: string, toIso: string): Promise<readonly LedgerEntry[]> {
    const res = await this.pool.query(
      `SELECT seq, transfer_id, account_id, delta_cents, currency, memo, posted_at
       FROM ledger_entries WHERE account_id = $1 AND posted_at >= $2::timestamptz AND posted_at <= $3::timestamptz
       ORDER BY seq ASC`,
      [id, fromIso, toIso],
    );
    return res.rows.map((r) => this.mapEntry(r));
  }

  private mapEntry(r: Record<string, unknown>): LedgerEntry {
    return {
      seq: Number(r.seq), transferId: String(r.transfer_id), accountId: r.account_id as AccountId,
      deltaCents: Number(r.delta_cents), currency: r.currency as CurrencyCode,
      memo: String(r.memo), postedAt: new Date(String(r.posted_at)).toISOString(),
    };
  }

  private mapHold(h: Record<string, unknown>): Hold {
    return {
      holdId: String(h.hold_id), idempotencyKey: h.idempotency_key as IdempotencyKey,
      accountId: h.account_id as AccountId, destinationAccount: h.destination_account as AccountId,
      amountCents: Number(h.amount_cents), currency: h.currency as CurrencyCode,
      status: h.status as "open" | "captured" | "released", memo: String(h.memo),
      createdAt: new Date(String(h.created_at)).toISOString(),
    };
  }
}
