import type { CurrencyCode, Result } from "../contracts/types.js";
import type { EnterpriseError, FxConversion, FxQuote, QuoteId } from "../contracts/enterprise-types.js";

/**
 * Tier 3 Foreign Exchange Engine Surface (v3: FX-1, FX-2, FX-3).
 * Owns table: fx_quotes.
 *
 * Logical promises:
 * - FX-1: Expired quotes fail closed (quote_expired).
 * - FX-2: convertWithFeeSplit returns targetGrossCents, targetMerchantCents, targetFeeCents.
 * - FX-3 (added after Tier-5 reconciliation escape): Exact minor-unit conservation —
 *   targetMerchantCents + targetFeeCents === targetGrossCents and residualCents === 0 for all inputs.
 */
export interface CreateQuoteInput {
  readonly fromCurrency: CurrencyCode;
  readonly toCurrency: CurrencyCode;
  readonly rateMicros: number;
  readonly spreadBps: number;
  readonly ttlSeconds: number;
}

export interface FxService {
  createQuote(input: CreateQuoteInput): Promise<FxQuote>;
  getValidQuote(quoteId: QuoteId): Promise<Result<FxQuote, EnterpriseError>>;
  convertAmount(quoteId: QuoteId, sourceCents: number): Promise<Result<number, EnterpriseError>>;
  /** FX-2: converts source minor units and splits merchant payout + platform fee. */
  convertWithFeeSplit(
    quoteId: QuoteId,
    sourceCents: number,
    feeBps: number,
  ): Promise<Result<FxConversion, EnterpriseError>>;
}
