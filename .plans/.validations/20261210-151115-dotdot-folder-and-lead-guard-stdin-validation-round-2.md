# Validation round 2: 20261210-151115-dotdot-folder-and-lead-guard-stdin

- Claude (plan-validator): ON — APPROVE WITH CHANGES (no blocking issue)
- Codex: ON — NEEDS REWORK (one blocking issue)
- Regressions (check of the round-1 edits, step a): none. Citations, step numbers and the propagation of F1–F9 were checked; the copied `readStdin` body matches the source (Claude confirmed line for line).

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The reader gives the text read so far after a timeout or read error; a valid JSON prefix could parse and be allowed | PARTIALLY VALID | A proper prefix of one JSON object is not valid JSON, but a writer that stalls after a whole object (before EOF) gives a parsable text; failing closed is the right rule for a guard | Decision bullet; step 3 body returns `null` unless EOF; `maxWait` parameter; main block refuses on `null`; new stalled-writer test; Reference deviations; Affected files; Hard rules count |
| F2 | Claude (should fix) | The revert check must keep the export and put `readFileSync` back in the import, else it fails with a ReferenceError for the wrong reason | VALID | step 3 removes `readFileSync` from the import | Step 5: exact revert procedure, quote the EAGAIN line |
| F3 | Claude (should fix) | The copied doc comment says "allow a whole read"; lead-guard refuses | VALID | big-file-guard fails open, lead-guard fails closed | Step 3: the doc comment text is given |
| F4 | Claude (optional) | 300 ms can be too short on a busy machine | VALID | — | Revert-check test writes after 800 ms |
| F5 | Codex (should fix) | Run the revert check and report it | VALID (already in plan) | Tests: "revert check of #125 unverified" fallback | none |
| F6 | Codex (edge) | `../other/plan.md` stays outside | RAISED BEFORE (round 1, F10) | no new evidence | none |

Only Codex found F1 and F5; only Claude found F2–F4.

## Validation response

Applied F1–F4. F5 needs no change. F6 raised before. No owner decision needed: F1 is a safe engineering choice (fail closed), recorded under "Decisions taken for the owner".

## Final edits check

- Problem: the stalled-writer test called `readStdin(0, 200)` twice and its title said "the hook refuses" without a hook-level check. Fixed in Tests (one call; title "gives null").
- Checked: step numbers (1–6) unchanged; "three new tests" in Hard rules, Affected files and step 4; Mirror and Deviations name `maxWait` and the `null` end; the main-block line in step 3 matches `lead-guard.mjs` line 43 (`try { input = JSON.parse(readFileSync(0, 'utf8')); } catch {}`).
- Unresolved: none.
