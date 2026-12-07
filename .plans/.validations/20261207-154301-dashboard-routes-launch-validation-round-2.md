# Validation round 2 — 20261207-154301-dashboard-routes-launch

Round 2 of this run (`--max-rounds 2`, the last round).

- Claude (plan-validator): ON — APPROVE WITH CHANGES, no blocking issue (`-validation-claude-2.md`)
- Codex: ON — APPROVE WITH CHANGES, one blocking issue (`-validation-codex-2.md`)
- Regressions from round 1 (diff pre-round-1 → pre-round-2): none. Claude checked the three round-1 edits against the code (the queued `#1`/`#2` setup, the `busy()` case, the step-5 grep) and found them correct.

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude S1 | The browser test needs an `origin/main` worktree for the old dashboard; a headless run has no allow rule for `git worktree add`, and `DASH_PORT=* node apps/dashboard/server.mjs*` starts only this tree's server | VALID (`.claude/settings.json`, `auto-pipeline.sh` `RUN_EXTRA_ALLOW`) | One test dashboard from this tree; each click is compared with the expected answer of today's handlers; the refused-command line names `git init`; a refused stop by PID writes the PID and port on the Open line |
| F2 | Claude S2 | `QA_REPORTS_PORT` missing (a test dashboard tries port 4898) | VALID (`server.mjs:73`) | Added to the start command |
| F3 | Claude S3 | The `/api/unqueue` case uses an item of another case, but each case has its own folder | VALID | The case launches `demo-a` itself first |
| F4 | Claude S4 | `references/contracts.md` names `runLauncher()` | VALID | Named in Breaking changes (no change needed: no file is named there) |
| F5 | Claude S5 | The step-5 grep could show only bare names | INVALID (nit) | No change: the grep already catches every unchanged name, as the validator confirmed |
| F6 | Claude S6 | The `busy()` case waits a fixed 50 ms | VALID | Polls every 10 ms for at most 2 s |
| F7 | Codex S1 | Recheck the merged 3a/3b keys and callers | VALID | Step 1 rechecks the `CTX` keys and every outside caller on the merged `server.mjs` and moves callers that the plan does not list |

Only Claude found: F2–F6. Only Codex found: F7. Both: F1.

## Validation response

The blocking finding is applied. No owner question.

## Final edits check

Read each hunk of `diff -u pre-round-2 → plan`:

- Citations: `server.mjs:70` (`CENTRAL` under `HOME`, for the `launch-gate.json` path in the browser test) and `server.mjs:73` (`QA_REPORTS_PORT`) opened in this round.
- Cross-references: no step was added or renumbered.
- Propagation: the one-dashboard change reached Account and data, What to compare and the stop line; Hard rules said "two test dashboards" — fixed in this check to "its one test dashboard". No other place names two dashboards (`grep -n "two test dashboards\|both dashboards"`).
- Unresolved problems: none.
