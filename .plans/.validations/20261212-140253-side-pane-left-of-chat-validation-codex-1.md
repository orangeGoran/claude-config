## Plan validation (codex): 20261212-140253-side-pane-left-of-chat.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The sticky-note district calculation cuts every other district at the pane’s left edge. Once the pane moves left of the chat, this removes the visible chat district, so the note cannot move into it as it does when the pane is closed. The plan asks only to check this sibling behavior, with no fix — `apps/dashboard/page/js/shell/sticky-note.js:193`, `apps/dashboard/page/js/shell/sticky-note.js:204` — Update the district calculation to preserve visible areas to the right of the pane, and add tests for the pane beside the chat.
- [Test isolation] The browser-test command uses the default HOME and does not require the identity check before clicks. The server reads its project registry from HOME, so a free port alone does not establish that the test dashboard owns its data — `apps/dashboard/server.mjs:63`, `apps/dashboard/AGENTS.md:31`, `.plans/20261212-140253-side-pane-left-of-chat.md:104` — Specify a throwaway HOME and registry, and require checking that every project root in `/api/state` belongs to the test folder before interacting.

### Non-blocking concerns

- [Overlap] The plan records that the chats side-view plan must reset `#logpane`, but that plan currently resets only the toasts and merged card — `.plans/20261211-175211-dashboard-chats-side-view.md:174` — Carry this dependency into that plan before it is implemented.

### Edge cases the plan should address

- An open pane between the main page and chat — preserve the chat as a sticky-note district while excluding the area covered by the pane.
- A saved pane width larger than the space left by a widened chat — check the visible width and behavior when the chat narrows again.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-140253-side-pane-left-of-chat.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Update noteDistrictBoxes() so an open side pane beside the chat does not remove the visible chat district. Add tests for the pane between the main page and chat, including exclusion of covered areas. (evidence: apps/dashboard/page/js/shell/sticky-note.js:193, apps/dashboard/page/js/shell/sticky-note.js:204)
2. Specify a throwaway HOME and registry for the browser-test dashboard. Before any click or post, check that every project root in its /api/state belongs to the test folder. (evidence: apps/dashboard/server.mjs:63, apps/dashboard/AGENTS.md:31, .plans/20261212-140253-side-pane-left-of-chat.md:104)

SHOULD FIX:
1. Carry the #logpane reset dependency into the chats side-view plan before that plan is implemented. (evidence: .plans/20261211-175211-dashboard-chats-side-view.md:174)

ADD THESE EDGE CASES:
- An open pane between the main page and chat: retain the visible chat as a sticky-note district.
- A saved pane width larger than the space left by a widened chat: check the visible width and behavior when the chat narrows again.

Do not change anything the validation did not flag.
```