# Validation round 1 — 20261216-113913-ab-harness-core-and-side-b.md

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Quota check gives go on an answer with no, stale or malformed Claude windows (`launch-gate.mjs` `quotaHold()` skips them; `usage.mjs` gives `windows: []`) | both (blocking) | VALID | Step 1: "no fresh Claude reading" refusal; tests for empty, stale, no pct, reset, non-JSON; fixtures with `at: now`. Parent quota decision updated. |
| F2 | Side B inherits `process.env` (tokens, CLAUDE_CONFIG_DIR) | Codex (blocking), Claude (edge case) | VALID | Env allowlist decision, `envOf()` in step 5, unit and e2e tests. |
| F3 | Bash can still read outside the tree; isolation not enforceable | Codex (blocking) | PARTIALLY VALID | The owner delegated the safe-prompt choice. Decision "remaining exposure is accepted and measured"; hidden tests no longer on disk during a run (read at judge time from the merge commit); leak needles add `../..` and other run folders. Parent updated. |
| F4 | `planLeaks()` glob keeps `.md`; validation files would stay | Codex (blocking) | VALID | Slug = base name without `.md`; test checks the glob and the absence of the validation file. |
| F5 | `prepare()` not transactional; half-made folder blocks prepare and cleanup | Codex (blocking) | VALID | Build in `.tmp-<ticket>-<pid>`, rename at the end; remote added after the rename; failure test and retry. |
| F6 | PRs #334/#335/#337 are merge commits, not squash | Claude | VALID | Wording fixed in Goal, Context, helpers and the parent example. |
| F7 | `test-cost.mjs` sends only SIGTERM; SIGKILL after 10 s is the check-slot rule | Claude | VALID | Decision names `KILL_WAIT_MS` of `check-slot.mjs` (line 181 verified). |
| F8 | Deviation reason wrong: `parseLog()` keeps the error flag; it skips subagent lines | Claude | VALID | Deviation text fixed. |
| F9 | B home per run differs from the parent's `b-home/` | Claude | VALID | Named as a deviation; parent updated to one home per run. |
| F10 | Fake `gh` with fixed JSON cannot know the temp merge id; `.oid` not named | Claude | VALID | `fakeBin({ merge })` writes the id; step 2 names `mergeCommit.oid`. |
| F11 | Fake claude's env file in the tree makes 2 changed files | Claude | VALID | Fake writes into `$HOME/seen.txt`. |
| F12 | Git commits need fixed identity, no signing, no hooks | Claude | VALID | `GIT_OPTS` decision and step 2; test with an empty HOME. |
| F13 | E2E uses the real `ps -E` without the macOS mark; no failing-ps case | Claude | VALID | `deps` injection, `fakeSampler()`/`failingSampler()`; sampler test covers a throwing `ps`. |
| F14 | Real run needs `--model`; no `model` key may exist | Claude | VALID | Checked: no `model` key in `~/.claude/settings.json`. No `--model` flag by default (CLI default, same as A); parent updated. |
| F15 | New AGENTS.md rows should say hand-run only | Claude | VALID | Step 9: each row ends "(hand-run only)". |
| F16 | Changelog validator missing in How to verify | Codex | VALID | Added `node .claude/scripts/changelog-validate.mjs --base origin/main` (allow rule exists in settings.json line 49). |
| F17 | Compound command that starts read-only counts as read-only | Codex | VALID | Any joiner or redirect is a prompt; tests `ls && npm test`, `cat a \| sh`. |
| F18 | Edge cases: spawn failure / no result line; concurrent commands; cleanup while live; undetected rename; prefix match of ticket root; harness crash; SIGTERM test; unchecked ticket number; merge commit not fetched; parent plan of the PR left in sandbox | both | VALID | Statuses `failed: spawn`, `failed: no result`, `stopped: signal`; sandbox lock + `nextRun()`; cleanup refuses a live lock; `--no-renames` with D/M rule covers every `.plans/` file the PR touches (also the parent plan); `path.relative` containment; `status` shows `running`/`lost`; `wholeNumber()`; "not found: run git fetch origin". Tests added for each. |

Only Claude found: F6–F15 and the parent-plan leak of PR #334. Only Codex found: F4, F5, F16, F17.

## Validation response

All blocking findings of both reports were accepted (F3 partially: the residual exposure is a recorded decision, not an OS sandbox). No finding needs an owner decision. Plan and parent plan edited.
