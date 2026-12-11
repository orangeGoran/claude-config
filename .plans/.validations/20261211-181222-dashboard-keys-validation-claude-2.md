**Validation round:** 2

## Plan validation: 20261211-181222-dashboard-keys.md

**Verdict:** APPROVE WITH CHANGES

All the round 1 fixes (F1 to F11, F13) are in the plan and are correct. I found no blocking issue. Two small points remain.

### Round 1 fixes: check
- F1: D1 walks `conductors`, `sprints[].leads` and `chats`. D2 builds `{ kind, key, group, project, lead, sprint }` from the row fields of plan 3 step 8 and the `data-*` fields of plan 3 step 10. Step 1 checks the merged shape. The unit test has the nested lead. OK.
- F2: step 3 imports `chatGroups`. It is in the wiring table and the page check. OK.
- F3: the launch gate bullet is there, and step 10 records only answers. It matches parent plan line 62. OK.
- F4: D6 adds a `nextask` row to `PALETTE_ACTIONS` (app.js:2490). It has a page check. OK.
- F5 and F6: the browser test checks the `/api/state` roots before the first `dash.mjs` call, and passes `--port`. OK.
- F7: "each key once" is in D1, and the unit test has the lead under two sprints. OK.
- F8: D1 uses `!p.archived && p.chatWaits > 0 && scopeHas(...)`. These fields and `scopeHas` exist (app.js:2135, 2414; page/js/shell/scope.js:4). OK.
- F9: D7 and step 5 guard on `sideState.hidden || sideState.view !== 'chats'`. Plan 1 step 2 has `sideState` and plan 3 step 14 has `view`. OK.
- F10: the doc test checks both directions. OK.
- F11: the ✕ and the focus are in the browser test. OK.

### Repository checks
- The Control+Shift+T line is at app.js:2709, after `if (open) return;` (2694). So the new lines also run only when the palette is closed. `keysOwned` is at 2675-2676, and `tabHook` at 2715. The hook object is at 2747.
- The hook test is "seventeen" today (build.test.mjs:124). Plan 1 step 10 renames it to "eighteen", plan 3 does not touch Swift, so "twenty" is correct. The key test map (build.test.mjs:145-153) keys by `keyEquivalent`. Uppercase `C` and `A` do not collide with Copy and Select All (main.swift:681, 683), because the regex skips `NSText.` selectors.
- `chatAnswered` is the Set that app.js imports (app.js:18, 2138). This matches `answered.has(key)` in plan 3 step 8.
- Allow rules for "How to verify": `Bash(node --test*)`, `Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` (.claude/settings.json:38, 41, 49). No deny rule matches.

### Blocking issues
None.

### Non-blocking concerns
- [Edge case] The keydown handler runs in the capture phase (app.js:2678, 2710), so Control+Shift+A also fires in a text box. On macOS, Control+Shift+A in a text field selects to the line start (Emacs key), and the page then takes that key away. Ctrl+Shift+T already works the same way, so this is consistent. Suggestion: write it as a known limit in step 8.
- [Tests] The doc has an "Esc" row for the palette (docs/plans-dashboard.md:307), and step 2 adds an "Esc in the peek" row. The two-way doc test compares text only, so two KEYS rows can have the cell "Esc". Suggestion: in step 2, keep one KEYS row for each doc row, with the same cell text.

### Edge cases the plan should address
- Control+Shift+A while the focus is in a chat box: the press opens the next ask and does not select text. Add this to the browser test.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (plan 1 to 3 names checked against their plan texts)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1 and Q2 have a launch gate)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261211-181222-dashboard-keys.md. A validation found the issues below. There is no blocking issue. Keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 8 "Known limits", add: in a text box on macOS, Control+Shift+A goes to the next ask and does not select to the line start (evidence: apps/dashboard/page/app.js:2678, the capture-phase handler).
2. In step 2, keep one KEYS row for each row of the doc table, with the same cell text. The palette "Esc" row and the peek "Esc" row get separate texts, or one shared row (evidence: docs/plans-dashboard.md:307).

ADD THESE EDGE CASES:
- Browser test: Control+Shift+A with the focus in a chat box opens the next ask.

Do not change anything the validation did not flag.
```
