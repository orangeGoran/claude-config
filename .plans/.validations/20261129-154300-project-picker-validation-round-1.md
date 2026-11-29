# Validation round 1: 20261129-154300-project-picker.md

- Claude (`plan-validator`): ON — NEEDS REWORK (5 blocking, 12 non-blocking)
- Codex (`validate-plan`): ON — NEEDS REWORK (5 blocking, 2 non-blocking)
- Regressions from the previous round: none (round 1)

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B3 | A pick undoes itself: `refreshOnce()` calls `renderDetail(false)` (app.js `if (selected && !typing) renderDetail(false);`), and the step 4 switch sets the pick back to the open plan's project | VALID | `scopeOpenSwitch` (switch only on a new key), `setProjScope` closes an out-of-scope plan (steps 1, 3, 5); unit test + browser flow |
| F2 | Claude B2, Codex B2 | A missing `proj` keeps the stored pick also on `popstate`, and `syncUrl()` pushes again: Back is trapped | VALID | `scopeFromUrl(param, stored, atStart)`, `readUrl(atStart)`, a `proj`-only change replaces unless it is a pick (steps 1, 4); unit test + browser flow |
| F3 | Claude B3 | The test "the tab icon is the Shipyard icon … and the header has no logo" asserts `title="close the open plan">Plans</a>`; the icon must show only in a narrow window | VALID | step 15 rewrites the test; `.hdico` hidden in a wide window (step 16); listed in Breaking changes and Affected files |
| F4 | Claude B4 | The empty main area and `ckOn` use `ckPick()`, not the pick | VALID | step 8 (and `ckOn` in step 7): group pick → its checklist; project pick → "Select a plan on the left."; browser table row |
| F5 | Claude B5, Codex NB2 | The browser test dashboard uses the real `HOME`; a Settings save writes `~/.claude/pipeline-projects.json` (server.mjs `REG_FILE`) | VALID | Browser test runs on a scratch `HOME` with a made-up registry; Hard rules line |
| F6 | Codex B1, Claude N1 | A group pick shows the checklist only with no plan open and the Board off | VALID | `setProjScope(v, 'pick')` with a group always calls `showChecklist(g)` (step 3); Context records the reason (owner rule has no condition) |
| F7 | Codex B4 | The `boardF` loader spreads every saved key, so `project` survives | VALID | `boardFLoad` keeps only `tag`, `archived` (step 2); unit test; Contracts |
| F8 | Codex B5 | `drawSessionTabs()` hides the strip when the scoped list is empty, so `+N other` is unreachable | VALID | `S.hidden = !list.length && !hiddenN` (step 7); browser table |
| F9 | Claude N2 | `?checklist=` calls `showChecklist` twice | VALID | step 13 |
| F10 | Claude N3 | `scopeValid` place not defined | VALID | step 6: right after `state = next`, before `renderList()` |
| F11 | Claude N4 | Global `scope` shadows the lanes parameter `scope` | VALID | renamed `projScope` / `setProjScope`; Deviations |
| F12 | Claude N5 | `openLanes()` `finally` re-enables ⚡ | VALID | step 11 (`lanesAllBusy`, `drawScopeBtn()` in `finally`) |
| F13 | Claude N6 | `scopeMenu` order is not the sidebar order; `repos` undefined | VALID | step 1 mirrors the sidebar; `repos` = all repos of the group; unit test order changed |
| F14 | Claude N7 | `app.css` comment about tabs at the sidebar edge; measure `--hdl` | VALID | step 16, Breaking changes, browser widths |
| F15 | Claude N8 | `<title>Plans</title>`; fallback is in `paintTitle()` | VALID | step 14; markup test |
| F16 | Claude N9 | `boardWithTag('scout')` under a pick | VALID | step 10: resets the pick to all projects; Context |
| F17 | Claude N10 | `revealInSide` clears the search box for an alert of another project | VALID | step 7: `visibleWts(true)` in `revealInSide()` |
| F18 | Claude N11 | Switch and URL rules have no unit test | VALID | `scopeFromUrl`, `scopeOpenSwitch` pure + tested |
| F19 | Claude N12 | Two browser tabs share `dash-scope` | VALID | Context: last pick wins at reload, no `storage` listener |
| F20 | Codex NB1 | The served-page `id="bfProj"` absence check cannot prove the removal | INVALID | The server inlines `app.js` (server.mjs `PAGE` fills `<!--@JS-->`), and today's `renderBoard()` source holds `'<select id="bfProj"'`, so the served page contains `id="bfProj"` today and the check fails before the change. Kept, with this reason written in the Tests section |

Only Claude found: F3, F4, F9–F19. Only Codex found: F7, F8, F20.

## Validation response

- Accepted and applied: F1–F19.
- Rejected: F20 (evidence above).
- Owner decisions: none needed. The product choices in F1, F4, F6, F16 and F19 follow the owner's rules and mockup, and are listed in the plan's Context as decisions the owner can overrule.
