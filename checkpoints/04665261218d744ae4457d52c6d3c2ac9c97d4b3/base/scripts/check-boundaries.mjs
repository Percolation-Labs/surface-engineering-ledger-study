import fs from "node:fs";
import path from "node:path";

// Enforces SE-5 (6-tier inward dependency DAG), SE-16 (300-line file cap),
// and operational SQL table ownership across Postgres modules (surface-policy §3).
const ALLOWED = {
  contracts: new Set([]),
  "infra-pg": new Set(["contracts"]),
  storage: new Set(["contracts", "infra-pg"]),
  "ledger-holds": new Set(["contracts", "infra-pg", "storage"]),
  compliance: new Set(["contracts", "infra-pg"]),
  "treasury-fx": new Set(["contracts", "infra-pg"]),
  "treasury-payout-rail": new Set(["contracts", "infra-pg"]),
  "treasury-manual-wire": new Set(["contracts"]),
  "treasury-settlement": new Set([
    "contracts",
    "infra-pg",
    "storage",
    "ledger-holds",
    "compliance",
    "treasury-fx",
    "treasury-payout-rail",
  ]),
  domain: new Set([
    "contracts",
    "infra-pg",
    "compliance",
    "treasury-fx",
    "treasury-settlement",
    "ledger-holds",
  ]),
  "billing-subscriptions": new Set(["contracts", "infra-pg", "domain"]),
  reporting: new Set(["contracts"]),
  "reporting-reconciliation": new Set([
    "contracts",
    "storage",
    "treasury-settlement",
    "treasury-payout-rail",
    "compliance",
  ]),
  api: new Set([
    "contracts",
    "domain",
    "billing-subscriptions",
    "treasury-settlement",
    "reporting",
    "reporting-reconciliation",
  ]),
  "api-webhooks": new Set(["contracts", "treasury-settlement", "compliance"]),
};

const PG_ALLOWED = new Set([
  "infra-pg",
  "storage",
  "ledger-holds",
  "compliance",
  "treasury-fx",
  "treasury-payout-rail",
  "treasury-settlement",
  "domain",
  "billing-subscriptions",
]);

// Operational crossing gauge: each Postgres table belongs to exactly one module.
const TABLE_OWNERS = {
  schema_migrations: "infra-pg",
  accounts: "storage",
  ledger_entries: "storage",
  account_balances: "storage",
  idempotency_keys: "storage",
  holds: "storage",
  hold_audit_events: "ledger-holds",
  compliance_limits: "compliance",
  audit_chain: "compliance",
  fx_quotes: "treasury-fx",
  payout_outbox: "treasury-payout-rail",
  settlement_batches: "treasury-settlement",
  invoices: "domain",
  subscriptions: "billing-subscriptions",
};

const MAX_LINES = 300;
const root = path.resolve("src");
const errors = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p));
    else if (ent.name.endsWith(".ts")) out.push(p);
  }
  return out;
}

for (const file of walk(root)) {
  const rel = path.relative(root, file);
  const mod = rel.split(path.sep)[0];
  const src = fs.readFileSync(file, "utf8");
  const lines = src.split("\n").length;
  if (lines > MAX_LINES) {
    errors.push(`SE-16 cap exceeded: src/${rel} has ${lines} lines (limit ${MAX_LINES})`);
  }
  const allowed = ALLOWED[mod];
  if (!allowed) {
    errors.push(`Unregistered source module folder: src/${rel}`);
    continue;
  }
  for (const m of src.matchAll(/from\s+["']([^"']+)["']/g)) {
    const spec = m[1];
    if (spec === "pg" && !PG_ALLOWED.has(mod)) {
      errors.push(`SE-5 violation: src/${rel} imports "pg" outside PG-owning modules`);
    }
    if (!spec.startsWith(".")) continue;
    const resolved = path.relative(root, path.resolve(path.dirname(file), spec));
    const targetMod = resolved.split(path.sep)[0];
    if (targetMod !== mod && !allowed.has(targetMod)) {
      errors.push(`SE-5 violation: src/${rel} (${mod}) illegally imports ${targetMod} (${spec})`);
    }
  }
  // Check raw SQL table crossings across modules.
  for (const m of src.matchAll(/\b(?:FROM|INTO|UPDATE|JOIN)\s+([a-z][a-z0-9_]*)\b/gi)) {
    const table = m[1].toLowerCase();
    const owner = TABLE_OWNERS[table];
    if (owner && owner !== mod) {
      errors.push(
        `Operational SQL crossing violation: src/${rel} (${mod}) queries table "${table}" owned by "${owner}"`,
      );
    }
  }
}

if (errors.length > 0) {
  for (const e of errors) console.error(e);
  process.exit(1);
}
console.log("6-tier boundaries, SQL table ownership & SE-16 line-cap gauge passed.");
