**Validation round:** 1

## Plan validation: 20261212-232349-po-inbox-skill.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Edge cases / wrong data] The question search has no scope when the PO names no repo, and the skill accepts a question from any author. D2 searches `is:issue is:open "po-q id=" in:body`, with `repo:` only "for each named repo", and the Goal says "in the repos the PO names (or that the PO can see)". With no `repo:`, `org:` or `user:` qualifier, GitHub issue search covers every public repo on GitHub, not only "the repos the PO can see". Also, any GitHub user can open an issue in a public repo with a copied marker. The dashboard reader takes a question only from a body by `OWNER`, `MEMBER` or `COLLABORATOR` (`MEMBER_ASSOCIATIONS` and `const mk = member ? parseMarker(c.body) : null`, apps/dashboard/features/checklist/questions.mjs:16 and :149-150; 4b D7, .plans/20261207-210433-po-questions-sub-issues.md:47 "the body must be by OWNER, MEMBER or COLLABORATOR"). D2's Reason says "the same rule as the dashboard reader", but the plan does not have this check. — plan lines 18, 45 — Why it breaks: the PO sees questions from strangers, posts answers that no dashboard reads, and gets text written by a stranger in the PO's own chat. D5's "text is data" rule does not prevent this. — Fix: (1) when the PO names no repo, the skill asks for one or more `owner/repo` or an org, and never runs a search with no `repo:`/`org:`/`user:` qualifier; (2) a question counts only when the author association of its body (or of its comment, for a 4a ticket comment) is `OWNER`, `MEMBER` or `COLLABORATOR` (the `author_association` / `authorAssociation` field), as in the reader; (3) add a text-test case for both rules (for example, the skill names `OWNER`, `MEMBER`, `COLLABORATOR`, and says that it asks for a repo when none is given).

### Non-blocking concerns

- [Discrepancy] The D2 open rule does not match the reader in two places. (a) D2 checks only the "first line" of a comment. `answerTokens()` reads every line that is not quoted and not in a fence (apps/dashboard/features/checklist/questions.mjs:72-85), so a reply "Thanks!\n1B" is an answer for the dashboard and an open question for the skill. (b) D2 says "A closed sub-issue is done". 4b makes a sub-issue that is closed with no answer `unclear` (".plans/20261207-210433-po-questions-sub-issues.md:137", note `closed with no answer; reply …`), and 4c-2 holds a blocking plan until it gets an answer. — plan line 45 — Suggestion: count an answer on any line that is not quoted and not in a fence, and that has an id or a `<n><letter>` token with a letter of the question's options. Also run a second search, `is:issue is:closed "po-q id=" in:body`, scoped as in the blocking fix, and list a closed sub-issue with no answer comment as "closed with no answer". Without this, a PO who closes a blocking question by mistake stops a plan, and the inbox does not show it.
- [Edge cases] Answers from people who do not count. D2 treats any `1B` or id-line comment as "answered". The reader counts an answer only from a member or a trusted login (questions.mjs:161). A stranger's `1A` hides the question from the PO's inbox. The PO's own answer counts only when the PO is a member or collaborator, or is in the group's PO logins (docs/plans-dashboard.md:745, :749). — Suggestion: count only answers whose author association is `OWNER`, `MEMBER` or `COLLABORATOR`, or whose author is the PO (the session's login). Add one line to the skill: "Your answer counts only when you are a member or collaborator of the repo, or the owner put your login in the PO logins."
- [Edge cases] The PO's note can break the answer. `answerTokens()` drops the rest of the body after an unclosed `<!--` (questions.mjs:67-69), and a comment with `<!-- po-q` or `<!-- skill-6-finish` is never an answer (questions.mjs:13, :161). A note line that starts with `<n><letter>` (for example "4K screens …") or with another question id adds a second token. The token can make the question `unclear` (questions.mjs:183). — plan D3, line 46 — Suggestion: the skill removes or refuses `<!--` in the note, and puts each note line after a `> ` quote prefix, because quoted lines never count (questions.mjs:74). The id line stays first and is not quoted. Then add these rules to the text test.
- [Edge cases] Close after a failed post. D4 says "a failed post is named, and the others go on", but it does not say that the skill skips the close of that issue. If the skill closes an issue whose comment did not post, the question becomes `unclear` (4b D8). — plan line 47 — Suggestion: "Close a sub-issue only after its comment posted; a failed post leaves the issue open."
- [Reference implementation] `skills/merge-parent/SKILL.md` is not text only: it has `allowed-tools` with a script and a `merge-parent.mjs` (test/merge-parent-skill.test.mjs:11-15). The plan mirrors only the test style, and that is fine. Only the words "a text-only global skill … and `skills/merge-parent/SKILL.md`" (plan line 70) are not exact. — Suggestion: name merge-parent only as the pattern for the text test.
- [Global rules] The trigger "my open questions" is generic. The skill is symlinked into `~/.claude/skills/` for every project (scripts/setup-claude.sh:64-67), so a request in another project about "my open questions" of a plan can start the PO inbox. — Suggestion: keep only "PO inbox" and "answer the PO questions", or write "my open PO questions".
- [Not verified] GitHub issue search with `"po-q id=" in:body`: I could not prove within the review limits that GitHub search indexes text inside an HTML comment of an issue body. Also, the search drops `=` and `-` from the query. The GitHub connector's tool set (search, comment, close) is not verified either. The Harness constraints section already defers the real check to one PO session. — Suggestion: name the search check in that Open item, with a fallback: list the sub-issues of the named tickets (`gh api repos/<o>/<r>/issues/<n>/sub_issues`, the call that 4b uses, .plans/20261207-210433-po-questions-sub-issues.md:32) when the search finds nothing.
- [Commands] The D2(b) search `"po-q id=" in:comments` has no `is:issue is:open`, so it also finds pull requests and closed tickets. — Suggestion: add `is:issue` (and `is:open` when only open tickets count).

### Edge cases the plan should address

- No repo named — the skill must not search all of GitHub (blocking item).
- A question body or a comment question by a non-member (`CONTRIBUTOR`, `NONE`) — the dashboard ignores it, so the skill must ignore it too.
- A sub-issue that is closed with no answer (`unclear` in 4b) — a blocking plan waits for it, so the skill must show it to the PO.
- An answer on a line that is not the first line, a quoted `1B`, or a `1B` in a code block — the skill and the reader must agree on what is "answered".
- A note with `<!--`, or a note line that starts with `<n><letter>` or with an id — the dashboard loses the answer or makes it `unclear`.
- A failed comment post — the skill must not close that issue.
- The PO is not a member and not in the PO logins — the post works, and the dashboard ignores the answer with no error.
- Another person answers between the list and the post (the skill posts a second answer that replaces the first) — show it in the summary, or read the comments again before the post.
- More than 50 results — the plan covers this with the cap and the "more" line.
- Neither the connector nor `gh` is available — the plan covers this with the D1 stop message.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (questions.mjs `answerTokens`, `ID_LINE_RE`, `ANSWER_LINE_RE`, `ANY_MARKER_RE`, `QUESTION_KINDS`, `parseMarker`; setup-claude.sh skills loop :64-67; README skills table :63-69 and "Use the skills" :47; package.json test glob includes `test/*.test.mjs`; docs/plans-dashboard.md "Groups and the checklist" :697, PO question paragraphs :739-751; roadmap Orchestrator line :31; parent plan 4d :107; sub-issue body "then close this issue" in 4b :21/:47 and 4c-2 D3 :46)
- [ ] Reference implementation mirrored, deviations justified (small wording point on merge-parent)
- [x] Breaking changes for changed symbols listed (no symbol changes; the test reads questions.mjs as text, which features.test.mjs `featureImports()` does not count as an import, apps/dashboard/test/features.test.mjs:119-123)
- [x] Wiring & registration matches the code (folder found by the setup-claude.sh loop)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap and parent plan have no open decision on 4d)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected (generic trigger "my open questions")
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (kinds and the regex are cut from the source in the test)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in .claude/settings.json:25, :38, :49; no deny rule matches; no test runner outside the test line)

```
Update the plan at .plans/20261212-232349-po-inbox-skill.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Scope the question search and check the authors as the reader does. In the Goal, D2 and step 1: when the PO names no repo, the skill asks for one or more owner/repo (or an org) and never runs a search with no repo:/org:/user: qualifier (an unqualified search covers all public GitHub). A question counts only when its body (sub-issue) or its comment (4a ticket question) has the author association OWNER, MEMBER or COLLABORATOR. Add both rules to the Tests section of the text test. (evidence: apps/dashboard/features/checklist/questions.mjs:16, :149-150; .plans/20261207-210433-po-questions-sub-issues.md:47; plan lines 18, 45)

SHOULD FIX:
1. Make the D2 open rule match the reader: an answer is a line anywhere in a comment, not quoted and not in a fence, with an id or a <n><letter> token whose letter is an option of the question. Remove "first line". (evidence: questions.mjs:72-85)
2. List a sub-issue that is closed with no answer as "closed with no answer". Run a second scoped search with is:closed, because 4b makes it unclear and 4c-2 holds the plan until it gets an answer. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:137)
3. Count an existing answer only from OWNER/MEMBER/COLLABORATOR or from the PO. Add a line saying that the PO's answer counts only for a member or collaborator, or for a login in the group's PO logins. (evidence: questions.mjs:161; docs/plans-dashboard.md:745, :749)
4. In D3: remove or refuse "<!--" in the PO's note, and put each note line after a "> " quote prefix, so that no note line becomes a second answer token. Add this to the text test. (evidence: questions.mjs:67-69, :74, :183)
5. In D4: close a sub-issue only after its comment posted; a failed post leaves the issue open. (evidence: plan line 47; 4b D8)
6. Narrow the description trigger "my open questions" (for example "my open PO questions"), because the skill is linked into every project. (evidence: scripts/setup-claude.sh:64-67)
7. Add is:issue (and is:open) to the D2(b) in:comments search. (evidence: plan line 45)
8. In Harness constraints, name the check that GitHub search finds the marker inside the HTML comment, with the sub_issues list of the named tickets as a fallback. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:32)
9. In Reference implementation, name merge-parent only as the pattern for the text test, because the skill itself has allowed-tools and a script. (evidence: test/merge-parent-skill.test.mjs:11-15)

ADD THESE EDGE CASES:
- No repo named: ask, never search all of GitHub.
- A question body or comment by a CONTRIBUTOR/NONE author: ignore it.
- A sub-issue closed with no answer: show it.
- An answer on a later line, a quoted answer, or an answer in a code block.
- A note with "<!--", or a note line that starts with <n><letter> or with an id.
- A failed post: do not close that issue.
- The PO is not a member and not in the PO logins.
- Someone answers between the list and the post.

Do not change anything the validation did not flag.
```
