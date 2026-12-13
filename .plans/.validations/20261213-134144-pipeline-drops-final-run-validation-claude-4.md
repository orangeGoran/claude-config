**Validation round:** 4

## Plan validation: 20261213-134144-pipeline-drops-final-run.md

**Verdict:** APPROVE WITH CHANGES

TLDR: All five round-3 edits did what the decision log asked. They break no citation and no other section. The second Waits for line holds the plan safely until the 1b slug goes in. There are no blocking issues. One non-blocking point: name the extra pins in `test/bootstrap-project-check-slots.test.mjs` that still use the `- **Final run**` slice end and the old fallback text.

### Round-3 edits checked

- W1, Waits for line `claude-config plan 1b merged` (plan line 8): `PLAN_RE = /^(\S+) plan ([A-Za-z0-9_-][A-Za-z0-9._-]*) merged$/` (`apps/dashboard/core/watch.mjs:7`) matches it, and `parseWaitsFor()` gives `{ kind: 'plan', project: 'claude-config', slug: '1b' }` (watch.mjs:32). `checkCondition()` (`apps/dashboard/features/watcher/watcher-conditions.mjs:43-51`) looks for `1b.md` in the plans and done folders and for a PR on branch `auto/1b`. It finds neither, so it gives `fail('unknown plan', true)` and `met: false`. In `watcher.mjs:208-218`, the error goes into `next.errors`, keyed by slug plus text. This gives one `wait-error` event and, because `fix` is true, one notification (`newErrors`). The `next.errors[ek]` check stops repeats on later ticks. The plan does not start, because `waits.every((w) => w.met)` is false (watcher.mjs:223) and `canAutoLaunch()` needs every condition met (watch.mjs:208). So the Context note at plan line 28 is correct. Its claim that a text after `merged` makes the line unreadable is also correct: the `$` anchor makes such a line `kind: 'bad'`, which gives `cannot read this condition`. When the slug goes in, `sameConditions` / `wait-reset` handle the changed text. The parent plan item 1b (parent line 29) has the matching instruction.
- W2, re-read the files after 1b merges (plan line 29): present. It names the likely overlaps (`skill-2-implement/SKILL.md` Step 3 item 3, `phase-implement-test.md` item 2, the Scoped gate of `unit-suite.md`).
- W3, pipeline-test quote (step 8): `- **Do not run the full suite to see where you are.** The pipeline runs it.` matches `templates/modules/codex/dot-codex/skills/pipeline-test/SKILL.md:35` exactly. The other quote, `Never run it: the Claude test session runs the full suite.`, matches pipeline-test:23 and pipeline-implement:22. The only pin is `test/test-line-guard.test.mjs:117`, and it is listed.
- W4, Scoped gate sentence (step 1): the quoted sentence matches `unit-suite.md:21` word for word. `(the final run covers them)` occurs twice on `unit-suite.md:22`, so "in both places" is correct. The Tests pin (plan line 169) replaces the two wanted strings at `test/bootstrap-project-check-slots.test.mjs:221`. Its new text is the same as the step 1 replacement.
- W5, grep exit-code note (step 12): present and correct. Today the grep finds matches only in files that Affected files lists (skill-3-test, skill-2-implement, phase-ship-finish, unit-suite, phase-verify, phase-fast, skill-auto-pipeline SKILL, phase-document-commit, skill-5-ship, skill-6-finish). So the grep can pass after the steps, and it fails when a step is skipped.
- Cross-references: no step was added or renumbered. "step 9", "step 10", "step 11" and "step 12" still point at the right steps.

### Blocking issues

None.

### Non-blocking concerns

- [Tests] `test/bootstrap-project-check-slots.test.mjs:209` slices the Scoped gate with `between(units, '- **Scoped gate**', '- **Final run**')`. The ordered pin at line 213, `Exit 1 or 2 of \`scope full\`, … → the full run of the **Final run** below`, and line 228, `no \`check full\`, no \`record full\` and no Flaky rule for the end-to-end suite`, also pin texts that this plan removes or changes. So do lines 266 and 383 (`(the final run covers them)`). The catch-all "Every other pin of a removed text in this file changes with it" (plan line 172) covers them, and the tests fail loudly when they are missed. Naming them saves the implementer a search: line 209's slice end becomes `- **Batched suite**`, line 213's wanted text becomes the new item 3 text, line 228 becomes the step 3 text, and lines 266 and 383 become `(the batch suite covers them)`.

### Edge cases the plan should address

- None new. The two cases where the 1b line never resolves are covered by the watcher: the 1b plan is never written (the plan stays held, with one visible `unknown plan` notification), or someone writes the slug with a trailing text (`cannot read this condition`, one notification).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: not applicable)
- [x] Restart after dashboard changes respected (no file in apps/dashboard/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261213-134144-pipeline-drops-final-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Tests, the test/bootstrap-project-check-slots.test.mjs bullets: name the remaining pins of removed texts. The Scoped gate slice end at line 209 ('- **Final run**') becomes '- **Batched suite**'. The ordered fallback pin at line 213 becomes the new item 3 text. The end-to-end pin at line 228 becomes 'no `check full` and no `record full` for the end-to-end suite'. The '(the final run covers them)' pins at lines 266 and 383 become '(the batch suite covers them)'. (evidence: test/bootstrap-project-check-slots.test.mjs:209, 213, 228, 266, 383)

ADD THESE EDGE CASES:
- (none)

Do not change anything the validation did not flag.
```
