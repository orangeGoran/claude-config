**Validation round:** 1

## Plan validation: 20261202-214358-conductor-board-columns.md

**Verdict:** APPROVE WITH CHANGES

Base note: 3b (`conductor-lead-chats`) is not on `origin/main` yet. It is on `origin/auto/20261130-130001-conductor-lead-chats`, so the 3b symbols were checked on that branch. The 3c symbols (`sprintOverlaps`, `loadSprints`, `parseRef`, `dash propose-sprint`) were checked against the text of `.plans/20261130-150001-conductor-sprints.md`.

### Blocking issues

- [Discrepancy / parent plan] The plan names a parent entry "3c-2" that does not exist. Context line 31 cites "Plans, in order → 3 (3c) and this plan (3c-2)" and the owner's decision "B" of 2026-12-02. Step 7 (line 113) changes entry 3c-2 from "(planned)" to "(built)". — `.plans/20261129-172836-conductor-parent.md` "Plans, in order" has entries 1–5 (3a, 3b, 3c, 3d, Later). It has no 3c-2 entry, no decision "B" and no word "board" (grep for `3c-2|board-columns|board column` finds nothing). `.plans/20261123-100855-orchestrator-parent.md:124` still says "Decided in plan 3c (D1): no project setting". — The global planning rule says a later plan must be in the parent plan, not only in a chat. Step 7 cannot change an entry that is not there. The orchestrator parent contradicts the new board setting. — Fix: before the run, add entry "3c-2 — Sprints from a board column — `.plans/20261202-214358-conductor-board-columns.md` (planned)" to the conductor parent after 3c. Record the owner's decision B (2026-12-02) in its owner decisions. Update orchestrator-parent line 124 so that it names this plan.

- [Signature] Step 3 (line 109) builds `projects` "from `groupProjects(group)`" with one argument. — The 3b branch `server.mjs:1608` reads `const groupProjects = (group, stateProjects) => stateProjects.filter(...)`. A call with one argument throws `TypeError: Cannot read properties of undefined`. — Every board read fails. — Fix: use the registry members as `conductorState()` does (3b `server.mjs:1724`: `allProjects().filter((p) => p.group === group)`). These objects have `root` (needed for `gh()` cwd, `server.mjs:2187`) and `issuesUrl`. Use the first of them as the `gh()` folder.

- [Wrong data / cache] D5 and Step 3 cache the finished answer for 60 s under the key `<group>|<column>`. That answer includes `alsoIn`, and the key does not include the board. — `sprintOverlaps()` (3c D18) is computed from `loadSprints(group)` at read time. — (1) The conductor reads "Ready", proposes sprint `b`, and then reads "Ready" again for sprint `c` within 60 s. The second answer does not show `also in sprint b`, so the overlap check that the owner asked for (decision B) is silently wrong. (2) After `dash board acme --set example/2`, the reads within 60 s give the columns and items of `example/1`. — Fix: cache only the parsed `gh` result, with a key that includes the board (`<group>|<board>|<column>`). Compute `alsoIn` (and `project`) on each request. Alternatively, clear the group's keys in `POST /api/conductor` when `board` changes. Add one e2e case: read, propose a sprint, read again → the new `also in` shows.

- [Contract / dash pattern] The e2e tests (lines 134 and 136) expect `dash: no column Nope: the columns are Backlog, Ready, Done` and `dash: gh needs the project scope: …`. Step 5 says "errors → `dash: <error>`". — 3b `dash.mjs` `call()` prints `fail(res.status + ' ' + err)`, which gives `dash: 400 no column Nope…` and `dash: 502 gh needs…`. The header comment of dash.mjs documents `dash: <status> <error>`. — As written, the tests fail, or `board` needs its own error path that differs from every other command. — Fix: keep `call()` and expect `dash: 400 no column Nope: …`, `dash: 409 no board for cd-bd: …` and `dash: 502 gh needs the project scope: …` in Step 5 and in Tests.

### Non-blocking concerns

- [Page bind] Step 6 posts and then calls `renderChecklist(true)`, but it does not set `body._ck = null`. — 3b `app.js:6927` returns early when `key === body._ck`. Every other Conductor box bind (`app.js:6936`, `6951`) sets `body._ck = null` first. — Without it, the board line does not repaint. Add `body._ck = null`. Also catch a failed `post()` with an alert, as `#ckRounds` does.
- [Wiring] `dash board <group> --set <bad>` must exit 2 before any request. That needs `validBoard` in `dash.mjs`, as `rounds` imports `validRounds` (3b `dash.mjs:19`). The Wiring table lists only `boardLine` for `dash.mjs`. Add `validBoard` from `./conductor.mjs` to the `dash.mjs` import.
- [3c reuse] Step 3 says `overlapsOf` comes "from `sprintOverlaps()` against `loadSprints(group)`" but does not say how. 3c's signature is `sprintOverlaps(name, tickets, others)`. It takes parsed tickets (`parseRef()` shape) and `others` = `[{ name, status, tickets }]` of files with no read error, and it gives `[{ ref, sprints }]`. Write it out: `overlapsOf = (ref) => (sprintOverlaps('', [parseRef(ref)], others)[0] || {}).sprints || []`, and add `parseRef` to the `./sprints.mjs` import.
- [Bare refs] A bare `#41` in sprint `a` matches the board item `example/acme-web#41` under 3c's rule ("may be"). The `alsoIn` shape `{ name, status }` has no "may" flag, so `dash board` prints a sure `also in sprint a` for what can be a different repo. Give `boardLine()` a `may also be in` form, or note the limit in D4.
- [Failure cache] D5 does not say if a failed read (502) is cached for 60 s. After `gh auth refresh -s read:project`, a cached failure keeps the owner blocked for a minute. Say: a failed read is not cached.
- [D3 ambiguity] "201 items → the first 200 and `full: true`". This is ambiguous: is the limit counted before or after the non-issue items are skipped? Say that `full` = `gh` gave 201 items, and that `items` holds the issues among the first 200.
- [D2] A number of 1–6 digits accepts `0` and `007`. Use `[1-9]\d{0,5}`, or say why a leading zero is acceptable.
- [Docs] `docs/plans-dashboard.md:174` already has a section "## Board" (the dashboard's plan board). Name the new part "From a GitHub Projects board column", so that the two do not mix.
- [Roadmap] 3c changes the Orchestrator line of `docs/roadmap.md` (3c Step 15). This plan does not change it. Add "and its plan 3c-2 (sprints from a board column) is built" to that line, for consistency.
- [Harness] The fake `gh` of `conductor.test.mjs` (3b branch, line 330) reads its files from `FAKE_GH_DIR/<basename of cwd>` and answers `{}` to unknown commands. Name in Tests that the `project field-list` / `item-list` fixtures go under the first group project's folder name, and that the fake logs its argv there (for the `status:"Ready" is:open` and cache-count checks).
- [Reference] Use the existing `PR_TTL` (60000, `server.mjs:2183`), which the triage cache uses, instead of a new literal 60 s.

### Edge cases the plan should address

- `prompt()` Cancel returns `null`. It must change nothing, and only an empty string sets `board: null`.
- A board option name that holds `"` breaks the `status:"…"` query. Refuse it with `bad column` after the spelling lookup too.
- Two group projects with the same repo (`repoOf` the same). Say which project name `project` gets (the first in registry order, as `triageReader()` does).
- A group project with no `issuesUrl` (no GitHub remote). It must be left out of `projects`, and it must not be used as the `gh()` folder when another project exists.
- Two concurrent `dash board acme Ready` calls while the first read runs. Both must wait for the same promise (state it in a test, or keep the cache test that has one `item-list` call).
- The board was changed from `example/1` to `example/2` within 60 s (see the blocking cache item).
- `field-list` gives at most 30 fields by default (`gh project field-list --help`). A board with more fields can hide `Status`. Pass `--limit 100`, or note the limit.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (parent entry 3c-2 is missing; `groupProjects` arity)
- [x] Reference implementation mirrored, deviations justified (waiting read vs. stale triage read is justified in D5)
- [x] Breaking changes for changed symbols listed (consumer search done: `conductor.test.mjs:36` and `:683` deepEqual; Step 0 lists them)
- [ ] Wiring & registration matches the code (`validBoard` and `parseRef` missing from the import lists)
- [ ] Scope stays inside the goal; no open decision is taken silently (scope OK; the owner decision "B" is not recorded in either parent plan)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no 404 resource; 403 cross-site covered on POST)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (they exist; two expected dash error texts are wrong, so the tests cannot pass as written)

```
Update the plan at .plans/20261202-214358-conductor-board-columns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the parent entry real: add "3c-2 — Sprints from a board column — .plans/20261202-214358-conductor-board-columns.md (planned)" after 3c in .plans/20261129-172836-conductor-parent.md "Plans, in order", record the owner's decision B of 2026-12-02 there, and update .plans/20261123-100855-orchestrator-parent.md:124 so that it names this plan; or else change Context and Step 7 so that they do not cite an entry that does not exist (evidence: conductor-parent "Plans, in order" has only 3a, 3b, 3c, 3d, Later; orchestrator-parent.md:124).
2. In Step 3, replace `groupProjects(group)` with the registry members `allProjects().filter((p) => p.group === group)` (they have `root` for the gh() cwd and `issuesUrl`); groupProjects takes (group, stateProjects) and throws with one argument (evidence: 3b branch server.mjs:1608, :1724, :2187).
3. Change the D5/Step 3 cache: cache only the parsed gh result, keyed `<group>|<board>|<column>`, and compute `alsoIn` and `project` on every request (or clear the group's keys when POST /api/conductor changes `board`). Add an e2e case: read Ready, propose a sprint, read Ready again within 60 s → the new "also in" shows (evidence: plan lines 43, 109; 3c D18 computes overlaps from the sprint files).
4. Make the expected dash error texts match dash.mjs call(), which prints `dash: <status> <error>`: `dash: 400 no column Nope: …`, `dash: 409 no board for …`, `dash: 502 gh needs the project scope: …`; fix Step 5 "errors → dash: <error>" the same way (evidence: 3b branch dash.mjs call() `fail(res.status + ' ' + err)` and its header comment).

SHOULD FIX:
1. Step 6: set `body._ck = null` before `renderChecklist(true)` and catch a failed post() with an alert, as the #ckRounds bind does (evidence: 3b branch app.js:6927, 6930-6938).
2. Add `validBoard` (from ./conductor.mjs) to the dash.mjs import in Wiring, for the local `--set` check with exit 2 (evidence: 3b dash.mjs:19 imports validRounds for `rounds`).
3. Write out overlapsOf: `(ref) => (sprintOverlaps('', [parseRef(ref)], others)[0] || {}).sprints || []`, with `others` = loadSprints(group) files with no read error, and add parseRef to the ./sprints.mjs import (evidence: 3c Step 3 signature of sprintOverlaps).
4. Give alsoIn a "may" flag (or a `may also be in` line) for a bare-ref match from 3c D18, or note the limit in D4.
5. Say in D5 that a failed read (502) is not cached.
6. Make D3 exact: `full` = gh gave 201 items; `items` = the issues among the first 200.
7. D2: number `[1-9]\d{0,5}` (no 0 or leading zero), or say why.
8. Name the docs part "From a GitHub Projects board column" (docs/plans-dashboard.md:174 already has "## Board").
9. Add the 3c-2 clause to the docs/roadmap.md Orchestrator line, as 3c does for itself.
10. In Tests, say that the fake gh fixtures for `project field-list` / `item-list` and its argv log live under FAKE_GH_DIR/<first group project folder name> (evidence: 3b conductor.test.mjs:330-345).
11. Use PR_TTL (server.mjs:2183) for the 60 s instead of a new literal.

ADD THESE EDGE CASES:
- prompt() Cancel (null) changes nothing; only an empty answer sets board: null.
- A board option name with `"` is refused (it would break the status:"…" query).
- Two group projects with the same repo: `project` is the first in registry order.
- A group project with no issuesUrl is left out of `projects` and is not the gh() folder.
- Two concurrent reads of the same key share one gh call.
- The board changes within 60 s: the next read gives the new board.
- gh project field-list gives at most 30 fields by default: pass --limit 100 or note it.

Do not change anything the validation did not flag.
```
