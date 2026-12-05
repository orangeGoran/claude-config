# Validation round 4: 20261205-210714-dashboard-route-table.md

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-4.md`, APPROVE WITH CHANGES, 1 blocking issue)

## Regressions from round 3 (step a)

- REGRESSION R1: step 13, the parenthesis "(an unknown path, or a POST to a GET-only path; see **Breaking changes**)" stood after "is not expected" and named the wrong thing. Fixed: it follows "the requests whose answer changes".
- REGRESSION R2: Browser test, a `cp -R` copy of the fixture keeps the registry `root` of the fixture folder, so both dashboards would read one project. Fixed: write the registry of each copy again.
- Citations, cross-references and propagation of the round 3 fixes: checked, no other problem.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | The two isolated dashboards conflict with `/skill-3-test` Step 2.5, which compares with the old code on 4899 by the profile notes | VALID | `.claude/skills/skill-3-test/SKILL.md` Step 2.5; `~/.claude/browser-usability-test/projects/plans-dashboard/notes.md` (4899: real registry, read-only clicks; old version from a `git worktree` or `git archive` with its own HOME; block `POST /api/launch*` and `/api/registry`) | Browser test: 4899 gets a read-only look as the baseline; the old-vs-new compare uses the notes' old-version way on fixture data; `POST` blocks; Settings open only |
| F2 | Claude | "No 404" conflicts with "the same status codes": some rows give real 404s | VALID | `/api/sprint`, `/api/chat/image`, `/api/pr-image`, `/api/project-chat/archive` answer 404 for a missing item | What to compare: only a 404 `not found` that the new dashboard gives and the old one does not fails |
| F3 | Claude | The `cp -R` copy holds its own project only when the repo is inside the fixture folder | VALID | the fixture text | Browser test: the project is inside the fixture folder |
| F4 | Claude | `docs/roadmap.md` says plan 1 "is planned" with a `.plans/` path; after the merge it is wrong | VALID | `docs/roadmap.md` Parent plans → Split the dashboard monolith; other lines name `.plans/done/` | Step 12, Affected files, Hard rules |
| F5 | Claude | Step 4 "one argument `c`" next to `fn(c, proj)` of `chatGet()` can be misread | VALID | step 4 text | Step 4: one sentence |
| F6 | Codex | Use `audience: both` when external callers are not proven | RAISED BEFORE (round 1 F5, round 3 F6) | no new evidence | none |
| F7 | Codex | The route inventory allows status-only cases and open writing rows | RAISED BEFORE (round 2 F7) | no new evidence | none |
| F8 | Codex | Edge cases: a plan chat and a conductor chat on one POST route; a streaming `chat/events` and a failing async handler | INVALID | the conductor and lead chat paths of all 12 chat routes are covered by `apps/dashboard/test/conductor.test.mjs` (Harness constraints); `/api/chat/events` is called by existing `dashboard.test.mjs` tests; the `catch` (500) of the handler does not change (step 7) | none |

Found by one validator only: F1, F6, F7, F8 (Codex); F2, F3, F4, F5 (Claude).

## Validation response

```text
Round 4 of .plans/20261205-210714-dashboard-route-table.md: 1 blocking finding (browser test against the /skill-3-test flow), VALID and applied. 2 regressions from round 3 fixed. 4 more findings VALID and applied; 2 RAISED BEFORE; 1 INVALID. No owner decision is needed.
```

## Final edits check

- Problem: the old-code dashboard used the fixed ports 4911 and 4912 from the notes, but `apps/dashboard/AGENTS.md` asks for free ports (a fixed port can hold a stale test dashboard). Fixed in Browser test → Account and data: a free `DASH_PORT` and `QA_REPORTS_PORT`, checked first.
- Problem: blocking all of `/api/registry` would stop Settings from opening (it reads `GET /api/registry`). Fixed in Browser test: block `POST /api/launch*` and `POST /api/registry`; Routes says Settings is open only.
- Problem: Hard rules → Docs said "both in ASD-STE100" for three items. Fixed: "all in ASD-STE100".
- The hunks of these three fixes were checked once more: no new problem.
- Unresolved problems: none.
