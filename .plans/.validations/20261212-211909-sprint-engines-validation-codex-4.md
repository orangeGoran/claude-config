## Plan validation (codex): 20261212-211909-sprint-engines.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Error handling] Step 6 says unrelated sprint errors must not block an engine change, but also says to parse the result and refuse errors. The deadline implementation it mirrors rejects any parsed error. Following that pattern would prevent an engine change whenever an unrelated error already exists. — `.plans/20261212-211909-sprint-engines.md:119`, `apps/dashboard/features/sprints/routes.mjs:394` — Compare errors before and after the edit, while retaining the explicit duplicate-Engines check, and test a sprint with an unrelated existing error.
- [Duplicate headers] The plan requires duplicate Engines lines to produce an error, but does not require `engines` to be cleared in that case. `enginesFor()` uses the map when it has a step, so an implementation that retains the first line would launch with an ambiguous sprint setting. — `.plans/20261212-211909-sprint-engines.md:117`, `.plans/20261212-211909-sprint-engines.md:119` — Specify that duplicate Engines lines yield an empty map and global launch settings; add a lookup test.
- [Browser test] The test starts the dashboard with `DASH_WATCH_MS=0` but expects a subsequent state tick to repaint after a file edit. The described setup does not establish a tick or another refresh trigger, so the test cannot reliably verify the focus behavior. — `.plans/20261212-211909-sprint-engines.md:163`, `.plans/20261212-211909-sprint-engines.md:164` — Use a deterministic refresh trigger compatible with the test dashboard and specify how to wait for the repaint.

### Non-blocking concerns

- [Repaint] The proposed focus guard remains in effect while the select retains focus, including after its dropdown closes. Specify or test how the deferred repaint occurs on blur so an unrelated file change does not remain hidden until a later refresh. — `.plans/20261212-211909-sprint-engines.md:126`

### Edge cases the plan should address

- A sprint has an unrelated existing validation error when its engine is changed — the edit should preserve that error without accepting a new one.
- Two Engines lines both contain valid but different values — launch must use the global settings until the ambiguity is fixed.
- A select loses focus after a state update was deferred — the latest card state must appear.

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
Update the plan at .plans/20261212-211909-sprint-engines.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how sprintEngines() compares validation errors before and after an edit so unrelated existing errors do not block it, while new errors and duplicate Engines headers still do. Add a test with an unrelated existing error. The deadline reference rejects any parsed error. (evidence: .plans/20261212-211909-sprint-engines.md:119; apps/dashboard/features/sprints/routes.mjs:394)
2. Specify that duplicate Engines headers clear the parsed engine map and make enginesFor() use global settings. Add a lookup test with two different valid lines. (evidence: .plans/20261212-211909-sprint-engines.md:117; .plans/20261212-211909-sprint-engines.md:119)
3. Give the browser test a deterministic refresh trigger and wait condition. Its dashboard disables the watcher but the test expects a subsequent state tick. (evidence: .plans/20261212-211909-sprint-engines.md:163; .plans/20261212-211909-sprint-engines.md:164)

SHOULD FIX:
1. Specify and test how a deferred card repaint occurs when the engine select loses focus. (evidence: .plans/20261212-211909-sprint-engines.md:126)

ADD THESE EDGE CASES:
- An engine edit on a sprint with an unrelated existing validation error.
- Two valid Engines headers with different values.
- A select loses focus after a state update was deferred.

Do not change anything the validation did not flag.
```