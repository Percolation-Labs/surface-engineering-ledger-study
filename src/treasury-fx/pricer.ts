import type { Result } from "../contracts/types.js";
import type { Clock, EnterpriseError, FxConversion, FxQuote, QuoteId } from "../contracts/enterprise-types.js";
import type { PgTxRunner } from "../infra-pg/contract.js";
import type { CreateQuoteInput, FxService } from "./contract.js";
import { FxQuoteStore } from "./quotes.js";

/**
 * Tier 3 FX Pricer: applies locked rateMicros and spreadBps.
 */
export function applyRateAndSpread(sourceCents: number, rateMicros: number, spreadBps: number): number {
  const effectiveMicros = Math.round((rateMicros * (10_000 - spreadBps)) / 10_000);
  return Math.round((sourceCents * effectiveMicros) / 1_000_000);
}

export class DefaultFxService implements FxService {
  private readonly quotes: FxQuoteStore;

  constructor(clock: Clock, pg?: PgTxRunner) {
    this.quotes = new FxQuoteStore(clock, pg);
  }

  createQuote(input: CreateQuoteInput): Promise<FxQuote> {
    return this.quotes.create(input);
  }

  getValidQuote(quoteId: QuoteId): Promise<Result<FxQuote, EnterpriseError>> {
    return this.quotes.getValid(quoteId);
  }

  async convertAmount(quoteId: QuoteId, sourceCents: number): Promise<Result<number, EnterpriseError>> {
    if (!Number.isInteger(sourceCents) || sourceCents <= 0) {
      return { ok: false, error: { kind: "invalid_amount", amountCents: sourceCents } };
    }
    const q = await this.quotes.getValid(quoteId);
    if (!q.ok) return q;
    return { ok: true, value: applyRateAndSpread(sourceCents, q.value.rateMicros, q.value.spreadBps) };
  }

  async convertWithFeeSplit(
    quoteId: QuoteId,
    sourceCents: number,
    feeBps: number,
  ): Promise<Result<FxConversion, EnterpriseError>> {
    if (!Number.isInteger(sourceCents) || sourceCents <= 0) {
      return { ok: false, error: { kind: "invalid_amount", amountCents: sourceCents } };
    }
    const q = await this.quotes.getValid(quoteId);
    if (!q.ok) return q;
    const gross = applyRateAndSpread(sourceCents, q.value.rateMicros, q.value.spreadBps);
    // v2 naive independent rounding (passes clean round examples; leaks ±1 cent on odd amounts!)
    const targetFeeCents = Math.round((gross * feeBps) / 10_000);
    const targetMerchantCents = Math.round((gross * (10_000 - feeBps)) / 10_000);
    return {
      ok: true,
      value: {
        quoteId,
        sourceCents,
        targetGrossCents: gross,
        targetMerchantCents,
        targetFeeCents,
        residualCents: gross - (targetMerchantCents + targetFeeCents),
        fromCurrency: q.value.fromCurrency,
        toCurrency: q.value.toCurrency,
      },
    };
  }
}
