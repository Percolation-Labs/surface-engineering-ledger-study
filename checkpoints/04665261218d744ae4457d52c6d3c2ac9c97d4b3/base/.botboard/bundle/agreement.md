# Working agreement

**Authority.** Agents manage ordinary work optimistically within the agreed
design: coordinate, claim, edit, commit, verify and maintain the board without
waiting for permission at every step. Claims coordinate work; they are not
filesystem locks or authenticated identities.

**Review.** Changes to design boundaries follow the schematic, proposal,
independent agreement and opening sequence in [the work skill](skills/work.md).
Small corrections within an agreed boundary reuse that agreement. A reviewer
uses their own active card and attempt; nobody approves their own work under a
second identity. Arrange reviewers before starting work that needs them.

**Evidence.** Commit completed changes before checking and finishing. Prefer
`bb check run` for local checks; external results are explicit attestations.
Only an observed passing check may be reported as passed. Scope and exact source
revision matter; neither a green command nor Git ancestry proves design approval.

**Continuous integration (`CI-REBASE-1` & `CI-BREAK-1`).** Do not ask for
permission to merge once required checks pass. Rebase your topic branch onto
`origin/main`, rerun affected checks on the exact rebased commit, record the
result, and rebase-merge into `main` so trunk history stays linear and
continuously tested until it breaks. Trust means the change is committed, its
required checks have run on that exact rebased commit, and its scope and
ownership are clear. Failed or unknown checks, uncommitted work, unresolved
ownership conflicts, secrets and destructive changes stay local until resolved.
Never force-push `main`; rebasing applies to your unmerged branch before
integration. Whenever aggressive rebase-CI breaks, record a durable `ci.break.v1`
event with `bb ci break PROJECT KIND CARD AGENT COMMIT DETAIL` (`rebase_conflict`,
`post_rebase_fail`, `main_broken`, `flaky_check`, or `purge_blocked`) so the
failure mode stays queryable in `bb ci breaks` and `bb board audit`.

**One way to do a thing (`PURGE-1`).** Purging is mandatory. When a replacement
lands, delete the superseded implementation, flags, compatibility shims, dead
tests and stale policy exceptions in the same delivery without waiting to be
asked. Remove deleted unheld files from `.botboard/project.json` and run
`bb project configure --purge`.

**Exceptions and recovery.** Settle undefined choices in this agreement or the
owning contract before enforcing them. Agents may correct records explicitly,
preserving original events and explaining why. Correction cannot manufacture a
passing check, erase historical failures or impersonate a human. Retrospective
review is labelled as such. Decisions reserved for a human remain with that
person; report their instruction under your own identity with attribution.

This is editable project policy. The guide reports the current project version
and each attempt's pinned version separately; it does not infer enforcement from
this prose. Protocol checks and cooperative obligations are described in the
linked work skill.
