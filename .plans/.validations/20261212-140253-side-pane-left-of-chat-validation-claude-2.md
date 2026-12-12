**Validation round:** 2

## Plan validation: 20261212-140253-side-pane-left-of-chat.md

**Verdict:** NEEDS REWORK

TLDR: The round-1 edits are correct. The sticky-note case gives exactly the stated boxes and does not break the later lines. The lsplit cut parses and gives 500 (new code) and 960 (main). Step numbers and cross references are right. But the core CSS line `right:var(--chatw, 0px)` puts the pane's right edge 6 px too far right. `.wrap` has a 6 px right padding, so the pane still covers the whole 6 px `#csplit`, and the defect stays. Also, the browser-test start command has no allow rule in the form the plan writes it.

### Blocking issues

- [Discrepancy / root cause] With `#logpane { right:var(--chatw, 0px) }`, the pane still covers `#csplit` completely. Evidence: `apps/dashboard/page/js/shell/panel-frame.css:5` `.wrap { padding:0 6px 6px; }` (loaded after base.css, `apps/dashboard/page/styles.mjs:18`). `#chat` and `#csplit` sit inside `.wrap` (`apps/dashboard/page/page.html:34,57-63`), so the chat's right edge is at `innerWidth - 6`. `--chatw` is `chat.offsetWidth + csplit.offsetWidth` (`apps/dashboard/features/chat/panel.js:7`), with no padding. Example at 1440 px with a 460 px chat: the chat is [974, 1434], `#csplit` is [968, 974], `--chatw` = 466, so the pane's right edge = 1440 - 466 = 974. The pane (fixed, z-index 10, `lanes.css:47-50`) covers x 968..974, which is the whole divider (`.csplit { width:6px }`, `panel-frame.css:15`). A drag or a double-click on `#csplit` still goes to the pane. The toasts and merged card hide this offset because they add 16 px. Browser step 1 ("the pane's right edge equals the left edge of #csplit, within 1 px") would fail, so the run would stop on its own fix. Fix: make the pane end at the left edge of `#csplit`, and give it no gap when there is no chat. Option 1 (recommended): in the ResizeObserver of `initChatPanel()`, also set `--paner` = `#csplit` hidden ? `0px` : `(innerWidth - csplit.getBoundingClientRect().left) + 'px'`. Use `right:var(--paner, 0px)` and `calc(100vw - var(--paner, 0px))` in the caps. Add `panel.js` to Affected files, and add a unit test with stand-ins. Option 2: `body:has(#chat:not([hidden])) #logpane { right:calc(var(--chatw) + 6px) }`, with a comment that ties 6 px to the `.wrap` padding. Either way, change the Reference implementation mirror and its deviation note, the unit-test strings in side-pane-place.test.mjs, and the step 6b rects to the real layout (chat [974, 1434], pane right 968).
- [Commands / allow rule] The Browser test start command `HOME=<throwaway home> DASH_PORT=<free port> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs` (plan line 108) matches no allow rule. The only matching rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:81`), and it needs the command to start with `DASH_PORT=`. `.claude/settings.json` has no `HOME=` rule. A headless run stops as BLOCKED at this command. Fix: put `DASH_PORT=` first: `DASH_PORT=<free port> HOME=<throwaway home> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs`. The `*` covers the rest.

### Non-blocking concerns

- [Round-1 edit check: sticky note case] Verified by hand against `apps/dashboard/test/dashboard-page-layout.test.mjs:217-236` and `sticky-note.js:193-206`. Inserted after line 225, `rects` holds `#logpane: null`, `aside`, and `#detail [320..1440]`. The new values give, in `noteDistricts` order: pane 456..974; list 0..320 (l < 974, r = min(320, 456)); main 320..456 (cut); chat 980..1440 (l 980 >= 974, kept). All widths are 40 px or more, so the result is exactly `[['pane',456,974],['list',0,320],['main',320,456],['chat',980,1440]]`. On main the chat gets r = 456 < l and is dropped, so the case fails on main. The later lines are safe: lines 227-230 set `#ptree`, `#chat` and `#detail` again and delete `aside`, so the `#detail` value that is left (974) does not matter. The match regex at line 217 still works when the comments change, but only if the new doc comment of `noteDistrictBoxes()` has no line that is exactly `}`. These rects show a layout with no `.wrap` padding. After the blocking fix, use the real values (see above).
- [Round-1 edit check: lsplit cut] Verified against `apps/dashboard/features/pr/selected-lines.js:38-49`. The start text is at line 38. The first line that is exactly `  });` is line 49 (the inner line 48 is `    }, { once: true });`, with 4 spaces), so the cut is the whole statement and parses. Each free name in the cut (`byId`, `setLogWidth`, `window`, `document`, `e.preventDefault`, `e.currentTarget.classList`) has a stand-in. With the new code: 980 - 480 = 500. On main: 1440 - 480 = 960. The test can fail.
- [Step numbers] Steps 1-7 are numbered in order. The Tests section links to "step 6a" and "step 6b" correctly. Context "Step 4" and Browser siblings "step 7 of the comparison" (the sticky note item) are right.
- [Test wording] Step 6a says `assert.match` "for" a literal string. `assert.match` needs a RegExp, so the text must be escaped (`\(`, `\.`). Say so, or use `assert.ok(selectedSrc.includes(...))`.
- [Edge] At 440 px and less, the pane is `right:0` over the chat. In `noteDistrictBoxes()` the chat has `l < pane.r`, so it is cut and dropped, as intended. No change needed. Worth one line in Context.

### Edge cases the plan should address

- The `.wrap` right padding (6 px) between the chat and the window edge: the pane must end at `#csplit`'s left edge, not at `innerWidth - --chatw`.
- The chat is shown with a `--fs` font scale: the chat width changes, the ResizeObserver fires, and the pane follows. Covered after the fix if the value comes from the observer.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (they exist, but the claim that `--chatw` puts the pane at the chat's left edge is wrong by the 6 px `.wrap` padding)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: no test reads `right:0` or `min-width:400px` of `lanes.css`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint: N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (How to verify: yes, through `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(grep *)`; Browser test start command: no)

```
Update the plan at .plans/20261212-140253-side-pane-left-of-chat.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the pane end at the left edge of #csplit, not at innerWidth - --chatw. .wrap has a 6 px right padding (apps/dashboard/page/js/shell/panel-frame.css:5), and --chatw is chat + csplit only (apps/dashboard/features/chat/panel.js:7). So right:var(--chatw, 0px) puts the pane over x 968..974 at 1440 px, which is the whole #csplit. Recommended: in the ResizeObserver of initChatPanel(), also set --paner = #csplit hidden ? 0px : (innerWidth - csplit.getBoundingClientRect().left)px. Use right:var(--paner, 0px) and calc(100vw - var(--paner, 0px)) in the max-width and min-width caps. Add panel.js to Affected files and Steps, and add a unit test with stand-ins. Change the Context root-cause text, the Reference implementation mirror, the side-pane-place.test.mjs strings, and the step 6b rects (chat [974,50,1434,900], pane [450,0,968,900], expected main 320..450 and chat 974..1434). (evidence: apps/dashboard/page/js/shell/panel-frame.css:5, apps/dashboard/page/page.html:34-63, apps/dashboard/features/chat/panel.js:7)
2. Put DASH_PORT= first in the Browser test start command: DASH_PORT=<free port> HOME=<throwaway home> DASH_NO_OPEN=1 DASH_WATCH_MS=0 node apps/dashboard/server.mjs. Only then does it match Bash(DASH_PORT=* node apps/dashboard/server.mjs*). (evidence: .claude/scripts/auto-pipeline.sh:81)

SHOULD FIX:
1. In step 6a, say that the assert.match pattern is an escaped RegExp, or use assert.ok(selectedSrc.includes(...)). (evidence: apps/dashboard/test/dashboard-page-layout.test.mjs:283-302)
2. In step 4, keep the new doc comment of noteDistrictBoxes() free of a line that is exactly "}". The test regex cuts at the first such line. (evidence: apps/dashboard/test/dashboard-page-layout.test.mjs:217)

ADD THESE EDGE CASES:
- The 6 px .wrap padding right of the chat: the pane's right edge equals the left edge of #csplit.
- At 440 px and less, the pane covers the chat, and noteDistrictBoxes() drops the chat district, as intended.

Do not change anything the validation did not flag.
```
