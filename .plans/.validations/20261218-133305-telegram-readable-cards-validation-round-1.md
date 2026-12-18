# Validation round 1: 20261218-133305-telegram-readable-cards

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (round 1 has no previous edits)

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | `redact()` cuts to 500 characters, so the conductor card cannot be full | VALID | `apps/dashboard/core/watch.mjs` `redact()` ends with `.slice(0, 500)` | New step 1: `redactFull()`; step 9 uses it; watch.test.mjs added |
| F2 | Claude + Codex (blocking) | `onTick()` saves its first read after an `await`, so a held entry dropped by `onConductorAsk()` (or a rule added) during the await comes back or is lost | VALID | `features/telegram/routes.mjs` `onTick()`: `load()` first, `await ctx.listPlans(p)`, then `save(all.rules, next)` | Step 8: release first with no await; save only quota and idle on a fresh read; test case (j) |
| F3 | Claude (blocking) | `onConductorAsk()` drops held entries also when it sends nothing (rule paused) | VALID | plan step 8 (old) removed first, sent only when the rule was active | Step 9: no change when the rule is off; drop only with the send; step 8a releases at the next tick; case (g) |
| F4 | Codex (blocking) | Step 4 lost the defaults of `eventTexts()` options | PARTIALLY VALID | the old step wrote `{ urgency, link = () => null }`; `rules.mjs` has `{ urgency = () => '' } = {}` | Step 5 names both defaults and the default object; tests for no options and only `link` |
| F5 | Codex (blocking) | The e2e test must use `DASH_CLAUDE_DIR` and not write below `.claude` | INVALID | The AGENTS.md rule (`apps/dashboard/AGENTS.md`, "A test dashboard of a pipeline run keeps its files outside `.claude`") is about the Write tool and `mkdir` of the headless agent. Test code writes with Node: `newHome()` in `features/conductor/conductor-helpers.mjs` writes `<home>/.claude/pipeline-projects.json` with `writeFileSync` for every conductor test | Step 13 names the same `writeFileSync` pattern |
| F6 | Codex (blocking) | The cut can drop most of the text; no rule for text with no break; Unicode; the plain fallback cut can cut the link | VALID | old step 1 cut "at the last line break (else the last space)" with no bound; `sendTelegram()` cuts the text at 4000 | Step 2: code-point cut with a bounded back-off (300 / 100), a hard cut else; step 3: no 4000 cut for a card text; three cut tests |
| F7 | Codex (blocking) | Hold and callback conditions differ: with `DASH_NO_NOTIFY` the conductor callback never runs, so a held card waits 10 min | VALID | `features/conductor/routes.mjs` `conductorAsk()`: the Telegram call is inside `!open && holdsLock() && !process.env.DASH_NO_NOTIFY`; `watcher-notify.mjs` calls `onEvents()` with no such check | Step 10: the Telegram call checks only `holdsLock()` |
| F8 | Claude + Codex (should fix) | The muted filter misses `run blocked` | VALID | `routes.mjs` `onEvents()` filters `' · run failed · '`; `rules.mjs` writes `' · run blocked · '`; `docs/plans-dashboard.md` Telegram section: "A muted project sends no `run-failed` message" | Step 7 filters on `run: true`; case (h) |
| F9 | Claude (should fix) | The label rule bolds `http` in `http://x:3100` | VALID | old step 1 label rule had no space check | Step 2: a `:` with a space or the line end after it; test |
| F10 | Claude + Codex (should fix) | Escape `"` in the link; code before bold, no bold inside code | VALID | old step 1 escaped only `&`, `<`, `>` | Step 2 and its tests |
| F11 | Claude (should fix) | `HOLD_MS` must be read at each call | VALID | old step 6 had a constant with "read at call time" | Step 7: `holdMs()` |
| F12 | Claude + Codex (should fix) | The 21st held entry is not defined | VALID | old step 6 "max 20 entries" | Step 7: the oldest is sent at once; case (i) |
| F13 | Claude (should fix) | The e2e test sends more cards at later asks; count after the second ask with a wait | VALID | `conductor-conductor-settings.test.mjs` asks again at the `\n` ask and at `again` | Step 13 |
| F14 | Claude (should fix) | The fake `groupChats()` must default to not live; the existing text checks must read HTML | VALID | `rules.test.mjs` routes test checks `texts.includes(...)` and `sent.at(-1).text` | Step 12 |
| F15 | Claude (should fix) | The Owner message item of the guide must say that a changed open message can send a Telegram card | VALID | `docs/plans-dashboard.md`, conductor section, **Owner message** item | Step 14 and Affected files |
| F16 | Codex (should fix) | The release note must be `audience: both` with customer text | INVALID | The earlier Telegram entry `changelog.d/20261215-telegram-notifications.yaml` is `audience: internal`: the dashboard is the owner's tool, not a customer product | Step 15 names that sibling |
| F17 | Codex (should fix) | The docs must say which messages have a link, and short mode | VALID | old step 13 said "each message is a card with … an Open link"; quota, idle and `dash notify send` have no link | Step 14 |
| F18 | Codex (should fix) | Keep the real-card check by hand | VALID (already in the plan) | Harness constraints and Browser test name it | none |
| F19 | Codex (edge) | Rule paused while cards are held: when do they go out | VALID | — | Step 8a: at the next tick; step 14 docs |
| F20 | Codex (edge) | Release happens at the next tick after the deadline | VALID | `onTick()` runs once per watcher tick | Step 8 and step 14 say it |

Only Codex found F1, F4, F5, F6, F7, F16, F17. Only Claude found F3, F9, F11, F13, F14, F15.

## Validation response

Accepted and applied: F1, F2, F3, F4 (partial), F6, F7, F8, F9, F10, F11, F12, F13, F14, F15, F17, F19, F20. Already covered: F18. Rejected with evidence: F5 (test code writes `.claude` with Node, as `newHome()` does), F16 (sibling Telegram entry is internal). No owner decision needed.
