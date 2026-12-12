## Plan validation (codex): 20261212-140244-narrow-plan-chat-stack.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The column rule applies to the Board as well as the plan view. In `body.bpanel`, the existing, more specific detail rule keeps a minimum 380 px flex basis, now interpreted as height; the Board is another flex child ahead of it. The Board, plan and chat can therefore exceed the available height and push content out of view. The existing left margin also becomes inappropriate in the column layout. — `.plans/20261212-140244-narrow-plan-chat-stack.md:67`, `apps/dashboard/page/js/ship/board.css:36`, `apps/dashboard/page/js/shell/panel-frame.css:17` — Define the narrow Board layout explicitly or scope the stacking rule to views where it is valid, and test the open Board panel with and without chat.

- [Test isolation] The browser-test command uses the real home directory, while the server reads its project registry and dashboard state from that home. The plan also asks for interaction without requiring the test dashboard’s project roots to be checked first. — `.plans/20261212-140244-narrow-plan-chat-stack.md:107`, `apps/dashboard/server.mjs:62`, `apps/dashboard/AGENTS.md:31` — Specify an isolated test home and registry, require the `/api/state` ownership check before clicks or posts, and provide an allowed headless command for the resulting setup.

### Non-blocking concerns

- [Tests] The static cases do not assert the proposed chat flex basis or detail flex value, so they can pass when the intended height split is removed. — `.plans/20261212-140244-narrow-plan-chat-stack.md:83` — Add checks for those declarations and a browser check of the usable height split.
- [Verification] The browser test checks 390 px and 1440 px but omits the 600 px boundary and the first width above it. — `.plans/20261212-140244-narrow-plan-chat-stack.md:106` — Check 600 px and 601 px to prove the breakpoint and preserve the wide layout.
- [Verification] The old app at port 4899 and its test data were not verified in this read-only review. — `.plans/20261212-140244-narrow-plan-chat-stack.md:108` — Make the baseline reproducible with an isolated old-code instance and the same made-up data.

### Edge cases the plan should address

- A short viewport or enlarged text — fixed-height chat children can consume the 55% allocation and leave the input or messages unusable.
- Opening the plan list on a narrow window — the remaining content width can be about 80 px, so check that the chat remains usable or explicitly document the limitation.
- Switching plans while narrow, then widening — `chatBind()` reapplies the stored width; verify that the saved wide width still returns.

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
Update the plan at .plans/20261212-140244-narrow-plan-chat-stack.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define the narrow Board layout explicitly or scope the stacking rule to views where it is valid. Account for the Board's existing 380 px detail flex basis and left margin, and test the open Board panel with and without chat. (evidence: .plans/20261212-140244-narrow-plan-chat-stack.md:67; apps/dashboard/page/js/ship/board.css:36; apps/dashboard/page/js/shell/panel-frame.css:17)
2. Specify an isolated test home and registry for the browser test, require a check that every /api/state project root is in the test's own folder before clicks or posts, and provide an allowed headless command for the resulting setup. (evidence: .plans/20261212-140244-narrow-plan-chat-stack.md:107; apps/dashboard/server.mjs:62; apps/dashboard/AGENTS.md:31)

SHOULD FIX:
1. Assert the chat and detail flex values in the static tests and check the usable height split in the browser. (evidence: .plans/20261212-140244-narrow-plan-chat-stack.md:83)
2. Add browser checks at 600 px and 601 px. (evidence: .plans/20261212-140244-narrow-plan-chat-stack.md:106)
3. Make the old-app baseline reproducible with an isolated old-code instance and the same made-up data. Port 4899 and its data were not verified. (evidence: .plans/20261212-140244-narrow-plan-chat-stack.md:108)

ADD THESE EDGE CASES:
- A short viewport or enlarged text, where fixed-height chat children can leave the input or messages unusable.
- The narrow plan list opened, leaving about 80 px for the content.
- Switching plans while narrow and then widening, to verify the saved wide chat width returns.

Do not change anything the validation did not flag.
```