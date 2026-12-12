## Plan validation (codex): 20261212-140244-narrow-plan-chat-stack.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Usability] The proposed toast reset puts an interactive, nearly full-width toast directly over the chat input. `#toasts` sits 16 px from the bottom, is up to 360 px wide, and its children accept pointer events; the chat input also sits at the bottom of the stacked panel. The plan acknowledges the overlap but only asks the browser test to report it if typing fails. — `apps/dashboard/page/js/alerts/toasts.css:3`, `apps/dashboard/features/chat/panel.css:99`, `.plans/20261212-140244-narrow-plan-chat-stack.md:28` — A visible toast can prevent a phone user from tapping the input, undermining the stated goal of keeping chat usable. Specify a narrow-screen toast placement or interaction that keeps the input accessible, and make that an acceptance criterion.

### Non-blocking concerns

- [Reference implementation] The explanation that `width:100%` plus the border can exceed the row overlooks the global `box-sizing:border-box` rule. — `apps/dashboard/page/js/shell/base.css:24`, `.plans/20261212-140244-narrow-plan-chat-stack.md:49` — Correct the rationale for choosing `width:auto`.
- [Verification] The browser profile notes and the live old dashboard’s data were not verified within this read-only review. — `.plans/20261212-140244-narrow-plan-chat-stack.md:115` — The browser test should verify its baseline and test data before comparing layouts.

### Edge cases the plan should address

- A toast or a stack of toasts is visible while the user taps and types in the chat input at 390 px and in a short window — the toast container can cover the input.
- The chat has a wrapped header, tabs, or a permission prompt in a short window — these non-shrinking elements can leave too little room for the message list or input.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-140244-narrow-plan-chat-stack.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify a narrow-screen toast placement or interaction that keeps the chat input accessible while a toast is visible. Make tapping and typing in the input an acceptance criterion, including with multiple toasts and a short window. The proposed reset puts the interactive toast at the bottom right over the bottom of the stacked chat (evidence: apps/dashboard/page/js/alerts/toasts.css:3, apps/dashboard/features/chat/panel.css:99, .plans/20261212-140244-narrow-plan-chat-stack.md:28).

SHOULD FIX:
1. Correct the rationale for width:auto: the global border-box rule means width:100% already includes the border (evidence: apps/dashboard/page/js/shell/base.css:24, .plans/20261212-140244-narrow-plan-chat-stack.md:49).
2. Require the browser test to verify its old-app baseline and made-up test data before comparing layouts; those live conditions were not verified by the read-only review (evidence: .plans/20261212-140244-narrow-plan-chat-stack.md:115).

ADD THESE EDGE CASES:
- A toast or stack of toasts is visible while the user taps and types in the chat input at 390 px and in a short window.
- A wrapped chat header, tabs, or a permission prompt is visible in a short window; check that the message list and input remain usable.

Do not change anything the validation did not flag.
```