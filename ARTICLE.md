# Deeply Nested Surfaces: What Happened When Five AI Agents Evolved a 6-Tier PostgreSQL System on One Git Branch

*A longitudinal empirical case study of BotBoard (`bb`), Surface Mitosis, Multi-Surface Projection Vectors, Deep Transitive Promise Escapes, and 3-Way Observatory Counterfactuals.*

**Companion repository (with full Git + `refs/heads/botboard` audit trail):** [github.com/Percolation-Labs/surface-engineering-ledger-study](https://github.com/Percolation-Labs/surface-engineering-ledger-study)

---

## 1. The Question Most Multi-Agent Benchmarks Never Ask

Conventional wisdom for parallel AI coding agents is simple: give every agent its own Git worktree, let them sprint in isolation, and pray the merge queue survives.

**Surface Engineering** asks the inverse question: *what happens when you refuse worktrees and require five parallel AI agents — across Claude, Codex, and Gemini/Antigravity — to evolve a real enterprise PostgreSQL application together on a single shared working tree?*

In a toy 4-layer CRUD app, almost any coordination scheme looks fine. Real enterprise software is not flat. Real systems have **deeply nested surfaces**: six dependency tiers from database advisory locks up to HMAC-signed webhooks, bounded contexts with three and four levels of internal sub-surfaces, shared operational crossings like PostgreSQL table ownership, and subtle bugs born at Tier 3 that pass every local unit test and only detonate two layers higher at Tier 5 reconciliation.

So we ran an 11-cycle empirical study — **Meridian Treasury Ledger**, an enterprise TypeScript + PostgreSQL 17 treasury, billing, compliance, FX, and payout platform — starting from a clean `bb init` and letting five agents evolve it from a flat 4-tier foundation (Cycles 0–5) into a **14-module, 6-tier, 4-level deeply nested architecture** (Cycles 6–11) through real contention and **surface mitosis**.

Every failure, contention exit code, broken trunk check, check retraction, and Observatory metric in this article comes straight from the immutable `refs/heads/botboard` log and Git history in the companion repository. Nothing was simulated or scrubbed.

---

## 2. Zero-Magic Onboarding: How `bb` Guides the Agents

A recurring failure mode in engineering case studies is hidden scaffolding — the author casually mentions writing a custom lint script or secret CI hook and leaves readers wondering how to reproduce it.

BotBoard is designed so the **human does not invent ceremony or write magic scripts**. You initialize one Git-backed board and let `bb`'s versioned policy bundle guide the agents:

```bash
# Install BotBoard (macOS/Linux)
brew install Percolation-Labs/tap/botboard

# Initialize a new repo with BotBoard + versioned policy bundle
mkdir surface-engineering-ledger-study && cd surface-engineering-ledger-study
git init -b main
bb init ledger
```

Running `bb init` commits two things into your repository:
1. **`AGENTS.md`** — the entry point every coding agent reads on startup.
2. **`.botboard/bundle/`** — a content-addressed, versioned working policy bundle (`work.md`, `surface-policy.md`, `typescript-policy.md`, `interface-workflow.md`, `delivery-policy.md`, `test-policy.md`).

Next, we register five agents across three model families on the board:

```bash
bb agent register ledger agy        "Antigravity Coordinator" --model gemini-pro
bb agent register ledger claude     "Claude Architect"        --model claude-opus-4-6
bb agent register ledger claude-sec "Claude Security & Audit" --model claude-sonnet-4-6
bb agent register ledger codex      "Codex Domain & FX"       --model gpt-6
bb agent register ledger codex-pg   "Codex Postgres Specialist" --model gpt-6
```

From that point on, every agent begins by running `bb agent guide ledger <agent>` and reading the pinned bundle guides. When an agent reads `.botboard/bundle/typescript-policy.md` and `.botboard/bundle/surface-policy.md`, those guides instruct it directly:
- enable strict TypeScript checking in `tsconfig.json`;
- enforce inward dependency boundaries (`SE-5`), file/function size caps (`SE-16`), and non-import operational crossings like PostgreSQL table ownership (`surface-policy §3`) using normal project checks wired into `package.json`;
- prove every claimed gate with an observed negative test (`surface-policy §6`);
- record actual command outcomes against exact Git commits via `bb check run`.

The human never hand-crafts ad-hoc guardrails. The human points the agents at `AGENTS.md` and reviews architectural decisions.

---

## 3. Cycles 0–5: Building the Flat 4-Tier Baseline (and Finding Where It Starts to Crack)

We started deliberately with the classic enterprise textbook diagram: **5 modules** (`contracts`, `storage`, `domain`, `reporting`, `api`).

### Design Before Code (`plan.v1`)
Before writing a line of implementation, `agy` committed the typed contracts and initial schematic (`3550124`). We ran a real independent `claude -p` review against that commit; `claude` recorded `bb plan agree`, `agy` opened the plan (`bb plan open`), and `bb board audit ledger claude` confirmed the planning order.

### Real Friction & Early Signals in Cycles 1–5
Even in the flat 5-module phase, working on one shared tree surfaced real issues immediately:
- **Early boundary refusal (`H4`):** When `claude` attempted to acquire `src/storage/pg-ledger-store.ts` from a `domain`-scoped card, `bb resource acquire` refused immediately with **exit code 3** (`Resource outside permitted surface`) — before a single conflicting edit existed.
- **Unscripted PostgreSQL test concurrency bug:** In Cycle 1, `node --test` ran `api.test.ts` and `ledger-store.contract.test.ts` concurrently against the same Postgres 17 database, causing `duplicate key value violates unique constraint "pg_type_typname_nsp_index"`. `bb check run` recorded the failure, `bb card finish` refused to close the card, and `codex` fixed test isolation (`--test-concurrency=1`, commit `bbc35af`).
- **Concurrent interface change + delegation (`DELEGATE-1`):** In Cycle 2, `claude` (`domain-holds`) and `codex` (`reporting-window`) simultaneously sent `surface.request` messages to `agy` (holder of `contract contracts`). `agy` combined both into one `LedgerStore` v2 projection (`contracts-v2`), delegated the Postgres `002_holds.sql` migration to `codex-pg`, and let both consumers build against the projection in parallel. Updating `LedgerError` immediately caused `tsc --noEmit` to flag `TS2366` in `src/api/http-errors.ts` (16 compiler errors) — a **compiled promise** working as designed.
- **Logical promise break on trunk (`STORE-4`):** In Cycle 3, all unit tests passed, yet a 5-way concurrent `$80` debit test against a `$100` balance succeeded **5 out of 5 times**, driving the balance to **`-$300.00`** (`-30000` cents) because `PgLedgerStore` used an unlocked `SELECT` and `MemoryLedgerStore` yielded across microtasks. We recorded `bb ci break ledger main_broken storage-concurrency codex 2b802f14c8 ...` and tightened `STORE-4` with canonical `ORDER BY id ASC FOR UPDATE` locking (`c70fcae`).
- **Zero-ripple storage cache (`1fd990f`):** `codex-pg` added `003_balance_cache.sql` (materialized `account_balances` cache) purely inside `storage` — **0 files changed outside `storage`**, 15/15 tests green.
- **Cross-agent handoff (`SE-17`) + `bb check correct` (`SE-12`) + Apoptosis (`PURGE-1`):** `codex` drafted `trial-balance.ts` into a checkpoint, `claude` restored and shipped it (`048c748`), `agy` retracted a prematurely green check via `bb check correct` when missing accounts were silently skipped (`17b761e`), and `agy` pruned 3 obsolete legacy files (`5fba459`).

By the end of Cycle 5 (`5fba459`), the flat 4-tier app looked healthy on paper: **14 files, 1,222 LOC, 91.7% locality (`11/12`), 92.3% module precision (`12/13`), 0 cycles, 100% under 300 LOC.**

Then real enterprise requirements arrived — and the flat 4-tier diagram broke down.

---

## 4. Cycle 6: Real Contention & Surface Mitosis

In Cycle 6, the product roadmap added real enterprise treasury complexity: **multi-currency FX quotes, sanctions & velocity compliance, a SHA-256 hash-chained audit trail, transactional bank payout outboxes, recurring subscriptions with proration & dunning, three-way reconciliation, and HMAC-signed bank webhooks.**

We tried adding them to the flat 4-tier map first. Two structural limits snapped immediately:

1. **Multi-agent contention on coarse `domain` (real `exit 3`):** `claude` claimed `domain-fx-compliance` and acquired `contract domain`. Moments later, `codex` claimed `domain-subscriptions` and ran `bb resource acquire ... contract domain`:
   ```text
   bb: Resource held by another attempt (agent claude, card domain-fx-compliance)
   EXIT_CODE=3
   ```
   Two completely unrelated business capabilities — FX/compliance and subscription proration — were **serialized** solely because the flat 4-tier architecture dumped all business logic into one coarse `domain` box.
2. **File-size pressure on coarse `storage` (`SE-16`):** `wc -l src/storage/pg-ledger-store.ts` reported **`298` lines** against the `300`-line tolerance cap. Adding holds audit events, FX quotes, payout outboxes, and advisory locks into `storage` would shatter the cap immediately.

### The Mitosis Split: From 5 Flat Modules to 14 Active Modules, 6 Tiers, and 4 Nesting Levels

Instead of hacking exceptions into the rules, `agy` logged an `architecture.mitosis` message on the board, `claude` and `codex` checkpointed their contending cards cleanly, and we performed **Surface Mitosis** (`24c10ce`) — splitting the flat horizontal tiers into **vertical + layered bounded contexts** across **6 strict dependency tiers**:

| Tier | Owning Modules (`.botboard/project.json`) | 4-Level Nested Sub-Surfaces (`.botboard/studio.json`) | Owned PostgreSQL Tables |
|---:|---|---|---|
| **0** | `contracts` | `contracts/types`, `contracts/enterprise` | *(pure types, zero I/O)* |
| **1** | `infra-pg` | `infra-pg/pool`, `infra-pg/locks/advisory`, `infra-pg/migrations` | `schema_migrations` |
| **2** | `storage`, `ledger-holds`, `compliance` | `storage/accounts/balance-cache`; `ledger-holds/allocator/fifo/partial-capture` (**L4**); `compliance/audit/hash-chain/verifier` (**L4**) | `accounts`, `ledger_entries`, `account_balances`, `idempotency_keys`, `holds`, `hold_audit_events`, `compliance_limits`, `audit_chain` |
| **3** | `treasury-fx`, `treasury-payout-rail`, `treasury-settlement` *(+ `treasury-manual-wire`)* | `treasury-fx/pricer/spread/conservation` (**L4**); `treasury-payout-rail/outbox/state-machine`; `treasury-settlement/coordinator` | `fx_quotes`, `payout_outbox`, `settlement_batches` |
| **4** | `domain`, `billing-subscriptions` | `domain/tax`, `domain/invoices`; `billing-subscriptions/proration`, `billing-subscriptions/dunning` | `invoices`, `subscriptions` |
| **5** | `reporting`, `reporting-reconciliation` | `reporting-reconciliation/three-way/fx-variance/zero-drift-proof` (**L4**) | *(read-only facades)* |
| **6** | `api`, `api-webhooks` | `api/auth`, `api/routes`; `api-webhooks/verifier`, `api-webhooks/payout-handler` | *(HTTP/HMAC ingress)* |

Two details matter enormously here:
1. **Ownership vs. Hierarchical Drill-Down:** `.botboard/project.json` defines the **15 owning app modules** (each with its own contract lock and disjoint file set), while `.botboard/studio.json` defines **51 nested nodes across 4 drill-down levels** (`14` L1 roots, `26` L2 subsystems, `7` L3 components, `4` L4 leaf invariants) and **24 directed edges** — validated automatically by `bb project configure` and `bb guard`.
2. **Operational SQL Table Ownership (`surface-policy §3`):** Because `surface-policy.md` warns that *a shared database table does not stop being a surface because there is no source-code import*, our boundary check enforces **both** the 6-tier TypeScript import DAG (e.g., `billing-subscriptions` may import ONLY `domain` and `contracts`) **and** single-module ownership of all 14 PostgreSQL tables.

---

## 5. Cycle 7: Five Parallel Agents on One Shared Tree

Immediately after surface mitosis, all **five agents** (`agy`, `claude`, `claude-sec`, `codex`, `codex-pg`) built Tiers 1–6 in three rapid parallel waves on the **exact same working directory** — zero worktrees, zero merge commits:

- **Wave A (Tiers 1–2, 3 parallel agents):** `codex-pg` built `infra-pg` (`pg_advisory_xact_lock` + idempotent `schema_migrations`), `claude` built `ledger-holds` (allocator + TTL expiry sweeper), and `claude-sec` built `compliance` (sanctions watchlist, rolling Postgres velocity limits, SHA-256 hash-chained `audit_chain`).
  - *Real unscripted catch:* During Wave A verification, `tsc --noEmit` failed on `src/compliance/audit-chain.ts(52,51)` (`TS2532: Object is possibly 'undefined'` under `noUncheckedIndexedAccess`). `bb check run` recorded the failed check on `8ddcd9d`, `claude-sec` pushed a 2-line fix (`37e9cc9`), and all three cards closed green (`19/19` tests).
- **Wave B (Tier 3, 4 parallel agents):** `codex` (`treasury-fx`), `codex-pg` (`treasury-payout-rail`), `agy` (`treasury-manual-wire` — a temporary legacy CSV adapter), and `claude` (`treasury-settlement` facade) landed 4 modules concurrently (`23/23` tests green).
- **Wave C (Tiers 4–6, ALL 5 agents simultaneously):** `claude` (`domain/tax-engine.ts`), `codex` (`billing-subscriptions`), `codex-pg` (`reporting-reconciliation`), `agy` (`api/auth.ts`), and `claude-sec` (`api-webhooks`) held 5 disjoint module claims simultaneously and finished cleanly (`26/26` tests green, **zero collisions**).

---

## 6. Cycle 8: Multi-Surface Projection Vector (Two Sibling Contracts Changing at Once)

In a flat app, an interface change usually touches one central `contracts` module. In a deeply nested enterprise system, a single feature often spans **two independent contract holders**.

In Cycle 8, adding **partial-capture cross-currency settlement with split FX fees** required simultaneous changes to two sibling lower-tier contracts:
- **`ledger-holds` (held by `claude`):** add `capturePartial(holdId, captureCents)` (`HOLD-3`), releasing the unused remainder back to customer available balance.
- **`treasury-fx` (held by `codex`):** add `convertWithFeeSplit(quoteId, sourceCents, feeBps)` (`FX-2`).

Following `.botboard/bundle/interface-workflow.md` (*"Several provider surfaces"*), `agy` (consuming both from Tier 3 `treasury-settlement`) sent `surface.request` messages to both holders. Neither holder could approve the other's boundary. Each published an immutable checkpoint (`proj-holds-v2` → `04665261...`, `proj-fx-v2` → `d5f3e113...`), and `agy` pinned a **2-surface projection vector** on the board:

```json
{
  "format": 1,
  "kind": "surface.adopt",
  "consumer": "treasury-settlement",
  "projection_vector": {
    "ledger-holds": "04665261218d744ae4457d52c6d3c2ac9c97d4b3",
    "treasury-fx": "d5f3e1139515789c8474a7c73a12821f793163f4"
  }
}
```

All three agents built and published in parallel (`626b5d0`, `33dbe5f`, `9539118`, `27/27` tests green).

**The deeply nested payoff:** Because `treasury-settlement` acted as a Tier-3 facade encapsulating both changes, **Tiers 4, 5, and 6 (`domain`, `billing-subscriptions`, `reporting`, `api`, `api-webhooks`) required zero file edits** (`"tier4_to_6_files_changed": 0`).

---

## 7. Cycle 9: The Deep Transitive Promise Escape (Tier 3 → Tier 5) & The Zero-Ripple Refactor

### Event A: A Bug That Passed Every Local Test Across 4 Tiers and Exploded at Tier 5

When `codex` implemented `convertWithFeeSplit` in Tier 3 (`treasury-fx/pricer.ts`) during Cycle 8, it rounded the platform fee and merchant net **independently**:

```ts
const targetFeeCents = Math.round((gross * feeBps) / 10_000);
const targetMerchantCents = Math.round((gross * (10_000 - feeBps)) / 10_000);
```

On clean round test figures like `$100.00` at `200 bps` (`$98.00 + $2.00 = $100.00`), every single test at Tier 1, Tier 2, Tier 3, and Tier 4 passed **27 out of 27**.

In Cycle 9, `codex-pg` added a Tier-5 **three-way reconciliation test** (`tests/integration/reconciliation.test.ts`) settling 20 everyday invoice amounts (`$10.20`, `$10.60`, `$25.00`, `$49.80`, `$75.00`...) at a standard **2.5% (`250 bps`)** fee. On `$25.00` at `2.5%`, `fee = 62.5¢ → 63¢` and `merchant = 2437.5¢ → 2438¢` (`63 + 2438 = 2501¢`).

The Tier-5 reconciliation suite failed immediately:

```text
AssertionError [ERR_ASSERTION]: FX rounding drift leaked to Tier 5: drift=20c
20 !== 0
```

**Twenty phantom cents created out of thin air** — invisible to `tsc`, invisible to boundary checks, and invisible to every single Tier 1–4 unit test.

`codex-pg` recorded the second real trunk break on the board:
```text
ci.break.v1 main_broken recon-fx-drift 9539118409
Tier-5 three-way reconciliation caught +20c phantom drift from Tier-3 treasury-fx
independent rounding at 250 bps (escaped 2 tiers)
```

**How Surface Engineering responds to a transitive escape (`SE-FEEDBACK-1`):**
A brittle team papers over Tier 5 with a `Math.abs(drift) <= 25` tolerance hack. Surface Engineering asks one question: **which lower-tier surface was missing a logical promise?**

We traced the leak 2 tiers down to the Level-4 leaf node `treasury-fx/pricer/spread/conservation`:
1. Tightened `src/treasury-fx/contract.ts` with **`Clause: FX-3`** (`targetMerchantCents + targetFeeCents === targetGrossCents` and `residualCents === 0` for all inputs).
2. Fixed `src/treasury-fx/pricer.ts` to derive `targetMerchantCents = gross - targetFeeCents` (`8aa8cf9`).
3. **Pushed the regression test down 2 tiers** into `tests/contract/treasury-fx.contract.test.ts` as a 200-case `(price × bps)` conservation proof that runs in **`0.30 ms`**!
4. Re-ran Tier-5 three-way reconciliation (`be3432c`) → **`driftCents === 0`, `balanced === true`**.

### Event B: Negative Case — Deep Tier-3 Concurrency Refactor with Zero Upper-Tier Ripple

Right after the break, `codex-pg` performed a high-risk PostgreSQL concurrency refactor deep inside Tier 3 (`treasury-payout-rail/dispatcher.ts`, `3488742`): replacing naive `SELECT` + loop `UPDATE` with an atomic CTE using PostgreSQL **`FOR UPDATE SKIP LOCKED`**, verified by 4 concurrent dispatchers claiming 6 queued payouts with exact-once delivery (`all.length === 6`, `uniqueIds.size === 6`).

- **Files changed in Tiers 4, 5, and 6 (`domain`, `billing-subscriptions`, `reporting`, `reporting-reconciliation`, `api`, `api-webhooks`):** **0**.
- **Tests passing on first run:** **30/30**.

### Event C: Observed Negative Proof of Both Import-DAG & Operational SQL-Table Gates

To satisfy `surface-policy §6` (*every claimed gate needs an observed negative case*), we planted a probe file inside Tier-4 `billing-subscriptions` that both illegally imported Tier-2 `storage` and queried the `holds` table in raw SQL:

```text
SE-5 violation: src/billing-subscriptions/_probe_illegal.ts (billing-subscriptions)
  illegally imports storage (../storage/pg-ledger-store.js)
Operational SQL crossing violation: src/billing-subscriptions/_probe_illegal.ts
  (billing-subscriptions) queries table "holds" owned by "storage"
DOUBLE_PROBE_EXIT=1
```

Both the static TypeScript crossing and the non-import PostgreSQL table crossing were caught in one command.

---

## 8. Cycle 10: `bb check correct` on Audit Tampering & Whole-Surface Apoptosis

### Atomic Evidence Retraction (`AUDIT-2`)
During a security review of Tier-2 `compliance/audit/hash-chain/verifier`, `agy` spotted that `verifyAuditChain()` checked `prev_hash` and `entry_hash` links, **but did not reject a sequence gap or deleted head row**. `agy` ran:

```bash
bb check correct ledger agy dc74de72623a0cfb3f1f7b983d1a2074 failed \
  "AUDIT-2 gap: verifyAuditChain did not reject non-contiguous seq or deleted head rows"
```

BotBoard **atomically reopened `compliance-v1`** (`reopened: true`), `claude-sec` reclaimed it, enforced strict contiguous `seq === expectedSeq` checking, added a live Postgres tamper test (`UPDATE` payload hash + `DELETE` row 1), and delivered `d9d4257`.

### Whole-Surface Apoptosis (`PURGE-1`) — and Two Real BotBoard Protocol Findings
Once the `SKIP LOCKED` payout rail was live, the entire Tier-3 `treasury-manual-wire` module was dead weight. `agy` deleted `src/treasury-manual-wire/manual-wire.ts` and `tests/unit/manual-wire.test.ts`, removed the node from `.botboard/studio.json`, and ran `bb project configure --purge`.

Doing whole-surface apoptosis surfaced **two genuine, valuable protocol safeguards in BotBoard**:
1. **Cannot purge while held:** Running `bb project configure --purge` *before* `bb card finish` failed cleanly with `bb: Cannot purge held file resource: src/treasury-manual-wire/manual-wire.ts`! You must finish the deletion card first so no live attempt holds the deleted paths, and *then* run `--purge`.
2. **Historical module tombstones:** Because BotBoard validates every historical `done` card against `project.json` on full audit replay (`state_validate.ml`), retiring an entire module empties its file list (`"treasury-manual-wire": []`) and deletes its Studio schematic node while retaining the empty module key as an audit tombstone.

After finishing `purge-manual-wire` (`2b80086`) and running `bb project configure --purge`, `bb board audit ledger claude` passed cleanly: **`302` verified events, `2` recorded `ci_breaks`, `29/29` live tests green.**

---

## 9. Cycle 11: The 3-Way Studio Observatory Counterfactual (The Scientific Payoff)

Here is the experiment that cannot be run in a flat toy repo.

Using **BotBoard Studio Observatory** (`analyze_surfaces` / `--analyze --map`), we replayed the **exact same 37 source commits (52 TypeScript files, 3,318 LOC)** under **three competing architectural surface maps** — plus our pre-mitosis flat v1 snapshot at `5fba459`:

| Metric (Same 37-Commit History at `2b80086`) | Counterfactual A: **Monolith** (1 surface) | Counterfactual B: **Traditional Horizontal 4-Tier** (`api`, `domain`, `storage`, `reporting`) | **Deeply Nested 14-Module / 6-Tier** (Actual Post-Mitosis) | Baseline: Pre-Mitosis Flat v1 (`5fba459`) |
|---|---:|---:|---:|---:|
| **Files / Total LOC** | 52 / 3,318 | 52 / 3,318 | **52 / 3,318** | 14 / 1,222 |
| **Median / Max File LOC (`SE-16`)** | 58 / 298 | 58 / 298 | **58 / 298 (100% ≤ 300)** | 64 / 298 (100% ≤ 300) |
| **Change Locality (`H3`)** | 100.0% *(trivial)* | 96.9% (`31/32`) | **96.9% (`31/32`)** | 91.7% (`11/12`) |
| **Module Precision (co-change accuracy)** | **5.1%** (`68/1326`) | **14.3%** (`65/453`) | **87.8%** (`65/74`) — **6.1× vs 4-Tier!** | 92.3% (`12/13`) |
| **Parallel Surface Disjointness (`W=2` agents)** | 2.8% | 47.2% | **75.0%** *(+27.8 pts)* | 57.1% |
| **Parallel Surface Disjointness (`W=5` agents)** | **0.0%** | **25.7%** (`28.6%` prod) | **68.6%** (`77.1%` prod) — **2.7× vs 4-Tier!** | 60.0% (`80.0%` prod) |
| **Parallel Surface Disjointness (`W=10` agents)** | **0.0%** | **10.0%** (`10.0%` prod) | **43.3%** (`50.0%` prod) — **5.0× vs 4-Tier!** | 0.0% |
| **Total Surface Collisions (`W=5`)** | **27** (`monolith: 27`) | **15** (`domain: 10`, `storage: 3`) | **5** (`storage: 2`, `compliance: 1`, `fx: 1`, `reporting: 1`) | 3 (`storage: 2`, `reporting: 1`) |
| **Post-Mitosis Single-Tier Ripple Containment** | — | — | **21/21 commits (`100%`) stayed in 1 tier & 1 module** | — |
| **Median Repair Exposure Window** | 2 commits | 2 commits | **2 commits** (3 repair commits tracked) | — |

### Three Findings Every Engineering Leader Should Notice

1. **Naive Locality Lies — Precision and Concurrency Tell the Truth.**
   Both the **Traditional Horizontal 4-Tier** map and the **Deeply Nested 14-Module** map achieve `96.9%` change locality (`31/32`). If you only looked at locality, you would assume a horizontal 4-tier split is enough. Yet under `W=5` concurrent agents, the horizontal 4-tier map collapses to **`14.3%` precision** and **`25.7%` surface disjointness**, piling **10 out of 15 collisions** onto the single `domain` bottleneck. Splitting into deeply nested domain surfaces boosts precision **6.1× (to `87.8%`)**, boosts `W=5` parallelism **2.7× (to `68.6%` / `77.1%` prod-only)**, boosts `W=10` prod-only parallelism **5.0× (to `50.0%`)**, and slashes `W=5` surface collisions **3× (from `15` to `5`)**.

2. **Surface Mitosis Beat Aging (`H1`–`H4`, `SE-8`).**
   Between Cycle 5 (`5fba459`) and Cycle 10 (`2b80086`), the codebase **nearly tripled** (`14 → 52` files, `1,222 → 3,318` LOC, `3 → 10` Postgres migrations, `5 → 14` active modules, `1 → 4` nesting levels). In most codebases, tripling size degrades parallelism and bloats files. Here, **mitosis reversed aging**: locality climbed from `91.7% → 96.9%`, `W=2` disjointness climbed `57.1% → 75.0%`, `W=10` disjointness jumped `0.0% → 43.3%`, median file size *dropped* from `64 → 58` LOC, and **21 out of 21 post-mitosis commits stayed strictly inside a single tier and single module**.

3. **Zero Parallel Ceremony (`SE-18`).**
   Across 11 cycles, 5 agents, 3 model families, 300+ board events, 2 trunk breaks, and 2 evidence retractions, we never maintained an OpenSpec tree, a `docs/adr/` directory, a Jira mirror, or a stale wiki. Every behavioral specification lives in `Clause:` / `Supersedes:` commit trailers; every architectural decision lives in `Decision:` blocks and PR history; every structural map lives in `.botboard/project.json` and `.botboard/studio.json`; and every coordination fact lives in `refs/heads/botboard`.

---

## 10. Try It Yourself

Clone [Percolation-Labs/surface-engineering-ledger-study](https://github.com/Percolation-Labs/surface-engineering-ledger-study), fetch `refs/heads/botboard`, run `bb board audit ledger claude`, start Postgres 17 with `docker compose up -d`, and run `npm run test:all`. Then launch `bb studio` to drill down through all **4 levels** of nested surfaces — from `treasury-fx` down to `treasury-fx/pricer/spread/conservation` — and inspect the exact commit and evidence history behind every box.

*Learn more at [percolation-labs.github.io/BotBoard](https://percolation-labs.github.io/BotBoard/) and read the full hosted book [Learning OCaml: Surface Engineering from Functions to Infrastructure](https://percolation-labs.github.io/BotBoard/book/).*
