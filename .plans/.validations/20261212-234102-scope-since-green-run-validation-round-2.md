# Validation round 2: 20261212-234102-scope-since-green-run

- Claude (plan-validator): ON — APPROVE WITH CHANGES (1 blocking, 7 non-blocking)
- Codex (validate-plan): ON — NEEDS REWORK (2 blocking, 1 non-blocking)
- Regressions from round 1 edits (step a diff of pre-round-1 → pre-round-2): none found by the diff check (citations, step numbers, propagation). Claude B1 below is a defect of a round-1 test edit (the order check), recorded as a finding, not as a broken correct part.

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F16 | Claude B1 | The planned Scoped gate order check finds `--report <report>` in the `check full` command of item 1 first, so it fails on correct work | VALID | template `unit-suite.md` Scoped gate item 1 holds `check full --report <report>`; `check-slots.test.mjs` order loop uses `indexOf` from 0 | Tests: check the `scope full` line itself |
| F17 | Codex B1 | Tests only ignores `.plans/` and `changelog.d/` paths that `pipeline.unitPaths` names; Covers counts them | VALID | template `suite-mark.mjs` `covers full` `extra` (coveredPaths of ignored changed paths); `changedEntries()` drops ignored paths | step 1: `onlyTests(root, mark, base)` adds the same guard; Contracts; Tests: a case with and without a test change |
| F18 | Codex B2 | How to verify lacks the changelog validator | VALID | `changelog.d/AGENTS.md`: `node .claude/scripts/changelog-validate.mjs --base origin/main` must print PASS; allow rule `.claude/settings.json` | How to verify adds it |
| F19 | Codex NB1 | After a Tests only failure, a fix that puts the tree back to the green tree is reused by `check full`; the plan said "a full run" | PARTIALLY VALID | template `unit-suite.md` Final run item 1 (`check full` first) | No behaviour change: reuse of an identical tree is correct. step 4 and the Reference deviation now say so |
| F20 | Claude N1 | The Covers check range `- **Covers**`..`- **Suite cut**` takes in the Tests only bullet, so the Covers assertion cannot fail | VALID | `check-slots.test.mjs` `coversBullet = between(final, '- **Covers**', '- **Suite cut**')` | Tests: end the Covers text at `- **Tests only**` |
| F21 | Claude N2 | Step 5 location is ambiguous (two sentences end "counted under skipped in the `Checks:` line.") | VALID | template `skill-5-ship/SKILL.md` Step 3 paragraph | step 5 names the sentence that starts "Else the Final run's **Covers** bullet can skip it" |
| F22 | Claude N3 | The Flaky rule sentence names only Covers | VALID | template `unit-suite.md` Flaky rule | step 4 adds Tests only; Tests assert it |
| F23 | Claude N4 | "After the step 3 sentence" can land inside `@@IF MOD_DECISION_SHEET@@` | VALID | template `unit-suite.md` Scoped gate item 3 and its `@@IF` block | step 4: append to the sentence step 3 adds, outside every `@@IF` block |
| F24 | Claude N5 | Tests only with 0 test files has no Timeline line or Verification row | VALID | — | step 4 adds both; Tests assert the row text |
| F25 | Claude N6 | The version-only case cannot catch a wrong version file in mark mode | VALID | `changedEntries()` uses `mark.versionFile` | Tests: a second tree with no version file in the mark; Contracts sentence |
| F26 | Claude N7 | "end with" in the version-bump test must allow the closing backtick | VALID | `check-slots.test.mjs` lines end with a backtick | Tests wording |

Found by one validator only: Claude F16, F20–F26; Codex F17, F18, F19. Raised before: none.

## Validation response

- Applied: F16–F18, F20–F26; F19 as a text clarification.
- Rejected: none.
- Owner decisions: none.
- Lane check: `full (off: pipeline.fastLane is not set)`, unchanged.
- Next: round 3 (accepted blocking fixes in this round).
