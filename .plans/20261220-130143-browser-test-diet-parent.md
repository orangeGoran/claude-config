> **Master plan.** This file holds no implementation steps.

# Browser test diet — fewer tokens per browser test

- **Parent**: `.plans/20261214-205749-pipeline-diet-4-parent.md` (lever F, the web browser test)

## Goal

Cut the tokens of `/skill-3-test` Step 2.5 (the browser test) in every bootstrapped project with a browser test, and keep the defects it finds.

## Evidence (2026-12-20)

Source: the browser-test subagent transcripts of 110 unique pipeline runs of 2026-11-22 to 2026-12-20 (`~/.claude/projects/*/*/subagents/*.meta.json` with "browser" in the description, duplicates removed; raw data outside the repo). Four reader agents sorted the findings of each later round.

| Round | Runs | Mean tokens | Mean turns | New major defect | New minor defect | Side effect of a fix | Retest still failing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 110 | 10.8M | 74 | — | — | — | — |
| 2 | 71 | 3.6M | 34 | 1 (2 more were a first real test after a blocked round 1) | 12 | 5 | 14 |
| 3 | 33 | 2.5M | 26 | 0 | 5 | 3 | 2 |
| 4 or later | 8 | 4.4M | 38 | 0 | 0 | 0 | 0 |

- Round 1 is 1,188M of 1,562M browser-test tokens (76%).
- One round 1 of 16M tokens (about 146 requests, mean context about 110k): `notes.md` read 4 times (40k), the browser-usability-test skill read 2 times (20k), 49 write-run-fix cycles of click scripts, 79 grep and sed calls into the source code to find selectors and texts, 13 screenshots.
- Practice of others: an AI writes the click script once and later runs replay it with no AI (a healer agent only when a step breaks); the tool output stays in files; a short brief.

## Owner decisions

- 2026-12-20: max 2 browser-test rounds; a later round retests only the failed and fixed items.
- 2026-12-20 (1B): the turn limit of the tester is a soft budget in its brief, with no hard stop (`maxTurns`). Test it first on 3 runs of the waiting line.
- 2026-12-21: the tool-call cap of the tester is removed (owner). The tester tests every item in the brief and reports its call count. Why: the cap cut 4 items of the fishbone run (#1348 plan 20261130-104546), so the merge step asked the owner about items that were never tested. The browser-test gap (a refused `compare.mjs` command, and the report step) is open and is investigated later.
- 2026-12-20: web runs are on hold while plan 1 is built.

## Child plans in order

1. **Lean browser tester** (#433) — `.plans/20261220-130144-lean-browser-tester.md`. A `browser-tester` agent (Sonnet, only the tools a test needs, a soft budget of about 60 tool calls), max 2 rounds, a blocked round does not count, a brief with the changed files, the skill and `notes.md` read once, screenshots only for layout checks. Measure on 3 web runs after the bootstrap upgrade.
2. **Replay round** (#434) — `.plans/20261221-092950-replay-round.md`. Round 1 writes a replay list (finding → script and step); a new `replay.mjs` of the browser-usability-test skill reruns the scripts with no AI and prints only pass or fail; an agent runs only for a script that breaks. Round 2, the finish rerun on the merged tree and the PR follow-ups use it. Format of the replay list: decided in the plan (`replay.json` in `<QA_DIR>/replay/`).
3. **Diff facts for the brief** — not written yet. A script takes the test ids, labels and texts that the diff adds, for the brief. Write it only when the plan 1 runs still show many grep and sed calls of the tester.

## Open decisions

- After the 3 measured runs: is the soft budget enough, or does a hard stop (`maxTurns`) come back?
