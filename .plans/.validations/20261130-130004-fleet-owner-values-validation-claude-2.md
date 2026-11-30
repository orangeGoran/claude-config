**Validation round:** 2

## Plan validation: 20261130-130004-fleet-owner-values.md

**Verdict:** APPROVE WITH CHANGES

Round 1's fixes landed and mostly agree across sections. D6 (retry and rehash) matches Step 4, the Tests, Contracts and Step 11. D12 (trust rule) matches the D7 intro and Step 9. D1 `asked()` matches Step 1 and Breaking changes. The D7 TLDR text and chat line match Step 6, Step 7 and the Tests. Three new problems need a fix: `--set` can store a hash that hides an unapplied template update, the Step 3 wording puts a hash on the first-render `firstPlanTs` write, and the review-gate test data trips the `must differ` rule.

### Blocking issues

- [Edge cases / wrong data] `--set` stores the new `renderHash` every time `mergeByHand` is empty (D6, plan line 33; Step 4, line 116). It does this even when the repo was not current before the set. `renderHash()` covers the output of every template (render.mjs:1087-1093), but `--set` writes only the paths that differ between "before" and "after". Example: PR #41 is merged with the value still open, so the saved hash is H1. A template update arrives, and the dashboard shows `outdated` (server.mjs:1091). The owner follows the verify tip `owner-values` (D10) and runs `render.mjs . --set …` on main. `--set` writes AGENTS.md and stores H2, which includes the template update. `--status` then gives `hash === saved`, and the dashboard shows `ok`, although the template update was never applied. The same thing happens for a repo with no `renderHash` at all: the dashboard moves from "count the files that differ" to "compare hashes". Fix: store the new hash only when the saved hash equals `renderHash(partsOff(answers as read))` or `renderHash(partsOff(prev))`, so the setup was current before the set. Otherwise keep the old hash (or none), and add `outdated: true` to the JSON, which tells the caller to run the upgrade. Add one test: change a template-relevant answer without an apply, run `--set`, and expect `hash !== saved`.
- [Discrepancy] Step 3 (plan line 115) says "Every write of the answers file (`firstPlanTs`, `--apply`, `--rehash`) writes `answers` with `answers.renderHash = renderHash(params, repo)`". Today the `firstPlanTs` write stores no hash (render.mjs:1165-1169), and SKILL.md:41 says the first render "writes nothing in the repo, except `firstPlanTs`". If someone implements Step 3 as written, a fresh preview with no apply stores a hash equal to `--status`. The dashboard then shows `ok` (server.mjs:1091) while every file is still `new`. Fix: only `--apply` and `--rehash` store `renderHash(params)`. The `firstPlanTs` write keeps writing `answers` with no new hash.
- [Tests] The review-gate tests use `reviewStatus: 'In review'` and change only staging and remote (plan lines 133 and 135). The example answers already have `git.tickets.board.status: "In review"` (references/bootstrap.example.json:62). With equal values, D1 `asked()` is false: `ownerValues()` gives `[]`, and `checkParams()` gives `must differ from "status"`. So "the keys `git.staging` and `project.remote`" and the review-gate `--set` repo cannot pass as written. Fix: set the board to `{ owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: 'In review' }`, as the existing tests do (test/bootstrap-project.test.mjs:1167, 1199). The `--set` repo also needs `delete p.project.remote`, because the example has `"remote": "acme-co/acme-api"` (bootstrap.example.json:9).

### Non-blocking concerns

- [Security / D12 consistency] In the pr-feedback template, the item after the new value item says "For each comment, decide what it asks … Otherwise apply it" (templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:95). D12 does not say that the value comments leave that list. As written, a value comment that item 2 refuses ("not applied: not from a member") can still be applied by item 3 as general feedback, which gets around the trust rule. Suggestion: in Step 9 or D12, say that every value comment (applied, skipped or refused) is handled only by item 2, and item 3 skips it.
- [Breaking changes] Breaking changes (plan line 108) lists the new `prBody()` arguments `pending = []` and `prFeedback = true`. Step 7 (line 119) and the Tests also add `chat = true`. Add `chat` to Breaking changes.
- [Step 4] The before/after stages are built from `plan()` rows. A row for a part that is off has `status: 'orphan'` and `content: ''` (render.mjs:1054, 896, 901). `main()` skips these rows when it writes a stage (render.mjs:1178). Say the same in Step 4, or an empty file lands in the stage folder.
- [Edge cases] `--set` parsing: a missing `=`, an empty value (`changelog.validateCmd=` leaves `when()` true, and "after" equals "before"), and the same key given twice are not defined. Suggestion: each one exits 1 with no write. Add one test row.
- [PR body] The `part` text of `changelog.validateCmd` holds `<reason>` (plan line 113). `prBody()` sends text through `flat()`, which escapes no HTML (upgrade-run.mjs:356). GitHub hides an unknown tag, so the PR shows `the "Changelog: none — " line`. Put the text in backticks or write `&lt;reason&gt;`.
- [Clarity] Step 7 says "The texts are constants of `render.mjs`, still sent through `flat()`". Name which texts: the `part`, `question` and `example` from the render JSON. The 📝 heading and intro live in `upgrade-run.mjs`.
- [Hard rules wording] "Global rules affect every project" says that "only the four lenient modes behave differently". `verify.mjs` changes for every project too: `bootstrap-json` passes for a file with only pending values, and the new tip `owner-values` appears. Name it.
- [SKILL.md Step 10] In the interactive upgrade, Step 1 already says "Save each answer to `<repo>/.claude/bootstrap.json` at once" (SKILL.md:37). Step 2 then shows each changed file for the owner's approval. `--set` writes repo files and the hash before that approval. Suggestion: in the interactive mode, save the value with the Step 1 rule and render again. Keep `--set` for the PR and main-checkout paths.
- [D6 claim] D6 says that the retry also covers "a typo fix". "Before" is the render with the set keys removed, so files written with the typo match neither "before" nor "after", and all of them go to `mergeByHand`. That is safe, but write it down so that nobody expects an automatic fix.
- [Context] The header waits for `20261130-100001-watcher-lane-followups`, but Context gives no reason. That plan also edits `test/bootstrap-project.test.mjs` and `references/contracts.md`. Add one line that names these shared files.

### Edge cases the plan should address

- `--set` on a checkout whose saved hash is old, or that has no `renderHash` — it must not mark the setup as up to date (blocking item 1).
- `--set` with no `=`, an empty value, or the same key twice — define each as exit 1 with no write.
- A refused (non-member) value comment in pr-feedback must not reach the general "apply each comment" item.
- Fresh render preview (no `--apply`) — no `renderHash` is written (blocking item 2).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated — they all exist. The Step 3 text about the `firstPlanTs` write is wrong, and the test data clashes with bootstrap.example.json:62.
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — `chat` is missing. The consumers of `checkParams` and `render.mjs --status` were searched: render.mjs, verify.mjs, register.mjs, server.mjs, upgrade-run.mjs and the tests. Nothing else is missing.
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint — no endpoint. The CLI success, refusal, symlink and retry cases are covered.
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected — the wording does not name verify.mjs (non-blocking).
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-130004-fleet-owner-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In D6 and Step 4, let --set store the new renderHash only when the saved hash equals renderHash(partsOff(answers as read)) or renderHash(partsOff(prev)), so the setup was current before the set. Otherwise keep the old hash (or none) and add `outdated: true` to the JSON. Add a test: an answer change with no apply, then --set, then hash !== saved. Name `outdated` in Contracts and in Step 11. (evidence: render.mjs:1087-1093, apps/dashboard/server.mjs:1091)
2. In Step 3, say that only --apply and --rehash store renderHash(params). The firstPlanTs write keeps writing the answers with no new hash. (evidence: render.mjs:1165-1169, skills/bootstrap-project/SKILL.md:41)
3. In the Tests, give the review-gate cases the board { owner: 'acme-co', number: 1, status: 'Next review', reviewStatus: 'In review' }, and delete project.remote where "no remote" is meant. The example has status "In review", so asked() is false. (evidence: references/bootstrap.example.json:9 and :62, test/bootstrap-project.test.mjs:1167)

SHOULD FIX:
1. In D12 and Step 9, say that every value comment (applied, skipped or refused) is handled only by the new item 2, and the general "apply each comment" item skips it. (evidence: pr-feedback SKILL.md:95)
2. Add the `chat = true` argument of prBody() to Breaking changes. (evidence: plan Step 7 vs Breaking changes)
3. In Step 4, skip the orphan rows when you write the before/after stages, as main() does. (evidence: render.mjs:1178)
4. Define --set with no "=", an empty value, or a key given twice as exit 1 with no write, and add one test row.
5. Put `<reason>` in the part text in backticks (or escape it), so GitHub does not hide it. (evidence: upgrade-run.mjs:356)
6. In Step 7, name which texts come from render.mjs (part, question, example), and say that the 📝 heading and intro are in upgrade-run.mjs.
7. In Hard rules "Global rules affect every project", also name the verify.mjs change (bootstrap-json passes for pending values, and the new tip owner-values).
8. In Step 10 (SKILL.md), let the interactive upgrade save the value with the Step 1 rule and render again, in place of --set before the owner's per-file approval. (evidence: SKILL.md:37, :41-49)
9. In D6, say that a typo-fix retry sends the files that were written with the typo to mergeByHand.
10. In Context, give the reason for the Waits for line on 20261130-100001-watcher-lane-followups (shared files test/bootstrap-project.test.mjs and references/contracts.md).

ADD THESE EDGE CASES:
- --set on a checkout with an old or missing renderHash does not mark it up to date.
- --set with a bad argument (no "=", an empty value, a duplicate key) exits 1 with no write.
- A refused value comment is never applied by the general comment step.
- A fresh render preview writes no renderHash.

Do not change anything the validation did not flag.
```
