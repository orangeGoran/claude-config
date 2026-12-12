**Validation round:** 2

## Plan validation: 20261212-015328-sprint-contracts-jump.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes landed: `longSprints` builds on `sprintsOnce()`, D5 uses `ls-remote`, `subNoted` holds the event memory, merged sprint jumps stop blocking, D8 and D9 are in, and the base card key is kept. I checked steps 3 and 4 against the real code. `next = { ...saved, … }` (`features/watcher/watcher.mjs:21`) carries `subNoted` into `next`. `saveWatch()` writes the whole object with `JSON.stringify(w)` (`features/watcher/watcher-notify.mjs:79-85`), so it keeps unknown keys. `loadWatch()` has no `subNoted` in `blank` (`watcher-notify.mjs:19-21`), so step 4 must treat a missing `saved.subNoted` as `{}`. One e2e case cannot pass in the existing fake gh world (B1). The other findings are small.

### Blocking issues

- [Tests / harness] The e2e case "A merged sprint jump … is `MERGED` in the fake PR list … → the sprint card is no longer `blocked`" cannot pass with step 3 as written. — `features/watcher/watcher-helpers.mjs:53-59` (`FAKE_GH` answers every `/pulls?` call from `list.json` and ignores `state=open` and `&base=`); `features/watcher/watcher-conditions.mjs:150-152` (`jumpPrs` keeps every row whose `headRefName` is a jump branch, with no state check); `features/contracts-jump/routes.mjs:39-43` (each `jumpPrs` row becomes a blocker with `state: 'OPEN'` when no plan file of that slug was counted). — To make the PR `MERGED` in `prLists[...].allByBranch`, the test must put the row in `<p>-web/list.json`. The fake then also gives that row to `openPrsOf(proj, null)`. Step 5 drops the plan file blocker because the PR is merged, so the `.some(b => b.slug === slug)` dedupe no longer applies, and the merged row comes back as an "open jump PR" blocker. The card stays `blocked` and the test fails. — Fix: in step 3, keep only rows with `r.state === 'OPEN'` in the `jumpPrs` filter, next to the `baseRefName` filter and before the `.map()` (`PR_JQ` gives `state`: `routes/gh-lists.mjs:31-33`; the real API gives only open rows, so this changes nothing in production). Name it in the Deviations and Breaking changes lines. Another fix is to teach the fake gh `state=open`, but `watcher-helpers.mjs` is not in Affected files.

### Non-blocking concerns

- [Breaking changes / tests] Each event gets `sprint` (step 4; Contracts: "null for the base record"). The existing case `contracts jump: opt-in…` compares the base event with `deepEqual` and has no `sprint` key. — `features/contracts-jump/watcher-contracts-jump.test.mjs:12-13`. — List it in Breaking changes and Tests: the expected object gets `sprint: null`.
- [Tests for logic changes] D9 / step 4a changes the `sub=` query of the notification, but no test checks it. — `features/watcher/watcher.mjs:290-294`; the base query is tested at `watcher-contracts-jump.test.mjs:14-17` through `notes()`. — Add an assertion to the "Sprint record behind" e2e: a note line with `sub=<p>-web%2Fcontracts%40sprint%2Fdemo` (in `encodeURIComponent` form), and the base line stays unchanged.
- [E2E expectations] "The submodule origin path renamed for one tick → `cannot read the submodule origin`". Renaming the bare contracts repo also breaks the base record: its `subfetch <sub> main` fails first. That gives the base error `cannot fetch the submodule` and one base `submodule-error` event. — `watcher-conditions.mjs:125-127`; `subWorld()` adds the submodule from the one bare path (`watcher-helpers.mjs:346,365`). — State this in the case, so the run does not assert "the base record is unchanged" here as the other D5 cases do. After the rename back, both records are good again.
- [E2E expectations] "A second active long sprint `beta` → three cards (base, `demo`, `beta`)". `jumpCards()` sorts only by project and path (`routes.mjs:98`, a stable sort), and `longSprints()` comes in name order (`loadSprints()` sorts the names: `features/sprints/routes.mjs:74`). So the real order is base, `beta`, `demo`. — Write the order as base, then the sprint cards by name, or have the case not depend on the order.
- [Rules: imports] Step 8a: "a value that matches the sprint name rule". The rule is `SPRINT_NAME_RE` / `safeSprintName()` in `features/sprints/sprints.mjs:6,19`. `bin/dash.mjs` may import only `conductor` (`test/features.test.mjs:158`), and a new pair is against the rule that `KNOWN_USES` only gets shorter. A regex copied by hand is a duplicated rule. — Write that `dash` rejects only a missing value or a second `--sprint` (`bad()`), and that the server's `bad sprint` 400 checks the name.
- [D4 accuracy] D4 says a `subNoted` key stays "also when the file … has errors for a moment". That is not true for a file that cannot be read or is over 64 KB: `loadSprints()` then gives `parseSprint('')` (`features/sprints/routes.mjs:78-84`), whose kind is `short` (3d-2 step 1 default). The same holds for a typo on the Kind line, so `longSprints()` drops the file and its key. The cost is one repeat `submodule-behind` event after such a moment, not wrong data. — Narrow the D4 text to "a file that `parseSprint()` still reads as long". Another way: keep a key while a sprint file of that name exists, with any kind.
- [Consistency] Breaking changes says "`checkSubmodule()` takes two more optional arguments". Reference implementation says "two more arguments". Affected files says "takes the pin ref and the branch". Step 3 adds one argument, `sprint` (`{ name, branch }`). — `watcher-conditions.mjs:100` (today's four arguments). — Use the step 3 form in all three places.
- [Names] Step 5 writes `(ctx.planBase(text) || base) === runBase`, but `jumpBlockers(proj, subPath, sub, runBase)` has no `base` today (`routes.mjs:22`). — Name it: `sub && sub.base`, the repo base from the record. When the record has an error, `base` is null, but `recommendJump()` returns `error` before `blocked` (`contracts-jump.mjs:140-142`), so nothing changes there.
- [Input] Step 6: say what `b.sprint` of `''`, `null` or a non-string gives. Suggestion: `undefined` and `null` mean a base jump; any other value that is not an active long sprint name gives `bad sprint`.

### Edge cases the plan should address

- `saved.subNoted` is missing (every `watch.json` of today; `loadWatch()` blank has no such key) — step 4 must start from `{}`, not fail on `Object.entries(undefined)`.
- A merged row in the PR list of the frontend (B1) — the jump PR filter must ignore non-open rows, or the fake world and a stale list block the card.
- A CLOSED (not merged) sprint jump PR with the plan file still in `.plans/` — it still blocks, as a base jump does today, until the owner archives it. One line in the step 10 docs paragraph prevents a "why is it blocked" question.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (3d-2 names `sprintBranchName`, `kind` and `writeSprint({ kind })` are in the 3d-2 plan, not merged; the plan tells the run to read the merged code first)
- [x] Reference implementation mirrored, deviations justified (B1 adds one more deviation)
- [ ] Breaking changes for changed symbols listed (consumer search done): the `deepEqual` test of the base event is missing; `subs` readers are only `watcher-conditions.mjs` and `contracts-jump/routes.mjs` (grep)
- [x] Wiring & registration matches the code (`longSprints` via `CTX`, `ctx.longSprints` passes the NEEDS scan at `routes-watcher-conditions.test.mjs:16-19`; `planBase` is in `CTX` at `server.mjs:504`; the `subKey` import uses the existing pair `features/watcher/watcher-conditions.mjs: ['contracts-jump']`)
- [x] Scope stays inside the goal; no open decision is taken silently (Q1 of 3d-4 is left open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local dashboard, no sign-in; `bad sprint`, `bad project` and not-watched are covered; the existing Origin 403 case stays)
- [x] Restart after dashboard changes respected (Open items in the worktree run)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: D9 has no test
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; no deny rule matches)

The 800-line rule: `server.mjs` has 728 lines (one more `CTX` key on an existing line), `watcher-conditions.mjs` 241, `contracts-jump/routes.mjs` 188, `watcher.mjs` 461, `conductor.mjs` 591, `bin/dash.mjs` 393, `watcher-contracts-jump.test.mjs` 369 (about 13 new cases; it stays under 800 only when the cases share a small world helper inside the file), `sprints/routes.mjs` 568 (3d-2 and 3d-3a add to it as well; check its size before step 2) (all measured with `wc -l`).

```
Update the plan at .plans/20261212-015328-sprint-contracts-jump.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 3, make the jump PR filter of checkSubmodule() keep only rows with state 'OPEN' as well as the record's baseRefName, before the .map(); name it in Deviations and Breaking changes. Reason: the fake gh answers state=open with every row of list.json, so the MERGED row that the "merged sprint jump" e2e needs also comes back as an open jump PR and keeps the card blocked. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:53-59, apps/dashboard/features/watcher/watcher-conditions.mjs:150-152, apps/dashboard/features/contracts-jump/routes.mjs:39-43)

SHOULD FIX:
1. List in Breaking changes and Tests that the existing deepEqual of the base submodule-behind event gets sprint: null. (evidence: apps/dashboard/features/contracts-jump/watcher-contracts-jump.test.mjs:12-13)
2. Add a test of D9: the sprint notification line has sub=<p>-web%2Fcontracts%40sprint%2Fdemo, and the base line is unchanged. (evidence: apps/dashboard/features/watcher/watcher.mjs:290-294)
3. In the "submodule origin renamed" e2e, expect the base record error "cannot fetch the submodule" and one base submodule-error too; after the rename back, both records are good. (evidence: apps/dashboard/features/watcher/watcher-conditions.mjs:125-127)
4. Fix the card order of the "second sprint beta" case: base, then the sprint cards by name (beta, demo), or do not assert the order. (evidence: apps/dashboard/features/contracts-jump/routes.mjs:98, apps/dashboard/features/sprints/routes.mjs:74)
5. Step 8a: dash jump rejects only a missing value or a second --sprint; the server's 400 bad sprint checks the name (bin/dash.mjs may import only conductor). (evidence: apps/dashboard/test/features.test.mjs:158, apps/dashboard/features/sprints/sprints.mjs:6)
6. Narrow D4: a subNoted key stays while parseSprint() still reads the file as long and not ended; an unreadable or >64 KB file, or a bad Kind line, drops it (one repeat event). (evidence: apps/dashboard/features/sprints/routes.mjs:78-84)
7. Make Breaking changes, Reference implementation and Affected files say what step 3 does: checkSubmodule() takes one more optional argument, sprint ({ name, branch }). (evidence: apps/dashboard/features/watcher/watcher-conditions.mjs:100)
8. Step 5: name `base` in jumpBlockers() as sub && sub.base. (evidence: apps/dashboard/features/contracts-jump/routes.mjs:22)
9. Step 6: say that b.sprint undefined or null is a base jump and any other value that is not an active long sprint name is 'bad sprint'.

ADD THESE EDGE CASES:
- saved.subNoted is missing in every watch.json of today: step 4 starts from {}.
- A CLOSED, not merged, sprint jump PR with its plan file still in .plans/ still blocks until the owner archives it (one docs line).

Do not change anything the validation did not flag.
```
