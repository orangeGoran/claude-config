Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## Needs decision

@@IF MOD_DECISION_SHEET@@
1. **Apply the policy first.** Read `.claude/decision-policy.md`. When it is missing, write the Timeline line `policy: file missing (.claude/decision-policy.md)` and keep every question for item 2. For each open question, find its kind: the first row of its table that matches. The Owner decisions rule (3) of the core stays: an open decision of `@@PARENT_PLAN@@`, or a value that an external spec must define, when the plan does not answer it, is the Needs you kind `open decision`.
   - `decided in the plan` from the Implement phase: do what the plan says (also when that is not option A), and do the steps that `/skill-2-implement` skipped for it, with its rules (a scoped test after each step; write the `Step <n>: done` line of each such step, as `/skill-2-implement` does; the newest line of a step number wins). Write the Timeline line `policy: decided in the plan: <question title>`.
   - Another "Decided by policy" kind from the Implement phase: take option A (recommended) of the question, and do the skipped steps in the same way. Add one line under `## Decisions taken for the owner` in the plan (make the section after the `## @@PLAN_CONTEXT@@` section when it is missing; add the line only when it is not there yet, so a resume does not add it twice): `- <question title>: option A (<choice in plain words>). Decided by policy: <kind>.`. Write the Timeline line `policy: <kind>: A (<question title>)`.
   - A "Decided by policy" kind from the Test or Verify phase: change no code. Write the Timeline line `policy: <kind>: <question title>`. The decision sheet lists it.
   - A "Needs you" kind from the Test or Verify phase in `--stop-after=pr` mode: do not stop for it. Write the Timeline line `needs you: <kind>: <question title>`, keep the question text under `## Questions` in the report, and continue: the decision sheet shows it unticked and the status 🔴.
   - Any other "Needs you" kind (from the Implement phase, or in another mode): keep the question for item 2.
   When no question is left for item 2, continue with the next phase in the same turn.
2. **The questions that are left:**
@@END@@

When `/skill-2-implement` reports open questions: finish the phases that do not depend on them (verify the steps that were done), then set status `NEEDS DECISION — <n> questions`. Add a `## Questions` section with each question exactly as `/skill-2-implement` wrote it (ASD-STE100: the facts, one example step by step with real values, Option A (recommended) and Option B, why A). Do not document or ship. End the session. The owner answers, edits the plan, and resumes.

A defect of another repo (`defects.md`, `## Defects in other repos`) is never a question of this section.
