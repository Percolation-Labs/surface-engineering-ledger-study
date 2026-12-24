// Projected treasury-fx v2 (FX-2): adds convertWithFeeSplit(quoteId, sourceCents, feeBps)
export interface FxSplitProjection {
  convertWithFeeSplit(quoteId: string, sourceCents: number, feeBps: number): Promise<unknown>;
}
