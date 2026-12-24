import { randomUUID } from "node:crypto";
import type { CurrencyCode, Result } from "../contracts/types.js";
import type { Clock, EnterpriseError, FxQuote, QuoteId } from "../contracts/enterprise-types.js";
import type { PgTxRunner } from "../infra-pg/contract.js";
import type { CreateQuoteInput } from "./contract.js";

export class FxQuoteStore {
  private readonly mem = new Map<string, FxQuote>();

  constructor(
    private readonly clock: Clock,
    private readonly pg?: PgTxRunner,
  ) {}

  async create(input: CreateQuoteInput): Promise<FxQuote> {
    const quoteId = `q_${randomUUID().slice(0, 8)}` as QuoteId;
    const expiresAt = new Date(this.clock.now().getTime() + input.ttlSeconds * 1000).toISOString();
    const quote: FxQuote = {
      quoteId,
      fromCurrency: input.fromCurrency,
      toCurrency: input.toCurrency,
      rateMicros: input.rateMicros,
      spreadBps: input.spreadBps,
      expiresAt,
    };
    if (!this.pg) {
      this.mem.set(quoteId, quote);
      return quote;
    }
    await this.pg.query(
      `INSERT INTO fx_quotes (quote_id, from_currency, to_currency, rate_micros, spread_bps, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [quote.quoteId, quote.fromCurrency, quote.toCurrency, quote.rateMicros, quote.spreadBps, quote.expiresAt],
    );
    return quote;
  }

  async getValid(quoteId: QuoteId): Promise<Result<FxQuote, EnterpriseError>> {
    let q: FxQuote | undefined;
    if (!this.pg) {
      q = this.mem.get(quoteId);
    } else {
      const rows = await this.pg.query<Record<string, unknown>>(
        "SELECT quote_id, from_currency, to_currency, rate_micros, spread_bps, expires_at FROM fx_quotes WHERE quote_id = $1",
        [quoteId],
      );
      const r = rows[0];
      if (r) {
        q = {
          quoteId: String(r.quote_id) as QuoteId,
          fromCurrency: String(r.from_currency) as CurrencyCode,
          toCurrency: String(r.to_currency) as CurrencyCode,
          rateMicros: Number(r.rate_micros),
          spreadBps: Number(r.spread_bps),
          expiresAt: new Date(String(r.expires_at)).toISOString(),
        };
      }
    }
    if (!q) return { ok: false, error: { kind: "quote_not_found", quoteId } };
    if (Date.parse(q.expiresAt) <= this.clock.now().getTime()) {
      return { ok: false, error: { kind: "quote_expired", quoteId, expiredAt: q.expiresAt } };
    }
    return { ok: true, value: q };
  }
}
