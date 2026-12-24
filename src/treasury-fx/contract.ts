import type { CurrencyCode, Result } from "../contracts/types.js";
import type { EnterpriseError, FxConversion, FxQuote, QuoteId } from "../contracts/enterprise-types.js";

/**
 * Tier 3 Foreign Exchange Engine Surface (v2: FX-1, FX-2).
 * Owns table: fx_quotes.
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
