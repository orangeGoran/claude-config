# Plan: Insights quality panels — review rounds, findings and revert checks

- **Base**: main
- **Parent**: .plans/20261126-113131-plans-insights-parent.md
- **Waits for**: claude-config plan 20261130-100004-insights-more-panels merged

## Goal

Add three panels to the Insights page (`/insights`): **Review rounds**, **Findings** and **Revert checks**. They show how much review work the runs needed and how strong their tests are. The numbers come from three new run-log fields that `apps/dashboard/insights.mjs` reads from lines that the templates already fix in each run report. Free text is never parsed. A report without these lines counts as "no data", and each panel says "N of M runs have this data". The old run-log lines get the new fields by themselves: a line of the old format (`v: 1`) counts as changed, so the next sync re-reads only its report and appends a `v: 2` line. A run whose `.log` file is gone keeps its `v: 1` line and shows as "no data". This is plan 4 of the parent plan ("Plans, in order" → 4).

Example, end to end (made-up data, local time zone UTC):

1. The run report `demo-api/.plans/auto-runs/20261120-100000-add-export.md` has, under `## Code review`, the lines `- Round 1, Claude: 3 findings …`, `- Round 1, Codex ON: …`, `- Round 2, Claude: …`, `- F1. app.js — a stale cache — fixed (test added).`, `- F2 (codex). server.mjs — no limit — deferred (later plan).`, `- F3. docs — wrong name — decided: kept (by the plan).`, `- F4. (codex) tests not run — INVALID (they ran).`, and under `## Test review` the line `Revert checks: 4 killed, 1 survived, 0 invalid.`
2. The run log holds the old `v: 1` line of that run (written before this plan). The log and the report did not change.
3. The next watcher tick calls `syncLedger()`. The line is `v: 1`, so the run is not "unchanged". The log is the same, so the usage fields come from the old line (no log parse). The report is read again. One new line is appended: `v: 2`, `rounds: 2`, `findings: { fixed: 1, deferred: 1, decided: 1, other: 1 }`, `revert: { killed: 4, survived: 1, invalid: 0 }`, the other fields as before. The result counts it as `upgraded: 1`, not `added`.
4. A second run `demo-web/20261124-090000-fix-header` has no `## Code review` and no `## Test review` section (a run that failed in the test phase). Its `v: 2` line has `rounds: null`, `findings: null`, `revert: null`.
5. The owner opens `/insights`, Last 30 days, both chips on. Review rounds: one bar "2 rounds: 1 run", sub line "1 of 2 runs have this data". Findings: Fixed 1, Deferred 1, Decided 1, Invalid or other 1, sub line "1 of 2 runs have this data". Revert checks: Killed 4, Survived 1, Invalid 0, the note "80% of the valid checks killed (4 of 5)", sub line "1 of 2 runs have this data".
6. The owner clicks the `demo-api` chip off: the three panels say "No run in this period has this data." and the sub lines say "0 of 1 runs have this data".

## Context

- Parent plan sections: "Plans, in order" → 3 (the page layout, `insDur()` and the picker rule this plan builds on) and 4 (this plan; its open decision is decided below).
- What exists (verified in this session on `main`): `apps/dashboard/insights.mjs` has `reportFields()`, `runRecord()` (writes `v: 1`; `USAGE_FIELDS` reuse when the log size and change time are the same; `CARRIED` keeps `outcome`, `mode`, `pr`, `launched` from the previous line when the report gives null), `parseLedger()`, `sameSrc()`, `syncLedger()` (a run whose last line has the same `src` counts as `unchanged` and gets no new line), `insightsRuns()` (keeps only `line.v === 1`, copies `RUN_FIELDS`), `main()` (prints `added`, then `unchanged`, `live`, `changing`, `deferred`, `missing`). `server.mjs` `insightsBody()` sends `insightsRuns(readLedger(LEDGER))`; the watcher calls `syncLedger()` with `limit: 20, maxBytes: 40e6`. `app.js` has the `// --- insights math ---` block (`insMedian()`, `insPick()` …) and the Insights drawing block (`renderInsights()` with its local `panel(cls, title, body, extra)`, `insEmpty`, `insPhasePanel()` with `.inshb` bars). `app.css` has `.insgrid` (12 columns), `.inspanel.w4` and the 900 px one-column rule.
- From plan 3 (`.plans/20261130-100004-insights-more-panels.md`, not on `main` yet; this plan waits for it): `renderInsights()` builds `insHidden` (the chips that are off plus the projects outside the header pick) and passes it to `insPick()`, so `rs` already follows the chips and the picker; the six panels Most expensive runs … Scout end with the pair Waiting for you (`w7`) + Scout (`w5`); `insDur()`; the docs bullet "the quality panels are not on the page yet".
- The fixed lines (verified in this session):
  - `/test-review` (`.claude/skills/test-review/SKILL.md` and `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md`, Step 5 "Summary for the PR"): `Revert checks: <k> killed, <s> survived, <i> invalid.` `/skill-auto-pipeline` (Phases → Verify, also its template) copies that summary under `## Test review` of the run report.
  - `/skill-4-verify` (`.claude/skills/skill-4-verify/SKILL.md` and its template, Step 3 report): `F<n>. file:line — one-line gist — fixed | deferred | decided (<by whom>)` (the template adds `| other repo (<repo>)`), and per round one line for Claude and one for Codex. `/skill-auto-pipeline` copies the rounds and the numbered findings "under `## Verification` and `## Code review`".
  - In the real run reports of this repo (`.plans/auto-runs/`, read only, no content copied): the round lines start with `- Round <n>` (`- Round 1, Claude …`, `- Round 1 — Claude …`, `- Round 1: …`); the finding lines start with `- F<n>.`, `- F<n> (codex).` or `- F<n>. (codex)`, and the state is in the last ` — ` part (`fixed …`, `deferred …`, `decided: …`, `INVALID …`); the Revert line is alone on its line under `## Test review`. A `- Round 3 …` line also shows under `## Browser test` (browser test rounds), so the round lines are read only inside the review sections. Commands: `grep -h -o -E "^\s*[-*]? *\**Round [0-9]+[^:]{0,30}" <reports>`, `grep -n -E "^#+ |^\s*[-*]? *F[0-9]+[ .(]|^Revert checks:" <reports>`, `grep -L -E "^## Test review" <reports>` (only the run that is still going has no such section).
- Nested rules: `apps/dashboard/AGENTS.md` "Every view follows the project picker" — the three panels count `rs`, which plan 3 filters by the pick.
- Decisions taken for this plan: see the next section.
- Open decisions this plan does not take: none.

## Decisions taken for the owner

- **Old lines: a run-log version 2 that the normal sync appends (the parent's open decision).** `runRecord()` writes `v: 2` with the three new fields. `syncLedger()` treats a run whose last line has `v` below 2 as changed even when its files are the same: it re-reads only the report (the log is reused through `USAGE_FIELDS`, so no log parse and no transcript read) and appends a `v: 2` line. The watcher does this by itself (at most 20 lines per tick, the existing `limit`), and `--migrate` does it at once. Reason: no rewrite of `insights.jsonl` (it stays append-only under the existing lock), no step for the owner, and no report reads in `GET /api/insights` (a re-read at read time would read every report on each build, and the report can be gone).
- **The upgrade is counted apart.** `syncLedger()` returns a new count `upgraded` (an old-format line replaced with the same files), and `added` keeps its meaning (a new or changed run). `--migrate` prints `upgraded: <n>` (`would upgrade:` with `--dry-run`). Reason: the watcher's log line "N new runs" stays true, and the owner sees what the command did.
- **`insightsRuns()` keeps `v` 1 and 2.** A `v: 1` line gives `rounds`, `findings` and `revert` null (no data). A line with another `v` is still left out. Reason: the page works while the upgrade is not finished (20 lines per tick).
- **A run whose `.log` is gone keeps its `v: 1` line.** `syncLedger()` finds runs only through the `.log` files, so such a run is never upgraded and shows as "no data" in the three panels (its cost and other fields stay). The docs and the release note say so. Reason: the run log keeps history after the logs go (docs "Insights run log"); a report-only scan would be a second discovery path for little data.
- **A newer line is never replaced.** A run whose last line has `v` above 2 (a newer checkout wrote it) counts as unchanged, also when its log or report changed, so this writer never appends a `v: 2` line over it. Reason: a newer line can hold fields this code does not know.
- **The upgrade shares the watcher budget.** The upgraded lines count against the existing 20 lines per tick (`limit`), so a new run can wait a few ticks after the restart. The docs say so, and `--migrate` (no limit) does all upgrades at once. Reason: no second budget to tune; the delay is minutes, once.
- **Restart first, then `--migrate`.** A dashboard of an older checkout drops `v: 2` lines (its `insightsRuns()` keeps only `v: 1`), so the Open items line and the release note say: pull, restart (by the relay rule), then optionally `--migrate`.
- **Only the review sections are read.** The round and finding lines count only between a `## Verification` or `## Code review` heading and the next `## ` heading; the Revert line counts only under `## Test review`. Reason: `/skill-auto-pipeline` puts them there, and `## Browser test` has its own `- Round <n>` lines.
- **The line rules.** A round line starts with `-` or `*`, then `Round <n>` (bold allowed); `rounds` is the highest `<n>`. A finding line starts with an optional `-`/`*`, then `F<n>` (bold allowed), an optional ` (…)` tag, and `.`; its state is the last ` — ` part that starts with `fixed`, `deferred` or `decided` (case-insensitive, a whole word); no such part gives `other` (INVALID, other repo, or anything else). A number that shows twice counts once, with its last line. The Revert line is `Revert checks: <k> killed, <s> survived, <i> invalid.`; a note in parentheses after a count and any text after `invalid` are allowed and ignored (5 of the finished real reports have such notes: `grep -l -E "^\s*Revert checks: [0-9]+ killed \(|invalid [(;]" <each .plans/auto-runs/<slug>.md that has a .log>` lists 5 files); the last one in the section counts. `Round 0` does not count (the round number is 1 or more). Reason: these are the template formats plus the small variations of the real reports; nothing else on the line is read.
- **No data versus zero.** `findings` is `{ fixed: 0, deferred: 0, decided: 0, other: 0 }` when the sections have a round line but no finding line (a review that found nothing), and null when they have neither. `rounds` is null with no round line. `revert` is null with no Revert line. Reason: a clean review is data; a run that never reached the review is not.
- **A report edit keeps the quality fields.** `rounds`, `findings` and `revert` join `CARRIED`: a null value keeps the value of the previous line. Reason: the same rule as the outcome and the PR when a cleanup edits the report.
- **The panels.** One row of three `w4` panels after Waiting for you + Scout: Review rounds (one `.inshb` bar per round count that occurs, smallest first, "<n> runs"), Findings (four bars: Fixed, Deferred, Decided, Invalid or other, with the share), Revert checks (three bars: Killed, Survived, Invalid, and the note "<p>% of the valid checks killed (<k> of <k+s>)"; no note when `k + s` is 0). Each panel header has the sub line "<have> of <of> runs have this data". A deferred bar uses `--warn`, a survived bar `--bad`. The period, the chips and the picker apply (the panels count `rs`). Reason: the preview's "Review rounds" bars and the existing `.inshb` look, with no new grid class.
- **No bootstrap template change and no server change.** The templates already fix the lines; `server.mjs` sends `insightsRuns()` as is, and its cache key (the run-log size and change time) sees the appended lines.

## Hard rules

- **Restart after dashboard changes.** The plan changes `apps/dashboard/insights.mjs` (imported by `server.mjs`) and the page files. The run is in a worktree, so it does not restart. Its report lists under Open items: after the merge and `git pull` in the main checkout, run `pgrep -fl chat-relay.mjs`, and run `npm run restart` only when it shows that the live chats run under the relay. After the restart (never before it: the old dashboard drops `v: 2` lines) the watcher upgrades the old lines by itself; `node apps/dashboard/insights.mjs --migrate` does it at once.
- **No npm dependencies.** Regular expressions in `insights.mjs` and `.inshb` bars in `app.js`; no library.
- **Public repo: no private data.** Tests, docs and the changelog use made-up projects (`demo-api`, `demo-web`, `insights-demo`) and made-up report lines. No text of a real run report goes into the repo.
- **Global rules affect every project.** Not touched: no change to the root `CLAUDE.md`, `skills/` or `skills/bootstrap-project/templates/`.
- **Never stop processes by name.** The tests use the suite's server and its `stop(child)` helper; the browser test stops its dashboard by its PID.
- **Tests for logic changes.** New and changed cases in `apps/dashboard/test/insights.test.mjs` (the parse, the upgrade, `insightsRuns()`, `--migrate`) and in `apps/dashboard/test/dashboard.test.mjs` (the page functions, the `/api/insights` pass-through, the markup). All run in `npm test`.
- **Docs: current state only.** `docs/plans-dashboard.md` ("Insights" and "Insights run log") and the `docs/roadmap.md` entry, in ASD-STE100, one line per paragraph.

## Endpoint access

| Endpoint | Method | Access |
| --- | --- | --- |
| `/api/insights` | GET | Unchanged: the same checks as every route (`crossSiteReason(req)`, the loopback rule). Each run gets three more fields: `rounds`, `findings`, `revert`. |

## Contracts

- The run-log line (`~/.claude/pipeline-dashboard/insights.jsonl`): new `v: 2`, with the fields of `v: 1` plus `rounds` (an integer ≥ 1, or null), `findings` (`{ fixed, deferred, decided, other }` of integers, or null) and `revert` (`{ killed, survived, invalid }` of integers, or null). Consumers: `insightsRuns()` (keeps `v` 1 and 2), `syncLedger()` (an old `v` counts as changed), `parseLedger()` (unchanged: it needs only a `v`). Old `v: 1` lines stay valid.
- `GET /api/insights` `runs[]` gets `rounds`, `findings`, `revert` (null for a `v: 1` line). Consumer: `apps/dashboard/page/app.js` (the new panels; the other readers read named fields).
- `syncLedger()` returns one more count, `upgraded`. Consumers: `main()` in `insights.mjs` (prints it), the watcher in `server.mjs` (reads `added`, `errors` and `busy` only; unchanged).

## Reference implementation

- Closest existing pattern: plan 1's report fields (`reportFields()`, `CARRIED`, `runRecord()` in `apps/dashboard/insights.mjs`) for the parse; plan 2's and plan 3's panels (pure sums in the insights math block, panel functions in the drawing block, `renderInsights()` puts them in `.insgrid`) for the page.
- Files read end to end: `apps/dashboard/insights.mjs`; `.plans/20261130-100004-insights-more-panels.md`; in `apps/dashboard/page/app.js` the insights math block (`insMedian()`, `insKpis()`) and the drawing block from `insPhasePanel()` to the `#insights` click handler; in `apps/dashboard/page/app.css` the insights rules (`.insgrid` … the 520 px rule) and the colour tokens; in `apps/dashboard/test/insights.test.mjs` the helpers (`reportOf()`, `putRun()`, `world()`, `project()`, `opts()`, `lines()`), the `runRecord`, `syncLedger` "two projects…", "a new result line…", `--migrate` and `insightsRuns` tests; in `apps/dashboard/test/dashboard.test.mjs` `insMath()`, `INS_NOW`, `insRun()` and the `/api/insights` test; in `server.mjs` `insightsBody()` and the watcher's `syncLedger()` call; `docs/plans-dashboard.md` "Insights" and "Insights run log"; the templates and skills named in Context; the preview page's Review rounds markup (`outcomes()`: the `rsub` line "<n> of <m> reports have this line" and one bar per round count).
- Mirror:
  - `reportFields()` (regex per fixed line, null when missing) → `qualityFields(reportText)` (new, private).
  - `CARRIED` → `CARRIED` plus `rounds`, `findings`, `revert`.
  - `insPhases()` + `insPhasePanel()` (`.inshb` bars) → `insRounds()`/`insFindings()`/`insReverts()` + `insRoundPanel()`/`insFindPanel()`/`insRevertPanel()`.
  - The preview's `rsub` line → `insHave(have, of)`.
  - `insEmpty` → `insQualityNone(q)` (the empty text of the three panels).
- Deviations:
  - The upgrade appends a line for a run whose files did not change — the only way to give old lines new fields without a file rewrite (see Decisions).
  - The preview puts Review rounds under Run outcomes in one card; here it is its own `w4` panel — the `panel()` helper has one title per panel.

## Affected files

- `apps/dashboard/insights.mjs` — modified: `LINE_V = 2`; `qualityFields()` (with the section, round, finding and Revert rules); `runRecord()` writes `v: LINE_V` and the three fields; `CARRIED` gets them; `syncLedger()` treats `prev.v < LINE_V` as changed and counts `upgraded`; `insightsRuns()` keeps `v` 1 and `LINE_V` and copies the three fields; `main()` prints `upgraded`; the file header comment and the doc comments of `runRecord()`, `syncLedger()` and `insightsRuns()`.
- `apps/dashboard/page/app.js` — modified: the insights math block gets `insHave()`, `insRounds()`, `insFindings()`, `insReverts()`; the drawing block gets `insQualityNone()`, `insRoundPanel()`, `insFindPanel()`, `insRevertPanel()` and three `panel('w4', …)` calls in `renderInsights()`.
- `apps/dashboard/page/app.css` — modified: `.inshb.warn .bar i` (`--warn`) and `.inshb.bad .bar i` (`--bad`).
- `apps/dashboard/test/insights.test.mjs` — modified: a made-up quality report helper; new `runRecord` and `syncLedger` cases; the `runRecord` `r.v` assertion becomes 2; the `insightsRuns` test keeps `v` 1 and 2 and leaves out `v: 3`, and is renamed to `insightsRuns: v 1 and v 2 lines, the page fields only, newest first by launched or ended`; the `--migrate` test asserts `upgraded:`.
- `apps/dashboard/test/dashboard.test.mjs` — modified: `insMath()` returns the four new names; new page-function tests; the `/api/insights` test adds a `v: 2` line with the fields; the markup test asserts the three panel titles.
- `docs/plans-dashboard.md` — modified: "Insights" (three panel rows, the line rules in plain words, the "N of M" sub line; the bullet "the quality panels are not on the page yet" goes); "Insights run log" (`v: 2` and its fields, the upgrade of `v: 1` lines, `upgraded` in the `--migrate` output).
- `.plans/20261126-113131-plans-insights-parent.md` — modified: the plan 4 heading names `.plans/done/20261130-130005-insights-quality-panels.md` (done).
- `docs/roadmap.md` — modified: the "Plans Insights" entry says plan 4 (`.plans/done/20261130-130005-insights-quality-panels.md`: the quality panels) is done.
- `changelog.d/20261130-insights-quality-panels.yaml` — new: the release note.

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `qualityFields()`, `LINE_V` | `apps/dashboard/insights.mjs` | — (module private) | `runRecord()`, `syncLedger()`, `insightsRuns()` in the same file | — |
| `rounds`, `findings`, `revert` run fields | `insights.mjs` `RUN_FIELDS` | `insightsRuns()` (already exported, imported by `server.mjs`) | `app.js` through `insData.runs` | — |
| the new math functions | `app.js`, inside `// --- insights math ---` … `// --- end insights math ---` | — | the drawing block; `dashboard.test.mjs` `insMath()` (its `return { … }` list) | — |
| `insQualityNone()` and the three panel functions | `app.js` Insights drawing block | — | `renderInsights()` | — |
| the three panels | `app.js` `renderInsights()` | — | the page | one `panel('w4', …)` call each in the `.insgrid` string |

No new route, module, job or server-side provider.

## Breaking changes

- `runRecord()` writes `v: 2`. Before this plan, `insightsRuns()` drops lines that are not `v: 1`; this plan changes `insightsRuns()` in the same change, so no reader drops the new lines. An older dashboard (a checkout before this plan) that reads a run log with `v: 2` lines shows only the runs whose last line is still `v: 1`; the restart after the pull ends that.
- `syncLedger()`: an old-format run with unchanged files now gives one new line (once). Tests that count lines on a ledger made by `runRecord()` are not affected (those lines are `v: 2`). The test "a ledger whose last line has no line end" writes a `v: 1` line of a project that is not in its `projects` list, so no upgrade happens there.
- `insightsRuns()` copies three more fields: the test `insightsRuns: v 1 lines only…` changes (its key list and its `v: 2` case).
- `GET /api/insights` runs have three more fields; `app.js` readers read named fields.
- Plan 3 and other open plans also edit `app.js`, `app.css` and `docs/plans-dashboard.md`; this plan waits for plan 3 merged, and `/skill-5-ship` merges `main` first.

## Steps

1. Before the first edit, open `apps/dashboard/insights.mjs`, and in `apps/dashboard/page/app.js` `renderInsights()` and the insights math block, on the merged `main` (plan 3 merged). Check that `renderInsights()` has `insHidden`, `rs` and the Waiting for you + Scout panels. On a difference with the names in Context, follow the code and say so in the run report.
2. In `apps/dashboard/insights.mjs`, add `const LINE_V = 2;` and `qualityFields(reportText)` (one ASD-STE100 doc comment), below `reportFields()`:
   - null text → `{ rounds: null, findings: null, revert: null }`.
   - Split the text into sections at each line that starts with `## ` (a `### ` line does not split). A section's name is its heading text, trimmed. `review` = the lines of the sections named `Verification` or `Code review`, in file order; `tests` = the lines of the sections named `Test review`.
   - Rounds: each `review` line that matches `/^\s*[-*]\s+\**Round ([1-9]\d*)\b/`; `rounds` = the highest number, or null.
   - Findings: each `review` line that matches `/^\s*(?:[-*]\s+)?\**F(\d+)\**(?:\s+\([^)\n]*\))?\.\**(?:\s|$)/` (so `F1.`, `**F1.**`, `F6 (codex).` and `F7. (codex)` all count); its state = the last part of `line.split(' — ').slice(1)` whose trimmed text matches `/^\**(fixed|deferred|decided)\b/i` (lowercased), else `other`; keep a `Map` number → state (a later line replaces an earlier one). `findings` = the counts `{ fixed, deferred, decided, other }` when there is a round line or a finding line, else null.
   - Revert: the last `tests` line that matches `/^\s*Revert checks: (\d+) killed(?:\s*\([^)\n]*\))?, (\d+) survived(?:\s*\([^)\n]*\))?, (\d+) invalid\b/` → `{ killed, survived, invalid }` (numbers), else null. Only the three counts are read: a note in parentheses after a count, and any text after `invalid` (`.`, `(…)`, `; <n> not run …`), are allowed and ignored.
3. In `runRecord()`: merge `qualityFields(reportText)` into `rep`, add `'rounds', 'findings', 'revert'` to `CARRIED`, write `v: LINE_V`, and put `rounds`, `findings`, `revert` after `pr` in the returned object. Update its doc comment (`v: 2`, the three fields, the carried fields) and the file header comment (`v: 2`). Run `node --test apps/dashboard/test/insights.test.mjs` and fix the `assert.equal(r.v, 1)` line to 2.
4. In `syncLedger()`: add `upgraded: 0` to `out`; replace the unchanged check with: `const old = !!prev && !((prev.v ?? 0) >= LINE_V);` and `if ((prev && !old && (sameSrc(prev.src, src) || prev.v > LINE_V)) || sameSrc(failed.get(key)?.src, src)) { out.unchanged++; continue; }` (a line of a newer format, written by a newer checkout, is never replaced by this older writer, also when its files changed); after the append, count `out.upgraded++` when `old && sameSrc(prev.src, src)`, else `out.added++`. Update its doc comment (an older line counts as changed; the `upgraded` count). In `main()`, print `${dryRun ? 'would upgrade' : 'upgraded'}: ${r.upgraded}` after the `added` line.
5. In `insightsRuns()`: keep the lines with `line.v === 1 || line.v === LINE_V`, and add `'rounds', 'findings', 'revert'` to `RUN_FIELDS`. Update its doc comment.
6. In `apps/dashboard/test/insights.test.mjs`, add the new and changed cases (see Tests). Run `node --test apps/dashboard/test/insights.test.mjs`.
7. In the insights math block of `app.js`, add (each with a one-line ASD-STE100 comment, no `document`):
   - `insHave(have, of)` → `'<have> of <of> runs have this data'`.
   - `insRounds(rs)` → `{ have, of: rs.length, bars: [{ k, n }] }` over the runs whose `rounds` is a number ≥ 1; one entry per round count that occurs, smallest `k` first.
   - `insFindings(rs)` → `{ have, of, fixed, deferred, decided, other }`: the sums over the runs whose `findings` is an object (a missing count is 0).
   - `insReverts(rs)` → `{ have, of, killed, survived, invalid, rate }`: the sums over the runs whose `revert` is an object; `rate = killed / (killed + survived)`, null when that is 0.
8. In the drawing block, add the panel functions (numbers through `String()`, text through `esc()`):
   - `insQualityNone(q)`: `insEmpty` when `q.of` is 0; `'<p class="dim insnone">No run in this period has this data.</p>'` when `q.have` is 0; else null.
   - `insRoundPanel(q)`: `insQualityNone(q)`, else one `.inshb` per bar, the name `<k> round` / `<k> rounds`, the value `<n> run` / `<n> runs`, the bar width `n / max`.
   - `insFindPanel(q)`: `insQualityNone(q)`, else four `.inshb` bars Fixed, Deferred (class `warn`), Decided, Invalid or other, each with `<n> · <share>%` of the total (no share when the total is 0); the bar width is `n / (max || 1)`, as `insPhasePanel()` does, so all-zero counts give empty bars, not `NaN%`.
   - `insRevertPanel(q)`: `insQualityNone(q)`, else three `.inshb` bars Killed, Survived (class `bad`), Invalid (bar width `n / (max || 1)`), and when `rate` is not null `<p class="dim insnote"><p>% of the valid checks killed (<killed> of <killed + survived>)</p>`.
9. In `renderInsights()`, after the Scout panel: `panel('w4', 'Review rounds', insRoundPanel(qr), sub(qr))`, `panel('w4', 'Findings', insFindPanel(qf), sub(qf))`, `panel('w4', 'Revert checks', insRevertPanel(qv), sub(qv))`, with `qr = insRounds(rs)`, `qf = insFindings(rs)`, `qv = insReverts(rs)` and `sub = (q) => '<span class="dim">' + esc(insHave(q.have, q.of)) + '</span>'`.
10. In `apps/dashboard/page/app.css`, next to the `.inshb` rules: `.inshb.warn .bar i { background:var(--warn); }` and `.inshb.bad .bar i { background:var(--bad); }`.
11. In `apps/dashboard/test/dashboard.test.mjs`, add the new names to the `return { … }` list of `insMath()`, the page-function tests, the `/api/insights` case and the markup assertions (see Tests). Run `node --test apps/dashboard/test/dashboard.test.mjs`.
12. In `docs/plans-dashboard.md`, section "Insights": add three rows to the panel table (Review rounds: the runs per number of review rounds; Findings: the review findings by state; Revert checks: killed, survived and invalid revert checks of the test review), a bullet that says which report lines count (the round and `F<n>.` lines under `## Verification` and `## Code review`, the `Revert checks:` line under `## Test review`; no other text) and that a run without them shows in "N of M runs have this data", and remove the bullet that says the quality panels are not on the page yet. Section "Insights run log": `v: 2` and the three fields; a `v: 1` line counts as changed, so the next sync appends a `v: 2` line from the same files (the log is not read again); the `--migrate` output has `upgraded`; the upgraded lines count in the 20 lines per tick, so a new run can wait a few ticks after the restart; a run whose `.log` is gone keeps its `v: 1` line and shows as no data in the quality panels; change "A new line comes only when the log or the report changed" to add "or the line has an older format"; change "it adds only the runs that changed" (the `--migrate` paragraph) to "it adds only the runs that changed or that have a line of an older format". In `.plans/20261126-113131-plans-insights-parent.md`, change the plan 4 heading to `### 4. Quality panels — \`.plans/done/20261130-130005-insights-quality-panels.md\` (done)`. In `docs/roadmap.md`, in the "Plans Insights" entry, replace the text about plan 4 with: plan 4 (`.plans/done/20261130-130005-insights-quality-panels.md`: the quality panels) is done.
13. Add the release note with `/changelog-entry` (`changelog.d/20261130-insights-quality-panels.yaml`, `kind: added`, `audience: both` (a new screen part, as `changelog.d/README.md` "Choose an audience" says), `scope: dashboard`, and a `customer` `en` text that says Insights now shows review rounds, review findings and revert checks of the runs; the summary names the restart line as the plan 1 entry does, and says that after the restart (not before) the old runs get the fields at the next watcher ticks or with `node apps/dashboard/insights.mjs --migrate`, except runs whose `.log` is gone), and check it with `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

`apps/dashboard/test/insights.test.mjs` (made-up reports; a helper `qualityReport({ review, tests })` adds `## Code review` / `## Test review` sections to `reportOf()`):

- `runRecord` quality, all lines: a report with `- Round 1, Claude: …`, `- Round 1, Codex ON: …`, `- Round 2 — Claude: …`, `- F1. app.js — gist — fixed (test).`, `- F2 (codex). server.mjs — gist — deferred (later).`, `- F3. docs — gist — decided: kept (by the plan).`, `- F4. (codex) gist — INVALID (ran).`, `- F5. a — gist — other repo (demo-web)` and `Revert checks: 4 killed, 1 survived, 0 invalid.` under `## Test review` → `v: 2`, `rounds: 2`, `findings: { fixed: 1, deferred: 1, decided: 1, other: 2 }`, `revert: { killed: 4, survived: 1, invalid: 0 }`.
- `runRecord` quality, the section rule: a `- Round 3 (browser)` line under `## Browser test` and a `Revert checks: 9 killed, 0 survived, 0 invalid.` line under `## Implementation` → `rounds` and `revert` are not taken from them (null when the review sections are missing).
- `runRecord` quality, the state rule: `- F1. a.js — the fix was deferred by mistake — fixed (test)` → fixed (the last part that starts with a state word); `- F2. b.js — gist — **deferred** (later)` → deferred; `- F3. c.js — gist` → other; F1 twice (first `deferred`, later `fixed`) counts once, as fixed.
- `runRecord` quality, no data versus zero: a `## Code review` section with only `- Round 1: 0 findings.` → `findings` all 0 and `rounds: 1`; a report with no review section → all three null; `reportText: null` → all three null; a Revert line with no final `.` counts; two Revert lines in the section → the last one.
- `runRecord` carried: a previous line with `rounds: 2` and a cleanup report without the sections → the new line keeps `rounds: 2`, `findings` and `revert` of the previous line.
- `runRecord` quality, the Revert notes (made-up): `Revert checks: 3 killed (R1 after --fix), 0 survived, 0 invalid.`, `Revert checks: 3 killed, 0 survived, 0 invalid (R8 killed after the fix).` and `Revert checks: 7 killed, 0 survived, 0 invalid; 4 not run (cap).` each give the three counts; `Revert checks: 3 killed` alone gives null. `- Round 0: …` alone gives `rounds: null`. The real shape: under `## Test review`, a fenced block (```` ``` ````) that holds `Test review: …`, `Revert checks: 2 killed, 0 survived, 0 invalid.` and `Open for a human: none` → the counts are read (a fence line is an ordinary line; only a line that starts with `## ` splits a section).
- `syncLedger` upgrade: write a run (log + quality report) and a ledger that holds its `v: 1` line with the same `src` (built with `statSync()` of the written files, because `sameSrc()` compares the change times exactly) and a made-up cost → first a `dryRun` call on that fresh `v: 1` ledger gives `upgraded: 1` and writes no line; then the real call gives `upgraded: 1`, `added: 0`, one more line, the last line `v: 2` with the quality fields and the cost of the old line (the log was not parsed: the old cost differs from the log's cost); a third call gives `unchanged: 1` and no line. A `v: 1` line whose report changed counts as `added`, not `upgraded`.
- `syncLedger` limit: three `v: 1` runs and `limit: 2` → `upgraded: 2`, `deferred: 1`.
- `syncLedger` newer line: a ledger whose last line of a run is `v: 3` → with the same files `unchanged: 1`; after the report changes, and after the log changes, still `unchanged: 1` and no new line (the `v: 3` line stays the last one).
- `syncLedger` gone log: a `v: 1` line of a run in the project's folder whose `.log` was deleted (once with its report still there, once without) → no new line, the `v: 1` line stays the last one, and `insightsRuns()` gives its three fields null.
- `insightsRuns`: a `v: 1` line → `rounds`, `findings`, `revert` null; a `v: 2` line with the fields → copied; a `v: 3` line → left out; the key list of a run adds `findings`, `revert`, `rounds`.
- `--migrate`: the output has `upgraded: 0` on a fresh run, and `would upgrade:` with `--dry-run`.

`apps/dashboard/test/dashboard.test.mjs`, page functions through `insMath()` with `insRun()`:

- `insHave(1, 2)` → `1 of 2 runs have this data`.
- `insRounds`: runs with `rounds` 2, 1, 2, null and a run without the field → `have: 3`, `of: 5`, bars `[{ k: 1, n: 1 }, { k: 2, n: 2 }]`; `rounds: 0` does not count.
- `insFindings`: two runs with findings `{ fixed: 1, deferred: 1, decided: 0, other: 1 }` and `{ fixed: 2, deferred: 0, decided: 1, other: 0 }`, and one with `findings: null` → `have: 2`, `of: 3`, fixed 3, deferred 1, decided 1, other 1.
- `insReverts`: `{ killed: 4, survived: 1, invalid: 0 }` and `{ killed: 0, survived: 0, invalid: 2 }` → killed 4, survived 1, invalid 2, `rate: 0.8`; only the second → `rate: null`; no run → `have: 0`, `of: 0`.

### End-to-end tests

- `/api/insights` test ("/api/insights: the runs and the plan counts, …"): add a `v: 2` line with `rounds: 2`, `findings: { fixed: 1, deferred: 0, decided: 0, other: 0 }`, `revert: { killed: 3, survived: 0, invalid: 0 }` → the run in the answer has the three fields; a `v: 1` run has them as null. Without step 5 the `v: 2` run is missing and the test fails. No endpoint is new and no access rule changes; the access cases of the test stay.

Markup test ("the page: the Ship | Stats switch, the Insights section and the page switch wiring", or a new test next to it):

- `renderInsights()` names `'Review rounds'`, `'Findings'` and `'Revert checks'`, in that order after `'Scout'`, and passes `insHave(` text as the panel sub line.
- `app.css` has `.inshb.warn .bar i` and `.inshb.bad .bar i`.

### Harness constraints

- The suite runs no browser: the panel layout, the bar colours and the 390 px layout are checked in the Browser test. The node tests run the parse and the sums as pure functions.
- The watcher's `syncLedger()` call does not change; the upgrade is tested through `syncLedger()` directly. `watcher.test.mjs` runs real watcher ticks, but no new watcher case is added (the call and its `added` log line stay the same).

### AI output

None.

## Browser test

- Routes: `/insights` (Last 7 days, Last 30 days, All time).
- Siblings: the other Insights panels must count the same as before (the KPIs, Spend, Cost by phase, Projects, Plans pipeline and the six panels of plan 3).
- Same in every place: "the panels follow the period, the chips and the picker":

  | Panel | A chip off | Picker: one project | The period |
  | --- | --- | --- | --- |
  | Review rounds | its runs leave the bars and the sub line | only that project | follows it |
  | Findings | its runs leave the sums and the sub line | only that project | follows it |
  | Revert checks | its runs leave the sums, the note and the sub line | only that project | follows it |

- Also: a run log with only `v: 1` lines on start (made-up), then `node apps/dashboard/insights.mjs --migrate` with the throwaway `HOME` → it prints `upgraded: <n>`, and after the next 60-second reload the panels fill; a period with no run that has the lines shows "No run in this period has this data." and "0 of <n> runs have this data"; the Survived bar is red and the Deferred bar is yellow in both themes; axe finds no new serious issue.
- Widths: 1440 px and 390 px with touch, for `/insights` (the three panels are one column under 900 px).
- Account and data: no login. A second dashboard with a throwaway `HOME` on `DASH_PORT=4911 QA_REPORTS_PORT=4912 DASH_NO_SUMMARY=1 DASH_NO_OPEN=1 DASH_WATCH_MS=0` (stopped by its PID), a registry of two made-up projects with `.claude/scripts/auto-pipeline.sh`, made-up run logs and reports in their `.plans/auto-runs/` (some with the review and test-review sections, some without), and a made-up run log of `v: 1` lines for them.
- What to compare: the old code (the main checkout, before this change) and the new code, each on the same throwaway `HOME` with `DASH_WATCH_MS=0`: first the old code on port 4913 (before any `--migrate` of the new code, so the run log is still `v: 1`), then the new code on 4911. Old: Insights ends with Waiting for you + Scout. New: the row of three quality panels after them, with the counts of the made-up data (the test lists the expected numbers before the run); the other panels show the same numbers as on 4913. The live dashboard on 4899 is not used for numbers (it has other data).

## How to verify

```bash
node --test apps/dashboard/test/insights.test.mjs
node --test apps/dashboard/test/dashboard.test.mjs
npm test
grep -n "LINE_V = 2" apps/dashboard/insights.mjs
grep -n "Revert checks" apps/dashboard/page/app.js
grep -n "Review rounds" docs/plans-dashboard.md
node .claude/scripts/changelog-validate.mjs --base origin/main
```
