# Decision policy

TLDR: the owner's standing answers for the decisions of a pipeline run. `skill-auto-pipeline` and the decision sheet read this file. A run never edits it. To change it, change `policy` in `.claude/bootstrap.json`, then run `/bootstrap-project --upgrade`.

## Project values

@@IF HAS_PO@@
- Product owner (PO) on GitHub: `@@POLICY_PO@@`. A product question goes to the PO as a sub-issue of the plan's ticket, with the PO as assignee.
@@END@@
@@IFNOT HAS_PO@@
- Product owner (PO) on GitHub: none (`policy.po.assignee` is empty). A product question stays in the decision sheet of the PR.
@@END@@
@@IF HAS_BACKEND_ROUTE@@
- Backend issues: repo @@POLICY_BACKEND_REPO_MD@@, labels @@POLICY_BACKEND_LABELS_MD@@, assignee @@POLICY_BACKEND_ASSIGNEE_MD@@, board @@POLICY_BACKEND_BOARD_MD@@, Status column @@POLICY_BACKEND_STATUS_MD@@.
@@END@@
@@IFNOT HAS_BACKEND_ROUTE@@
- Backend issues: none (`policy.backend.repo` is empty). A backend gap stays in the decision sheet of the PR.
@@END@@

## The kinds

Find the kind of each decision in this table, from the top row down. The first row that matches decides. A "Needs you" item stays open for the owner: the run picks no option for it. A "Decided by policy" item is ticked, with its rule and the state of its action.

| Kind | When | Action of the run | Sheet section |
| --- | --- | --- | --- |
| `open decision` | The question is an open decision of the parent plan, or a value that an external spec or a contract must define, and the plan gives no explicit answer for it (a plan that only names the decision does not answer it) | Ask the owner | Needs you |
| `ticket against plan` | The text of the plan's ticket and the plan say different things, also about a choice that the plan answers | Ask the owner | Needs you |
| `decided in the plan` | The plan gives an explicit answer: a bullet of `## Decisions taken for the owner` (not one that ends with `Decided by policy: <kind>.`), a decision of the `@@PLAN_CONTEXT@@` section, a step that states the choice, or an owner answer line `Decided by the owner.` | Do what the plan says, also when that is not option A | Decided by policy, as `Decided in the plan: <choice>` |
| `access or security` | The plan does not name it, and the run added or changed who can do what (an access check, a permission, a role, a public endpoint, a rate limit, a secret), or an open question has an option that would do so; or a security check misses a fact (also each item of the report's **Security: needs validation** block) | Ask the owner | Needs you |
| `production data` | The plan does not name it, and the run added data loss, a deletion or a migration in production (for example a dropped column, an `UPDATE` backfill, `NOT NULL` on an existing column), or an open question has an option that would do so | Ask the owner | Needs you |
| `oscillating loop` | A review finding undoes an earlier fix of the same code | Ask the owner; change no code | Needs you |
| `deferred finding` | A valid finding that the review loop left open (the loop cap, no clear fix), a test-review item that `--fix` did not fix, or open browser-test findings | Fix it in one more round, with scoped tests and a revert check | Decided by policy |
| `product choice` | A UI, product or accessibility choice, or a behavior change for existing users, also when the plan is silent about it. Not a breaking change for a customer, a manual deploy step, a new configuration key or a changed default that the plan does not name: those are `no rule` | Ship option A; ask the PO in a sub-issue of the plan's ticket (what, why, A shipped, B), with the PO as assignee | Decided by policy |
| `backend gap` | The app needs data or behavior that the API does not give | Open a backend issue with the project values above | Decided by policy |
| `older defect` | A defect in code that this branch did not cause | Fix it when the fix is small and in a file that the PR changes; else open a follow-up ticket | Decided by policy |
| `release coupling` | This PR needs another PR first (for example a backend PR) | State the rule in the PR, and post one for-information line on the plan's ticket; do not ask | Decided by policy |
| `choice nobody planned` | A code convention where the plan is silent, or one side of a merge conflict. Not a breaking change for a customer, a manual deploy step, a new configuration key, a changed default, or a place where the plan and the code do not match: those are `no rule` | Keep what was built (option A) | Decided by policy |
| `no rule` | Every other decision, for example a breaking change for a customer, a manual deploy step or a new `.env.example` key that the plan does not name, or a required browser test that did not run | Ask the owner | Needs you |

A Decided by policy item whose action the run has not done ends with `action: open (<what>)`. A done action ends with its link, or with `action: done (<what>)`.
