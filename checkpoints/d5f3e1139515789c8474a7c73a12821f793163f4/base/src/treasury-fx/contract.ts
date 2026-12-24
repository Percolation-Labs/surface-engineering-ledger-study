import type { CurrencyCode, Result } from "../contracts/types.js";
import type { EnterpriseError, FxQuote, QuoteId } from "../contracts/enterprise-types.js";

/**
 * Tier 3 Foreign Exchange Engine Surface (v1: FX-1).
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
}
