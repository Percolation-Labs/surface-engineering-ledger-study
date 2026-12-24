import type { Result } from "../contracts/types.js";
import type { EnterpriseError } from "../contracts/enterprise-types.js";

export type OperatorRole = "treasury_admin" | "billing_ops" | "auditor";

/**
 * AUTH-1: fail-closed RBAC role guard for Tier 6 HTTP gateway.
 */
export function authorizeRole(
  headerRole: string | undefined,
  allowed: readonly OperatorRole[],
): Result<{ role: OperatorRole }, EnterpriseError> {
  const role = (headerRole ?? "").trim() as OperatorRole;
  if (!allowed.includes(role)) {
    return { ok: false, error: { kind: "unauthorized", role: headerRole ?? "anonymous" } };
  }
  return { ok: true, value: { role } };
}
