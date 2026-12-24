# Parallel AI Agents on One Git Branch: What Actually Happens When You Throw Away Worktrees

*A reproducible enterprise PostgreSQL case study mixing Claude Code, Codex CLI, and Antigravity on BotBoard — complete with real failures, real refusals, apoptosis, and Studio Observatory statistics.*

---

> **Reproduce every claim in this article:** The entire repository — all 18 source commits, the PostgreSQL 17 migrations, the contract tests, **and the complete 138-event `refs/heads/botboard` coordination log** — is open source at **[github.com/Percolation-Labs/surface-engineering-ledger-study](https://github.com/Percolation-Labs/surface-engineering-ledger-study)**. Clone it, run `git fetch origin botboard:refs/heads/botboard && bb board audit ledger claude`, and inspect every number yourself.

---

## Why We Rejected Conventional Wisdom

Ask ten teams how to run multiple AI coding agents in parallel today and nine will give you the exact same answer: *give every agent its own Git worktree, let them work in isolation, and sort out the merges later.*

That advice feels safe — right up until four fast agents spend twenty minutes inventing incompatible assumptions across four branches and dump a 900-line semantic merge conflict onto a human reviewer.

**[BotBoard (`bb`)](https://percolation-labs.github.io/BotBoard/)** and **Surface Engineering** test the opposite hypothesis — deliberately counter to conventional wisdom:

> **What changes when you *require* parallel agents to coordinate around one shared working tree and one shared state?**

When agents cannot hide behind separate worktrees, hidden coupling cannot hide either. You are forced to draw explicit module boundaries, agree interface contracts *before* dividing work, keep unfinished drafts in scratch space, and verify exact commits. The payoff isn't day-one magic; it is downstream trunk velocity, near-zero merge pain, and a codebase that stays legible to every stateless agent that arrives next.

Equally important: Surface Engineering does **not** bolt on parallel ceremony. There is no OpenSpec, no Spec Kit, no `docs/adr/` directory, no RFC folder, no Jira mirror, and no agent memory-bank markdown tree that immediately drifts out of sync with the code. **Use core Git primitives wherever possible**:

- **Specification language lives in Git commits** (stable `Clause:` IDs, `Supersedes:` links, preserved via rebase).
- **ADR decision language lives in Pull Requests** (Context, Decision, Consequences, Alternatives rejected, Observed acceptance — with essential `Decision:` blocks in the final substantive commit).
- **Coordination, holds, checkpoints, and evidence live on one Git ref** (`refs/heads/botboard`).
- **Contracts live beside the code they govern** (typed interfaces, `.botboard/project.json`, `.botboard/studio.json`).

To put this to a real test — warts, failures, and all — we built **Meridian Treasury Ledger**, a traditional 4-tier enterprise TypeScript + PostgreSQL 17 application, across five BotBoard cycles mixing **Claude Code (`claude-opus-4-6`)**, **Codex CLI (`gpt-6`)**, and **Antigravity (`gemini-pro`)**.

---

## Setup: From Zero to a Verified Schematic in 5 Minutes

Everything starts with ordinary tools — no coordination server, no Redis, no database for the board itself:

```sh
brew tap percolation-labs/botboard https://github.com/Percolation-Labs/BotBoard.git
brew install percolation-labs/botboard/botboard

mkdir surface-engineering-ledger-study && cd surface-engineering-ledger-study
bb init ledger
```

We spin up PostgreSQL 17 (`docker compose up -d`), declare five explicit modules in `.botboard/project.json` — `contracts`, `storage`, `domain`, `reporting`, and `api` — plus a visual nested schematic in `.botboard/studio.json`, and wire a 50-line gauge script (`scripts/check-boundaries.mjs`) enforcing two concrete rules:

1. **`SE-5` (Inward dependencies):** Only `storage` may import `pg`. `domain` and `reporting` depend *only* on `contracts`. `api` depends on `contracts`, `domain`, and `reporting`.
2. **`SE-16` (Explicit tolerances):** Every `.ts` file must stay under 300 lines.

Next, we register our mixed agent roster. Model declarations are self-reported and pinned to each attempt so attribution stays honest in history:

```sh
bb agent register ledger agy "Antigravity" --model gemini-pro
bb agent register ledger claude "Claude Code" --model claude-opus-4-6
bb agent register ledger codex "Codex CLI" --model gpt-6
```

Before writing a single line of implementation or SQL, we follow BotBoard's `plan.v1` sequence:

1. `agy` commits the v1 TypeScript contracts (`LedgerStore`, `BillingService`, `ReportingService`, branded `AccountId` / `IdempotencyKey`, discriminated `LedgerError` union) at commit `3550124`.
2. `agy` publishes `bb plan schematic` and `bb plan design ... claude`.
3. **Claude Code** runs as an independent reviewer on its own active card (`review-schematic`), inspects the contracts and boundary script, and records `bb plan agree` — explicitly flagging *"watching Postgres concurrency for LEDGER-1 and STORE-2"* (foreshadowing what breaks in Cycle 3!).
4. `agy` records `bb plan open`, both cards pass `bb check run`, and the offline planning audit turns green:

```text
✓ Audit passed · ledger
  local:refs/heads/botboard
  open_design  355012449c5cd4fc8f8ebaa775a591f0ea83c159
  reviewers  claude
  events  21
```

---

## The Statistics That Actually Matter

Before walking through the ten field events (including the things that broke!), here is the real quantitative summary extracted directly from **`bb board audit ledger claude`** and **BotBoard Studio Observatory** (`analyze_surfaces` and `simulate_surface_map` at HEAD `5fba459`):

| Signal | Hypothesis | Measured Value | Interpretation |
| --- | --- | --- | --- |
| **Durable board events** | — | **138** (`16` cards, `17` finishes, `42` checks, `19` holds, `12` messages) | Complete auditable trace on `refs/heads/botboard` |
| **Change locality** | `H3` | **91.7%** (`11 / 12` classified commits) | Only 1 commit touched >1 module (`contracts-v2` + `http-errors.ts`) |
| **Declared module precision** | `H3` / `SE-1` | **92.3%** (`12 / 13` pairs) | Co-changing files overwhelmingly stayed inside declared modules |
| **Counterfactual monolith precision** | `SE-1` control | **17.2%** (`5 / 29` pairs) | Replaying the exact same Git history with one `monolith_backend` collapses precision by **5.4&times;** |
| **Touch Gini (file contention)** | `H4` / `H8` | **0.162** | Low contention; no "god file" bottlenecking parallel agents |
| **300-line cap & cycle compliance** | `H8` / `SE-16` | **100%** (`14 / 14` files, median `64` LOC, max `298` LOC, `0` cycles) | Structure did not erode across 5 cycles |
| **Early resource refusals** | `H4` / `SE-13` | **1** (exit code `3`) | Blocked out-of-scope edit *before* any Git conflict |
| **Unscripted check catches** | `SE-12` / `SE-13` | **2** (`api-http` Postgres race; `storage-v2-pg` key-length check) | `verified` finish policy physically prevented premature card closure |
| **Logged trunk breaks (`ci.break.v1`)** | `H6` / `CI-BREAK-1` | **1** (`main_broken` — concurrent double-spend) | Forced `STORE-4` hypothesis revision + permanent concurrency test |
| **Overstated pass corrections** | `SE-12` | **1** (`bb check correct`) | Atomically reopened `reporting-trial-balance` |
| **Cross-agent checkpoint handoffs** | `H9` / `SE-17` | **1** (`codex` &rarr; `claude`) | Restored cleanly with zero discarded draft work |
| **Apoptosis pruning (`PURGE-1`)** | `SE-14` / `PURGE-1` | **&minus;3 files, &minus;53 LOC, &minus;1 redundant test** | Zero drop in contract or Postgres guarantees |

> **Honest measurement gaps (what Git & `bb` do *not* claim to prove):** Refused CLI commands produce exit code `3` rather than board commits (so `H4` refusal counts require harness logging). Agent token spend is outside the Git protocol. Studio Observatory explicitly marks unobservable categories as **Unmeasured** rather than fabricating scores.

---

## Ten Field Events That Tell the Real Story

### Event 1 — Concurrent Interface Requests & Delegation While Consumers Keep Working (`SE-2`, `SE-10`)

In Cycle 2, two independent consumers needed `LedgerStore` changes **at the exact same moment**:

- **`claude`** (`domain-holds`) sent `surface.request` asking for two-phase authorization holds (`placeHold`, `captureHold`, `releaseHold`) plus `hold_not_found` and `hold_already_settled` error variants.
- **`codex`** (`reporting-window`) sent `surface.request` asking for `listEntriesByWindow(accountId, fromIso, toIso)` ordered deterministically by `seq ASC`.

Without explicit contract ownership, both agents would have edited `src/contracts/ledger-store.ts` in conflicting ways. Instead:

1. Contract holder **`agy`** acquired the separate `contract contracts` resource on `contracts-v2` and reviewed *both* requests in a single `surface.review` board message.
2. `agy` published the unified **LedgerStore v2 contract** alongside an updated **`MemoryLedgerStore` projection** — immediately unblocking both `claude` and `codex` (`surface.adopt`).
3. Meanwhile, `agy` delegated the heavy PostgreSQL implementation card (`storage-v2-pg`, including migration `002_holds.sql`) to a newly registered helper agent **`codex-pg`**.

Result: `claude` built two-phase billing holds and `codex` built windowed audit statements **in parallel while `codex-pg` was still writing Postgres SQL** — zero waiting, zero last-writer-wins collisions, and both consumers verified against the real Postgres provider (`surface.publish`) before closing their cards.

---

### Event 2 — When Trunk Breaks Because of a Broken Logical Promise (`CI-BREAK-1`, `SE-FEEDBACK-1`)

Here is the most humbling moment of the study.

By the end of Cycle 2, `PgLedgerStore` and `MemoryLedgerStore` passed `tsc --strict`, passed `check-boundaries`, and passed **all 13 sequential unit, contract, and HTTP integration tests**. Everything looked production-ready.

Then, in Cycle 3, we wrote one adversarial concurrency test (`STORE-4`): fund a customer account with **$100 (`10,000` cents)** and fire **five simultaneous `$80` debits** via `Promise.all`. At most one debit may succeed; the balance must never drop below zero.

It **exploded immediately**:

```text
✖ STORE-4 (logical promise): 5 concurrent $80 debits against $100 allow at most 1 success
  AssertionError: expected exactly 1 debit to succeed, got 5 (final balance=-30000)
```

We had uncovered a genuine double-spend bug in **both** implementations:
- `MemoryLedgerStore.postTransfer` had an `await` suspension point between checking `availableBalance` and committing entries, so all five promises read `$100` on the same microtask tick and drove the account to **`-$300`**!
- `PgLedgerStore.postTransfer` ran an unlocked `SELECT` under Postgres's default `READ COMMITTED` isolation — a classic check-then-act race under concurrent connections.

Instead of quietly sweeping the break under the rug, we logged it durably on the board:

```sh
bb ci break ledger main_broken storage-concurrency codex 2b802f14c8 \
  "Unlocked SELECT in PgLedgerStore allowed concurrent double-spend on allowNegative=false account; revising STORE-2/LEDGER-1 hypothesis to require canonical ORDER BY id FOR UPDATE locking (Clause: STORE-4)"
```

We then revised the storage hypothesis (`Clause: STORE-4`, `Supersedes: STORE-2`):
- **In Postgres:** Lock involved accounts in canonical sorted order (`SELECT ... FROM accounts WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE`) — serializing debits/holds *and* preventing AB/BA deadlocks.
- **In `MemoryLedgerStore`:** Perform balance checks synchronously before committing.

Re-running the exact same 5-way concurrent test against both stores: **15 / 15 passed in 551 ms**.

---

### Event 3 — The Negative Case: Where We *Expected* Breakage, and Nothing Broke (`SE-1`, `SE-9`)

Right after fixing concurrency, `codex-pg` took on a change that normally terrifies enterprise teams: **replacing the ledger's core balance query**.

In v1/v2, `getBalanceCents` scanned `SUM(delta_cents)` across `ledger_entries`. On card `storage-balance-cache`, `codex-pg` added a brand-new SQL migration (`003_balance_cache.sql`) introducing a materialized `account_balances` table updated transactionally inside every transfer, and rewrote `getBalanceCents` and `availableInTx` in `PgLedgerStore`.

Conventional expectation: touching the core database schema and balance read path ripples into billing, reporting, and HTTP integration tests.

**Actual measured result (commit `1fd990f`):**
- Files changed in `domain`: **0**
- Files changed in `reporting`: **0**
- Files changed in `api`: **0**
- Consumer cards opened: **0**
- First-run full test suite against Postgres 17: **15 / 15 passed on the very first run.**

Because `storage` hid every SQL detail behind `LedgerStore` (`SE-1`), a major internal database redesign was completely invisible to the rest of the system.

---

### Event 4 — Interface Evolution: Compiled Promises vs. Logical Promises

Cycle 2 and Cycle 3 gave us a textbook contrast between the two kinds of promises every interface carries:

| Promise Type | Concrete Example in Meridian | How It Fails | How We Verify It |
| --- | --- | --- | --- |
| **Compiled promise** | Adding `hold_not_found` and `hold_already_settled` to `LedgerError` union | `tsc --noEmit` failed in **0.4 s** with 16 errors across 10 files, including `src/api/http-errors.ts:3` (`TS2366` non-exhaustive `switch`) | TypeScript compiler (`strict: true`) + `check-boundaries.mjs` |
| **Logical promise** | `STORE-4` (5 concurrent $80 debits against $100 never overdraft); `HOLD-1` (held funds block concurrent spend); `STORE-1` (debits = credits) | Compiles with **0 errors**, passes sequential unit tests, and still loses $300 under concurrency | Shared behavioral contract suite (`tests/contract/ledger-store.contract.test.ts`) executed identically against **both** `MemoryLedgerStore` and live PostgreSQL 17 |

A type signature alone is never a complete contract (`SE-2`). Compiled promises give you instant structural refactoring; logical promises require behavioral contract tests that treat the fake projection and the real Postgres provider as strictly substitutable (`SE-9`).

---

### Event 5 — Apoptosis: File & Test Pruning (`PURGE-1`)

Codebases built by AI agents suffer from a predictable disease: **additive accretion**. Agents happily add v2 endpoints while leaving v1 shims and redundant mock tests alive forever.

BotBoard's `PURGE-1` rule enforces **one authoritative way to do a thing**. In Cycle 4 (`purge-legacy-v1`), we performed deliberate apoptosis:

1. Deleted `src/domain/legacy-transfer.ts` (a dead v1 pass-through wrapper).
2. Deleted `src/api/legacy-v1-routes.ts` (consolidated into one direct handler in `src/api/server.ts`).
3. Deleted `tests/unit/legacy-transfer.test.ts` (a redundant unit test whose behavior was already subsumed by the real `LedgerStore` contract suite).
4. Committed the `git rm` deletions (`5fba459`: **18 insertions, 71 deletions**) and ran **`bb project configure ledger --map .botboard/project.json --purge`** to prune the deleted paths from the board's ownership map cleanly.

Result: **3 fewer files, 53 fewer lines, 1 fewer redundant test suite** — and 100% of every contract, concurrency, and HTTP guarantee remained green.

*(Bonus real friction we hit: running `bb project configure --purge` **before** committing `git rm` refused with `bb: Unmapped tracked file: src/api/legacy-v1-routes.ts` — proving BotBoard protects you from accidentally unmapping live tracked files!)*

---

### Event 6 — Fast Parallel Work on One Shared Tree with Scratch Pads (`SHARED-TREE-1`, `H4`)

In Cycle 1, `codex` (`storage`), `claude` (`domain` + `reporting`), and `agy` (`api`) all held active cards **simultaneously in the exact same directory** with zero worktrees:

- Unfinished drafts lived in gitignored `scratch/<agent>/` folders.
- Only complete, compilable files were written into held paths.
- Before committing, each agent staged its held paths and ran `bb guard ledger <agent>`.

And we tested **both** failure paths live:
1. **Early refusal (`H4`):** When `claude` attempted `bb resource acquire ledger domain-billing claude ... file src/storage/pg-ledger-store.ts`, BotBoard refused instantaneously with **exit code 3 (`bb: Resource outside permitted surface`)** before a single byte conflicted.
2. **Unscripted real-world catch:** When `agy` ran `npm run test:all` across all modules simultaneously, Node's parallel test runner executed `ledger-store.contract.test.ts` and `api.test.ts` against the shared Postgres database at the same instant, triggering a real `pg_type_typname_nsp_index` DDL race and a spurious HTTP `404`! `bb check run` recorded `failed api-http · integration c05c93b6b0`, and **`bb card finish` refused to close the card** (`bb: Matching passed evidence required by pinned finish policy`) until card `ci-test-isolation` serialized the DB test runner (`--test-concurrency=1`).

---

### Event 7 — Cross-Agent Checkpoint Handoff Across Models (`SE-17`, `H9`)

Agents crash, hit context limits, or hand off to another model constantly. In Cycle 4, **`codex` (`gpt-6`)** claimed `reporting-trial-balance`, drafted `trial-balance.draft.ts` and `notes.md` in `scratch/handoff-tb/`, and called:

```sh
bb card release ledger reporting-trial-balance codex "$ATTEMPT" scratch/handoff-tb
```

BotBoard captured the scratch directory into an immutable Git tree on `refs/heads/botboard`. **`claude` (`claude-opus-4-6`)** then claimed the card, ran `bb card restore ledger reporting-trial-balance scratch/recovered-tb` (which restored the files with private `0700` permissions), wired the module, and shipped commit `048c748` without throwing away a single line of `codex`'s work.

---

### Event 8 — Catching an Overstated Pass with `bb check correct` (`SE-11`, `SE-12`)

Right after `reporting-trial-balance` finished, a review caught a subtle bug inside `computeTrialBalance`: if you passed a nonexistent account ID, it hit `if (!b.ok) continue;` and silently omitted the missing account while still reporting `balanced: true`!

Instead of pretending the earlier check had never passed, `agy` demoted that exact evidence record:

```sh
bb check correct ledger agy 21571864c8ae620b1d859a3fc8d94d15 failed \
  "computeTrialBalance silently skipped account_not_found instead of failing closed"
```

BotBoard responded with **`reopened: true`** — **atomically reopening `reporting-trial-balance` from `done` back to `open`** while keeping the original receipt intact in audit history. `claude` re-claimed the card, updated `computeTrialBalance` to fail closed with `Result<TrialBalance>` (`Clause: REPORT-4`, `Supersedes: REPORT-3`), added the negative test, ran a fresh `bb check run`, and re-finished on commit `17b761e`.

---

### Event 9 — Git-Native Specs & Decisions Without Parallel Ceremony (`SE-18`)

Run `git log` on this repository and notice what is **missing**: there is no `docs/adr/` folder, no OpenSpec YAML tree, and no `CHANGELOG-AI.md`. Instead, every commit message is a crisp specification and every major trade-off sits directly in Git:

```text
commit c70fcae550000f497e710225bb28c3af36832009
    storage: enforce canonical FOR UPDATE row locking and atomic sync check for STORE-4

    Clause: STORE-4: Concurrent debits and holds serialize per account without overdraft or deadlock.
    Supersedes: STORE-2
    Card: storage-concurrency
    Agent: codex
    Decision: Chose pessimistic row-level FOR UPDATE in canonical account-ID order over
    SERIALIZABLE retries to avoid retry storms under hot treasury accounts.
```

Because we integrate via rebase (`CI-REBASE-1`) instead of squashing commits into oblivion, `git log --grep="Clause:"` and `git blame` give any future agent or human auditor the complete, exact specification history in milliseconds.

---

### Event 10 — Counterfactual Surface Science with Studio Observatory (`H3`, `H8`)

The most compelling proof came from running **BotBoard Studio's read-only Observatory extension** (`analyze_surfaces` and `simulate_surface_map`) against the finished repository:

- Under our 5-module Surface Engineered map (`contracts`, `storage`, `domain`, `reporting`, `api`), **91.7%** of classified commits stayed local to a single module, file contention (**Touch Gini**) was just **0.162**, and declared module boundaries predicted actual co-change with **92.3% precision (`12 / 13`)**.
- When we asked `simulate_surface_map` to replay the **exact same 18 Git commits** under a traditional flat 2-module map (`monolith_backend` + `api`), module precision collapsed from **92.3% down to 17.2% (`5 / 29`)**.

And when you open `bb studio` and connect **Claude Desktop** to Studio's loopback `/mcp` endpoint, you don't even have to stare at JSON tables — you can talk through these surfaces by voice, highlight nodes and commit diffs live on the canvas, and watch parallel agents claim cards in real time.

---

## Closing Thought

Giving every AI agent a separate worktree treats symptoms — it lets agents ignore each other until merge time. Requiring agents to coordinate around **one shared Git tree**, **explicit module ownership**, **dual-tested compiled and logical contracts**, **exact-commit evidence**, and **zero parallel ceremony** forces architectural clarity *at the moment it is cheapest*.

Things still break — our study caught a real Postgres test-concurrency race, a real branded-key validation error, a real `-30000` cent concurrent double-spend, and a real silent missing-account bug. The difference is **when** they broke, **how visibly** they were recorded, and **how cheaply** the system recovered and hardened itself.

---

*Explore the repo, audit the 138-event board, or read the full Surface Engineering with OCaml book:*
- **Case Study Repo:** https://github.com/Percolation-Labs/surface-engineering-ledger-study
- **BotBoard & Studio Docs:** https://percolation-labs.github.io/BotBoard/
- **Surface Engineering with OCaml (Hosted HTML Book):** https://percolation-labs.github.io/BotBoard/book/index.html
