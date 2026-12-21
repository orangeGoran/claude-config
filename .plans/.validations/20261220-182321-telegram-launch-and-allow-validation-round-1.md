# Validation round 1 — 20261220-182321-telegram-launch-and-allow

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| # | From | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | Short mode hides the command on the ask card | VALID | step 9 sends with `full: true`; decision bullet says so; test with `short: true` |
| F2 | Claude B2, Codex B1 | `cardHtml()` formats Markdown, so the command can show changed | VALID | step 5: required `code` field, one escaped `<pre>`, plain fallback unchanged, never cut; telegram.test.mjs cases; telegram.mjs and its test added to Affected files |
| F3 | Claude B3, Codex B2 | Launch skips the sprint holds, merge wait, usage hold, failed start, origin PO copy, push | VALID | step 6 `launchBlock()` adds all of them (one origin read for push + PO); decision bullet; refusal tests |
| F4 | Claude B4 | `poll.test.mjs` is a fake ctx, no server, no fake claude that records answers | VALID | Tests rewritten for the fake ctx (recording `launchPlans`, `chatAnswer`); Harness constraints say what is not covered |
| F5 | Codex B3 | `onLaunch()` uses `card` that it does not receive | VALID | signature `onLaunch(c, p, card, button)` |
| F6 | Codex B4 | Project and planning chats not excluded | PARTIALLY VALID | the plan's own "plan chat only" was narrower than `noteAsk()`, which the parent item names; the decision now follows `noteAsk()` (plan, project, planning chats; not conductor or lead). No exclusion added |
| F7 | Codex B5, Claude should-fix | `ruleLine()` adds ` · by you`; default rules test and next id change | VALID | step 3 and Tests use `r4 asks · by you`; existing assertions updated |
| F8 | Claude | Example and Q2 example used a pipeline run that asks; runs never ask | VALID | Example step 3 and Q2 example use a dashboard plan chat |
| F9 | Claude | Fake ctx asserts every TELEGRAM_NEEDS key | VALID | step 11 and Wiring note: the new keys go into both fakes |
| F10 | Claude | `bin/dash.mjs` usage and the docs rule table miss `asks`; conductor intro | VALID | dash.mjs added; docs row added; decision: the intro does not change (introHash) |
| F11 | Claude | Allow approves extra Bash input keys (`dangerouslyDisableSandbox`) | VALID | buttons only for the keys command, description, timeout, run_in_background, no sandbox override; the card shows the description and background |
| F12 | Claude | `addCard()` must not drop ask cards with notes | VALID | step 4 |
| F13 | Claude | no await before the `tgAsked` save; async `onAsk()` catches | VALID | step 9 and step 10 |
| F14 | Claude, Codex NB1 | "in the launch line" wrong when the queue is off | VALID | step 7 gives "Launch: started" when `queueOn()` is false |
| F15 | Claude | one button row per Launch button | VALID | step 4 |
| F16 | Codex NB2 | phone look is not tested | VALID | Harness constraints: owner checks on the phone after merge; unverified until then |
| F17 | Codex NB3 | `HELP_TEXT` is in `bot.mjs` | VALID | moved to step 4 |
| F18 | Codex, Claude edge cases | request id format, same slug in two projects, closed gate, fence, longer file name, muted, no lock | VALID | id regex; slug in two projects gets no button; lookbehind/lookahead regex; gate closed in routes-launch case; fence, muted, no-lock tests |

Only Claude found F4, F8–F13, F15. Only Codex found F5, F6, F16, F17.

## Validation response

All blocking findings of both validators were applied, F6 by aligning the scope with `noteAsk()` instead of a new exclusion. No owner decision was needed. The two owner questions Q1 and Q2 stay open by request.
