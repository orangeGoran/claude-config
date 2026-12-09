**Validation round:** 2

## Plan validation: 20261209-030144-blocked-run-state.md

**Verdict:** APPROVE WITH CHANGES

Round-1 decision log read. L10 (PID reuse / command check) is not raised again: no new evidence.

### Blocking issues

- [Discrepancy / persistence] Step 5 sets `next.lostRung[e.slug] = e.blocked.pid` "in the notification loop", but that loop runs after the last `saveWatch(proj, next)` of a normal tick — `apps/dashboard/server.mjs:4083` (save), `:4086-4097` (events, then the ring loop). The only later save is step 8 at `:4115-4116`, and only when PR updates are queued. Also `next` is a shallow copy: `const next = { ...saved, launched: { ...saved.launched }, … }` at `:3836-3837` copies only the listed maps, so `next.lostRung === saved.lostRung` (same object) unless the plan copies it. — Why it breaks: in most ticks `lostRung` is never written to `watch.json`, so the flip test ("A lost session that flips back does not ring again") rings a second time, and after a restart every lost run can ring again. If the code writes into the shared object before the check, the first ring is lost. — Fix: in step 5, add `lostRung: { ...saved.lostRung }` to the `next` copy at `:3836`; compute the lost marks right after `outcomeEvents()` (`:3930`, step 3 of `watchProject()`), so the save at `:4083` holds them (state, then events, then notifications); the ring check reads `saved.lostRung` only. Also drop keys of slugs with no run there.

- [Discrepancy / test contradicts rule] Step 1 word rule: "at most the first two words of `tool_input.command` that match `^[A-Za-z0-9._/-]+$` (it stops at the first word that does not match)". The unit test expects `curl -H "Authorization: Bearer sk-test-0000" https://example.test/a?token=x` → `Bash: curl`. The second word `-H` matches `^[A-Za-z0-9._/-]+$`, so the rule gives `Bash: curl -H`. — Evidence: plan lines 104 and 125. — Why it breaks: the test fails against the rule as written, and the implementer must guess which side is right. The rule also lets a bare token word through as word 2 (`sk-test-0000` matches the class). — Fix: change the word rule to `^[A-Za-z][A-Za-z0-9._/-]*$` (a word starts with a letter, so flags stop it) and cap each word at 40 characters, or change the expected value to `Bash: curl -H`. Add a case where word 2 is a token-like value (`tool sk-test-0000`) and say what it gives.

- [Wrong data in the common case] `lastDenial()` takes "the last line with `"type":"result"`". In `start_session()` the whole chain writes to the same log (`} >> "$4" 2>&1 &`, `.claude/scripts/auto-pipeline.sh:695`), and after the last session `compact_session()` runs `claude -p "/compact …" … --output-format stream-json` into that log (`auto-pipeline.sh:634-636`, called at `:691`, also when the status is BLOCKED). That session writes its own `result` line with an empty `permission_denials`. A real run compacts: `.plans/auto-runs/20261208-162824-fresh-session-every-step.md:196` ("compacting session … (300k)"). — Why it breaks: for every run whose last session is above the compaction threshold, the last result line is the compaction's, so `lastDenial()` gives null and the "last denied:" part never shows; the unit case "a last result line with an empty list → null" fixes this wrong behavior in a test. — Fix: scan the result lines from the end and take the first one with a non-empty `permission_denials` (inside the 256 KB tail); replace the unit case with "a later result line with an empty list (a compaction) → the denial of the earlier line", and keep "no result line with a denial → null".

### Non-blocking concerns

- [Page alert] `checkAlerts()` (`apps/dashboard/page/app.js:5603-5620`): a run that stops with a `BLOCKED` status already set fires the stop alert (`was.run && !run`, `:5607`) as `Run blocked`, and in the same pass the new `wasBlocked` rule sees `null → 'permission'` and calls `alertUser('Run blocked', …)` again. `toast()` replaces the card (same id `key|title`, `:5573`), but `chime()` and the `unseen` title count run twice (`:5593`, `:5597`). — Suggestion: the `wasBlocked` alert fires only when the stop alert did not fire for that key in this pass.
- [Page alert] The `wasBlocked` alert has no `old` rule. A plan whose chat was busy (`ch.busy` keeps `gone` false) and that becomes an old lost run when the chat ends gets a page toast and chime, while the server rings nothing (decision line 33). — Suggestion: skip the page alert when `p.run.blocked.old`. (The first-load rule covers a page reload; a plain browser tab keeps the old `app.js` after `npm run restart`, Shipyard reloads on a new boot id, `app.js:42`, so the update day itself gives no burst.)
- [Cost] `lastDenial()` reads up to 256 KB per BLOCKED plan on every `listPlans()` (each `/api/state` poll and each watcher tick). Old BLOCKED plans stay for days. — Suggestion: cache the result on the log's `mtimeMs:size`, as `sessionIdsInLog()` does (`server.mjs:655-669`).
- [Conductor noise] A lost run that flips back to `running` and to lost again rings once on the Mac (`lostRung`), but each flip is a `run-outcome` event `failed (was running)` that `conductorSkips()` (`apps/dashboard/conductor.mjs:178-180`) lets through to the queue. — Suggestion: say in the plan that this is accepted, or also skip a lost event whose PID is in `saved.lostRung`.
- [Wording] Step 6 rewrites "Write to the owner only for a merge, a failure, …" as "a merge, a failure or a blocked run (…), …". The current text is "a merge, a failure, a version stop, or a decision with big consequences …" (`conductor.mjs:309`, same sentence in `docs/plans-dashboard.md`). — Suggestion: give the full new sentence and keep "a version stop".
- [Test harness] The `report()` helper writes only the title and the Status line (`apps/dashboard/test/watcher.test.mjs:229-230`). The lost tests need a report with a `- <YYYY-MM-DD HH:MM:SS> — pipeline session started (pid <n>)` line (em dash, as `auto-pipeline.sh:696` writes). — Suggestion: name a small local helper in the plan, and put the 4 new tests before the last test of the file ("the main HOME holds no project at the end", `:6045`), which must stay last.
- [Parent wording] The parent plan item 5 says the run "gets the status `BLOCKED`" (`.plans/20261208-161147-pipeline-diet-3-parent.md:111`). The plan changes the shown status only for `lost`; `ENDED` keeps its status and gets `blocked.kind = 'ended'`. This is covered by the decision on line 28 but not said for `ended`. — Suggestion: one sentence that `ENDED` keeps its status text.

### Verified, no finding

- `ch.bg` exists on every chat object: `bg: new Set()` at `server.mjs:5679`; the row already uses `chats.get(key)?.busy || chats.get(key)?.bg.size` (`:753`).
- Non-enumerable `content`: `pipelineRunInfo()` (`server.mjs:533-546`) returns a fresh object; in `listPlans()` the only use before step 3 is `run.usage = …` (`:724`), an assignment, not a copy. No `{ ...run }`, `{ ...p.run }` or `structuredClone` exists in `apps/dashboard/*.mjs` (grep). The other caller (`:1048`) reads only `.mode`. `JSON.stringify` drops a non-enumerable field, so `/api/state` does not send it.
- `loadWatch()` (`server.mjs:3055-3060`): `{ ...blank, ...w }` gives `lostRung: {}` for an old `watch.json`; `saveWatch()` (`:3118-3124`) writes the whole object, so a `lostRung` in `next` before `:4083` is saved.
- `conductorSkips()` with `blocked.old`: `addEvents()` filters the conductor queue with it (`server.mjs:3138`) and still writes every event to `events.jsonl` (`:3146`). Matches the plan.
- `outcomeEvents()` (`apps/dashboard/watch.mjs:85-94`) compares outcome and status only and returns `[]` for `prev == null`; the plan's baseline and "reason change gives no event" decisions match it.
- Watcher harness: `envFor()` sets `DASH_TEST_TICK: '1'` and `DASH_STATE_CACHE_MS: '0'` (`watcher.test.mjs:119-130`); `settle()` (`:174-184`) and `quiet()` (`:188`) exist; `mainEnv()` uses the fake notifier (`:153`). `reportAt` is the report's `mtimeMs` (`server.mjs:727`), so `utimesSync` on the report moves it, as the existing `q-dead` test does (`watcher.test.mjs:4206-4207`). A child stopped by PID and awaited on `exit` is reaped, so `process.kill(pid, 0)` fails (`pidAlive`, `server.mjs:601`). Existing tests with a `RUNNING` report and no PID line (`q-dead`, `web19`) give `sessionPid() = null` and are unchanged.
- `serverRings()` test exists (`dashboard.test.mjs:5086`); `introText` test checks only the start of the sentence (`conductor.test.mjs:151`).
- Allow rules: `Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:35-45`; no deny rule matches.
- Hard rules: restart listed under Open items; no package; made-up names; no root `CLAUDE.md` or `skills/` change; stop by PID; tests for each logic change; docs sections exist (`docs/plans-dashboard.md:115, 394, 591, 671`).

### Edge cases the plan should address

- A BLOCKED run whose last session was compacted — the compaction's empty `result` line hides the denial (blocking item 3).
- A dashboard restart between a lost ring and the next tick — `lostRung` must be on disk before the ring (blocking item 1).
- A Bash command whose second word is a token or a long path — the word rule must not show it.
- A run that stops BLOCKED: one page alert, not two in the same pass.
- An old lost run on the page — no toast, as on the Mac.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) — `lostRung` copy and save point (blocking 1)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — no HTTP endpoint is added; the watcher tests cover the cases
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — two unit expectations are wrong (blocking 2 and 3)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261209-030144-blocked-run-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 5, add `lostRung: { ...saved.lostRung }` to the `next` copy of watchProject(), and set the lost marks (and drop the keys of slugs with no run) right after outcomeEvents() in step 3 of watchProject(), before the save of step 7; the ring check reads only `saved.lostRung`. Today the ring loop runs after the last saveWatch, so a mark set there is not saved, and `next` shares the saved object. (evidence: apps/dashboard/server.mjs:3836-3837, :3930, :4083, :4088-4097, :4115-4116)
2. Make the lastDenial() word rule and its test agree: use words that match `^[A-Za-z][A-Za-z0-9._/-]*$` (a flag such as `-H` stops it), at most 40 characters each, so the curl case gives `Bash: curl`; add a case where word 2 is a token-like value. (evidence: plan Step 1 and the `curl -H` unit case; `-H` matches `^[A-Za-z0-9._/-]+$`)
3. In lastDenial(), take the last result line that has a non-empty `permission_denials`, not the last result line: the end compaction writes its own result line with an empty list into the same log. Replace the unit case "a last result line with an empty list → null" with "a later result line with an empty list → the denial of the earlier line", and keep "no denial in any result line → null". (evidence: .claude/scripts/auto-pipeline.sh:634-636, :691, :695; .plans/auto-runs/20261208-162824-fresh-session-every-step.md:196)

SHOULD FIX:
1. In Step 7, fire the wasBlocked alert only when the stop alert did not fire for the same key in the same pass (no double chime). (evidence: apps/dashboard/page/app.js:5593, :5597, :5607)
2. In Step 7, skip the page alert when `p.run.blocked.old`, as the server does. (evidence: plan decision line 33)
3. Cache lastDenial() on the log's mtime and size, as sessionIdsInLog() does. (evidence: apps/dashboard/server.mjs:655-669)
4. Say whether the repeated `failed (was running)` events of a flipping lost run may reach the conductor queue, or skip them when the PID is in `saved.lostRung`. (evidence: apps/dashboard/conductor.mjs:178-180)
5. In Step 6, give the full new introText sentence and keep "a version stop". (evidence: apps/dashboard/conductor.mjs:309)
6. In the watcher tests, name a helper that writes the `- <time> — pipeline session started (pid <n>)` line, and put the new tests before the last test of the file. (evidence: apps/dashboard/test/watcher.test.mjs:229-230, :6045)
7. State that an ENDED run keeps its status text and only gets `blocked.kind = 'ended'`. (evidence: .plans/20261208-161147-pipeline-diet-3-parent.md:111)

ADD THESE EDGE CASES:
- A BLOCKED run whose last session was compacted: the denial still shows.
- A dashboard restart between a lost ring and the next tick: no second ring.
- A Bash command whose second word is a token or a long path: it does not show.
- A run that stops BLOCKED: one page alert, not two.
- An old lost run on the page: no toast.

Do not change anything the validation did not flag.
```
