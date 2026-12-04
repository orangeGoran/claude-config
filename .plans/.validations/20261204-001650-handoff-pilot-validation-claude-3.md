**Validation round:** 3

## Plan validation: 20261204-001650-handoff-pilot.md

**Verdict:** APPROVE WITH CHANGES

The round 2 fixes (R1 end line `ship: checks done`, R2 merge allow rule, R3 per-session mode, F2 write-only denies, F7 expected copy, F11 snapshot, F15, F17, F21, F22) are in the plan. Three new defects come from how they meet the current launcher code: the mode does not reach `is_final_status`, the Edit deny covers the attempt folders, and the end line has no home in projects without the changelog module.

### Blocking issues

- [Discrepancy / R3 fix incomplete] Step 6 says `--pilot-arm` "the mode given (`verify` for session 1, so `VERIFIED` is final)". But `mark_ended_if_unfinished` does not take a mode: it reads the Mode line of the report — `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:186-190` (`is_final_status "$old" "$(report_mode "$1")"`), and `start_session` calls it with the report only (`:627`). The attempt reports and the original report keep `- **Mode**: pr` (step 1: "The run settings keep mode `pr`"). Three results: (a) arm 0 session 1 ends at `VERIFIED` in mode `pr` → status rewritten to `ENDED — session exited before finishing` in the original report, so step 12 cannot see `VERIFIED` and arm 0 is `incomplete`; the same for session 1 of arms A and B. (b) `report_mode` captures `[a-z]*` only (`:134`), so a Mode line `ship-offline (…)` reads as `ship`, and `SHIP CHECKED` never matches a `ship-offline` case. (c) The `/compact` session of arm A session 2 (step 9) ends while the status is still `VERIFIED`; in mode `ship-offline` that is not final → `ENDED` plus a "headless session exited" Timeline line before the ship session starts. — Fix: give `mark_ended_if_unfinished` (and `sync_report_outcome`) an optional mode argument that `--pilot-arm` passes, instead of the Mode line; do not call `mark_ended_if_unfinished` after a `/compact`-only session (or accept the status it started with as final); in the bootstrap test, use a report whose Mode line is `pr` for the `verify` and `ship-offline` cases, and add a `/compact` session that ends at `VERIFIED` → no `ENDED`.

- [Wiring / Edge case] Step 6 denies `Edit`/`Write` "on the original worktree and the original report folder". The original report folder is `<repo>/.plans/auto-runs/` (`auto-pipeline.sh:45`, reports are `$RUNS_DIR/$slug.md`), and Contracts puts every attempt folder inside it (`<repo>/.plans/auto-runs/pilot/<slug>/<arm>-<n>/`). The only write rule the arm has is `Edit(//<repo>/.plans/auto-runs/**)` (`auto-pipeline.sh:320-321`), and a deny rule wins over every allow rule (`skill-5-ship/SKILL.md:20`). A folder deny therefore blocks the arm's own report, handoff file and suite marks → arms A and B stop `BLOCKED` at the first report write. — Fix: deny the original files by exact path (`<slug>.md`, `<slug>-handoff.md`, `<slug>-suite-*.json`, `<slug>-pr-body.md`, `<slug>-decision-sheet.md`, `<slug>.log`, `<slug>-settings.json`) plus the original worktree folder, not `.plans/auto-runs/**`; add a bootstrap test that the arm settings deny the original report path and do not deny a path under `pilot/<slug>/A-1/`.

- [Template gap] Step 5 puts the end of the measurement window "at the end of Step 3.5" and Wiring says the text goes "inside the matching template blocks". Step 3.5 exists only inside `@@IF MOD_CHANGELOG@@` (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:143-162`). A project without that module renders no Step 3.5, so no arm writes `ship: checks done`, `--offline` has no stop point, and step 14 marks every attempt `incomplete`. — Fix: write the line after Step 3, and after Step 3.5 when it is rendered (place the text after the `@@END@@` at line 162, outside the module block); add a render test with `MOD_CHANGELOG` off that still has the line and the `--offline` stop.

### Non-blocking concerns

- [Wiring] `start_session` starts the session with `nohup … &` and returns at once (`auto-pipeline.sh:619-634`). Step 9 needs the id of each session before the next one starts, and step 12 says `run-arm` returns at once. Say how the background `run-arm` driver waits for each `--pilot-arm` session to end (the PID in `state.json`, or the attempt report) and reads its id; test it with a fake `claude` that exits after a delay.
- [Wiring] `write_run_settings` knows only `verify|commit|pr` (`auto-pipeline.sh:288-307`); `ship-offline` gets no pr rules and no pr denies. State the rule set of `ship-offline` (commit-mode rules + the `<sha>` merge rule + the write denies) and test it. `--chat-rules` refuses a Mode other than `verify|commit|pr` (`:656`), which is fine if the attempt Mode line never changes.
- [Hard rule wording] "a direct push is impossible" (step 6): `remote.origin.pushurl` only covers pushes to `origin`; `git push https://…` to an explicit URL bypasses it. Say "a push to `origin` fails". Also, `extensions.worktreeConfig` changes the shared repo config of the user's project; list it under `created` and say whether `cleanup` restores it.
- [Measure] `start_session` runs `vscode-session-copy.mjs` after each session (`auto-pipeline.sh:632`); it writes a `claude-vscode` copy of every `sdk-cli` transcript in the folder (`vscode-session-copy.mjs:47-71`), also of the transcript that step 9 copied in. `measure` must read only the session ids in `state.json`, and step 9 must copy the `sdk-cli` original, not its VS Code copy. Add one measure test with a copy file next to the transcript.
- [How to verify] The dry run runs arm 0 "with mode `ship-offline` too", but `run-arm 0` (steps 11, 12) has no option for it. Name the option and test it.
- [Edge] Step 1 `--resume … --stop-after=test`: the resume path uses `STOP_AFTER` for the run settings and the Mode line too (`auto-pipeline.sh:789, 802, 804`). Say that only the prompt changes and the run settings and Mode stay `pr`; add it to the bootstrap test.
- [Data] `extra.tar` holds ignored files, which includes `.env*` copies. It sits under the gitignored `auto-runs/`, but say that `cleanup --all` removes it and that `measure`/`result.md` never print file contents.

### Edge cases the plan should address

- A `/compact`-only session that ends while the status is `VERIFIED` or `BLOCKED: pilot pause` — the status must stay as it was.
- `report_mode` on a Mode line with a hyphen (`ship-offline`) — it reads `ship`.
- A project without the changelog module — the end line must still be written.
- The `run-arm` driver dies between session 1 and session 2 — `status` must show `incomplete`, and a retry must be a new attempt.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; step 6 states a mode effect the code does not have)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `--describe`, `--chat-rules`, `server.mjs:547,1605`, plan-lanes)
- [ ] Wiring & registration matches the code (mode not passed to `mark_ended_if_unfinished`; folder deny; Step 3.5 block)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (no client name, path or session id in the plan)
- [x] Global rules affect every project respected (opt-in flags)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the `--pilot-arm` final-status test must use a `pr` Mode line; tests for the deny paths and the changelog-off render are missing)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs --base origin/main` exists, `changelog.d/AGENTS.md:8`)

```
Update the plan at .plans/20261204-001650-handoff-pilot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the session mode reach is_final_status: give mark_ended_if_unfinished (and sync_report_outcome) an optional mode argument that --pilot-arm passes, because today it reads the report's Mode line, which stays "pr", and report_mode reads "ship-offline" as "ship". Do not run mark_ended_if_unfinished after a /compact-only session (arm A session 2 starts at VERIFIED in mode ship-offline and would become ENDED). In the bootstrap test, use a report with Mode "pr" for the verify and ship-offline cases, and add a /compact session that ends at VERIFIED -> no ENDED. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:134, 186-190, 627)
2. In step 6, deny Edit/Write on the original run files by exact path (<slug>.md, <slug>-handoff.md, <slug>-suite-*.json, <slug>-pr-body.md, <slug>-decision-sheet.md, <slug>.log, <slug>-settings.json) and the original worktree, not on the report folder: the attempt folders are inside .plans/auto-runs/, and a deny wins over the only Edit allow rule. Add a bootstrap test that an attempt path is not denied. (evidence: auto-pipeline.sh:45, 320-321; skill-5-ship/SKILL.md:20)
3. In step 5, write the Timeline line "ship: checks done" (and the --offline stop) after Step 3, and after Step 3.5 when it is rendered, outside the @@IF MOD_CHANGELOG@@ block; add a render test with MOD_CHANGELOG off. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:143-162)

SHOULD FIX:
1. Say how the background run-arm driver waits for each --pilot-arm session to end and reads its id (start_session returns at once); test with a fake claude that exits after a delay. (evidence: auto-pipeline.sh:619-634)
2. State the run-settings rule set of ship-offline (commit rules + the <sha> merge rule + the write denies); write_run_settings knows only verify|commit|pr. (evidence: auto-pipeline.sh:288-307)
3. Replace "a direct push is impossible" with "a push to origin fails"; list the extensions.worktreeConfig change under created and say whether cleanup restores it. (evidence: plan step 6)
4. Make measure read only the session ids in state.json, and make step 9 copy the sdk-cli transcript, not its VS Code copy; add a measure test with a copy file present. (evidence: auto-pipeline.sh:632; vscode-session-copy.mjs:47-71)
5. Name the run-arm 0 option that the dry run uses for ship-offline, and test it. (evidence: plan How to verify, steps 11-12)
6. In step 1, say that a resume with --stop-after=test changes only the prompt; run settings and Mode stay pr. (evidence: auto-pipeline.sh:789, 802, 804)
7. Say that extra.tar can hold .env copies, that cleanup --all removes it, and that no output prints file contents.

ADD THESE EDGE CASES:
- A /compact-only session that ends at VERIFIED or at the pilot pause keeps its status.
- report_mode on a hyphenated Mode value.
- A project without the changelog module still writes the end line.
- The run-arm driver dies between session 1 and session 2 -> status incomplete; a retry is a new attempt.

Do not change anything the validation did not flag.
```
