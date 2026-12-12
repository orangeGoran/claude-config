## Plan validation (codex): 20261212-140529-files-changed-narrow-window.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Behavior] The proposed width change alters the `view` key, which makes the existing redraw treat the same file as a new view and discard its scroll position — `apps/dashboard/features/pr/monaco.js:264` and `apps/dashboard/features/pr/monaco.js:273` — resizing across 600 px sends the reader back to the first change instead of keeping their place. Keep the current position across a width-only redraw and test it in both directions.
- [Project rules] The changelog validation command is in “How to verify” but is absent from the root Commands table and `package.json` — `AGENTS.md:130` and `changelog.d/AGENTS.md:8` — the root rule requires skill commands to come from the table or manifest. Add the command to the root table through an authorized owner-by-hand step, or revise the verification approach to comply with that rule.

### Non-blocking concerns

- [Tests] The proposed Monaco tests inspect source text rather than exercising the resize callback and redraw — `apps/dashboard/features/pr/monaco.js:247` and `apps/dashboard/features/pr/monaco.js:273` — add a behavior test for the callback, including the saved one-column choice and an open view.
- [Browser test] The plan specifies a made-up PR fixture but does not describe the changed worktree needed for the no-PR route — `apps/dashboard/features/pr/selected-lines.js:120` — specify data for both routes. The permitted fixture setup in the browser-test profile was not verified; reading that external profile would be needed to prove it is available.

### Edge cases the plan should address

- A resize while the file search is composing text — a redraw replaces the input at `apps/dashboard/features/pr/monaco.js:280` and can interrupt composition.
- A long project chip or a short viewport — verify that the review bar and stacked panes remain usable when their content has little space.
- Resize with the saved one-column choice, and while Monaco or the whole file is still loading — verify that the saved choice and current file remain correct.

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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-140529-files-changed-narrow-window.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the current diff scroll position when a width-only redraw changes the shown column mode, and test resizing in both directions. The proposed view-key change otherwise makes the existing redraw treat the same file as a new view. (evidence: apps/dashboard/features/pr/monaco.js:264, apps/dashboard/features/pr/monaco.js:273)
2. Make the changelog validation command comply with the root command-source rule: add it to the root Commands table through an authorized owner-by-hand step, or revise the verification approach. (evidence: AGENTS.md:130, changelog.d/AGENTS.md:8)

SHOULD FIX:
1. Add a behavior test of the resize callback and redraw, including an open view and the saved one-column choice. (evidence: apps/dashboard/features/pr/monaco.js:247, apps/dashboard/features/pr/monaco.js:273)
2. Specify the changed-worktree fixture for the no-PR browser route and verify that the browser-test profile permits its setup. (evidence: apps/dashboard/features/pr/selected-lines.js:120)

ADD THESE EDGE CASES:
- Resize while the file search is composing text; the redraw replaces its input. (evidence: apps/dashboard/features/pr/monaco.js:280)
- A long project chip and a short viewport.
- Resize with the saved one-column choice, and while Monaco or the whole file is loading.

Do not change anything the validation did not flag.
```