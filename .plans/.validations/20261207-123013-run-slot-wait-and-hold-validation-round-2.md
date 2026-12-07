# Validation round 2 — 20261207-123013-run-slot-wait-and-hold

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex: ON — APPROVE WITH CHANGES (`-validation-codex-2.md`)
- Regressions from round 1 (step a): 1 — the Breaking changes line about the `autoChips` harness said "step 11"; the harness change is in step 12. Fixed before the validators ran (the round-2 snapshot was taken again after the fix).

## Findings

| ID | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | the 409 `{ error }` of ▶ Launch shows nothing on the page | VALID | `post()` in `page/app.js` alerts only `r.output`; `PR_UPDATE_BUSY` is `{ ok: false, output }`. The 409 is now `{ ok: false, output: 'The plan <slug> is held: click ▶ Release first.' }` (D2, Endpoint access, Contracts, Breaking changes, step 9, test). |
| F2 | Claude B2, Codex B1 | browser test: `git worktree` has no allow rule; old-code server path; no `HOME=`; no fake launcher | VALID | `.claude/settings.json`, `auto-pipeline.sh` `RUN_EXTRA_ALLOW`. Before is now read-only screenshots of :4899 (skill-3-test Step 2.5); after is one test dashboard with `DASH_PORT=… HOME=…` and a fake `auto-pipeline.sh`. |
| F3 | Claude NB1 | a held plan that ran stays in the waiting group | VALID | `slotWaiting` held case needs no run and no worktree; Goal and unit test updated. |
| F4 | Claude NB2 | run-strip test rows lack `hasPipeline` | VALID | step 12 adds `hasPipeline: true`. |
| F5 | Claude NB3 | line test needs a written order (launch starts at once with a calm gate) | VALID | test order: busy load, launch both, hold, calm load, settle. |
| F6 | Claude NB4, Codex NB2 | `DASH_GATE_FRESH_MS` not in docs or help text; `DASH_TEST_TICK` list misses ▶ Release | VALID | step 4 and step 13; Affected files. |
| F7 | Claude NB5, Codex NB1 | an old or server-wide gate reason can show as the current reason | PARTIALLY VALID | the page now labels it `last check: …` (D4, step 11); `launch.reason` keeps its rule and is used only when `slotWhy` is null (D4). No per-plan gate check: it would run `listPlans()` for every project per plan. |
| F8 | Claude NB6 | the group title does not fit go plans held for other reasons | VALID | D3 says so; the row names the reason. No title change. |
| F9 | Claude NB7 | `/api/hold` accepts non-pipeline projects | VALID | 400 `not a pipeline project`, as `/api/launch`; test. |
| F10 | Claude NB8 | line numbers can drift | INVALID | the plan cites by symbol; no `:line` citation in it (`grep` for `\.mjs:[0-9]` finds none). |
| F11 | Claude edge, Codex edge | unarchive brings the hold back; a slug comes back | VALID | D9. |
| F12 | Claude edge | a NaN `DASH_WATCH_MS` makes the fresh limit NaN | VALID | `Math.max(WATCH_MS || 0, QUEUE_MS)` (step 4, Contracts). |
| F13 | Claude edge | a batch refusal should name the plan | VALID | the 409 output names the first held slug. |
| F14 | Codex edge | a hold during the queue awaits | VALID, no change | step 6 puts the hold check in the no-await part of `startFromLine()`, after the re-read of the item; marked items follow D8. |
| F15 | Codex NB3 | open tickets not verified | RAISED BEFORE (round 1, F17) | no new evidence. |

Found by one validator only: F3, F4, F5, F8, F9, F10, F12, F13 (Claude); F14 (Codex).

## Validation response

Accepted and applied: F1–F6, F8, F9, F11–F13. Partially: F7. No change needed: F14. Rejected: F10. Raised before: F15. No owner question.

## Final edits check

- Read the round-2 diff (`diff -u …-pre-round-2.md <plan>`). Each hunk does what its finding asked.
- Problem found: the Goal still said "every held plan", but F3 excludes held plans with a run or worktree. Fixed in Goal item 1.
- Checked that no old text is left: `grep` for `error: 'the plan is held`, `release it first`, `git worktree`, `old-code`, `stopped by its PID` finds nothing.
- Step numbers unchanged (1–14); every `step <n>` reference points to the right step.
- Unresolved problems: none.
