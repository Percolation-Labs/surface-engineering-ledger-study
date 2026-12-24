# Meridian Treasury Ledger — Deeply Nested Surface Engineering Case Study

> **Companion repository** for the research article [**ARTICLE.md**](./ARTICLE.md) (*"Deeply Nested Surfaces: What Happened When Five AI Agents Evolved a 6-Tier PostgreSQL System on One Git Branch"*).

This repository is an authentic, auditable longitudinal study of **BotBoard (`bb`)** and **Surface Engineering** evolving a real enterprise TypeScript + PostgreSQL 17 treasury & billing application across **11 development cycles**:

- **Cycles 0–5 (Flat 4-Tier Baseline):** `contracts`, `storage`, `domain`, `reporting`, `api` (14 files, 1,222 LOC).
- **Cycles 6–11 (Surface Mitosis → Deeply Nested 6-Tier / 4-Level Architecture):** After hitting real multi-agent contention (`exit 3`) on coarse `domain` and approaching the 300-line cap (`298/300`) on coarse `storage`, the agents split the architecture into **14 active owning modules across 6 strict tiers** (plus 1 apoptosed module tombstone), **51 drillable nodes across 4 nesting levels** in `.botboard/studio.json`, **10 PostgreSQL migrations**, and **29 live tests**.

Both source history (`main`) and the immutable BotBoard coordination log (`refs/heads/botboard`, **300+ audited events**, **2 recorded `ci_breaks`**, **2 `bb check correct` reopens**, **5 agents across 3 model families**: `agy`, `claude`, `claude-sec`, `codex`, `codex-pg`) are pushed here so every claim in [ARTICLE.md](./ARTICLE.md) is reproducible from Git.

---

## 6-Tier, 4-Level Nested Architecture

```
Tier 6  api (RBAC + HTTP)                api-webhooks (HMAC-SHA256 ingress)
          │                                │
Tier 5  reporting (statements/TB)        reporting-reconciliation (three-way proof → L4 zero-drift)
          │                                │
Tier 4  billing-subscriptions ──▶ domain (billing + tax)
                                   │
Tier 3  treasury-settlement (facade absorbing FX + partial holds + rail)
          ├──▶ treasury-fx (quotes → pricer → spread → L4 conservation)
          └──▶ treasury-payout-rail (transactional outbox → SKIP LOCKED dispatcher)
          │
Tier 2  storage (ledger + balance cache)   ledger-holds (allocator → fifo → L4 partial-capture)   compliance (screening, velocity, audit → hash-chain → L4 verifier)
          │                                │                                                     │
Tier 1  infra-pg (pool, tx runner, pg_advisory_xact_lock, ordered schema_migrations)
          │
Tier 0  contracts (pure branded kernel types, Clock capability, discriminated error unions)
```

Every boundary — both **6-tier TypeScript import rules** and **operational PostgreSQL table ownership** (each of the 14 tables belongs to exactly one module) — is verified automatically by `npm run test:all` (wired by the agents from `.botboard/bundle/typescript-policy.md` and `.botboard/bundle/surface-policy.md`).

---

## 3-Way Studio Observatory Counterfactual (Same 37-Commit History, 52 Files, 3,318 LOC)

| Metric | Monolith (1 surface) | Traditional Horizontal 4-Tier | **Deeply Nested 14-Module / 6-Tier** | Pre-Mitosis Flat v1 (`5fba459`) |
|---|---:|---:|---:|---:|
| **Change Locality (`H3`)** | 100.0% (trivial) | 96.9% (`31/32`) | **96.9% (`31/32`)** | 91.7% (`11/12`) |
| **Module Precision** | 5.1% (`68/1326`) | 14.3% (`65/453`) | **87.8% (`65/74`)** *(6.1× vs 4-tier)* | 92.3% (`12/13`) |
| **Surface Disjointness (`W=2`)** | 2.8% | 47.2% | **75.0%** | 57.1% |
| **Surface Disjointness (`W=5`)** | 0.0% | 25.7% (`28.6%` prod) | **68.6%** (`77.1%` prod) *(2.7× vs 4-tier)* | 60.0% |
| **Surface Disjointness (`W=10`)** | 0.0% | 10.0% (`10.0%` prod) | **43.3%** (`50.0%` prod) *(5.0× vs 4-tier)* | 0.0% |
| **Surface Collisions (`W=5`)** | 27 (`monolith: 27`) | 15 (`domain: 10`) | **5** *(3× fewer than 4-tier)* | 3 |
| **300-Line Cap (`SE-16`)** | 100% (`52/52`) | 100% (`52/52`) | **100% (`52/52`, max 298 LOC)** | 100% (`14/14`) |

---

## Reproduce Everything Locally

```bash
# 1. Clone and fetch the BotBoard coordination branch
git clone https://github.com/Percolation-Labs/surface-engineering-ledger-study.git
cd surface-engineering-ledger-study
git fetch origin botboard:refs/heads/botboard

# 2. Verify the entire 300+ event BotBoard audit log
bb board audit ledger claude

# 3. Start PostgreSQL 17 and run all 29 tests + 6-tier/SQL boundary gauges
npm ci
docker compose up -d
npm run test:all

# 4. Explore the 4-level nested schematic interactively in BotBoard Studio
bb studio
```

You can also open the static exported board snapshot directly in any browser: **[docs/board.html](./docs/board.html)**.

---

## Key Artifacts

- **[ARTICLE.md](./ARTICLE.md)** — Complete Medium-ready research article covering Cycles 0–11, raw failures, surface mitosis, multi-surface projection vectors, deep transitive promise escapes, operational SQL crossings, whole-surface apoptosis, and Observatory data.
- **[.botboard/project.json](./.botboard/project.json)** — Canonical 16-module file ownership map (14 active app modules + `project` + `treasury-manual-wire` apoptosed tombstone).
- **[.botboard/studio.json](./.botboard/studio.json)** — 4-level nested hierarchical schematic (51 nodes across depths 1–4, 24 cross-tier edges).
- **[docs/board.html](./docs/board.html)** — Static HTML board export generated via `bb board export`.
