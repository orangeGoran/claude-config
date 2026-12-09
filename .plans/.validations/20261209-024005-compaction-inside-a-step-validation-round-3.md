# Validation round 3: 20261209-024005-compaction-inside-a-step.md

Run with `--max-rounds 1` after the owner's measurement change (2026-12-09 audit): step 14 and Harness constraints now say #101 is a smoke test only, and the comparison takes about 12 ordinary runs per arm, matched by plan KB, planned files and browser scope.

- Claude (plan-validator): ON — APPROVE WITH CHANGES (1 blocking, 4 non-blocking) — `20261209-024005-compaction-inside-a-step-validation-claude-3.md`
- Codex: ON — NEEDS REWORK (2 blocking, 1 non-blocking) — `20261209-024005-compaction-inside-a-step-validation-codex-3.md`
- Regressions: none (round 1 of this run; the measurement edit matches the parent plan, Claude confirmed).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | `## Timeline` is not the last section in real reports; launcher lines land at file end; hooks read stale lines; step 14 "in its Timeline" fails | VALID (evidence: real report `.plans/auto-runs/20261208-162824-fresh-session-every-step.md`) | Timeline lines = every line of the file matching the time pattern (with or without date); two groups (inside the section, after it); step 14 says "in the report"; test with the real report shape |
| X-B1 | Codex | Hook lines appended after `## Finish` land in the wrong section | PARTIALLY VALID | Same fix as C-B1 (readers read the whole file, as launcher lines already need); a section-aware write is rejected: it would rewrite the report and bring back the round-2 race (round 2, X-B1). Decision recorded |
| X-B2 | Codex | A `run-report.mjs` rewrite racing a hook append drops the hook line | PARTIALLY VALID | Documented in Harness constraints and Decisions (the same risk the launcher lines have today; only an evidence line is lost); a shared lock across all report writers is out of scope, recorded as a decision taken for the owner |
| C-N1 | Claude | Step parse too loose (`Step 3 checks …` model lines exist) | VALID | Strict `^Step ([0-9]+): (done\|skipped) — `; test |
| C-N2 | Claude | Overlap with parent items 4 and 5; `sed -n` range merge hazard | VALID | Usage test asserts the last header line; PR body names the hazard; no Waits for (no real code dependency) |
| C-N3 | Claude | B-only arm cannot be launched from the dashboard; mixed resumes | VALID | Step 14: launch and resume from a terminal; a mixed run is left out |
| C-N4 | Claude | `usage()` exits 1 | VALID | Test text says it exits 1 |
| X-N1 | Codex | Real hook behavior stays open until a real run | VALID (already there) | No change |

Raised before: 0. Findings only one validator found: C-B1 detail and C-N1–C-N4 (Claude); X-B2 (Codex).

## Validation response

Accepted: C-B1, C-N1–C-N4. Partially accepted: X-B1 (reader fix, no section-aware write), X-B2 (documented risk, no lock). No owner question: both partial items are recorded under **Decisions taken for the owner** as a safe engineering choice (append-only, read the whole file).

## Final edits check

- `diff -u` of `-pre-round-3.md` against the plan read hunk by hunk; each does what its finding asked.
- Problem found and fixed: the Decisions bullet on phase-aware hooks, the Goal example item 5, the `post` text of step 2 and the Harness constraints still said "the last 5 Timeline lines" or "every Step line". Fixed in **Decisions taken for the owner**, **Goal** (example item 5), **Steps** item 2 and **Harness constraints** to "the two Timeline groups" and "the newest Step line of each step number". Checked again: the only "last 5 Timeline lines" left is the definition in step 2.
- Cross-references: step numbers unchanged (1–14); `step 14`, `step 2`, `step 5`, `step 8` still point at the right steps.
- Unresolved: none.
