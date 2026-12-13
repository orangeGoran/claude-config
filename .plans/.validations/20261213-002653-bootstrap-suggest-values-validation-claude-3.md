**Validation round:** 3

## Plan validation: 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

TLDR: The script part (suggest.mjs, --gaps/--take/--decline/--line-free) is sound and its references are right. Two blocking issues sit in the proof of the chat upgrade: the 1-minute load check right after a full-core test run always says "busy", so the shard value can never be kept; and the upgrade proof runs before the render, with the old check-slot.mjs and "Test (full)" row of the repo, so it can prove the old command, not the new one. Owner decisions 1A, 2A, 3C, 4B, 5A are implemented faithfully in the text; the defects are in how the proof checks the machine and when it runs.

Commands that touched a service or the database: none (only file reads, grep, find, git log/grep).

### Blocking issues

- [Edge case / wrong data] The "machine is free" check right after a timed run always fails, so `pipeline.shards.full` is never kept. — Plan step 7 (free = no ticket and `load1 < cores / 4`, `os.loadavg()[0]`), step 13c ("run `--line-free` right before and right after each of the two Test (full) runs ... Keep the shard value only when all four checks said free"), Goal example step 4 ("`--line-free` says free again"). — The 1-minute load average decays with a time constant of about 1 minute. The one-piece run uses the whole budget (`needOf()` returns `budget` with no shards, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:238`; budget 10 of 14 cores). After 90 s at about 10 busy workers, load1 is about 10 × (1 − e^−1.5) ≈ 7.8, far over 14/4 = 3.5. So the "after" check of the one-piece run and the "before" check of the parts run (seconds later) both say "load 7.8 on 14 cores" on every machine. Result: every upgrade reports "speed not judged", deletes the shard value, suggests it again next time, and runs the suite twice for nothing. — Fix: judge the load only before each timed run, and before each one wait (poll every minute, at most 15 minutes) until load1 drops under the limit, as the parent's 3C wait already allows; judge "after" only by the tickets (no ticket of another run appeared during the run). Give `lineFree()` a way to skip the load part (for example `--line-free --tickets-only`, or a field `loadOk` separate from `ticketsOk`), add unit cases for it, and update the parent plan's "machine is free" item (a lead-chat choice, not an owner decision) in the same change.

- [Edge case / wrong data] In an upgrade, the proof runs before the render, so it uses the repo's installed `.claude/scripts/check-slot.mjs` and the repo's current "Test (full)" row, not the template ones. — Plan step 13b ("Step 2 (upgrade), before the render: run `--gaps`; run `--take` ...; run the one-piece proof; ... Then render"); `SKILL.md:41-49` (the render and `--apply` come in Step 2.1–2.3); check-slot.mjs reads `stack.commands.*` from `bootstrap.json` at run time only since 2026-12-07 (`git log` of the template: `8312efc3` introduced it; the FIFO line came `f31a992e` 2026-12-12). — A repo set up before the check-slot wave has a "Test (full)" row that runs the raw old command (`pnpm test`): both proof runs then run the old command, the counts are equal, and the shard value can be kept with no real proof. A repo with an older check-slot.mjs can also differ from the template the proof assumes. An upgrade runs exactly when the installed scripts differ from the templates. — Fix: in upgrade mode, run the proof after Step 2.3 (the apply), the same as 13a does for a new setup after Step 4; a put-back then goes through `render.mjs <repo> --upgrade` and applies only the files the put-back changes. Or, at minimum, run the proof before the render only when `render.mjs <repo> --upgrade --json` lists `.claude/scripts/check-slot.mjs` and `AGENTS.md` as `same`; else move it after the apply.

### Should fix

- [Consistency] The fresh-setup flow takes `pipeline.shards.full` before the one-piece proof, so the one-piece run "with no shard value" cannot happen without a hand edit. — Step 13a ("`--take` for every gap with a suggestion"), the fresh-setup CLI test (`--take stack.commands.test,pipeline.shards.full,pipeline.unitPaths`), step 13c ("One piece: Test (full) with the new command and no shard value"). check-slot.mjs reads `pipeline.shards` from `bootstrap.json` at run time (`check-slot.mjs:804-823`). — Make 13a take every suggested key except `pipeline.shards.*` (as 13b does), and `--take pipeline.shards.full` only after the one-piece proof after Step 4. `pipeline.shards` renders into no file (`render.mjs` uses it only in `checkParams()`, lines 204-213), so the late take needs no new render.

- [Consistency with SKILL.md] 13a says "show the saved values in the summary", but in `SKILL.md:37` the summary comes before the save and before the `render.mjs <repo>` check ("show it once in a short plain summary before the render ... Then run render.mjs <repo> once"). The round-2 log (G1) fixed the order as check → `--gaps` → summary → take. — Name the exact place: either a second short message after the check that lists the saved values, or move the summary after the check, and keep `SKILL.md` Step 1 one consistent order.

- [Test correctness] The CLI case "`git status --porcelain` lists only `.claude/bootstrap.json`" cannot pass. — The setup (`bootstrapRepo()`, `test/bootstrap-project-helpers.mjs:25-35`, then `git add -A` and `--upgrade --apply all`) never commits, so `git status --porcelain` lists every staged and untracked file. — Compare the `git status --porcelain --untracked-files=all` output and the bytes of every file except `bootstrap.json` before and after the call, as the fresh-setup case does.

- [Test setup] The CLI setup does not set `stack.commands.testScoped`, but the `--take` case expects `before` = `pnpm exec jest <file>`. — `skills/bootstrap-project/references/bootstrap.example.json:24` has `"testScoped": "pnpm exec vitest run <file>"`. — Set `testScoped` to `pnpm exec jest <file>` in the `bootstrapRepo()` edit (and `test` stays `pnpm test`, line 23).

- [Edge case] Reason 2 of step 3 covers only "a quote or a $", but the `checkParams()` shell rule also refuses `<`, `>`, a backtick, `\`, `;`, `&`, `|` and a line break after the marks are removed (`render.mjs:188`). A script such as `jest > out.txt` gets a suggestion that `--take` then refuses with a checkParams message. — Make reason 2 use the same character class as `render.mjs:188` (after removing `<[a-z-]+>` marks), name it "the script holds a shell character", and add one test (`"jest > out.txt"`).

- [Edge case] `lineState()` counts only tickets. A project whose installed check-slot.mjs is from before the FIFO line still writes old slot files, and `apps/dashboard/core/test-line.mjs:79` counts them (`liveOldSlots(dir, STALE_MS)`). — Count `liveOldSlots()` (also an export of the template check-slot.mjs) as busy in `lineState()`, and add it to the wiring row.

- [Edge case] The 15-minute wait is written only for the check before the one-piece run (13c). The parent's 3C says the session waits for a free machine before the timed runs. — Write the same wait before the parts run. Also say how the chat waits: a foreground `sleep` is blocked in Claude Code sessions; use a background command or a monitor.

- [Contracts] The `gaps` field of `--json` is in the Contracts section but step 11 does not document it in `references/contracts.md` (the `pending` of `render.mjs --json` is documented there, line 304). — Add one sentence for `gaps` of `--json` (same shape as `--gaps`; `[]` on an error).

- [CLI edge case] Step 10 refuses two write modes in one call, but not `--take`/`--decline`/`--gaps`/`--line-free` together with `--apply`, `--upgrade`, `--json` or `--status`. `main()` would return in the new mode and silently skip the `--apply` (`render.mjs:1591-1631`). — Refuse a new mode together with any other mode ("one mode per call"), and add one test (`--take stack.commands.test --apply all` exits 1, no write).

### Nits

- [Edge case] `git ls-files` quotes non-ASCII paths (`core.quotePath`); a top-level folder with such a name gets a wrong escaped name in the pattern. Use `git ls-files -z`.
- [Edge case] A fresh repo with no `git add` yet gives empty `git ls-files`, so `unitPaths` gets no suggestion on a new setup. Say so in the reason, or add `--others --exclude-standard`.
- [Edge case] `stack.commands.test` = `pnpm exec jest` with no lockfile gets "the package manager is not known" although the command names it. Take the prefix from the command when the command already has one.
- [Edge case] `npx jest`, `yarn <name>` (no `run`) and `cross-env CI=1 jest` get "no rule for this runner"; a short note in the reason ("or a prefix this rule does not know") is enough.
- [Edge case] Playwright config word `fullyParallel` is not a worker limit; almost every `playwright.config.ts` has `workers:`, so `testE2e` gets a suggestion only with no config. This is safe, but the test "playwright test (no config file)" describes a rare repo.
- [Edge case] `lineState()` read error gives `{ free: false, why }` with no `tickets`, `load1`, `cores`; give the same fields (null) so the JSON shape stays fixed.
- [Clarity] 13c "a failed run ... put the value back": name which values a failed one-piece run puts back (`stack.commands.test`, `testScoped`, and `testE2e` when their run failed; `unitPaths` has no run proof and stays).
- [Context] "Verified sources" still lists `TEST_FILE_RE`/`TEST_EXT_RE` of `suite-mark.mjs`; no step uses them since decision 3C removed the file minimum. Remove them.

### Edge cases the plan should address

- The load right after a full-core test run (see blocking 1) — the proof can never keep shards.
- A repo with an older or missing check-slot.mjs during the upgrade proof (see blocking 2).
- A script with `>` or `<` (redirection) — a suggestion that `--take` refuses.
- Old slot files of a project on an older check-slot wave during `--line-free`.
- A new repo with no files added to git yet (`git ls-files` empty).
- `--take` together with `--apply` or `--json` in one call.

### Verified

- `render.mjs`: `checkParams` (133), `OWNER_VALUES` (386), `ownerValues` (422), `partsOff` (431), `getPath`/`setPath`/`delPath` (357-371, not exported, fine for in-file use), `setValues` (1506, symlink refusal 1558-1562), `main` (1591), `lenient` (1623), `firstPlanTs` write (1661), `--json` output (1704); 1721 lines as stated.
- Template `check-slot.mjs` exports `DEFAULT_STALE_MS` (109), `poolDirOf` (121), `needOf` (234), `lineTickets` (564, throws on errors other than ENOENT, so the plan's read-error branch is needed); `apps/dashboard/core/test-line.mjs:7-20` imports the same and has `machineCores()`.
- `suite-mark.mjs`: `TEST_FILE_RE` (69), `TEST_EXT_RE` (71), `unitPathsOf` (327), `covers full` exit 2 (604).
- `upgrade-run.mjs` reads only `rendered.files` and `rendered.pending` (833, 835); dashboard `--status` call in `features/settings/routes.mjs:104`; dashboard imports `render.mjs` in `features/fleet/routes.mjs:8` and `features/watcher/watcher-helpers.mjs`.
- `checklist.md`: section "Find these yourself (never ask; show in the summary)" (76), rows at 81 and 84, "Upgrade report" items 1-9 with "🧭 Your decision" as item 6 and the reply line as item 9 (152, 157), example reply line (198). The renumbering in step 12 is right.
- `contracts.md` rows 232, 270, 272, 273 and the `--set` paragraph (286) exist.
- `docs/roadmap.md` has the "Test line" parent item (42); no line for this parent yet.
- How to verify: all four test files exist or are new; `Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` are in `.claude/settings.json` allow (25, 38, 49); no deny rule matches; no bare test runner command outside the line. Each command can fail.
- Owner decisions: 1A (step 3 reasons, no rewrite), 2A (step 6 `shards.e2e` never suggested, reason text), 3C (4 parts, no minimum, slower → 1, busy → empty), 4B (`--take` writes only `bootstrap.json`, undo by reply, `--decline` kept), 5A (proof in the saving session, put-back by itself) are all carried into the steps.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) — add `liveOldSlots` if the should-fix is taken
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP API; CLI success and refusal cases present)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Stop judging the 1-minute load right after a timed run: after a full-core run of about 90 s, load1 is about 7.8 on 14 cores (limit 3.5), so the "after" check and the next "before" check always say busy and the shard value is never kept. Judge the load only before each timed run (wait, poll every minute, at most 15 minutes, until load1 < cores / 4), and judge "after" only by the tickets of other runs. Give lineFree()/--line-free a tickets-only form (or separate loadOk and ticketsOk fields), add unit cases, fix the Goal example step 4/5, and update the "machine is free" item of the parent plan in the same change. (evidence: plan step 7 and 13c; check-slot.mjs:238 needOf gives the whole budget with no shards)
2. In upgrade mode, run the proof after the Step 2.3 apply, not before the render: before the render the repo's installed check-slot.mjs and "Test (full)" row run, which can be older than the template or run the raw old command, so both proof runs can run the old command and "prove" nothing. A put-back after the apply goes through render.mjs <repo> --upgrade and applies only the files it changes. Or run it before the render only when --upgrade --json lists .claude/scripts/check-slot.mjs and AGENTS.md as same. (evidence: plan step 13b; SKILL.md:41-49; template check-slot.mjs reads bootstrap.json only since commit 8312efc3)

SHOULD FIX:
1. In 13a, take every suggested key except pipeline.shards.* first, run the one-piece proof after Step 4, then --take pipeline.shards.full and the parts proof; change the fresh-setup CLI test accordingly. (evidence: check-slot.mjs:804-823 reads pipeline.shards at run time; plan 13a vs 13c)
2. In 13a, name where the saved values are shown: SKILL.md Step 1 shows the summary before the save and the render check. (evidence: SKILL.md:37)
3. Replace the CLI assertion "git status --porcelain lists only .claude/bootstrap.json" with a before/after compare of git status --porcelain --untracked-files=all and the bytes of every other file; the test repo is never committed. (evidence: test/bootstrap-project-helpers.mjs:25-35)
4. In the CLI setup edit, set stack.commands.testScoped to "pnpm exec jest <file>"; the example has "pnpm exec vitest run <file>". (evidence: references/bootstrap.example.json:24)
5. Make reason 2 of step 3 use the full checkParams shell-character class (after removing <...> marks), name it "the script holds a shell character", and add a test with "jest > out.txt". (evidence: render.mjs:188)
6. Count liveOldSlots() of the template check-slot.mjs as busy in lineState(), as core/test-line.mjs does; add it to the wiring row. (evidence: apps/dashboard/core/test-line.mjs:79)
7. Write the 15-minute wait before the parts run too, and say how the chat waits (no foreground sleep). (evidence: plan 13c; parent 3C)
8. Document the gaps field of --json in references/contracts.md in step 11. (evidence: contracts.md:304 documents pending of --json)
9. Refuse --take, --decline, --gaps and --line-free together with --apply, --upgrade, --json or --status ("one mode per call") and add one test. (evidence: render.mjs:1591-1631)

ADD THESE EDGE CASES:
- Load average right after a full-core run (blocking 1).
- Repo with an older or missing check-slot.mjs during an upgrade proof (blocking 2).
- A package script with a redirection (> or <).
- Old slot files of a project on an older check-slot wave during --line-free.
- A new repo with no files added to git yet (git ls-files empty): say so in the reason, or use --others --exclude-standard; use git ls-files -z for non-ASCII names.
- --take together with --apply or --json in one call.

Do not change anything the validation did not flag.
```

.plans/.validations/20261213-002653-bootstrap-suggest-values-validation-claude-3.md
