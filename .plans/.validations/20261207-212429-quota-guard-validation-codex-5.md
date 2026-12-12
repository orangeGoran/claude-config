## Plan validation (codex): 20261207-212429-quota-guard.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Control flow] The Claude part of `quotaWatch()` returns when its state is unchanged, before the Codex part runs. In the common case of no Claude hold, this prevents Codex crossings and reopen events from being processed — [.plans/20261207-212429-quota-guard.md:195](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:195), [.plans/20261207-212429-quota-guard.md:201](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:201) — make the unchanged Claude state skip only the Claude write and delivery, then always evaluate Codex. Add a test with an unchanged Claude state and a Codex crossing.
- [Integration shape] `codexHold()` checks only the weekly and 5-hour windows, applies weekly-first ordering and rejects future timestamps, while the launcher’s `codexNear()` checks windows in their returned order, accepts other window names and does not apply that future-time check. Step 8c changes only its threshold — [.plans/20261207-212429-quota-guard.md:184](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:184), [.plans/20261207-212429-quota-guard.md:211](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:211), [engines.mjs:53](/Users/gorantubic/Workspace/claude-config/apps/dashboard/engines.mjs:53), [usage.mjs:47](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/usage.mjs:47) — the chip and events can disagree with the actual fallback or name a different window. Make both paths use the same selection and validity rule, and test unknown windows, both windows high and future timestamps.
- [Incorrect attribution] `runLimit()` treats any rejected event in the last 256 KB as the cause of the current failed outcome, and scans all report Timeline lines for Codex fallbacks. Reports and logs can contain earlier sessions of a resumed or relaunched run, so an unrelated later failure can be reported as a Claude limit stop or an old fallback as a current change — [.plans/20261207-212429-quota-guard.md:221](/Users/gorantubic/Workspace/claude-config/.plans/20261207-212429-quota-guard.md:221), [project-plans.mjs:151](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/plans/project-plans.mjs:151) — scope attribution to the current session and require evidence that the rejection caused its failure; test a resumed run with an earlier rejection followed by an unrelated failure.

### Non-blocking concerns

- [Verification limit] The real account-switch and live limit-event formats cannot be verified by this read-only review. The plan’s fake API and log tests cover the specified shapes; a controlled live observation would establish whether those shapes and timing match the service.

### Edge cases the plan should address

- A Codex crossing while the Claude guard remains unchanged — both guards must be evaluated on the same tick.
- A resumed run with quota evidence from an earlier session — the current failure must not inherit that attribution.
- Both Codex windows high, an unknown window, and a future-dated reading — the displayed hold and launcher fallback must agree.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change quotaWatch() so an unchanged Claude guard skips only its own write and delivery, then still evaluates the Codex guard. Add a test with an unchanged Claude state and a Codex crossing. (evidence: .plans/20261207-212429-quota-guard.md:195, .plans/20261207-212429-quota-guard.md:201)
2. Make codexHold() and the launcher's codexNear() use the same window selection and validity rules. Test both windows high, unknown windows and future-dated readings so the hold, event and actual fallback agree. (evidence: .plans/20261207-212429-quota-guard.md:184, .plans/20261207-212429-quota-guard.md:211, apps/dashboard/engines.mjs:53, apps/dashboard/routes/usage.mjs:47)
3. Scope run-limit attribution to the current session and require evidence that a Claude rejection caused its failure. Test a resumed run with an earlier rejection and a later unrelated failure, and ensure old Codex fallback lines do not describe the current session. (evidence: .plans/20261207-212429-quota-guard.md:221, apps/dashboard/features/plans/project-plans.mjs:151)

SHOULD FIX:
1. Record that real account-switch timing and live limit-event shapes need a controlled live observation; the existing fake tests establish only the specified simulated shapes. (evidence: .plans/20261207-212429-quota-guard.md:286)

ADD THESE EDGE CASES:
- A Codex crossing while the Claude guard remains unchanged.
- A resumed run with quota evidence from an earlier session.
- Both Codex windows high, an unknown window, and a future-dated reading.

Do not change anything the validation did not flag.
```