# Plan: Remove the real client name from old plan files, validation reports and one code comment

- **Base**: main
- **Tickets**: #355
- **Sprint**: run-start-fixes
- **Lane**: fast

## Goal

The repo is public, and the hard rule "Public repo: no private data" says that files hold no client names. The cleanup for #323 (`.plans/done/20261216-231331-stale-tests-and-client-name-cleanup.md`) removed the real client name from `scripts/pipeline-projects.example.json` and one page comment. Ticket #355 records that older committed files under `.plans/` still name the same client. This plan replaces the name with made-up acme words in those files, and in one code comment that the same search finds outside `.plans/`.

This plan does not write the client name. "The name" in this plan is the value of `client` in the first entry of the example registry before the #323 fix. Read it with `git show add4a234^:scripts/pipeline-projects.example.json` (commit add4a234 is the #323 fix; its parent has the old entry). Its lower-case form is also the folder name and the first part of the repo names in that entry.

What the search finds today (`git grep -c -i <name>`, run on 2026-12-20 on main acddb0bf): 12 files, 19 lines.

| File | Lines with the name | Kind |
| --- | --- | --- |
| `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-claude-1.md` | 2 | validation report |
| `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-claude-2.md` | 2 | validation report |
| `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-round-1.md` | 1 | validation decision log |
| `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-round-2.md` | 1 | validation decision log |
| `.plans/.validations/20261204-001650-handoff-pilot-validation-claude-1.md` | 1 | validation report (the line also quotes 2 short dashboard tags of the client repos) |
| `.plans/.validations/20261214-122554-compaction-restore-and-skill-list-validation-claude-1.md` | 1 | validation report |
| `.plans/.validations/20261215-161225-branch-suite-spill-slot-validation-claude-1.md` | 2 | validation report |
| `.plans/20261208-161147-pipeline-diet-3-parent.md` | 1 | open parent plan |
| `.plans/20261214-122554-compaction-restore-and-skill-list.md` | 1 | open plan |
| `.plans/20261214-205749-pipeline-diet-4-parent.md` | 2 | open parent plan (not in the ticket; written after it) |
| `.plans/done/20261212-060000-dashboard-core-and-bin.md` | 1 | done plan |
| `apps/dashboard/features/test-workers/book.mjs` | 1 | code comment (doc comment of the book module, the `refused` example) |

The 2 short dashboard tags (the first 3 letters of the name, then `-api` and `-web`) appear only in the handoff-pilot report line above (`git grep -n -i -E "<3 letters>-(api|web|e2e)"`).

## Context

- Parent plan sections: none. `docs/roadmap.md` has no parent plan for this cleanup. Sprint run-start-fixes.
- Decisions taken for this plan: see ## Decisions taken for the owner.
- Open decisions this plan does not take: a rewrite of git history. The name stays in the history of the public repo; that is a separate owner decision (the ticket says so).
- Old data: none. No data shape changes. The `.plans/auto-runs/` reports are gitignored, so they are not public and stay as they are.
- Local snapshots: the plan snapshots `.plans/.validations/*-pre-round-*.md` are gitignored (`.gitignore`), so they are not public. In the owner's main checkout 7 of them still hold the name (`grep -r -l -i <name> .plans/.validations`, run on 2026-12-20); a fresh run worktree has none. The How to verify greps skip them with `--exclude='*-pre-round-*'`, so the check gives the same answer in both places. The run does not touch them; the run report lists under Open items that the owner can delete them by hand.
- Other open plans: Steps 8 to 10 change one line in each of 3 open plans that another lead chat or run can also change. Each edit is one line, so a merge conflict is small: keep the other change and put the acme word in again.

## Decisions taken for the owner

- **Fix the code comment in `apps/dashboard/features/test-workers/book.mjs` in this plan too.** Reason: the global consistency-sweep rule; the same search finds it, and it is one comment line.
- **Replacement words (made-up acme values, as the #323 fix used):** the API repo name (`<name>-solver-api`) → `acme-api`; the web repo name (`<name>-solver-web`, or `<name>-web`) → `acme-web`; the group id or folder (the lower-case name alone, for example after `ledger`) → `acme`; the name as a word in prose (for example "the <Name> job", "<name> runs") → "the client project" (for example "the client project job", "client project runs"); the 2 short tags → `ac-api` and `ac-web` (the made-up tag style of `apps/dashboard/test/dashboard-page-layout.test.mjs`). Reason: the ticket proposes these words, and the tests and docs use acme names already.
- **Where an old report discusses the real value itself (it asks whether the name is real, or says the example file has it), write the placeholder `<client>` in place of the name, not an acme word.** Examples: `"client": "<Name>"` → `"client": "<client>"`; `~/Workspace/<name>/...` → `~/Workspace/<client>/...`; "the existing <Name> line" → "the existing `<client>` line"; the name alone in quotes → `"<client>"`. Reason: an acme word there would make the line say that a made-up name may be real; `.plans/.validations/20261210-102505-compaction-defects-validation-claude-1.md` already writes `<client>-solver-web` the same way.
- **Keep the bare words `solver-web` and `solver-api` that some older reports use without the client name.** Reason: they do not name the client; the ticket and the hard rule are about the client name.
- **No guard test.** Reason: a test that searches for the name must hold the name (or a decode of it) in a public file, which the hard rule forbids; the How to verify search covers this change. A later guard that reads the names from a private local file is a separate idea, not planned.
- **Edit only the lines with the name.** Reason: the other plans and reports belong to other work; this plan changes no meaning, numbers, run slugs or session ids in them.

## Hard rules

- Restart after dashboard changes: `apps/dashboard/features/test-workers/book.mjs` is a feature file, and only a comment changes. Still, after the merge and git pull in the main checkout, run npm run restart. The pipeline run lists the restart under Open items.
- No npm dependencies: not touched; only Markdown text and one comment change.
- Public repo: no private data: this plan removes the client name from 12 tracked files and writes no client name itself (it points to the name through `git show add4a234^:…`). The changelog entry names no client. Every public text that the run writes also never holds the name or the 2 short tags: the commit message, the PR body, the decision sheet, the review and test-review findings and the run report (parts of it go into the PR body). They write `<name>` or "the client name", as this plan does. The name stays in git history (open owner decision, see Context).
- Global rules affect every project: not touched; no file in the root CLAUDE.md or `skills/` changes.
- Never stop processes by name: not touched; no process starts or stops.
- Tests for logic changes: no logic changes (text in plan files and one comment). The How to verify search is the check.
- Docs: current state only: no doc in `docs/` or a README changes.

## Contracts

None.

## Reference implementation

- Closest existing pattern: the #323 cleanup, `.plans/done/20261216-231331-stale-tests-and-client-name-cleanup.md` (Steps 7 and 8: replace the name with acme values in a comment and in the example file).
- Files read end to end: `.plans/done/20261216-231331-stale-tests-and-client-name-cleanup.md`, `changelog.d/20261217-stale-tests-and-client-name.yaml`; the lines with the name in each file of the ## Goal table (`git grep -n -i <name>`), and the doc comment of `apps/dashboard/features/test-workers/book.mjs` around the `refused` field.
- Mirror: #323 Step 7 (one comment, made-up tag) → Step 12 here (one comment in `book.mjs`); #323 Step 8 (acme values) → the same acme words in Steps 1–11.
- Deviations: no guard test (the #323 plan added `test/pipeline-projects-example.test.mjs`) — a guard for free text must hold the name, see ## Decisions taken for the owner.

## Affected files

- `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-claude-1.md` — modified: the name replaced
- `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-claude-2.md` — modified: the name replaced
- `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-round-1.md` — modified: the name replaced
- `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-round-2.md` — modified: the name replaced
- `.plans/.validations/20261204-001650-handoff-pilot-validation-claude-1.md` — modified: the name and the 2 short tags replaced
- `.plans/.validations/20261214-122554-compaction-restore-and-skill-list-validation-claude-1.md` — modified: the name replaced
- `.plans/.validations/20261215-161225-branch-suite-spill-slot-validation-claude-1.md` — modified: the name replaced
- `.plans/20261208-161147-pipeline-diet-3-parent.md` — modified: the name replaced
- `.plans/20261214-122554-compaction-restore-and-skill-list.md` — modified: the name replaced
- `.plans/20261214-205749-pipeline-diet-4-parent.md` — modified: the name replaced
- `.plans/done/20261212-060000-dashboard-core-and-bin.md` — modified: the name replaced
- `apps/dashboard/features/test-workers/book.mjs` — modified: the example project name in the doc comment
- `changelog.d/20261220-client-name-in-old-plans.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider.

## Breaking changes

None. No code reads the changed text: the plan files are read by the dashboard as Markdown only, and the `book.mjs` change is inside a comment.

## Steps

1. Read the name: `git show add4a234^:scripts/pipeline-projects.example.json` and take the `client` value of the first entry. Then list the lines with the 3 grep commands of How to verify (in the first 2, write `-n` in place of `-l`). The list must match the ## Goal table (12 files). A file that is not in the table (a plan that another run added since) → also fix it, and name it in the run report.
2. `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-claude-1.md`: these 2 lines discuss whether the old example value is real, so use the `<client>` placeholder of ## Decisions taken for the owner: `"client": "<Name>"` → `"client": "<client>"` (the Public repo concern), and the name alone in quotes → `"<client>"` (item 10 of the copy-paste list).
3. `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-claude-2.md`: the same placeholder: `"client": "<Name>"` → `"client": "<client>"`, the path `~/Workspace/<name>/...` → `~/Workspace/<client>/...` (both in the carried-over Public repo concern), and "the existing <Name> line" → "the existing `<client>` line" (the checklist).
4. `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-round-1.md` and `.plans/.validations/20261127-195706-groups-ledger-checklist-validation-round-2.md`: each has `"client": "<Name>"` in one table row → `"client": "<client>"`.
5. `.plans/.validations/20261204-001650-handoff-pilot-validation-claude-1.md`: replace the name in prose with "client project" and the 2 short tags with `ac-api` and `ac-web`. Keep the session id prefix and the numbers.
6. `.plans/.validations/20261214-122554-compaction-restore-and-skill-list-validation-claude-1.md`: replace the quoted phrase "no <name> value goes into a file" with "no client project value goes into a file".
7. `.plans/.validations/20261215-161225-branch-suite-spill-slot-validation-claude-1.md`: the repo name with its branch → `acme-api` `develop`; "The <Name> job" → "The client project job"; "marks <Name> as a `client`" → "marks `<client>` as a `client`" (the line is about the old example file, so it takes the placeholder).
8. `.plans/20261208-161147-pipeline-diet-3-parent.md`: "the token check of <name>-solver-api run 1126" → "the token check of acme-api run 1126".
9. `.plans/20261214-122554-compaction-restore-and-skill-list.md`: "Measured on <name>-solver-api run" → "Measured on acme-api run". Keep the run slug and the session id.
10. `.plans/20261214-205749-pipeline-diet-4-parent.md`: in the goal line, the API and web repo names → `acme-api` and `acme-web`; in the Codex Test fallback line, the path `<name>-solver-api/.plans/auto-runs/*.md` → `acme-api/.plans/auto-runs/*.md`.
11. `.plans/done/20261212-060000-dashboard-core-and-bin.md`: `ledger <name>` → `ledger acme`.
12. `apps/dashboard/features/test-workers/book.mjs`: in the doc comment of the `refused` field, replace both `<name>-web` with `acme-web`. Change nothing else.
13. Add `changelog.d/20261220-client-name-in-old-plans.yaml` with `/changelog-entry` (kind: fixed, audience: internal, scope: public-repo; no `customer` key; the text names no client). Run `node .claude/scripts/changelog-validate.mjs --base origin/main`.

## Tests

### Unit tests

None — no logic changes. The check is the search in How to verify: on main today the grep commands list the 12 files, so it fails before the change and passes only when every file is fixed.

### End-to-end tests

None — no endpoint changes, and the project has no end-to-end suite.

### Harness constraints

None. The greps read the folders that hold tracked files and skip the gitignored run reports and snapshots.

### AI output

None.

## Browser test

None — no screen changes (Markdown files and one code comment).

## How to verify

```bash
git show add4a234^:scripts/pipeline-projects.example.json
grep -r -l -i --exclude='*-pre-round-*' <name> .plans/.validations .plans/done apps docs scripts skills test changelog.d AGENTS.md README.md
grep -l -i <name> .plans/*.md
grep -r -n -i -E --exclude='*-pre-round-*' "<3 letters>-(api|web|e2e)" .plans/.validations .plans/done apps docs scripts skills test
node .claude/scripts/changelog-validate.mjs --base origin/main
```

The first command gives `<name>` (the `client` value of the first entry) and `<3 letters>` (its first 3 letters, lower case). The 3 grep commands must print nothing (exit 1). They use plain `grep`, because the run settings allow `grep` and not `git grep`; they skip the gitignored `.plans/auto-runs/` and the gitignored `-pre-round-` snapshots (see Context). The changelog check must print `PASS`.
