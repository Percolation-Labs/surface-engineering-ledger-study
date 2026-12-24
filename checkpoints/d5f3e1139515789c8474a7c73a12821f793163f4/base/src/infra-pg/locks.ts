import type { PoolClient } from "pg";
import type { AdvisoryLockService } from "./contract.js";

/**
 * PG-LOCK-1: deterministic two-key transaction advisory lock so concurrent
 * workers on the same logical key serialize cleanly without table locks.
 */
export class PgAdvisoryLocks implements AdvisoryLockService {
  async lockInTx(client: PoolClient, namespace: string, key: string): Promise<void> {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))", [
      namespace,
      key,
    ]);
  }
}
