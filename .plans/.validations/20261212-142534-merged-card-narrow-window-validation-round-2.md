# Validation round 2: 20261212-142534-merged-card-narrow-window

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — APPROVE WITH CHANGES (`-validation-codex-2.md`)
- Regressions from round 1: 1 — the F4 fix of round 1 told the run to start and stop a test dashboard on port 4899, the port of the real dashboard service (raised by both validators as G1). Fixed below.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| G1 | Claude + Codex (blocking) | Old app "started on 4899 and stopped by its PID": 4899 is the real service (`scripts/launchd/com.plans-dashboard.plist.template`, `server.mjs` default port, `/skill-3-test` Step 2.5); a fixed port breaks the free-port rule | VALID — REGRESSION of round 1 F4 | Browser test: 4899 is the running old app, only read; the merged PR is injected in the browser by `page.route`; the run never starts, stops or posts to 4899; no Clean up or Okay, close there |
| G2 | Claude | `window` and `matchMedia` do not exist in Node; `finally` must delete them | VALID | Behaviour test text updated |
| G3 | Claude | "under a throwaway HOME" must keep `DASH_PORT=` first to match the run's allow rule | VALID — `auto-pipeline.sh` rule `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` | Start command written out with `DASH_PORT=` first |
| G4 | Claude | The regex cut of `initMergedCard` ends at the first `}` alone at column 0 (the body is not indented) | VALID | Step 4 says how to write the listener so the cut holds |
| G5 | Claude | Safari before 14 has no `MediaQueryList.addEventListener` | VALID (low risk) | Step 4 guards it |

## Validation response

Accepted: G1 (blocking regression), G2–G5. Rejected: none. Owner questions: none.

## Final edits check

Diff of `-pre-round-2.md` against the plan: each hunk does what its finding asked. Citations: `auto-pipeline.sh` allow rule and `/skill-3-test` Step 2.5 re-read. Cross-references: no step numbers changed. Propagation: Browser test steps 3 and 3b now name the test dashboard for Okay, close; How to verify is unchanged. One fix made in this check: the Okay, close reason on 4899 contradicted "fresh browser profile"; it now says that Okay, close closes the plan's tab, which can call the server (Browser test, Old app line). Unresolved: none.
