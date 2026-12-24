import type { Result } from "../contracts/types.js";
import type { EnterpriseError } from "../contracts/enterprise-types.js";

const SANCTIONED_PATTERNS = [
  "sanctioned",
  "embargo",
  "blocked-entity",
  "shell-syndicate",
];

/**
 * COMP-1: deterministic watchlist screening before funds move.
 */
export function screenCounterparty(name: string): Result<{ approved: true }, EnterpriseError> {
  const normalized = name.trim().toLowerCase();
  for (const pat of SANCTIONED_PATTERNS) {
    if (normalized.includes(pat)) {
      return {
        ok: false,
        error: { kind: "compliance_blocked", reason: `matched watchlist pattern "${pat}"` },
      };
    }
  }
  return { ok: true, value: { approved: true } };
}
