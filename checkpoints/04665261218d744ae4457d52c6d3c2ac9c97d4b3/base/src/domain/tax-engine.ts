/**
 * TAX-1: Deterministic jurisdiction tax calculator in minor units.
 */
const TAX_BPS: Record<"US" | "EU" | "UK", number> = {
  US: 825,  // 8.25%
  EU: 2000, // 20.00% VAT
  UK: 2000, // 20.00% VAT
};

export function computeTaxCents(subtotalCents: number, jurisdiction: "US" | "EU" | "UK"): number {
  return Math.round((subtotalCents * TAX_BPS[jurisdiction]) / 10_000);
}
