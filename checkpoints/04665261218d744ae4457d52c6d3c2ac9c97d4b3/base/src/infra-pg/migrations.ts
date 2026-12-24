import type { MigrationSpec, PgTxRunner } from "./contract.js";

/**
 * PG-MIG-1: idempotent ordered SQL migration runner.
 * Owns table: schema_migrations.
 */
export async function runOrderedMigrations(
  runner: PgTxRunner,
  migrations: readonly MigrationSpec[],
): Promise<readonly string[]> {
  await runner.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const applied: string[] = [];
  for (const m of migrations) {
    const didRun = await runner.withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('infra-pg'), hashtext('migrations'))");
      const existing = await client.query("SELECT id FROM schema_migrations WHERE id = $1", [m.id]);
      if (existing.rowCount && existing.rowCount > 0) return false;
      await client.query(m.sql);
      await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [m.id]);
      return true;
    });
    if (didRun) applied.push(m.id);
  }
  return applied;
}
