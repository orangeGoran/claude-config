# Validation round 3 — 20261202-213119-upgrade-stale-event.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-claude-3.md`)
- Codex (`validate-plan`): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-codex-3.md`)

## Regressions (step a, round 2 edits)

- None. Both validators walked the round 2 edits: Claude walked every input of step 2 through the new order of step 1 and confirmed each case, and confirmed every cited line number on current `main`.
- One wording fix made before the validators ran (listed here because no validator saw it as an edit): E2e step 6 said "without the `missing` rule it would get one"; reworded. Claude F3-2 then showed the new wording was also wrong (fixed below).

## Findings

| # | Source | Section | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- | --- |
| F3-1 | Codex N1 | Should fix | The notification link `?upgrade=` has no page handler; a saved picker can hide the STALE row. | VALID | `app.js:324` (`scopeFromUrl`), `app.js:1092` (`proj` read at start) | Step 6 uses `?proj=<name>`; e2e step 3 asserts it; Browser test opens `/?proj=…` with another pick saved. |
| F3-2 | Claude S2 | Should fix | E2e step 6's "a check that skips `bs.state === 'outdated'` would give one" is false: a `missing` status has no hash. | VALID | `server.mjs:1136` (`{ state: 'missing' }`) | Sentence replaced with a true claim. |
| F3-3 | Claude S1 | Should fix | Step 1 reads `run.state` / `bs.state` with no null guard. | VALID | plan step 1 | `run?.state`, `bs?.state` in step 1. |
| F3-4 | Claude S3 | Should fix | Step 4 calls `bootstrapStatus()` for every project each tick, which starts `render.mjs --status` every 10 minutes per project. | VALID | `server.mjs:1139-1141` (TTL refresh) | Step 4 reads `bootstrapRunOf()` first and calls `bootstrapStatus()` only for `state: 'pr'`; the one behaviour difference is written. |
| F3-5 | Claude S4 | Should fix | The new code comment must not contain `notifyMac(` (plan 100002's page test counts comments). | VALID | `.plans/20261130-100002-mute-per-project.md:123,157` | Step 6 says so. |
| F3-6 | Claude (note) | — | The parent plan does not list this add-on. | RAISED BEFORE (round 1, F9) | — | No plan change; owner follow-up stands. |

Found by one validator only: F3-1 (Codex); F3-2 to F3-5 (Claude). Raised before: 1 (F3-6).

No blocking finding was accepted this round and no regression is open, so the loop stops.

## Final edits check

`diff -u …-pre-round-3.md <plan>` read hunk by hunk:
- Step 1 null guards, step 4 order, step 6 `?proj=` + comment rule, e2e steps 3 and 6, Browser test route: each does what its finding asked.
- Problem found: step 2 lists "`run` null → keep" and "`bs.state: 'ok'` → clear", but step 1 clears on `bs.state === 'ok'` first, so a `run` null case built with an `ok` status would clear. Fix: step 2 says the `run` null case uses an outdated `bs` (Steps → step 2). Checked again: consistent with step 1 and with step 4 (the server passes `bs = null` for a `null` run).
- Citations: `app.js:324`, `app.js:1092`, `server.mjs:2727`, `watcher.test.mjs:227`, `100002:123,157` opened and correct.
- Cross-references: no step was added or renumbered; every `step <n>` still points at the right step.
- Propagation: `?upgrade=` no longer appears anywhere in the plan; "templates or the answers" is in Goal, steps 6–9, 13 and Browser test.
- Unresolved: none.

## Validation response

```text
Plan .plans/20261202-213119-upgrade-stale-event.md, round 3 (last).

Applied:
- F3-1 (Codex): notification opens /?proj=<name> (existing picker parameter); tested.
- F3-2..F3-5 (Claude): true claim in e2e step 6; null guards in step 1; bootstrapStatus() only for a 'pr' run; no notifyMac( text in comments.
- Final edits check: step 2 run-null case uses an outdated bs.

Raised before: F3-6 (parent plan list, round 1 F9) — owner follow-up.
```
