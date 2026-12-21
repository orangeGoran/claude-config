Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## Phases

1. **Implement** — invoke `/skill-2-implement <plan-file> --unattended --report=<report>`. It commits nothing. Copy its summary into the report under `## Implementation`. Status `IMPLEMENTED`.
@@IF MOD_DECISION_SHEET@@
   - If it reports open questions, apply the policy now (**Needs decision** in `needs-decision.md`, item 1), before the Test phase, so test and verify check the steps of option A. Go to **Needs decision** only for the questions that are left.
2. **Test** — invoke `/skill-3-test <plan-file> --unattended --report <report> --base <base>`. It writes the missing tests, runs the scoped fix loop and the scoped gate of `## Unit-suite runs` (`unit-suite.md`) as evidence (no full unit-suite run). Copy its summary under `## Tests`, and its `suite mark` lines into the Timeline. Status `TESTED`. Tests still failing → `FAILED: test`. Open questions → **Needs decision** (`needs-decision.md`; it applies the policy first, item 1).
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
   - If it reports open questions, go to **Needs decision** (`needs-decision.md`).
2. **Test** — invoke `/skill-3-test <plan-file> --unattended --report <report> --base <base>`. It writes the missing tests, runs the scoped fix loop and the scoped gate of `## Unit-suite runs` (`unit-suite.md`) as evidence (no full unit-suite run). Copy its summary under `## Tests`, and its `suite mark` lines into the Timeline. Status `TESTED`. Tests still failing → `FAILED: test`. Open questions → **Needs decision** (`needs-decision.md`).
@@END@@
@@IF HAS_BROWSER_TEST@@
   - It also runs the plan's browser test. Copy its browser-test lines (rounds, report page link, findings fixed, findings listed, test data made, the `incomplete: <k> items not tested` line with its items, the findings marked `fixed, not retested`, the replay line and its `items:` line) under `## Browser test`. In-scope findings still open after 2 rounds do not fail the run: they go to the PR body's `## Findings` as `open` lines. Each not-tested item is also one line under `## Open items` of the report (`browser test incomplete: <item>`), and each retest that round 2 could not do is one line `browser test not retested: <finding> (<reason>)`, so Ship shows them also when the decision-sheet module is off. When the Test phase runs again (a resume, a fall back from the fast lane), first remove the earlier replay line and its `items:` line, the earlier `browser test incomplete:` and `browser test not retested:` lines and the earlier `incomplete: <k> items not tested` line under `## Browser test`, then write the lines of this run (none when this run tested every item); do not add them twice. An incomplete browser test does not fail the run. These lines are not questions: they never go to `needs-decision.md` and never stop the run at `NEEDS DECISION`.
   - When the plan has a **Browser test** section that is not `None — <reason>`, "skipped" is not a valid result. The browser test did not run, or has no report page link → status `BLOCKED — browser test (<reason>)`, the reason under `## Diagnosis`, and end the session. Do not commit or ship without it.
@@END@@

**After a Codex step.** The launcher runs a Codex implement or test step itself (the Timeline line `implement engine: codex` or `test engine: codex`) and writes the section, the status and the cut.
@@IF MOD_DECISION_SHEET@@
- With `--start-at=test` after `implement engine: codex`: the open owner questions of the handoff file count as reported by `/skill-2-implement`. Apply `needs-decision.md` item 1 (the policy) before the Test phase, as after a Claude Implement phase.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- With `--start-at=test` after `implement engine: codex`: the open owner questions of the handoff file count as reported by `/skill-2-implement`. Go on as the item 1 line "If it reports open questions, go to **Needs decision**" says.
@@END@@
- For each Timeline line `codex hook checks: lint errors in <n> files (<lint file>)` with no later `codex lint fixed` line, read its lint file and fix those files first; then run their scoped tests, and write the Timeline line `codex lint fixed`. This also holds after a fallback (`implement engine: codex → claude (…)` or `test engine: codex → claude (…)`).
- With `--start-at=test` after `test engine: codex → claude (…)`: the tests that Codex wrote are in the tree; review them as tests of the branch. Invoke `/skill-3-test` with `--after-codex` added: it runs only the open files of the Codex result (`codex-step.mjs open`), or the full step when there is no usable result.

Open questions → read `needs-decision.md`. A finding whose cause is in another repo → read `defects.md`. A phase that fails gets the failure budget of the core.

**Cuts after these phases** (the core, **Fresh sessions**, says what a cut is; the handoff file is **The handoff file** there):

@@IF MOD_DECISION_SHEET@@
- (0) With `--fresh-sessions=all` only: after the Implement phase (status `IMPLEMENTED`), when no question is left for **Needs decision** item 2 (after its item 1, the policy): write the handoff file (the core, **The handoff file**), write the Timeline line `handoff: written; Test starts in a new session`, and end the session.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- (0) With `--fresh-sessions=all` only: after the Implement phase (status `IMPLEMENTED`), when `/skill-2-implement` reported no open question: write the handoff file (the core, **The handoff file**), write the Timeline line `handoff: written; Test starts in a new session`, and end the session.
@@END@@
- (a) After the Test phase (status `TESTED`), when the run goes on to Verify: write the handoff file (the core, **The handoff file**), write the Timeline line `handoff: written; Verify starts in a new session`, and end the session.

After the Test phase with no cut: read `phase-verify.md` and start the Verify phase in the same turn.
