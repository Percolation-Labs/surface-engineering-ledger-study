import type { PoolClient } from "pg";

/**
 * Tier 1 Infrastructure Surface (PG-LOCK-1, PG-MIG-1).
 * Owns table: schema_migrations.
 */
export interface MigrationSpec {
  readonly id: string;
  readonly sql: string;
}

export interface PgTxRunner {
  withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T>;
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<readonly T[]>;
  close(): Promise<void>;
}

export interface AdvisoryLockService {
  lockInTx(client: PoolClient, namespace: string, key: string): Promise<void>;
}
