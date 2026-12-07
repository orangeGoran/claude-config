# Validation round 1 — 20261207-154301-dashboard-routes-launch

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (first round).

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude B1 | `node --check` has no headless allow rule (`.claude/settings.json` allows `node --test*`) | VALID (plan 3b step 4 says the same) | Step 5: the `node --test` runs load both files, plus a grep for server names not changed to `ctx.`; removed from How to verify |
| F2 | Codex B2, Claude S | The GET `/api/launch-gate` case omits `minFreePct` and `gapMs` (`server.mjs:7595`) | VALID | The case expects both fields |
| F3 | Codex B3, Claude B2 | The browser compare may use the owner's dashboard on 4899 and write the real `launch-gate.json`, run a real `--cleanup` or start runs | VALID | Two test dashboards only, each with its own HOME and free port; the `/api/state` root check before writes |
| F4 | Codex B4, Claude S | No deterministic gate and fixture for the queued places and the sibling screens; the env and the refused-command line are missing | VALID | Watcher on with `DASH_TEST_TICK=1`, a busy `DASH_LOAD_FILE`, fake launcher, lanes script, finished run, generic project; `DASH_PORT=` first; the refused-command line of plan 3b |
| F5 | Claude S | `skills/bootstrap-project/scripts/verify.mjs:101` names `server.mjs (lanesFixPrompt)`; the consumer search left out `skills/` | VALID | Step 6, Affected files, Breaking changes, Hard rules (global rules: one comment) |
| F6 | Claude S | Step 4 should add every `LAUNCH_NEEDS` key that `CTX` lacks | VALID | Step 4 reworded |
| F7 | Claude S | The reason for `GAP_MS` staying is wrong | VALID | Decision reworded: only the moved code reads it; it stays because `envMs` reads it from the environment |
| F8 | Claude S | Own fake ctx per case; the imports-only test; the full changelog fields | VALID | Tests and step 11 |
| F9 | Codex S1 | Changelog validation missing from How to verify | VALID | Added |
| F10 | Codex edge | `busy()` while a follow-up check is scheduled | VALID | Unit case with two `queueTick()` calls |
| F11 | Codex S2 | Recheck 3a/3b interfaces after their merge | VALID, already in step 1 | No change |
| F12 | Claude S | The Waits for on 3b goes against the parent's item 3 note | PARTIALLY VALID | The conductor's request names it; written as a decision with the reason (3a, 3b and 3c change the same `CTX` lines; 3b waits for 3a likewise) |

Only Claude found: F5–F8, F12. Only Codex found: F9–F11. Both: F1–F4.

## Validation response

All blocking findings applied. No owner question.
