# Report template

Use this structure. Plain words, concrete examples (real values, real ids).

````markdown
## Usability test — <route> (<date>, <account role>, <tenant>)

**Ticket:** <[repo#435](https://github.com/…/issues/435), one per issue or PR tested; "none found" when there is none>

**TLDR:** <2–4 plain sentences for someone new to the project (rules in SKILL.md section 7): what was tested, does it work, the worst problem, what to do first. No HTTP codes, request counts or file names.>

**Report page:** [<the file name compare.mjs printed>](<url that compare.mjs printed>) — updated after every change

**Tested:** <one line per plan section: what you actually ran — states, widths, themes, number of AI questions, etc.>
**Not tested:** <anything skipped and why>

### What works

- <short bullets with evidence where useful>

### Findings

| #   | Problem (plain words + concrete example)                                           | Severity | Cause                                                                               | Fix                           |
| --- | ---------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------- | ----------------------------- |
| 1   | Filtering by "Failed" then pressing Back shows all rows again — the filter is lost | Medium   | Filter kept in useState, not URL — [page.tsx:88](src/app/.../page.tsx#L88) | Store filter in search params |
| 2   | ...                                                                                | ...      | Backend: GET /v1/... returns `total` ignoring the filter (API 12 vs DB 3)           | See backend block             |

Severity: **High** = wrong data, data leak, blocks the task. **Medium** = confusing or broken secondary flow. **Low** = polish.

Evidence: [<file name>](<absolute path>) · [<file name>](<absolute path>) — the screenshots / JSON for the key findings, in `<absolute QA_DIR path>`

### Console and network

- `<script>`: <the count line that close() printed, or "no log" (the script ended before close(), or launch() stopped on a 429)>
- <each entry that is not noise: its kind, its step, its URL, for example "HTTP 500 in step save-order: POST /v1/orders"; each one that is a defect is also a row in Findings>

"None" when every count is 0.

### Consistency with similar features

Compared with: <sibling 1 (file:line)>, <sibling 2 (file:line)> — or "not tested: <why>"

| #   | Difference (concrete)                      | New feature                                 | Sibling                                                                      | Fix                      |
| --- | ------------------------------------------ | ------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------ |
| C1  | AI button is smaller and uses another icon | 32 px, `lucide-sparkles`, `--brand-accent` | 36 px, `lucide-brain`, `--brand-accent` ([D8…tsx:40](src/...#L40)) | Use the shared component |

**Design decisions** (the siblings disagree, so there is no standard yet):

- <what differs> — option A: <pattern> (<n> places, e.g. file:line) · option B: <pattern> (<n> places). Which one is the standard?

### Missing from backend

```
<Written for the backend team. Self-contained, no frontend jargon. For each item: endpoint, what happens now (request + response example), what we need, why (user impact).>
```

### Recommended fixes

1. <fix> — <small & safe | needs design decision | backend>
2. ...

Want me to apply the small, safe ones (#…)? After any change — mine or yours — I retake the finding screenshots and update the same report page with before and after.

### Upload evidence to GitHub

Upload evidence to <repo>#<number>? I would post these pairs, old code against new code:

1. <view>: <what before shows> → <what after shows>
2. ...
````

With `evidence: auto` in the profile (SKILL.md section 9), and only after the post (or the found earlier comment) passed the read-back check of section 9 item 7, the "Upload evidence to GitHub" block says what was posted in place of the question. When section 9 did not post (the caller or the user said no, it asks for the ticket, a finding is still open, a picture failed its check, or the lookup failed), use the question block above, or say in one line why nothing was posted.

````markdown
### Evidence on GitHub

Posted on <repo>#<number>: <comment link>. Old code against new code:

1. <view>: <what before shows> → <what after shows>
2. ...
````
