/**
 * SUB-1: exact integer mid-cycle proration.
 */
export function prorateCents(monthlyPriceCents: number, activeDays: number, totalDays: number): number {
  if (totalDays <= 0 || activeDays <= 0) return 0;
  if (activeDays >= totalDays) return monthlyPriceCents;
  return Math.round((monthlyPriceCents * activeDays) / totalDays);
}
