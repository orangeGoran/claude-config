**Validation round:** 3

## Plan validation: 20261209-104406-lessons-from-run-signals.md

**Verdict:** APPROVE WITH CHANGES

The round 2 changes are consistent across the plan: the Goal, Context, Contracts, Steps, Tests and How to verify all use `{ refused, needsYou, cut }`, a cap of 100 per part, keys from allowlists only, and the same `--json` shape. I checked each test case by hand against the step rules. Every `refusedShape`, `stoppedKey`, `needsYouSignals` and `costSpikes` expected value comes out of the rules as written. Nothing from rounds 1 and 2 is broken. Two new gaps remain. (1) The flag rule of `refusedShape()` can still store a secret that is attached to a short flag (`-p<password>`). (2) The new Commands row is not added to `.claude/bootstrap.json`, so the next bootstrap upgrade drops it.

### Blocking issues

- [Public repo: no private data / Context "No free text is stored"] Step 1 does not define which words count as a "flag". With rule (a) "a flag (`-x`, `--name`; `--name=value` keeps `--name`)", a short flag with an attached value is kept whole. So `mysql -phunter2-test db` gives `mysql -phunter2-test`, and `curl -uana:hunter2-test …` gives `curl -uana:hunter2-test`. The `-p<password>` form is the standard mysql form. Rule (a) is checked before the quote rule, and both words are unquoted, so the secret goes into the run log. Word 1 has a similar gap: only a word 1 *with a `/`* gets the `/^[\w.-]+$/` check, so a quoted or odd word 1 without a `/` (for example `'echo hunter2-test'`) is kept whole. A command made only of `NAME=value` words (`TOKEN=hunter2-test`) has no word 1 after the skip, and the plan does not say what happens then. — plan lines 44 and 113 (Context allowlist bullet, Step 1). The secret tests at line 140 do not catch this. — This breaks the round 2 decision that the line stores only allowlisted categories (decision log round 2, G2). — Fix: define a flag as `/^-[A-Za-z0-9]$/` (kept), `/^-[A-Za-z]/` with more characters (keep only `-` plus the first letter, so `-phunter2` → `-p` and `-rf` → `-r`), or `--` plus `/^[a-z][a-z0-9-]*$/` after the `=` cut (else leave word 2 out). Apply the `/^[\w.-]+$/` check (else `(script)`) to every word 1, not only to a path. A command with no word after the `NAME=value` skip gives `Bash (unknown)`. Add the tests `mysql -phunter2-test db` → `mysql -p`, `curl -uana:hunter2-test https://example.test` → `curl -u`, `TOKEN=hunter2-test` → `Bash (unknown)` and `'echo hunter2-test'` → `(script)`.

- [Wiring & registration / Commands] Step 12 adds the lessons row only to the root `AGENTS.md` Commands table. The repo's own rows of that table come from `.claude/bootstrap.json` `stack.extraCommands`: `render.mjs` line 622 builds `extraRows` from it ("the repo's own rows …, kept on every upgrade"), and `skills/bootstrap-project/references/contracts.md` line 142 says the same. The two sibling rows that Step 12 puts the new row next to are both entries there: `--migrate` at `.claude/bootstrap.json` lines 122–125 and `--backfill-chats` at lines 126–129. A row that is only in AGENTS.md disappears at the next bootstrap upgrade. The plan's row text also has no backticks around the command, unlike the rendered rows: `| <label> | \`<cmd>\` <note> |`. — plan line 129 (Step 12), line 100 (Wiring table), line 89 (Affected files). — Fix: add `{ "label": "Lessons from the run signals", "cmd": "node apps/dashboard/lessons.mjs", "note": "(options: --json, --min-runs N, --since YYYY-MM-DD, --kind K, --limit N)" }` to `stack.extraCommands` after the "Backfill the old chat turns" entry, with no `run` key, as for the insights rows. Write the AGENTS.md row in the rendered form with the command in backticks. Add `.claude/bootstrap.json` to Affected files and to the Wiring table's registration points.

### Non-blocking concerns

- [Breaking changes / Docs accuracy] Breaking changes says "a new run can wait a few ticks for its line (the same as for the 1 → 2 upgrade)". That is not the same. The 1 → 2 upgrade read no log, so only `limit: 20` bounded it (about 20 ticks for about 384 runs). The 2 → 3 upgrade reads every log under `maxBytes: 40e6` (`server.mjs` line 4200). With 4,056 MB of logs, that is about 100 ticks, as the plan's own sentence before it says. `syncLedger()` walks the projects in registry order and the logs in name order, and a budget hit defers the rest (`insights.mjs` lines 568–588). So a new run of a later project can wait until the earlier projects finish their upgrade, up to about 100 minutes. — Suggestion: change the sentence to "up to about 100 minutes, unless `--migrate` runs". Update `docs/plans-dashboard.md` line 917 ("a few ticks") the same way in Step 12. Have the run report list "run `node apps/dashboard/insights.mjs --migrate` after the restart" under Open items, next to the restart.
- [Context consistency] Context (line 44) says the `needs you:` kind is "the kinds of the decision-policy table". Step 3 (line 115) accepts any 1 to 4 plain lower-case words. So `needs you: acme deploy: …` stores `needs-you:acme deploy`. The table kinds are all plain words of at most 3 words (`.claude/decision-policy.md` lines 16–28), so the word filter is a reasonable stand-in. — Suggestion: make the Context text say "1 to 4 plain lower-case words (the decision-policy kinds have this form)". Alternatively, use a fixed allowlist of the 13 table kinds and map any other text to `(other kind)`.
- [Shell rule] `shellWords()` does not treat a newline outside quotes, or a single `&`, as compound. A multi-line Bash command or `cmd &` is then keyed by its first command, and that hides the real refusal reason. — Suggestion: add an unquoted newline and `&` to the compound list, with one test each.
- [Step 10 dates] `since`, `from`, `to` and the `last` day do not say whether they use UTC or local time. `ended` is ISO UTC, but `insights.mjs` uses `localDay()` for days. A fixture near midnight can then pass or fail depending on the test machine's time zone. — Suggestion: state UTC (`ended.slice(0, 10)`), or state local time and use mid-day fixture times.
- [Step 10 median] The median of an even count is not defined. The 6-value test (4, 4, 5, 4, 4, 12) gives 4 under every rule, so it does not pin the rule down. — Suggestion: state "the mean of the two middle values" (or the lower one) and add a test with 6 values whose middle values differ.
- [Step 10 options] The plan does not say which `--min-runs` and `--limit` values are valid (0, negative, not an integer). — Suggestion: positive integers only, else exit 2. Add `--min-runs 0` to the e2e bad-value cases.
- [Step 8 naming] Step 8 lists only some of the `v: 2` assertions. Others that must become `v: 3` are at `test/insights.test.mjs` line 108 (`assert.equal(r.v, 2)`), line 962 and line 979. "Each assertion" covers them, but naming the lines saves a red first run.
- [How to verify] `grep -n "node apps/dashboard/lessons.mjs" AGENTS.md docs/plans-dashboard.md` passes when only one of the two files has the text. — Suggestion: run it once per file, and add `grep -n "lessons.mjs" .claude/bootstrap.json`. `Bash(grep *)` allows all of these.

### Edge cases the plan should address

- `mysql -p<secret>`, `curl -u<user:pass>`, and a command that is only `NAME=value` words. Without a rule for them, a secret goes into the run log (blocking item 1).
- A multi-line Bash command (newline outside quotes) and a background `&`. They should key as `compound`.
- A status word in another case (`Blocked — …`). `statusOutcome()` matches it case-insensitively (`insights.mjs` line 49), so the line's outcome is `failed`. But the `stoppedKey()` regex is upper case only, so the run gets `stopped:(reason gone)`. Add the `i` flag, or say that this is intended.
- A lesson whose newest run has a bad `ended`: `last` then has no defined value. Say `null`.
- A new run behind about 100 ticks of upgrades in an earlier project (concern 1).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`insights.mjs` functions and line 438 rule, `watch.mjs` `redact()` line 175, `scout.mjs` `learn()`/`decide()`, `run-usage.mjs` `verify › test-review` phase names, the SKILL.md `needs you:` line 231, the test names in `test/insights.test.mjs`, `dashboard.test.mjs` lines 3870–3880, `docs/plans-dashboard.md` lines 911–925)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `server.mjs` line 61, 922, 4199; the two test files; no other consumer)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered): `.claude/bootstrap.json` `stack.extraCommands` is missing (blocking item 2)
- [x] Scope stays inside the goal; no open decision is taken silently (`--min-runs 3` is stated as a command default only)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: no endpoint changes
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected: the line can still store an attached flag value (blocking item 1)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (line 917 wording: concern 1)
- [x] Contracts respected (local shape defined in Contracts)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` line 38, `Bash(grep *)` line 25, `Bash(node .claude/scripts/check-slot.mjs *)` line 36, `Bash(node .claude/scripts/changelog-validate.mjs*)` line 46 of `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261209-104406-lessons-from-run-signals.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 1, define a flag exactly: `/^-[A-Za-z0-9]$/` is kept; a short flag with more characters keeps only `-` plus its first letter (`-phunter2-test` -> `-p`, `-rf` -> `-r`); a long flag keeps `--name` only when the name after the `=` cut matches `/^[a-z][a-z0-9-]*$/`, else word 2 is left out. Apply the `/^[\w.-]+$/` check (else `(script)`) to every word 1, not only to a path. A command with no word after the NAME=value skip gives `Bash (unknown)`. Add the tests `mysql -phunter2-test db` -> `mysql -p`, `curl -uana:hunter2-test https://example.test` -> `curl -u`, `TOKEN=hunter2-test` -> `Bash (unknown)`, `'echo hunter2-test'` -> `(script)`, each with the "no hunter2-test in the key" check. Update the Context allowlist bullet to match. (evidence: plan lines 44, 113, 140)
2. In Step 12, also add the entry { "label": "Lessons from the run signals", "cmd": "node apps/dashboard/lessons.mjs", "note": "(options: --json, --min-runs N, --since YYYY-MM-DD, --kind K, --limit N)" } to `.claude/bootstrap.json` `stack.extraCommands` after the "Backfill the old chat turns" entry (no `run` key), and write the AGENTS.md row in the rendered form with the command in backticks. Add `.claude/bootstrap.json` to Affected files and to the Wiring table. (evidence: skills/bootstrap-project/scripts/render.mjs:622, skills/bootstrap-project/references/contracts.md:142, .claude/bootstrap.json:122-129)

SHOULD FIX:
1. In Breaking changes, replace "a new run can wait a few ticks (the same as for the 1 -> 2 upgrade)" with "up to about 100 ticks (40 MB of logs per tick), unless --migrate runs"; change docs/plans-dashboard.md line 917 the same way in Step 12; have the run report list "run node apps/dashboard/insights.mjs --migrate after the restart" under Open items. (evidence: apps/dashboard/server.mjs:4200, apps/dashboard/insights.mjs:568-588)
2. Make the Context text about the needs-you kind match Step 3 ("1 to 4 plain lower-case words"), or make Step 3 an allowlist of the decision-policy kinds. (evidence: plan lines 44 and 115, .claude/decision-policy.md:16-28)
3. In Step 1, count an unquoted newline and a single `&` as compound; add one test each.
4. In Step 10, state whether `since`, `from`, `to` and the days use UTC or local time; use mid-day fixture times.
5. In Step 10, define the median of an even count, and add a 6-value test whose two middle values differ.
6. In Step 10, accept only positive integers for --min-runs and --limit; add `--min-runs 0` -> exit 2 to the e2e tests.
7. In Step 8, name the other `v: 2` assertions too: test/insights.test.mjs lines 108, 962, 979.
8. In How to verify, grep AGENTS.md and docs/plans-dashboard.md on separate lines, and add `grep -n "lessons.mjs" .claude/bootstrap.json`.

ADD THESE EDGE CASES:
- A status word in another case (`Blocked — …`): add the `i` flag to the stoppedKey() regex (statusOutcome() is case-insensitive, insights.mjs:49), with a test.
- A lesson whose newest run has a bad `ended`: `last` is null.
- A multi-line Bash command and a background `&` key as `compound`.

Do not change anything the validation did not flag.
```
