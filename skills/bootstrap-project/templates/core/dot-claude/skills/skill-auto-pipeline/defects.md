Part of /skill-auto-pipeline. Read SKILL.md (the core) first.

## Defects in other repos

@@IF MOD_DECISION_SHEET@@
A finding of any phase (verify, the browser test, the decision sheet's Codex review) whose cause is in another repo is not fixed or worked around here. "Another repo" means: the wrong behavior comes from code, data or an API answer that this repo does not own, and a change here would only hide it. Write it as one line under `## Defects in other repos` in the report, and continue the run:

    - D<n>. <owner/repo | unclear (<owner/repo>, <owner/repo>) | no list> — <one line> — source: <verify F<n> | browser test | decision sheet (Codex)> — evidence: <file:line, request and answer> — ticket: open
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
A finding of any phase (verify, the browser test) whose cause is in another repo is not fixed or worked around here. "Another repo" means: the wrong behavior comes from code, data or an API answer that this repo does not own, and a change here would only hide it. Write it as one line under `## Defects in other repos` in the report, and continue the run:

    - D<n>. <owner/repo | unclear (<owner/repo>, <owner/repo>) | no list> — <one line> — source: <verify F<n> | browser test> — evidence: <file:line, request and answer> — ticket: open
@@END@@

- **The target.** The one `related[].repo` of the `--related` file that owns the cause (by its project name, its short name or its repo name, and the evidence). Two or more candidates, or none of the list → `unclear (<candidates>)`. No `--related` file → `no list`.
- Such a defect is never a `NEEDS DECISION` question and never a verify "deferred" item. The owner decided already: it becomes a ticket.
- **Redaction.** A `D<n>` line, a ticket title, a ticket body and a `failed (<reason>)` text hold no header value except `Content-Type`, no cookie, token, key or password value, no URL query string, and no real person's name or address. Write such a value as `<redacted>`. Cut an error text to 160 characters.
- A fast run (`phase-fast.md`) opens no ticket: its `D<n>` lines get `ticket: none (fast run)` and go into the PR body's `## Findings`. A fall back to the full pipeline sets them to `ticket: open`.
- Only "to PR" mode opens tickets (item 7.5, `phase-ship-finish.md`). The other modes write what they would open (`phase-verify.md`, **If `--stop-after=verify`**; `phase-document-commit.md`, **commit mode** item 2).
