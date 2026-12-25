# Plan: The global conductor and slot shares between project groups — parent plan

> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

- **Base**: main
- **Parent**: .plans/20261129-172836-conductor-parent.md (item 6, the coordinator above all groups)

## Goal

The owner sees the bigger picture of all project groups and follows the work on the level of epics, not only sprints and plans. An epic is a GitHub parent issue, and its tickets are its sub-issues. One page shows each epic with the state of its tickets. One chat above the group conductors answers questions about it, for example "Where are we with this epic?", and also passes the owner's messages to the group conductors.

All groups also share one computer. Today the run slots go to the plan that asks first. After these plans, each group has a place in one order and a share of the run slots, one merge list shows which PR blocks the most other work, and the owner can let the dashboard merge the PRs of one sprint.

## Example, end to end

1. The groups are `acme`, `beta` and `gamma`, in that order. The limit is 10 runs, so their shares are 6, 2 and 2 slots.
2. Only `acme` has plans that are ready. It uses all 10 slots: 6 of its own and 4 lent ones.
3. Two plans of `beta` become ready. No run is stopped. The next free slot goes to `beta`, and the one after it too. A waiting `acme` plan says `waits for beta: 0 of its 2 slots are in use (slot shares)`.
4. The epic `example/acme-web#100` "Invoice export" has 5 tickets, one of them in the repo `example/acme-api`. The page shows: 2 done, 1 running, 1 waits for the owner (its PR waits for the merge), 1 with no plan yet. A PO question that is a sub-issue of one of these tickets is not a ticket of the epic.
5. The merge list shows that PR first, because two other plans wait for it. The owner checks and merges it. Nothing merges by itself.
6. The owner asks the global conductor chat: "Where are we with the invoice export?" It answers: "2 of 5 tickets are done, 1 runs. `#103` waits for your merge, and two plans wait for it. `#105` has no plan yet."
7. The owner asks: "Which epics did not move this week?" It answers: "`example/beta-app#40` "New login": no plan started and no PR merged since 14 December. Its next ticket waits for an answer of the PO."
8. The chat sees that ticket `example/acme-api#61` "Export as CSV" looks like a part of the invoice export but has no epic. It proposes the link. The owner approves it, and only then the dashboard adds `#61` to the epic on GitHub.
9. The owner writes: "Until 15:00 only the demo counts". The chat passes it to the conductors of `acme` and `beta`.
10. `gamma` is a throwaway project. For its sprint `try-out`, the owner set that the dashboard merges the PRs into `sprint/try-out`. The PR from `sprint/try-out` to `main` stays with the owner.

## Decisions taken by the owner (2026-12-23)

- **Q1 A — lent slots come back at the next free slots.** A group gets its lent slots back when runs end. No run is stopped.
- **Q2 — use all slots.** The limit for the whole computer does not change. The shares divide the limit that is set, and they still work when it changes. A share counts only when runs of other groups wait. Free slots are always lent, and one group alone can use all slots.
- **Q3 B — the global conductor chat gets built too.** It does not wait for a test of the page.
- **Q4 A, with a setting per sprint — the owner merges by default.** The owner can set for one sprint that the dashboard merges its PRs, for example for a throwaway project. The setting stays, it is off by default, and only the owner sets it (owner answer of 2026-12-23, 4A with a setting per sprint).
- **The purpose of the chat is the bigger picture.** The owner asks the global conductor chat for the status over all groups and follows the work on the level of epics, not only sprints and plans. To pass on messages is its second function.
- **An epic is a GitHub parent issue.** Its tickets are the sub-issues, also from other repos.
- **The owner keeps the check before each merge** and accepts that wait. The merge list only shows what blocks the most other work.

## Decisions taken by the conductor (2026-12-23), not owner answers

- **(a) Start values.** With a limit of 10, the first, second and third group get 6, 2 and 2 slots, in that group order, and the owner can change them in Settings. The form of the setting follows a changed limit: plan 1 uses weights.
- **(b) The order of the plans** is the list below. The epic data is its own plan 2a before the page (lead, 2026-12-23, from the code check below). Plan 2a needs no other plan and can run at the same time as plan 1. Plan 2b shows the epics of 2a and the shares of plan 1, plan 3 reads the facts of 2a and 2b, and plan 4 needs none of them.
- **(c) The limits of plan 4.** The dashboard merges only into `sprint/<name>`, never into the base branch, and only with green checks, no conflict and no open question. The PR from the sprint branch to the base branch stays with the owner. Only the owner changes the setting, not a conductor.
- **(d) The epic view.** The page shows each epic with its tickets as done, running, waits for the owner, and no plan yet. The chat gives the reason with each answer. It proposes a missing link between a ticket and an epic, and GitHub changes only after the owner approves it.
- **(e) A fifth state (Q1 A).** A ticket that has a plan but fits none of the four states shows as "planned, waits", with the reason: its plan waits for a slot, its run failed, or it waits for the PO. "Waits for the owner" then shows only what the owner must do.
- **(f) When a ticket is done (Q2 A).** A ticket is done when all its plans are merged, or when its issue is closed as done. While the issue is open, it gets the note "still open on GitHub".
- **(g) Movement of an epic (Q3 A).** A new plan, a started run, an opened or merged PR, or a closed ticket. Comments and edits do not count.
- **(h) The PR from the sprint branch to the base branch (Q5 A).** It stays with the owner, also in a sprint with the merge setting. This confirms (c), and the owner was told.

## What the dashboard reads today (code check, 2026-12-23)

- **No epic data.** `listSubIssues()` in `apps/dashboard/routes/gh-lists.mjs` reads the sub-issues of one ticket, also those from other repos. The watcher calls it only for tickets that a plan names, at most 20 per project, and `readTicket()` keeps only the PO questions. `ask-po` calls it to find questions that it already posted. No code looks for a parent issue, and the read has no title and no closing time.
- **The PO questions are sub-issues too.** `dash ask-po` and the finish step of a run (`/skill-6-finish`) make each question a sub-issue of the ticket, with the marker `<!-- po-q … -->` (`parseMarker()` in `features/checklist/questions.mjs`). So a normal ticket with one question looks like an epic on GitHub, and the sub-issue counts of GitHub include the questions.
- **The sprint tracking issues are no parents.** `features/sprints/issue-sync.mjs` makes a normal issue with the marker `<!-- shipyard-sprint … -->` and links its tickets only as text. A person can still link one by hand, so the marker must be checked.
- **GitHub gives what is missing.** The issue list of a repo has `sub_issues_summary` (the number of sub-issues) and `parent_issue_url` for each issue. One list read per repo finds the parent issues and the tickets with no parent; one more call per parent gives its sub-issues.
- **Real numbers.** The repos of all groups had 736 open issues on 23 December 2026. 40 of them were parent issues: 35 had only PO questions, and 5 were real epics with 19 tickets together. Two PO questions had no good marker, only the title; without the title rule, two normal tickets would show as epics. No epic had a ticket from another repo yet. So the first page is almost empty until more tickets get an epic, and the proposed links of plan 3 are important.

## Plans, in order

1. **Group order and slot shares in the launch queue** ([#484](https://github.com/orangeGoran/claude-config/issues/484)) — `.plans/done/20261223-143555-group-slot-shares.md`. One group order with a weight per group in Settings, one share check for every automatic start (the launch line, the watcher starts, the resumes after Pause all and after a usage limit), and the reason on each waiting row.
2. **The epics and the page for all groups.** Two plans, because the page has nothing to show without the data:
   - **2a — The epic data** — `.plans/done/20261223-150046-epic-data.md`. The dashboard that holds the watcher lock reads the open parent issues of the repos of all groups and their sub-issues, and gives each epic with its tickets and their states as facts for the page and the chat.
     - What counts: a parent issue with at least one sub-issue that is not a PO question. A sub-issue with the `po-q` marker, or with the title that `ask-po` and the finish step write (`PO question <id>: …`), is no ticket. An issue with the `shipyard-sprint` marker is no epic and no ticket.
     - The counts come from the filtered list, never from `sub_issues_summary`.
     - The state of a ticket comes from its plans in all groups (`planRows()` and `planStep()` in `core/groups.mjs`) and from its GitHub state. An issue that was closed as not planned is not done work.
     - A ticket in a repo that is not in the dashboard shows only its GitHub state. An epic shows one time, also when its tickets are in two groups. When GitHub gives fewer sub-issues than its count says, the epic says that some tickets cannot be read.
     - It also gives the time and the kind of the last movement of each epic, and the open tickets with no epic. A failed read keeps the old facts and shows their age.
   - **2b — The page for all groups with one merge list** ([#486](https://github.com/orangeGoran/claude-config/issues/486)) — `.plans/done/20261223-234650-all-groups-page.md`. The main part is the list of the epics: each one with its tickets as done, running, waits for the owner, and no plan yet, and the reason on each ticket that waits. Below it: per group its sprints, its runs, its used and owned slots, and what is blocked.
     - The merge list has the open PRs of all groups that wait for the owner. The PR that the most other plans wait for is first, with that number; then the oldest first. Two PRs of one group never go against the order that its conductor saved (`dash merge-order`), because that order can have a technical reason.
     - The list only shows. It sends no reminder and merges nothing. The only action is the merge that the PR view has today.
3. **The global conductor chat** ([#487](https://github.com/orangeGoran/claude-config/issues/487)). One chat above the group conductors. It does not plan, push, launch or merge. Three plans, because the chat is useful as soon as it answers, and the two other parts each change something outside it. 3b and 3c both need 3a and can run at the same time.
   - **3a — The chat answers from the facts** — `.plans/done/20261224-000105-global-conductor-chat.md`. The bigger picture: it answers from the facts of 2a and 2b, for example "Where are we with this epic?" and "Which epics did not move this week?", always with the reason and with links. It says how old the facts are, and it says when it does not know. It can only read, and a hook enforces that.
   - **3b — The proposed links as cards** — `.plans/20261224-074316-global-chat-link-cards.md`. The chat proposes a missing link between a ticket and an epic. The proposal is a card with the ticket, the epic and the reason. Only the owner's click on the card makes the change, and the server does it, not the chat (the same way as **Send to conductor** in plan 3g of the conductor parent plan). The server reads the ticket again before the change and refuses when the ticket has an epic now.
   - **3c — Messages to the group conductors** — `.plans/20261224-074255-global-conductor-messages.md`. The chat passes the owner's messages to the conductors of the groups that the owner names, or to all. The server accepts only text that the owner wrote in that turn, so a text from GitHub can never become an instruction to a conductor.
4. **The merge setting per sprint** ([#488](https://github.com/orangeGoran/claude-config/issues/488)) — `.plans/20261223-234251-sprint-auto-merge.md`. The rules are in (c) above. It needs none of the other plans and can move earlier.
5. **The slow slot check** ([#485](https://github.com/orangeGoran/claude-config/issues/485)) — `.plans/20261223-234508-fast-slot-check.md`. The gate asks for each finished plan that still has a worktree if a run is live, one after the other, and each question starts its own `ps`. On 23 December 2026 that was 574 plans and 65 to 129 s; asked together they share one `ps` and take less than 1 s. The bootstrap worktrees are not the cause: they have no plan, so the gate never asks for them. The plan waits for plan 1, which moves the same code to a new file.

## Open decisions

None now.
