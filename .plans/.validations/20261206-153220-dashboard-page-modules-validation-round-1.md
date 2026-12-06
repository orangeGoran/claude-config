# Validation round 1: 20261206-153220-dashboard-page-modules.md

- Claude: ON (APPROVE WITH CHANGES) — `.plans/.validations/20261206-153220-dashboard-page-modules-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261206-153220-dashboard-page-modules-validation-codex-1.md`
- Snapshot: `.plans/.validations/20261206-153220-dashboard-page-modules-pre-round-1.md`
- Regressions: 0 (first round)

## Findings

| # | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The `PAGE_MODULES` regex has `\\.` and does not match `insights-math.js` | INVALID | The plan text has `/^[a-z0-9-]+\.js$/` (`grep -n "a-z0-9-" .plans/20261206-153220-dashboard-page-modules.md`); one backslash | None |
| F2 | Codex + Claude (blocking) | 2 of the 15 `insMath()` tests also read the page text and `pageBlock()` | VALID | `test/dashboard.test.mjs`: "insWeekStart and insBuckets…" reads `page` (the `insUnit` line assert); "a project that is only in the run log gets a hue…" reads `PROJ_HUES` and `insLook()` | Step 7: move 13, keep the 2 in `dashboard.test.mjs` with the import and `pageText()`; Affected files, Unit tests |
| F3 | Codex + Claude (blocking) | The purity test rejects the words `document`/`localStorage`, which the module header and the `insFilter` doc comment contain | VALID | `app.js` insights block, `insFilter` doc comment names `localStorage`; step 1 header names both | Unit tests: strip comments, then check `\bdocument\b`, `\bwindow\b`, `\blocalStorage\b`, `import` |
| F4 | Claude (blocking) | `scripts/docs-media.mjs` calls the page global `openLauncherSetup('billing-service')` | VALID, and wider: it also calls `refresh()` | `grep -nE "(js\|until)\(" scripts/docs-media.mjs`: the `openLauncherSetup` and `refresh()` evaluate expressions | Decision bullet; step 5 changes the script (Settings → `[data-lset]` click; drop `refresh()`); new text test in step 8; Affected files; Breaking changes; Harness constraints |
| F5 | Claude (blocking) | The owner question is open, and the `Waits for` line starts the run by itself when #60 merges | VALID | Plan header `Waits for`; Questions for the owner | Questions for the owner: push only after the owner answers (the conductor pushes only plans with no owner questions) |
| F6 | Codex (concern) | `ROUTES`/`router.mjs` are not on main yet | VALID | Route table plan is running | Step 4: open the merged `ROUTES` and `router.mjs` first and use their form |
| F7 | Claude (should fix) | "The parent entry 4 says `page/js/main.js`" is out of date (this session updated the parent) | VALID | Parent entry 4 | Decision bullet reworded |
| F8 | Claude (should fix) | Step 9 drops a rule part that is still true (harnesses that cut `inline()` declare their globals) | VALID | `apps/dashboard/AGENTS.md` `<!--` rule | Step 9: keep that part as its own rule |
| F9 | Claude (should fix) | Step 8 finds the misdirected reads only by failure; negative asserts pass silently | VALID | `assert.doesNotMatch(page, /pagemenu…/)` in the Ship \| Stats switch test | Step 8: all 28 reads use `pageText()` (shell + `/app.js`), so every assert covers the same text as before |
| F10 | Claude (should fix) | `([f, text])` shadows the `text` helper of `server.mjs` | VALID | `const text = (res, t) =>` in `server.mjs` | Step 4: `src` |
| F11 | Claude (should fix) | Put the file-name pattern into the new AGENTS rule | VALID | Step 3 pattern | Step 9 rule names `^[a-z0-9-]+\.js$` |
| F12 | Claude (should fix) | `docs/roadmap.md` line says "plans 2 to 5 are not written yet" | VALID | `docs/roadmap.md`, Split the dashboard monolith line | Step 10 updates that part |

Found by one validator only: F4, F5, F7–F12 (Claude); F1, F6 (Codex). The browser-test notes outside the repo were checked by the planner: no page function call (`grep` of `notes.md`).

## Validation response

```text
Round 1 of .plans/20261206-153220-dashboard-page-modules.md: 12 findings. Accepted 11 (F2–F12), rejected 1 (F1: the regex in the plan has one backslash). Changes: 13 insights tests move, 2 stay with the import and pageText(); the purity test ignores comments; scripts/docs-media.mjs clicks Settings and drops refresh() (new text test); all 28 page reads use the shell plus /app.js; the route row form is read from the merged route table; the AGENTS rule keeps the harness part and names the file pattern; the roadmap line drops plan 4 from "not written yet"; the owner question must be answered before the push.
```
