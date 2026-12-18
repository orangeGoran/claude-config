# Validation round 3 — .plans/20261218-114831-ab-measurement-fixes.md

New run (owner, 2026-12-18: Codex fixed, model `gpt-6.1-terra`). This is round 1 of this run (k = 1 of 2).

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)
- Regressions: none checked by diff (first round of this run); the earlier rounds' fixes were re-read by both validators.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | A rollout that lies inside a larger log gap never covers the gap, so it still counts 10 min | VALID | The step 1 rule "a gap counts in full when one span covers it" with points only from the log | Decision "Active minutes": span ends are points; step 1; step 7 (planning rollout spans, clipped); step 9 and Unit tests: a rollout at 10–50 min inside a 0–60 min gap gives 60 |
| F2 | Codex (blocking) | B logs may have no timestamps (`FAKE_LOG` has none) | PARTIALLY VALID | Measured 2026-12-18: `~/.cache/claude-ab-test/344/runs/b-1/log.jsonl` has a `timestamp` on all 100 assistant and 58 user lines; `FAKE_LOG` of `apps/ab-test/test/ab-helpers.mjs` has none | Decision states the measured format, the new tests use their own timed fixture lines, fewer than 2 points → null shown `n/a`; step 6 case |
| F3 | Codex (blocking) | `rg -e needle ../../../ticket.json` would skip the path as a search text | VALID | The step 3 rule "first argument after the options" | Decision and step 3: option-aware (`-e`, `--regexp`, `-f`, `--file`), `git grep` too; step 4 hit cases; Unit test |
| F4 | Codex (blocking) | rescan reads before it takes the lock, so a judge update can be lost | VALID | `judge()` takes the lock and writes `quality` | Decision and step 5: lock first, read, write, free; step 6 test with a held lock |
| F5 | Codex (blocking) | `rescan` needs an allow rule in `.claude/settings.json` by the AGENTS.md Commands rule | INVALID | Precedent: all 9 A/B rows of `AGENTS.md` are `(hand-run only)` with no allow rule (`grep -n "ab.mjs" .claude/settings.json`: no match); the allow-rule sentence is for commands a pipeline run uses; the owner excluded `.claude/` | Decision text names the precedent; no plan change in scope |
| F6 | Codex (blocking) | The post-merge commands sit in "How to verify" with no allow rule and are called read-only, but they write files | VALID | `writeSideA()` writes metrics; `writeReport()` writes HTML | New section "After the merge (owner, by hand; not part of the headless verification)" with the writes named; "How to verify" holds only the check-slot rows; Harness constraints updated |
| F7 | Claude | `init` lines have no timestamp, so "cut at the next init line" has no time | VALID | Measured by Claude: 0 of 6 `init` lines of the #316 log have a timestamp | Decision and step 1: the span ends at the last timestamp before the `init` line; step 9 case |
| F8 | Claude | `rollouts()` needs an end time; the shape test breaks | VALID | `rollouts()` gives `{ file, cwd, startMs, prompt, tokens }`; exact-shape test in `side-a.test.mjs` | Step 8 adds `endMs`; Breaking changes; step 9 updates the shape test |
| F9 | Claude | A second `side-a` call can replace a good test-time split after a Mac restart | VALID | `writeSideA()` keeps only `quality`; `docs/ab-test.md` Side A: the `/tmp` files are gone after a restart | New decision; step 8 `writeSideA()` keeps `tests` with a note; Breaking changes; step 9 case |
| F10 | Claude | `planningOf()` drops all planning when only the cost is null | VALID | `planCost` of `sideAMetrics()` is null without a run cost or weight | Decision and step 12: field by field, a null field gives `n/a` for that total; step 13 case |
| F11 | Claude | "rewrites only activeMin and leak" conflicts with `leakBefore` | VALID | — | Decision and Unit tests: `activeMin`, `leak` and `leakBefore` |
| F12 | Claude | `rescan` missing from the `--target` lists of `USAGE` and the docs | VALID | `ab.mjs` `USAGE` line `--target <key> (run-b, side-a, judge, status, cleanup)` | Steps 10 and 14 |
| F13 | Claude | Time table: `colspan` 12 → 13; the think-time sentence and its test | VALID | `timeTable()` `colspan="12"`; the note sentence; `report.test.mjs` asserts it | Step 12 and step 13 |
| F14 | Claude | The hand check covers 2 of 6 tickets, so the report mixes old and new A metrics | VALID | — | "After the merge" runs `side-a` and `rescan` for all 6 |
| F15 | Claude (note) | The parent plan still names the `../..` needle | PARTIALLY VALID | The parent's "how the hidden tests stay hidden" decision records the plan 1 design | No change here (this skill edits only the plan); the parent text describes the decision of plan 1; the implementation's doc step updates `docs/ab-test.md`, the current-state doc |
| F16 | Claude (note) | The wiring table does not list the imports of `rescanRun()` | VALID | — | Wiring table row |
| F17 | Claude (note) | Steps 3 and 7 are long | INVALID | Each step is one function with its rule written in a decision; a split would not change the tree state between steps | None |
| F18 | Claude (edge) | Two planning windows that overlap: minutes added or merged | VALID | — | Decision: the union of windows for minutes |
| F19 | Claude (edge) | rescan without `--n` with a run that has a log but no metrics | VALID | — | Decision and step 10: skipped line, loop goes on, exit 0; step 11 case |
| F20 | Claude (edge) | `echo`, `printf`, `sed`, `git grep` text with `../` | PARTIALLY VALID | `git grep` is a search command; the others are text | `git grep` joins the search-text rule; `echo`/`printf`/`sed` text stays scanned on purpose (a false alarm is visible, `leakBefore` keeps the history); decision says so |
| F21 | Claude (edge) | A span that covers part of a gap | VALID | — | Span ends are points (F1), so a gap is fully in or out; Unit test |
| F22 | Claude (edge) | `grep -e <pattern> <path>` | VALID | Same as F3 | F3 fix; step 4 case `grep -e x -- ../../../judge/y` |
| F23 | Codex | The planning windows are not shown in the report | VALID | — | Decision and step 12: a planning windows list under each ticket table; step 13 |
| F24 | Codex | `(was: leak suspected)` only one direction; no leak row in the report | VALID | `ticketTable()` has no leak row | Decision, steps 10, 12: `(before: …)` both directions and a new Leak row; tests |
| F25 | Codex (edge) | A writer transcript with no typed user line before its first write | VALID | — | Decision: the further fallbacks (slug time, or the first timestamp of the transcript) with a note |
| F26 | Codex (edge) | A rescan with fewer than 2 timestamps | VALID | — | Decision: null, shown `n/a`; step 6 case; step 10 `active n/a` |
| F27 | Codex (edge) | A rollout that overlaps a window boundary | VALID | — | Decision and step 7: clipped to its window, counted once |
| F28 | Codex (edge) | A rescan that turns a clean result into suspected | VALID | Same as F24 | F24 fix |

Findings only one validator found: F2–F6, F23–F28 (Codex); F7–F22 (Claude). Both found F1.

## Validation response

Applied: F1–F4, F6–F14, F16, F18, F19, F21–F28; F2, F15 and F20 partly. Rejected: F5 (precedent of 9 hand-run A/B rows with no allow rule; `.claude/` out of scope by the owner), F17 (step size is fine). Owner decisions needed: none.
