# Validation round 1: 20261205-203446-chat-subagent-steps.md

- Claude (plan-validator): ON, APPROVE WITH CHANGES (3 blocking, 13 non-blocking) — `-validation-claude-1.md`
- Codex: ON, NEEDS REWORK (7 blocking, 3 should-fix) — `-validation-codex-1.md`
- Regressions: none (first round of this run)

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | The run log draws rows with `chatItemBody(it, lg)`; `lg` has no `subs`, and run log items get `tid` through `logLine()` → `assistantItems()`. A nested Agent row has no `subs` either. `c.subs[it.tid]` throws. | VALID | `page/app.js` → `logItemHtml()`, `loadLogItems()` (`lg = { key, p, items, first, total, open }`). Step 10: the block only when `c.subs` exists; Breaking changes names the run log; harness test with a `c` without `subs`. |
| F2 | Claude B2, Codex B2 | `async_launched` is only in `toolUseResult.status`; the result text is "Async agent launched successfully.", so the text check marks a running background agent done. | VALID | Measured in a real transcript. Step 3 sets `it.bg` from `toolUseResult`; step 6 `running = it.bg ? !it.subEnd : !it.done`; fixtures use the real text. |
| F3 | Claude B3, Codex B4 | Copy on a nested row reads `c.items[i]` of the main chat. Nested images use `/api/chat/image`, which reads only the main transcript. | VALID | `page/app.js` chat list click listener. Step 12: Copy inside `.csub` reads `c.subs[tid].items`; step 6 leaves the `img` fields out (a deviation with its reason). |
| F4 | Codex B3 | Prompt matching takes the newest match: two calls with the same prompt can show each other's steps; the 50-file limit can miss the right file. | VALID | Step 6: leave out files linked to another call; exactly one match or no link; no scan limit; `subFirstLine()` reads only the first line. Tests for both cases. |
| F5 | Codex B5, Claude NB | The browser test needs the isolated project, a free port, the `/api/state` root check and the keychain link. | VALID | `apps/dashboard/AGENTS.md` rules 9 and 10. Browser test → Setup. |
| F6 | Codex B6 | The plan named a real session id and worktree name. | VALID | Root `AGENTS.md` "Public repo: no private data". Context now describes the session generically; Hard rules cover the plan file too. |
| F7 | Codex B7 | The changelog step said "no customer note"; chat changes use `audience: both`; the validate command was missing. | VALID | `changelog.d/README.md` "Choose an audience"; precedent `changelog.d/20261129-chat-refresh-button.yaml`. Step 16 and How to verify. |
| F8 | Claude NB | Every Skill row got `tid`, so a normal skill would show an empty block. | VALID | Step 2: `tid` at tool_use only for `Agent`; step 3 sets `tid` on a `Skill` only when its result names an `agentId`. Test "a normal skill gets no block". |
| F9 | Claude NB | A forked skill has no link while it runs; the Goal and Browser test said otherwise. | VALID | Context "Limit of the data"; Goal, doc sentence and Browser test now say "after it ends". |
| F10 | Claude NB | Subagent files in the shared 12-entry cache push the open chats out. | VALID | `lastYouText()` keeps out of the shared cache on purpose. Step 1: `readTranscript()` cache argument, `subTranscripts`. |
| F11 | Claude NB | One result line can hold several tool results but one `toolUseResult`. | VALID | Step 3: apply `agentId` only when the line has exactly one `tool_result`. |
| F12 | Claude NB | `<task-id>` equals the agentId: a second link. | VALID | Measured: 2 of 2 background agents. Step 3 and a test. |
| F13 | Claude NB | Keep the open state of `data-g` groups in the nested list. | VALID | Steps 9 and 12. |
| F14 | Claude NB | `subEnd` never reaches the page, because a finished Agent row is not fetched again. | PARTIALLY VALID | The page reads `running` from the route, which computes it from `subEnd` on the server; the 5 s reload asks the route. No extra fetch of the row is needed. No plan change beyond F2. |
| F15 | Claude NB | Name `lastYouText()` under Breaking changes. | VALID | Self-found as well: `lastYouText()` builds `t = { items: [], tools: new Map() }` with no `prompts`, so step 2 guards `if (t.prompts)`. Breaking changes lists it. |
| F16 | Codex SF2 | Guards for a stale answer after a chat switch and a shrunk file. | VALID | Step 11 mirrors `loadLogItems()` and `chatLoadEnd()`. |
| F17 | Codex SF3 | Test the access guard on the new route. | VALID | Refusals test with `raw()` and `Origin`, as the `/api/app` refusal test. |
| F18 | Codex SF1 | State that a real run must confirm the measured format. | VALID | Context and Harness constraints. |

Only Codex found F4, F6, F7, F16, F17. Only Claude found F8–F15.

## Validation response

Accepted 17 findings (16 valid, 1 partially valid with no extra change). None rejected. No owner decision needed: every fix stays inside decision 1B. The plan was rewritten in place: Goal, Context, Hard rules, Contracts, Reference implementation, Affected files, Wiring, Breaking changes, Steps 1–16, Tests, Browser test, How to verify.
