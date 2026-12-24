# Commits are specifications; pull requests are decisions

This is project culture supporting surface engineering: agreements stay next to the responsibility they govern, and change history stays in Git. Use ordinary Git and host PR tooling. No ADR directory, review-round report or parallel changelog of what history already records.

## Where information belongs

| Information | Where it lives |
| --- | --- |
| Public behavior, types, failures and invariants | The owning interface and its contract tests. |
| Module usage, operational constraints and reusable verification commands | A short module-local readme where code alone is insufficient. |
| Cross-module protocol | Protocol specifications. |
| Project culture and tool selection | The registered working bundle. |
| What changed, why and the observed acceptance | Spec commits and an ADR-shaped PR. Keep essential decisions in Git so a host is not required. |
| Getting started and installation | Concise user guidance. Do not delete useful instructions merely because they are prose. |

## Commit now; verify at the appropriate boundary

Follow [fast feedback at surface boundaries](surface-policy.md#fast-feedback-at-the-right-boundary-se-feedback-1).

- Commits must stay effectively instant: checkpoint coherent owned work without
  waiting for tests, builds or network operations.
- Push checks target affected surfaces and consumers, ideally returning
  actionable results in under a minute.
- Fast trunk builds provide broader integration coverage.
- Keep both paths measured and improve check placement when failures reveal a gap.

A specification commit states intended obligations; its acceptance evidence states
only what was actually observed.

Mark unrun checks pending and add their results through ordinary CI, PR acceptance
and exact-revision board evidence. Committing or pushing does not imply
verification or waive the selected finish policy.

## A commit states what is now true

Use `<module>: <observable behavior>` rather than “update”, “fix bug” or a file inventory. Explain the behavior to someone who has not read the diff.

Introduce durable obligations with stable clause IDs, cite clauses implemented, and retire changed promises explicitly:

```text
store: rejected writes preserve the previous value

A failed validation leaves the stored value unchanged. Callers receive the
existing typed validation error and may safely retry a corrected request.

Clause: STORE-7: Rejected writes leave stored values unchanged.
Clauses: STORE-7
Card: rejected-writes
Agent: implementer
Acceptance: An invalid write followed by a read returns the original value.
Evidence: <actual command, observed result, exact tested contents>
```

### Superseding and citing clauses

- Use `Supersedes: STORE-7` when replacing that obligation, with the replacement clause and consumer impact.
- Reference the live clause in its relevant test.
- Do not invent historical clauses or claim that an unrun check passed.
- For documentation-only changes, acceptance can be inspection and link/scaffold checks rather than artificial runtime tests.

## A pull request records the decision and user acceptance

Use these sections; keep them short for a change within one stable interface:

| Section | Contents |
| --- | --- |
| Context | The problem and constraint that required a decision. |
| Decision | The selected behavior, owned interfaces and clauses added or superseded. |
| Consequences | Affected consumers, compatibility, migration and remaining limits. |
| Alternatives rejected | Real alternatives and why they were rejected. |
| Acceptance criteria | Observable user outcomes, agreed before implementation; identify relevant clauses and meaningful failure cases. |
| Observed acceptance | What was actually exercised, commands/results, tested source or artifact identity, and any unmet criterion. Built, locally verified, delivered and accepted are distinct facts. |

### Keeping the decision in Git

- Copy the essential ADR and acceptance into a `Decision:` block in the last substantive commit of the delivery.
- Prepare the message/PR body in private scratch; do not retain a duplicate decision file in the source tree.
- With no host, the same Git branch/commits carry the decision.
- Do not add empty decision commits.
- Preserve spec commits when integrating via rebase (`CI-REBASE-1`); do not squash away clauses.
- Do not rewrite already shared history on `main`.

## Aggressive rebase CI, break learning and mandatory purging

- **`CI-REBASE-1` (PR rebase into `main`).** Once required checks pass, do not wait for merge permission. Rebase onto `origin/main`, rerun affected checks on the exact rebased commit, record evidence for that commit, and rebase-merge into `main` (`gh pr merge --rebase` or fast-forward push). Never force-push `main`.
- **`CI-BREAK-1` (Break learning).** When rebase-CI breaks (`rebase_conflict`, `post_rebase_fail`, `main_broken`, `flaky_check`, `purge_blocked`), emit `bb ci break PROJECT KIND CARD AGENT COMMIT DETAIL` so the failure is preserved durably on the board and visible in `bb ci breaks` and `bb board audit`.
- **`PURGE-1` (One way to do a thing).** Every subsystem keeps one authoritative path. Delete superseded code, flags, tests, shims and stale exceptions in the same delivery without being asked, then run `bb project configure --purge` to prune deleted unheld files from `.botboard/project.json`.

## What bb enforces

These are agent/reviewer obligations, not a commit-message parser or an ADR engine in bb. The v0 client does not add these source-commit fields, open PRs, validate all acceptance criteria or authenticate evidence.

Use `git commit` and the host's normal PR tooling, then record actual exact-revision checks on the board. Its generated board event commits are wire-protocol records, not source spec commits; do not change their schema for this convention.

`CI-REBASE-1` requires rebasing passing PRs onto `origin/main` and rebase-merging them promptly rather than pausing to ask for merge approval. Do not rewrite another worker's index or shared `main` history. `CI-BREAK-1` (`bb ci break`) and `PURGE-1` (`bb project configure --purge`) are enforced by the client so breaks remain auditable and deleted files can be purged cleanly during active work.

### Provenance

Preserved from p8-build skills/adr-pull-request.md, philosophy PHIL-16 and ADR-2/3, and language.md at revision 63acfc45d939c488aee25dc7f8cb940f343a6ca6. The ADR shape and Git residence come from that source; the explicit acceptance sections apply its observed-user-outcome principle to PR review.

## Optional public board publication

For a public repository, publish an inspected `bb board export` snapshot with GitHub's standard Pages actions. Follow the shipped examples/github-pages recipe (https://github.com/Percolation-Labs/BotBoard/tree/main/examples/github-pages).

- Export includes every project's messages, evidence and instruction previews; pagination is not redaction.
- Upload only the intended HTML, never the repository or scratch.
- This is opt-in delivery policy, not core protocol or automatic publication.
- Verify the deployed page and snapshot identity; refresh explicitly when needed.

## Current documentation

Maintain documentation as the current contract or operating instruction. Correct obsolete statements in place; remove superseded text.

- Do not append dated findings, review-round status, drift reports or a narrative of the editing session.
- Put decisions and historical observations in commits, PRs and board evidence.
- State real capability limits directly; do not present proposed behavior as implemented.
- Keep each policy focused on one responsibility and link related policies rather than combining them.
