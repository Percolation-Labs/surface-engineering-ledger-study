import type { CurrencyCode } from "../contracts/types.js";

/**
 * Legacy manual CSV wire export (deprecated once payout-rail outbox is live).
 */
export interface ManualWireRow {
  readonly reference: string;
  readonly iban: string;
  readonly amountCents: number;
  readonly currency: CurrencyCode;
}

export function formatManualWireCsv(rows: readonly ManualWireRow[]): string {
  const header = "reference,iban,amount_cents,currency";
  const body = rows.map((r) => `${r.reference},${r.iban},${r.amountCents},${r.currency}`);
  return [header, ...body].join("\n");
}
