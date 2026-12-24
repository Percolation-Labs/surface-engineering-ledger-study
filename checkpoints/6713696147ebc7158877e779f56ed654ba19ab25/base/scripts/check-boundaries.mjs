import fs from "node:fs";
import path from "node:path";

// Enforces SE-5 (inward dependency rule) and SE-16 (300-line file cap).
const ALLOWED = {
  contracts: new Set([]),
  storage: new Set(["contracts"]),
  domain: new Set(["contracts"]),
  reporting: new Set(["contracts"]),
  api: new Set(["contracts", "domain", "reporting"]),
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
  if (!allowed) continue;
  for (const m of src.matchAll(/from\s+["']([^"']+)["']/g)) {
    const spec = m[1];
    if (spec === "pg" && mod !== "storage") {
      errors.push(`SE-5 violation: src/${rel} imports "pg" outside storage module`);
    }
    if (!spec.startsWith(".")) continue;
    const resolved = path.relative(root, path.resolve(path.dirname(file), spec));
    const targetMod = resolved.split(path.sep)[0];
    if (targetMod !== mod && !allowed.has(targetMod)) {
      errors.push(`SE-5 violation: src/${rel} (${mod}) illegally imports ${targetMod} (${spec})`);
    }
  }
}

if (errors.length > 0) {
  for (const e of errors) console.error(e);
  process.exit(1);
}
console.log("Boundaries & SE-16 line-cap gauge passed.");
