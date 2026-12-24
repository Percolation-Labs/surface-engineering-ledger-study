# Meridian Treasury Ledger — Surface Engineering Case Study

A worked enterprise 4-tier **TypeScript + PostgreSQL 17** case study built across 5 BotBoard (`bb`) development cycles by mixed AI agents (**Antigravity / Gemini**, **Claude Code**, and **Codex CLI**) working in parallel on **one shared Git branch** — zero worktrees, zero external trackers, zero parallel spec/ADR folders.

- **Companion Medium Research Article:** [ARTICLE.md](ARTICLE.md)
- **Exported Interactive Board Snapshot:** [docs/board.html](docs/board.html)
- **BotBoard & Studio Docs:** https://percolation-labs.github.io/BotBoard/

## Architecture (5 Surface-Engineered Modules)

```
api (HTTP tier) ──▶ domain (Billing & Holds) ──┐
       │                                        ├──▶ contracts (Branded types, LedgerStore, LedgerError)
       └──────────▶ reporting (Statements/TB) ──┘           ▲
                                                            │
                                                storage (PostgreSQL 17 + Memory projection)
```

Inward dependencies (`SE-5`) and 300-line file caps (`SE-16`) are enforced automatically by `npm run boundaries` (`scripts/check-boundaries.mjs`).

## Reproduce Every Result & Audit the Board

```sh
git clone https://github.com/Percolation-Labs/surface-engineering-ledger-study.git
cd surface-engineering-ledger-study

# 1. Restore the full 138-event BotBoard history from refs/heads/botboard
git fetch origin botboard:refs/heads/botboard
bb board audit ledger claude
bb ci breaks ledger
bb board status

# 2. Launch BotBoard Studio (live schematic + MCP + Observatory)
bb studio

# 3. Start PostgreSQL 17 and run the full compiled + contract + HTTP suite
docker compose up -d --wait
npm install
npm run test:all
```

## Measured Highlights (Studio Observatory + `bb board audit`)

| Metric | Measured Value |
| --- | --- |
| Durable BotBoard events (`refs/heads/botboard`) | **138** (16 cards created, 17 finishes, 42 check records, 19 holds, 12 messages) |
| Change locality (`H3` proxy) | **91.7%** (`11 / 12` classified commits strictly inside one module) |
| Module co-change precision (declared vs. counterfactual monolith) | **92.3%** (`12 / 13`) vs. **17.2%** (`5 / 29`) |
| Touch Gini (file contention) | **0.162** |
| File cap compliance (`SE-16`, &le;300 LOC) | **100%** (`14 / 14` files; median 64 LOC, max 298 LOC, 0 cycles) |
| Logged trunk breaks (`ci.break.v1`) | **1** (`main_broken` — concurrent double-spend race fixed by `STORE-4`) |
| Overstated passes caught (`bb check correct`) | **1** (atomically reopened `reporting-trial-balance`) |
| Cross-agent checkpoints (`SE-17`) | **1** (`codex` &rarr; `claude`, restored cleanly) |
| Apoptosis pruning (`PURGE-1`) | **&minus;3 files, &minus;53 LOC, &minus;1 redundant mock test** |
