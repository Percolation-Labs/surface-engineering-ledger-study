import type { AccountId, Result } from "../contracts/types.js";
import type { EnterpriseError } from "../contracts/enterprise-types.js";
import type { PgTxRunner } from "../infra-pg/contract.js";

export class VelocityLimitTracker {
  private readonly defaultLimitCents: number;
  private readonly memSpent = new Map<string, number>();

  constructor(
    defaultLimitCents = 5_000_000,
    private readonly pg?: PgTxRunner,
  ) {
    this.defaultLimitCents = defaultLimitCents;
  }

  async checkAndReserve(
    accountId: AccountId,
    amountCents: number,
  ): Promise<Result<{ approved: true }, EnterpriseError>> {
    if (!this.pg) {
      const current = this.memSpent.get(accountId) ?? 0;
      if (current + amountCents > this.defaultLimitCents) {
        return {
          ok: false,
          error: {
            kind: "velocity_limit_exceeded",
            accountId,
            limitCents: this.defaultLimitCents,
          },
        };
      }
      this.memSpent.set(accountId, current + amountCents);
      return { ok: true, value: { approved: true } };
    }

    return this.pg.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO compliance_limits (account_id, max_window_cents, spent_cents)
         VALUES ($1, $2, 0) ON CONFLICT (account_id) DO NOTHING`,
        [accountId, this.defaultLimitCents],
      );
      const row = await client.query(
        "SELECT max_window_cents, spent_cents FROM compliance_limits WHERE account_id = $1 FOR UPDATE",
        [accountId],
      );
      const maxCents = Number(row.rows[0].max_window_cents);
      const spent = Number(row.rows[0].spent_cents);
      if (spent + amountCents > maxCents) {
        return {
          ok: false as const,
          error: { kind: "velocity_limit_exceeded" as const, accountId, limitCents: maxCents },
        };
      }
      await client.query(
        "UPDATE compliance_limits SET spent_cents = spent_cents + $2, updated_at = now() WHERE account_id = $1",
        [accountId, amountCents],
      );
      return { ok: true as const, value: { approved: true as const } };
    });
  }
}
