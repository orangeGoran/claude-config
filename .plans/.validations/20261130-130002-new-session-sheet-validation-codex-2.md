## Plan validation (codex): 20261130-130002-new-session-sheet.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The start step rethrows unexpected errors to the request handler, which returns `String(e)` in the response — [.plans/20261130-130002-new-session-sheet.md:137](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:137), [apps/dashboard/server.mjs:4769](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4769) — filesystem or process errors can expose internal paths or other internal details. Specify a safe error response at the new route’s error boundary, including cleanup failures, and test that internal error text is absent.
- [Integration] The new chat hook checks `keysOwned()` before opening the sheet, but the plan also requires it to close an open palette; the browser shortcut is inserted before the existing palette gate, while the native hook depends on `openNewSession()` to close it — [.plans/20261130-130002-new-session-sheet.md:147](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:147), [apps/dashboard/page/app.js:5240](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5240). The plan does not specify how the sheet’s own Enter shortcut is handled: the existing global listener runs in capture phase and returns when the dialog owns keys. Add a dialog-specific keyboard handler and behavior tests for ⌘Enter/Ctrl+Enter, including composition and duplicate submissions.

### Non-blocking concerns

- [Verification] `appStatus()` and its associated hook contract do not exist in the current checkout; they are specified by the prerequisite plan — [.plans/20261127-230104-plans-mac-native-parts.md:166](/Users/gorantubic/Workspace/claude-config/.plans/20261127-230104-plans-mac-native-parts.md:166). Verify the merged prerequisite’s actual implementation before applying the integration.
- [Concurrency] The archive check observes only the current dashboard’s in-memory `chats` map — [.plans/20261130-130002-new-session-sheet.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130002-new-session-sheet.md:138), [apps/dashboard/server.mjs:3216](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3216). Clarify the behavior when another dashboard instance owns the relay, and cover it or document the limit.

### Edge cases the plan should address

- A chat start encounters a filesystem error or cleanup also fails — the response must remain safe and the remaining state must be reported accurately.
- The user submits with the keyboard while an input method is composing, or presses the shortcut twice — the sheet should not start unintended or duplicate chats.
- A project chat is active on another dashboard instance when archive is requested — the local busy check may not see it.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-130002-new-session-sheet.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify a safe error response at the new project-chat route’s error boundary, including failures during cleanup, and add tests that internal error details are absent. The current step rethrows to a handler that returns String(e). (evidence: .plans/20261130-130002-new-session-sheet.md:137; apps/dashboard/server.mjs:4769)
2. Specify the sheet’s dialog-specific ⌘Enter/Ctrl+Enter handler and add behavior tests for submission, input-method composition, and duplicate submissions. The global keyboard listener runs in capture phase and returns while the dialog owns keys. (evidence: .plans/20261130-130002-new-session-sheet.md:147; apps/dashboard/page/app.js:5240)

SHOULD FIX:
1. Require the implementer to check the merged prerequisite’s actual appStatus() and hook contract before integrating project-chat counts. (evidence: .plans/20261127-230104-plans-mac-native-parts.md:166)
2. Clarify and test, or document, archive behavior when another dashboard instance owns the chat relay; the proposed busy check reads the local chats map. (evidence: .plans/20261130-130002-new-session-sheet.md:138; apps/dashboard/server.mjs:3216)

ADD THESE EDGE CASES:
- A filesystem error during chat start, including a second error during cleanup.
- Keyboard submission during input-method composition and repeated submission.
- Archive requested while another dashboard instance owns an active project chat.

Do not change anything the validation did not flag.
```