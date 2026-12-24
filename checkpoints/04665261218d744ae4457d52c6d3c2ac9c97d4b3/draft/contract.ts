// Projected ledger-holds v2 (HOLD-3): adds capturePartial(holdId, captureCents)
export interface PartialCaptureProjection {
  capturePartial(holdId: string, captureCents: number): Promise<unknown>;
}
