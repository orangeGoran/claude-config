# Validation round 2: 20261221-092950-replay-round.md

- Claude: ON (NEEDS REWORK, 1 blocking) — `20261221-092950-replay-round-validation-claude-2.md`
- Codex: ON (NEEDS REWORK, 7 blocking) — `20261221-092950-replay-round-validation-codex-2.md`
- Regressions from round 1 edits (step a): none found. Citations, step numbers and the propagation of the round 1 fixes were checked by both validators (Claude checklist: all symbols and quoted sentences exist).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B6 | `<QA_DIR>/replay` is shared by every run of one project and account; ids collide | VALID | Folder `<QA_DIR>/replay/<plan slug>`, `runSlug` in replay.json, run refuses a mismatch with QA_RUN_SLUG; test with two runs |
| F2 | Codex B1, Claude SF8 | `allowedRoot()` with realpathSync throws on a new `--to` folder | VALID | Nearest existing parent; checked before the folder is made; test |
| F3 | Codex B2, Claude SF1 | QA_EMAIL/QA_PASSWORD/QA_2FA beat QA_ACCOUNT (profile.mjs pickAccount) | VALID | Always removed from the child env; test |
| F4 | Codex B3 | The last-fix caller reads one step line, not the finding decision | VALID | Output is one line per finding (fixed / still failing / not decided); a not-decided retest loses its old result; tests |
| F5 | Codex B4 | Finish has no `--retest`, so no `no replay` lines; excluded scripts not covered | VALID | Finish passes `--retest <fixed findings>`; `covered` route×width in result.json; agent for uncovered routes and widths |
| F6 | Codex B5, Claude SF5 | Missing log, auth 429, several `log:` lines | VALID | Counts summed over all `log:` lines; no log line or a 429 → script-level broken; tests. Same-count replacement named as a known limit |
| F7 | Codex B7 | Error texts printed and saved without redaction | VALID | `redactLogText()`/`redactDeep()` of log-summary.mjs on every output and write; test with fake secrets |
| F8 | Codex SF1 | Relative-import rule does not cover `import "./x"` | VALID | One regex for from/import/import(), both quote forms; tests |
| F9 | Codex SF2 | Child kill may leave Chromium | PARTIALLY VALID | Process group (`detached`) stop by group id, SIGTERM first (Playwright closes its browser); a Chromium in its own group that outlives SIGKILL named as a known limit |
| F10 | Claude SF2 | Decision on finish triggers differs from step 10 | VALID | One rule in both |
| F11 | Claude SF3 | `log` line has two roles | VALID | `log` is a finding only; not a repair-round trigger |
| F12 | Claude SF4 | Finish prints open findings as new `still failing` | VALID | Finding lines only for `--retest` ids |
| F13 | Claude SF6 | Nobody decides the findings of a repaired script | VALID | The caller replays once more with `--retest` of those findings |
| F14 | Claude SF7 | Bash timeout not stated in steps 4, 10, 11 | VALID | Added |
| F15 | Claude SF9 | `--items` read after the scripts ran | VALID | Read and checked first; test |
| F16 | Claude SF10 | items.json lives in the scratchpad, not QA_DIR | VALID | Decision reason fixed |
| F17 | Claude SF11 | Test string needs the exact step 9 words | VALID | Step 9 gives the exact words |
| F18 | Claude SF12 | `--items` does nothing in finish | VALID | Finish now passes `--retest` too |
| F19 | Claude SF13 | Agent Input list lacks the repair round | VALID | Input bullet added |
| F20 | Claude SF14 | Which replay line is kept | VALID | "the replay line of the last round that packed" |
| F21 | Claude edge cases | Side effects have no finding id; relative import fails the whole pack | VALID | Known limit named; pack leaves out only the bad entry |

Findings only one validator found: Claude F10–F21; Codex F4, F5, F7, F8, F9. Both: F1, F2, F3, F6.

## Validation response

All findings accepted (F9 in part). No owner question. No finding raised before.

## Final edits check

Diff of `-pre-round-2.md` against the plan read hunk by hunk.

- Problem: the Hard rules line said the SIGKILL of the group stops the Chromium too; Playwright starts Chromium in its own process group, so that claim was not proven. Fix: Hard rules ("Never stop processes by name") now says SIGTERM first (Playwright `handleSIGTERM`), SIGKILL for the processes left in the group; Harness constraints names the left-over Chromium as a known limit.
- Test strings against step texts: each new string of the Tests section appears word for word in its step (steps 7, 8, 9, 10, 11). No problem.
- Cross-references: "Step 2.5 item 6", "item 7" of the agent file, "section 8 item 2", "section 0.3" exist. Step numbers 1–13 unchanged.
- Propagation: the per-run folder reached Context, Decisions, steps 4, 7, 8 and Tests; the finding-line output reached steps 2, 8, 10, 11, README text and Tests; the `log` role reached Decisions, steps 7, 8, 10, 11.
- Lane check: `full (R1 size: 13 files, limit 4)`, unchanged.
- Unresolved problems: none.
