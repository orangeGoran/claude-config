**Validation round:** 2

## Plan validation: 20261130-130002-new-session-sheet.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are correct and agree with each other across D9/D13/D14, the Contracts section, steps 3/4/9/13/14 and the Tests. The symbols, signatures and texts the plan names exist as stated. No blocking issue is left. Six non-blocking points remain: four are about tests that can pass for the wrong reason or are not fully specified, and two are page details.

Verified against the code (round-1 fixes):
- `chatRestart()` busy text: "The agent is still working. Stop it or wait for the answer first." (`apps/dashboard/server.mjs:4056`). Step 4 copies it word for word, and `bg.size` is the same check as `upgradeChatOf()` (`server.mjs:1177`).
- `jumpConfirm()` uses the `wx` write, the EEXIST text and "Cannot write … : code" (`server.mjs:1760-1766`). Step 3 follows them.
- `scoutConfirm()` sends `mode: 'default'` and rolls back when the send fails (`server.mjs:1799-1812`). `chatStart()` picks `CHAT_MODES.includes(b.mode) ? b.mode : 'default'` and adds no `--resume` for a root chat with no `current` (`server.mjs:3845-3859`). D13 holds.
- `chatMessage()` refuses a missing root with "The folder … is gone" before `chatStart()` (`server.mjs:3931-3932`). Its plan-file live check is skipped for a `chat-` slug (`server.mjs:3933`). The `gone-demo` test and its cleanup are sound. `resolveProject()` does not drop a missing root (`server.mjs:202-230`).
- `chatOnLine()` adds `a.own` for a root chat (`server.mjs:3764`). `planSessions()` reads only `a.own` for a root chat (`server.mjs:3344`). `upgradeSession()` gives null for a `chat-` slug (`server.mjs:1152-1154`).
- Fake claude: `perm-3` for `/plan/` and the `(approved)` answer (`apps/dashboard/test/dashboard.test.mjs:86,139-141`); the 9.5 s turn after an interrupt of a held turn (`:70-76`); a `background` turn ends with `bg-1` alive for 2.5 s (`:99-107`). Tests C1, C2 and X1 work against it.
- `refresh()` returns at once while `ticking` (`apps/dashboard/page/app.js:4778-4782`). This makes `waitForItem()` necessary.
- POST block: `/api/conductor` and the `CHAT_POSTS` group branch come before `if (!proj || !safeName(b.slug))` (`server.mjs:4691-4722`). The cross-site check runs first for every route (`server.mjs:4472-4473`).
- `paletteDraw()` passes `[...plans, ...wts]` (`app.js:5188`). `checkAlerts()` loops over `plans` only (`app.js:4746`). The archived list uses `itemHtml(p, true)` (`app.js:737`). Steps 9 and 10 name the right places.
- `keysOwned`, the `keydown` listener and the ⌘K line are at `app.js:5240-5257`. `searchHook`, `menuHook` and `window.dashboard` are at `app.js:5262-5275`. `main.swift` does not use ⌘N yet (`apps/plans-mac/src/main.swift:399-414`). The `want` map and the hook-list test are at `apps/plans-mac/test/build.test.mjs:67-97`.
- Parent line 19 is rewritten as round 1 says. Step 20's quote "phase 3 is not written yet" matches `docs/roadmap.md:27`.

### Blocking issues
None.

### Non-blocking concerns
1. [Tests] The "one `/skill-1-plan`, not two" check can fail for the wrong reason. Every root chat in the `demo` root runs as `ses-probe`, because the fake gives that id to every start without `--resume` (`dashboard.test.mjs:50`). They all append to the same `ses-probe.jsonl`, and the history of a root chat reads that whole file (`server.mjs:3344`). The scout test's Stop answers `perm-3` with a deny, which logs `answer: /skill-1-plan Turn the scout proposal…` there (`dashboard.test.mjs:86`, `:2131`). So a count of `/skill-1-plan` in the history fails. Suggestion: assert that no text holds `/skill-1-plan /skill-1-plan`, and that the line `answer: /skill-1-plan Add a CSV export (approved)` is present.
2. [Tests] The check "`ses-probe.jsonl` is in the transcript folder of the `demo` root" cannot fail. The scout test already writes that file in the same folder (`dashboard.test.mjs:2101-2130`, same `ses-probe` id). The history assertion is the real proof that claude ran in the repo root. Suggestion: drop the file check, or check that the new answer line is in that file.
3. [Tests] Step 13 and the Tests do not say how the test cuts `waitForItem()` out of the page. It sits after the sheet block (step 13), and `pageBlock()` only cuts between markers (`dashboard.test.mjs:345-349`). With a real 250 ms wait, the "never comes" case takes 5 s. Suggestion: put `waitForItem(key, refresh, find, wait)` inside the `// --- new session sheet ---` block, with the wait as a parameter, so the test can pass a wait that takes no time.
4. [Tests] The "Every archived chat is listed" files must hold `chat: 'ask'`, because step 2 drops a file with no `chat` field. The plan says only "`archived: true`". Suggestion: say that the files hold `{ root: true, chat: 'ask', title, archived: true }`.
5. [Edge / cross-plan] The sheet textarea keeps its text after a successful start. Plan 230104 makes `appStatus().typing` true for any textarea whose `value !== defaultValue`, open or not (230104 D "No reload and no relaunch over unsent text", step 14). Then the closed `#newdlg` blocks Shipyard's reload after a server restart until the next sheet open. Suggestion: in step 13, empty the dialog (`D.innerHTML = ''`, or reset the textarea) after a successful start. Keep the text only when the start fails or the owner closes the sheet without starting.
6. [UI] `pchatItemHtml(c)` has no project pill, but the **📦 Archived** list mixes projects and draws `itemHtml(p, true)` with the pill (`app.js:466`, `:737`). Suggestion: give `pchatItemHtml(c, withProject)` and pass `true` in the archived list.

Smaller notes (no action needed unless the author agrees):
- `hasChat` is already true for a project chat, because the item has `asked: true` (`app.js:1270`). The `kind === 'chat'` edit in step 9 and its source check are extra code, but they do no harm.
- Breaking changes names `dash.mjs` as an `/api/state` reader. It does not read that endpoint (grep). The real readers are `restart.mjs:54` and `scripts/docs-media.mjs:231`, which only check `.ok`, and `main.swift`, where it is only a comment. The fields are additive, so nothing breaks.
- "A plan chat still works" (`GET /api/chat … demo-plan` answers) can hardly fail. It is a smoke check, not a test.
- A test can call the existing `raw()` helper for the 403 check (`dashboard.test.mjs:1582`, `:3013`). That is the repo pattern.

### Edge cases the plan should address
- A double click on **Start chat** in two different seconds makes two chats. Disable the button while the POST runs (the same second already gets the EEXIST text).
- A text selection in `#detail`, `#side` or `#board` makes `refreshOnce()` skip the repaint (`app.js:157-158`, `:4806`). Then `waitForItem()` can run out and show "Reload the page" although the chat started. This is rare, because a focused textarea in the dialog usually moves the selection, but the alert text should not blame a server fault.
- D14 strip: take `/skill-1-plan` out only when a space or the end of the text follows it, so `/skill-1-planner …` is not cut to `ner …`.
- Test cleanup: stop the project chat (`POST /api/chat/stop`) before you remove its file. A late `saveChat()` from a live chat writes the file again (`server.mjs:3686`). It then has no `chat` field, so it stays out of `chats`, but it is left in the temp HOME.
- Browser test: the test dashboard runs with a temp `HOME` while the real `claude` must use the owner's login. Not verified that `claude -p` signs in under a changed `HOME`. Check it before the run, or run the chat part against a copy that keeps the real `HOME` for claude.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`appStatus()` comes from 230104 by the Waits-for chain; not in this checkout)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; one wrong consumer name, additive only)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (401 not applicable; 403 cross-site covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; shapes defined in the plan)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-130002-new-session-sheet.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In the "New plan sends /skill-1-plan" test, assert that the history has the line `answer: /skill-1-plan Add a CSV export (approved)` and that no text holds `/skill-1-plan /skill-1-plan`. Do not count `/skill-1-plan` in the history: every root chat of `demo` shares `ses-probe.jsonl`, and the scout test logs its own `/skill-1-plan` answer there (evidence: apps/dashboard/test/dashboard.test.mjs:50, :86, :2131; apps/dashboard/server.mjs:3344).
2. In the "Ask" test, drop the check that `ses-probe.jsonl` exists in the demo-root transcript folder (the scout test already makes it), or check that the new answer line is in that file (evidence: apps/dashboard/test/dashboard.test.mjs:2101-2130).
3. Put `waitForItem()` inside the `// --- new session sheet ---` block with its refresh, find and wait as parameters (`waitForItem(key, refresh, find, wait)`), and say in Tests that the test passes a wait that takes no time (evidence: apps/dashboard/test/dashboard.test.mjs:345-349; step 13).
4. In "Every archived chat is listed", say that the test files hold `{ root: true, chat: 'ask', title, archived: true }`. Step 2 drops a file with no `chat` field.
5. In step 13, empty `#newdlg` (or reset its textarea) after a successful start, so the `appStatus().typing` check of plan 230104 does not see the old text in the closed dialog and block Shipyard's reload (evidence: .plans/20261127-230104-plans-mac-native-parts.md step 14).
6. Give `pchatItemHtml(c, withProject)` and pass `true` in the 📦 Archived list, as `itemHtml(p, true)` shows the project pill there (evidence: apps/dashboard/page/app.js:466, :737).

ADD THESE EDGE CASES:
- Disable **Start chat** while the POST runs, so a double click does not make two chats.
- A text selection in #detail, #side or #board makes refreshOnce() skip the repaint (app.js:157-158, :4806); the waitForItem() alert must not say that the start failed.
- D14: take `/skill-1-plan` out only when a space or the end of the text follows it.
- Test cleanup: POST /api/chat/stop for each project chat before you remove its file (a late saveChat() writes it again, server.mjs:3686).
- Browser test: confirm that the real `claude -p` signs in when the test dashboard runs with a temp HOME, or keep the real HOME for the chat part.

Do not change anything the validation did not flag.
```
