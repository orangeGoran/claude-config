**Validation round:** 3

## Plan validation: 20261129-085801-hands-off-decision-policy.md

**Verdict:** APPROVE WITH CHANGES

The fixes from rounds 1 and 2 are consistent across the plan. The Decisions, the policy table, sheet Steps 1, 3, 4 and 5, pipeline Steps 11 to 13, pr-feedback Step 14, Contracts and Tests now agree. One new gap stays: an owner's "B" for a policy item does not survive the next rebuild. The other findings are small.

### Blocking issues

- [Edge case / wrong data] A Decided by policy item that the owner rejected comes back ticked on the next rebuild. Evidence: plan Step 14 says "An unticked Decided by policy item whose comment this round applied is removed: the fix answered it." Plan Step 7 (new sheet Step 3) builds items from "each `policy: ` Timeline line" and from each plan bullet that ends with `Decided by policy: <kind>.`. Plan Step 14 also passes `--plan .plans/done/<plan-file>` and `--report <report>` to the rebuild. Nothing removes or changes the `policy:` Timeline line or the plan bullet after the owner's "B". Example: in round 1, Ana unticks "Product choice: default sort by date", comments "B", and `/pr-feedback` applies the fix and removes the line. In round 2, `/pr-feedback` rebuilds the sheet. The old sheet (the PR body) no longer has the line, but the `policy: product choice: A (Default sort of the new list)` Timeline line and the plan bullet are still there. So the sheet adds `- [x] n. Product choice: default sort by date. Rule: ship A …` again, ticked, which says the opposite of the code. The "keep the new line unticked" rule (Step 10) does not help, because the old sheet has no line to match. Why it breaks: the sheet shows a decision that the owner reversed, and the CI check stays green on it. This is wrong data for the reviewer. Fix: when `/pr-feedback` applies the owner's answer to a Decided by policy item, it records that the item is answered. One way: it changes the plan bullet to `- <question title>: option B (owner, PR comment). Decided by the owner.` (or adds a bullet like that for a Test or Verify phase item, which has no plan bullet). It commits the change with the fix. Sheet Step 3 then treats a `policy:` Timeline line whose title has a "Decided by the owner" bullet as answered: no policy item, and one `Decided in the plan`-style note at most. Add a test assertion for the new sentence in both rendered skills.

### Non-blocking concerns

- [Scope / Q1 fit] Most projects do not have the source the plan relies on. In the bootstrapped `skill-1-plan`, the owner's planning decisions are the Context line `- Decisions taken for this plan: <1A — title, ...>` (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:158`). No template writes a `## Decisions taken for the owner` section: grep finds it nowhere in `templates/`. Decision 49 says "Not every Context decision", and parent Q1 (parent plan line 71) names "or in the Context decisions" as a source of the "Decided in the plan" notes. Suggestion: in sheet Step 3, name the Context line `Decisions taken for this plan:` as a source too (one note per decision `1A — <title>`). Then a project plan gets its notes, and the plan follows Q1 to the letter.
- [Sheet length] The plan has no cap on "Decided in the plan" notes. This plan alone has 29 bullets under `## Decisions taken for the owner`, so its own sheet would get 29 ticked lines. Decision 49 says "the sheet stays short". Suggestion: list at most about 5 notes, the risky kinds first, and add one line `+ <n> more decisions in the plan (<plan path>)`.
- [pr-feedback report path] Step 14 passes `--report <report>` "when the run report exists". But `/pr-feedback` runs in the run worktree, and the report is in the main checkout's gitignored `.plans/auto-runs/<slug>.md`. No template says how `/pr-feedback` finds that file (grep `auto-runs` in the pr-feedback, decision-sheet and skill-5-ship templates finds nothing). Suggestion: say it explicitly, for example "the main checkout (first line of `git worktree list`) + `.plans/auto-runs/<slug>.md`, with `<slug>` from `auto/<slug>`". Also say how `<plan-file>` comes from the branch.
- [Contract wording] Decision 60 says `<n>` in `decision sheet: done (<status>, <n> questions, …)` is now the number of Needs you items. But no step changes or annotates pipeline items 5.4 and 5.5 (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:148-149`), and a run could count all items. Suggestion: add one short sentence in the `contracts.md` "Fixed names" row of Step 15: `<n>` counts the Needs you items.
- [Display consistency] Plan Step 10 makes open browser-test findings a `deferred finding` (Decided by policy). The "Browser test" line stays 🔴 (`decision-sheet/SKILL.md:157,160`) while the status can be 🟢 or 🟡 (new Step 4). Suggestion: say that the line is ⚠️ or 🔴 but does not change the status, so the reader is not confused.
- [checkParams edge] `be.repo` given as an array (`["acme/api"]`) passes the regex check, because `RegExp.test` changes it to the string `"acme/api"`. Then `str()` reads it as empty, so the route is silently off. Suggestion: also require `typeof be.repo === 'string'`. The same holds for `be.board.number` given as `[2]`.
- [Test wording] The passing case of the reject test sets only `policy.backend`, but the bullet says "each case sets the whole `p.policy`". It is harmless (`po` comes from the example). Make the wording match.
- [Implement question kinds] A `/skill-2-implement` question of the kind "the plan does not match the code" or "an existing test file must change" (`templates/core/dot-claude/skills/skill-2-implement/SKILL.md:26,47`) can match `choice nobody planned`, and the run then takes option A without asking. Suggestion: name "the plan does not match the code" as `no rule` (Needs you) in the policy table's `no rule` row.

### Edge cases the plan should address

- A rebuild after the owner's "B" for a policy item (blocking item above). It is about idempotency across `/pr-feedback` rounds.
- A resume after the Implement-phase policy step. The plan guards the plan bullet against a duplicate ("add the line only when it is not there yet"), but not the `policy: <kind>: A (…)` Timeline line, so the sheet could see two lines. Step 3 should count one item per question title.
- A `policy.po.assignee` that is set while the project has no `git.tickets` config. The PO action needs a ticket ("comment on the plan's ticket"). A plan with no `- **Tickets**:` line has none, and the action should then read `action: open (no ticket; the sheet item is the record)`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`checkParams()` `return errs;` at render.mjs:178, `const board = tickets.board || null;` at :458, `BOARD_STATUS` at :699, `MODULE_INFO['decision-sheet']` at :194, `PLAN_CONTEXT` :603, `PARENT_PLAN` :584, `QUESTION_ACTOR` :624, `str`/`arr`/`code` :65-68, `splitPrBody()` app.js:1979, the quoted sheet, pipeline, pr-feedback and yml text, `bootstrapRepo`/`skillOf`/`between`/`readF` and the codexInVerify and "decision 3B" tests). The sibling plans are not merged yet. Their text is mapped as Context says.
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `decision-sheet:start`, `Your decisions`, `kind-6`, `yes/no questions`, `MODULE_INFO`; no test asserts the old text)
- [x] Wiring & registration matches the code (`walk()`/`repoPath()` pick up the new file; `renderText()` throws on an unknown var; the off-module orphan loop covers it)
- [ ] Scope stays inside the goal; no open decision is taken silently (inside the goal; the narrowing of Q1's "Context decisions" is a non-blocking concern)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; render reject and pass cases are covered)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `ana-po`, `acme-co`, `acme/web`)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (kind names fixed in `contracts.md`; no shared contract source)
- [x] "How to verify" commands are real and can fail (`node --test`, `npm test`, `grep`, `node .claude/scripts/changelog-validate.mjs --base origin/main` from `changelog.d/AGENTS.md`)

```
Update the plan at .plans/20261129-085801-hands-off-decision-policy.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make an owner's "B" for a Decided by policy item survive later rebuilds. In Step 14 (/pr-feedback Step 5), when a comment of this round answers a Decided by policy item, record the answer in the plan: change its bullet under "## Decisions taken for the owner" to "- <question title>: option B (owner, PR comment). Decided by the owner.", or add such a bullet for a Test or Verify phase item. Commit it with the fix. In Step 7 (sheet Step 3), skip a "policy: " Timeline line whose question title has a "Decided by the owner" bullet, and list that bullet once as a ticked note. Add a Decisions bullet and test assertions for both rendered skills. (evidence: plan Step 14 "An unticked Decided by policy item whose comment this round applied is removed"; plan Step 7 "each `policy: ` Timeline line"; plan Step 14 passes --plan and --report to the rebuild)

SHOULD FIX:
1. In sheet Step 3, also take the "Decisions taken for this plan: <1A — title, ...>" Context line as a source of "Decided in the plan" notes (the template skill-1-plan writes it; no template writes a "## Decisions taken for the owner" section), and align decision bullet 49 with parent Q1 "or in the Context decisions". (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:158; parent plan line 71)
2. Cap the "Decided in the plan" notes at about 5, the risky kinds first, plus one "+ <n> more decisions in the plan (<path>)" line. (evidence: this plan has 29 such bullets; decision bullet 49 "the sheet stays short")
3. In Step 14, say how /pr-feedback finds <plan-file> and the run report from the worktree: the main checkout from `git worktree list`, then .plans/auto-runs/<slug>.md, with <slug> from auto/<slug>. (evidence: no template mentions auto-runs; pr-feedback SKILL.md:108-118)
4. In Step 15 (contracts.md Fixed names), add that <n> in "decision sheet: done (<status>, <n> questions, …)" counts the Needs you items. (evidence: skill-auto-pipeline/SKILL.md:148-149; decision bullet 60)
5. In Step 10, say that a 🔴 "Browser test" line with only open findings (deferred finding) does not make the status 🔴. (evidence: decision-sheet/SKILL.md:157,160; new Step 4)
6. In Step 1, require typeof be.repo === 'string' (an array passes the regex check today), and a number or a digit string for be.board.number. (evidence: render.mjs:65 str(), plan Step 1 repo check)
7. In the Tests reject bullet, say that the passing case sets only policy.backend, or make it set the whole p.policy.
8. In the policy table's `no rule` row, name "the plan does not match the code" as an example, so that such an Implement question is never taken as `choice nobody planned`. (evidence: skill-2-implement/SKILL.md:26)

ADD THESE EDGE CASES:
- A resume after the Implement-phase policy step: the Timeline line `policy: <kind>: A (<title>)` can appear twice; the sheet counts one item per question title.
- A PO is set, but the plan has no ticket: the product-choice action reads "action: open (no ticket; the sheet item is the record)".

Do not change anything the validation did not flag.
```
