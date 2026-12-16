# Validation round 2 — 20261216-113913-ab-harness-core-and-side-b.md

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits: 0 (the Claude validator confirmed every round 1 fix landed; the round 1 fix "strip `.claude/`" itself was wrong from the start, see F1)
- Raised before: 0

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Stripping all of `.claude/` removes product code (`ledger.mjs` imports `.claude/scripts/run-usage.mjs`; hidden test of #311 loads `features/index.mjs`); B cannot run the test line | both (blocking) | VALID | Strip only agent config (`settings*.json`, `skills/`, `agents/`, `commands/`, `.codex/`, `CLAUDE.md`); `isStripped()`/`STRIP`; `refusedPaths()` uses it; tests assert `.claude/scripts/` stays. Parent updated. |
| F2 | B's env has no `CHECK_SLOT_DIR`; a test-line run would use another pool | Codex (blocking) | VALID | `envOf()` sets `CHECK_SLOT_DIR: poolDirOf(env)` (real home); tests. |
| F3 | Leak scan flags every B run (own absolute paths, `../..` in imports) | Claude (blocking) | VALID | Own run excluded; run folder rule by regex; `../..` only in Bash and Read/Glob/Grep path fields; tests for own Read and Write content. |
| F4 | Worktrees share refs: later run sees earlier result | Claude (blocking) | VALID | Each run is its own clone of `origin.git` (base only); test `for-each-ref` in b-2. Parent: plan 2 pushes A's plan to a per-run bare origin. |
| F5 | `prepare` leaves a sandbox after a remote/push failure | Codex (blocking) | VALID | Remote (relative `../origin.git`) and push before the rename; rename is the last step; push failure test. |
| F6 | Stale lock claim not race-safe; empty lock | Codex (blocking) | VALID | Lock made whole by temp file + `linkSync`; stale claim by `renameSync`; malformed lock is stale; two-process race test. |
| F7 | No failure handling for setup, sampler start, result commit, metrics write; lock not in `finally` | Codex (blocking) | VALID | Decision "The run ends the same way after any failure"; `try … finally freeLock()`; `failed: setup`; `resultCommit`/`notes`; `metrics-error.txt`; tests with injected failures. |
| F8 | Untouched plans (test-workers parent) describe #311 | Claude | PARTIALLY VALID | Recorded decision: untouched plans stay for both sides (context of the real run). Parent updated. |
| F9 | One missing quota reading kills a running B | Claude | VALID | During a run only a hold stops it; a missing reading adds a note; test. |
| F10 | Exit codes of `stopped: time` and mid-run quota stop not named | Claude | VALID | Exit codes listed in step 5 and step 6. |
| F11 | Hook option only on commits | Claude | VALID | `GIT_OPTS` on every git command. |
| F12 | "No claude on PATH" test may find the real claude | Claude | VALID | `deps.claude` = a missing temp path. |
| F13 | `quotaCheck()` reads `process.env.DASH_PORT`, not main's env | Claude | VALID | `port` comes from the caller's env; `main()` passes `env`. |
| F14 | Fake claude records no folder listing; check-slot import missing from Wiring; sandbox real path; lock has no run id | Claude | VALID | `ls -a` into `seen.txt`; Wiring names `check-slot.mjs`; `realpathSync` of root and ticket roots; lock text `{ pid, start, run }`. |
| F15 | Metrics have no `missed`; sampled counts are lower bounds | Codex | VALID | `load.missed`, lower-bound note in the shape decision. |
| F16 | `parseLog()` wording: result lines are read before the subagent skip | Codex | VALID | Deviation text fixed. |
| F17 | Two parent lines out of date | Claude | VALID | Parent: strip list, per-run clones, env allowlist, plan 2 push and open decision. |

Only Claude found: F3, F4, F8–F14, F17. Only Codex found: F2, F5, F6, F7, F15, F16. Both: F1.

## Validation response

All blocking findings accepted and applied to the plan; the parent plan was updated in the same way. One new open decision moved to the parent plan (plan 2: which files of today's pipeline go into A's clone); it does not block this plan. No owner question.

## Final edits check

Diff `-pre-round-2.md` → plan read hunk by hunk; propagation searched with grep for `worktree`, `hidden/`, `b-home`, `squash`, `.claude/` removal.

- Fixed: Decisions "The result is a commit in the sandbox" said "B's worktree" → "B's clone".
- Fixed: Affected files `sandbox.mjs` said "worktree per run" → "sandbox lock, clone per run".
- Fixed: Step 7 `fakeRepo()` had no `.claude/skills/`, `.claude/scripts/`, `.codex/` or nested `CLAUDE.md`, which the new strip tests read → added.
- Fixed: parent "How B is isolated" env list had no `CHECK_SLOT_DIR` → added.
- Unresolved: none.
- Lane check after the edits: `full (off: pipeline.fastLane is not set)` (unchanged).
