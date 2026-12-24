**Validation round:** 1

## Plan validation: 20261224-074316-global-chat-link-cards.md

**Verdict:** NEEDS REWORK

Code paths below are in the worktree of PR #497 (branch `auto/20261224-000105-global-conductor-chat`, commit c145581e), unless they start with `.plans/`.

### Blocking issues

- [Discrepancies] R3 step 3 (plan line 73) refuses a ticket whose GitHub answer has no field `parent_issue_url`, because "a missing field means not known". The repo says the opposite: the field is missing for an issue with no parent. — `.plans/done/20261223-150046-epic-data.md:183` ("`parent_issue_url` (missing for an issue with no parent). The field names were checked with a read-only call."), `apps/dashboard/features/epics/epics.mjs:45`, and `apps/dashboard/features/epics/epics.test.mjs:41-48` (an issue with no parent key gives `parent: null`) — A ticket with no parent is the only ticket that this feature links, so the server would refuse every good click. The tests would not show it: the fake `gh` can give `parent_issue_url: null`, and no run writes to real GitHub. Not verified here: that check was on the issue list, not on `repos/<repo>/issues/<n>`. One read-only `gh api` call for an issue with no parent proves it. — Fix: a missing or null field means "no parent". Prove a complete answer with an integer `sub_issues_summary.total`, as `listOpenIssues()` does (`epics-read.mjs:51`). `replace_parent: false` stays the last guard. The good-case fixtures (unit test and fake `gh`) have no `parent_issue_url` key, and the "no `POST`" case is an answer with no `sub_issues_summary`.
- [Wiring] `link-card.test.mjs` tests `chatItemHtml()` (plan line 239), so it imports `features/chat/stream.js` from another feature. That import is not in `KNOWN_USES`, and `test/features.test.mjs` is not in Affected files. — `apps/dashboard/test/features.test.mjs:149` (the list), `:265-280` (the scan reads all `.mjs` files, also tests, and fails on an import that is not listed), `:191` (only `global-chat-server.test.mjs` is listed) — "feature imports outside their folders are listed" fails, and it is in How to verify and in the full suite. — Fix: add `'features/global-chat/link-card.test.mjs': ['chat']` with its reason to `KNOWN_USES`, and add the file to Affected files, Wiring and a step. Or put that one case in a test that does not import the feature.

### Non-blocking concerns

- [Contracts] Step 11 does not say how the two rows give 400. `answer()` always sends 200 or 500 — `apps/dashboard/features/epics/routes.mjs:136-143` — Say that the row checks the keys first and calls `ctx.json(res, 400, …)`, and only then calls `answer()`.
- [Discrepancies] Step 12 sends all values through `esc()`, but `esc()` does not escape `"` — `apps/dashboard/page/js/text.js:6`; `escA` is local to `page/js/main.js:314` — The test at plan line 236 expects `"` to be escaped. A GitHub title or a reason in an attribute (`title`, `aria-label`, `data-…`) could break out of it. Use an attribute escape for each attribute value: give `escA` to the module, or make it from `esc()`.
- [Contracts] The key has a `#`. In `GET /api/epic-link?ticket=<key>&epic=<key>` a raw `#` starts the URL fragment, so the server gets a cut key and answers 400 — `apps/dashboard/server.mjs:706-708` (`new URL(req.url)`) — Say that the page uses `encodeURIComponent()`, and check the sent URL in the card test.
- [Edge cases] `dash epics --no-epic` also lists a ticket whose parent is closed or is no epic, with the note "its parent … is not an open epic" — `apps/dashboard/features/epics/epics.mjs:281-286` — The chat would propose it, and the card can only say "Not added". Add to the intro: do not propose a ticket with this note.
- [Tests] The copy test puts `link-proposal.js` into a temp folder with no `package.json` — `apps/dashboard/features/global-chat/global-chat.test.mjs:74-81` — Node 24 finds the module syntax by itself. An older Node 20, which the repo allows, reads a `.js` file there as CommonJS, and the test fails. Write `{ "type": "module" }` to a `package.json` in that folder.
- [Tests] `withGroups()` calls `world(name)` with no options — `apps/dashboard/features/global-chat/global-chat-server.test.mjs:52-53` — The new tests need `github: true`. Say that the helper takes the option, and that the tests remove `epics.json` at their end.
- [Tests] The click works only in the dashboard that owns the conductors, so the browser test needs the watcher on. Then the epics timer runs — `apps/dashboard/features/epics/routes.mjs:154-157`, `epics-read.mjs:118-128` — A refresh through a fake `gh` that does not serve the issue lists and the sub-issues replaces the errors and rows of the written `epics.json`. Say that the fake `gh` serves the same facts, or set `DASH_EPICS_MS=0`.
- [Template gaps] Steps 7, 9 and 12 are much longer than 2–5 minutes. Split step 9 (the checks and reads, then the write and the third read) and step 12 (the HTML, the state and its request, the click).

### Edge cases the plan should address

- A `GET /api/epic-link` that started before the click answers after it — an old `open` must not replace "Adding…" or `linked`, or the button comes back.
- The epic's sub-issues were never read or their read failed (`rows` is null) — R2 says "is not an epic", which is not true. Use a reason such as "the tickets of <epic> are not read yet".
- A `link-proposal` block inside a longer outer fence (a quoted example) — it must stay code and must not become a card.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all found; the claim about `parent_issue_url` is wrong)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code (`KNOWN_USES` is missing)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no accounts; an unknown ticket gives 200 with `no`, by design)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared source exists)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38`, `:53`; the test dashboard: `RUN_EXTRA_ALLOW`, `auto-pipeline.sh:83`)
- [x] Release note step present

The list of the files that both 3b and 3c change is right: the five files are in the Affected files of both plans. Plan 3c also names `routes.mjs` and `panel.js` as probable shared files; plan 3b does not change them.

Not verified: the GitHub rules for `sub_issues` (same owner, at most 100, `replace_parent`). The GitHub REST guide proves them.

```
Update the plan at .plans/20261224-074316-global-chat-link-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. R3 step 3 and the make() tests: treat a missing or null parent_issue_url as "no parent". Refuse an answer with no integer sub_issues_summary.total instead. Give the good-case fixtures (unit test and fake gh) no parent_issue_url key. (evidence: .plans/done/20261223-150046-epic-data.md:183, apps/dashboard/features/epics/epics.mjs:45, epics.test.mjs:41-48)
2. Add 'features/global-chat/link-card.test.mjs': ['chat'] with its reason to KNOWN_USES, and add apps/dashboard/test/features.test.mjs to Affected files, Wiring and a step. (evidence: apps/dashboard/test/features.test.mjs:149, 265-280)

SHOULD FIX:
1. Step 11: say that the rows check the keys and send 400 before they call answer(), which sends only 200 or 500. (evidence: apps/dashboard/features/epics/routes.mjs:136-143)
2. Step 12: use an escape that also covers " for each attribute value; esc() does not. (evidence: apps/dashboard/page/js/text.js:6)
3. Say that the page encodes the keys of the GET with encodeURIComponent(), because they have a #, and test the URL. (evidence: apps/dashboard/server.mjs:706-708)
4. Intro: do not propose a ticket with the note "its parent … is not an open epic". (evidence: apps/dashboard/features/epics/epics.mjs:281-286)
5. Copy test: write a package.json with "type": "module" into the temp folder. (evidence: apps/dashboard/features/global-chat/global-chat.test.mjs:74-81)
6. Server tests: withGroups() takes github: true, and the tests remove epics.json. (evidence: apps/dashboard/features/global-chat/global-chat-server.test.mjs:52-53)
7. Browser test: the watcher is on; the fake gh serves the same facts to the refresh, or DASH_EPICS_MS=0. (evidence: apps/dashboard/features/epics/routes.mjs:154-157)
8. Split steps 7, 9 and 12 into shorter steps.

ADD THESE EDGE CASES:
- A GET answer that arrives after the click does not replace "Adding…" or linked.
- An epic whose sub-issues are not read (rows is null) gets its own reason, not "is not an epic".
- A link-proposal block inside a longer outer fence stays code.

Do not change anything the validation did not flag.
```
