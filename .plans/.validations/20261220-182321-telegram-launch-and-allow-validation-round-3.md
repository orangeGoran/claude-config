# Validation round 3: 20261220-182321-telegram-launch-and-allow.md

Run of 2026-12-21 (`--max-rounds 2`, round k=1), after the owner answers Q1 A and Q2 B were applied (step 3 dropped, steps renumbered, rule check of the ask step dropped, Browser test None).

- Claude: ON (APPROVE WITH CHANGES, 1 blocking) — `20261220-182321-telegram-launch-and-allow-validation-claude-3.md`
- Codex: ON (NEEDS REWORK, 6 blocking) — `20261220-182321-telegram-launch-and-allow-validation-codex-3.md`
- Regressions: none (first round of this run). Claude confirmed the owner-answer edit is complete: no leftover `asks` rule, step references right, Affected files match, lane line matches.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B3 | `askShown(request, id)` gets neither the title, the link nor `ASK_BUTTONS`; importing `ASK_BUTTONS` from watcher breaks `KNOWN_USES` | VALID | Signature `askShown(request, id, { tools, title, link })`; routes.mjs passes `ctx.ASK_BUTTONS`; wiring row; tests |
| F2 | Codex B1, Claude SF1 | `/api/launch` has a `force: true` (Start now) branch with `await withStartLock` in the main checkout (uncommitted, not on origin/main); a sync `launchPlans` drops it | VALID | `launchPlans` is async with `{ force }`; the Start now branch moves in unchanged when it is on the base; Telegram never passes force; tests |
| F3 | Codex B2 | A failed origin `git show` does not refuse | VALID | Fail closed with "the origin copy of the plan cannot be read: try again"; tests for a timeout and exit 128 |
| F4 | Codex B4, Claude SF3 | The description goes through `cardHtml()` formatting; `run_in_background: false` not shown | VALID | The whole input is one literal `<pre>` block (`description:`, `timeout:`, `run_in_background: true|false`, `command:`); the card text holds only the title and tool name; tests |
| F5 | Codex B5 | The Launch scan reads the full text, but short mode and the cut can hide the slug | VALID | Scan `cardPlain({ text }, { short: c.short })`; tests for short mode and a cut |
| F6 | Codex B6 | Short Launch labels can collide | VALID | Colliding labels use `<project> · <full slug>`; test |
| F7 | Codex NB1 | Telegram refuses every failed start, unlike `conductorLaunch()` (`failedStartRetry()`) | VALID | `launchBlock()` uses `failedStartRetry()` as `conductorLaunch()` does (apps/dashboard/AGENTS.md rule); `gitIn` added to the wiring; tests |
| F8 | Codex NB2 | No real chat-to-Telegram integration test | INVALID | The harness constraints already say why: the fake claude does not send a permission ask; the hook is covered by the source-cut case and the owner's phone check |
| F9 | Claude SF2 | `docs/plans-dashboard.md` "only for the rules that you set" and "a conductor card has Status" go wrong | VALID | Step 11 and Affected files name both sentences |
| F10 | Claude SF4 | The parent plan still lists Q1 and Q2 as open | VALID | Parent plan item 3 now records the owner answers; its Open decisions say None |

Only Claude: F9, F10. Only Codex: F3, F5, F6, F7, F8. Both: F1, F2, F4.

## Validation response

Accepted: F1–F7, F9, F10. Rejected: F8 (the harness constraint already explains it). No owner question. Parent plan changed: `.plans/20261218-133304-telegram-two-way-parent.md` (item 3 owner decisions, Open decisions).
