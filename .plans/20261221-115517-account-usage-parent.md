> **Master plan.** This file holds no implementation steps.

# Parent plan: usage per Claude account

The owner signs in with more than one Claude account (the usage pill has "Sign in with another account"), and can switch accounts in the middle of a session. The goal: see how many tokens and dollars each account used, on the Stats page, and see the plan limits of each account in the usage pills.

## Facts (2026-12-21)

- Every Claude transcript since 6 Nov starts with a `session-owner` line (`{"type":"session-owner","accountUuid":…,"organizationUuid":…,"sessionId":…}`), and Claude Code writes it again many times in the session (91,430 such lines in the 2,709 transcripts changed since 10 Dec; a `node` scan of `~/.claude/projects`). The lines after it carry time stamps.
- The transcripts name 3 accounts: account 1 (1,964 sessions, 6 Nov – 18 Dec), account 2 (2,096 sessions, 24 Nov – 21 Dec) and account 3, the one signed in now (753 sessions, 14 Dec – 21 Dec). 661 older transcripts have no `session-owner` line. The account ids stay out of the repo.
- No transcript changed since 10 Dec has two accounts in it yet, so the format after a switch inside a live session is not seen yet.
- `~/.claude.json` `oauthAccount` names only the account that is signed in now (`accountUuid`, `emailAddress`, `organizationName`, `planDisplayName`). A transcript has no email.
- Every line of the chat usage log has a `session`; a line of the Insights run log has no session and no account.

## Owner decisions

- 2026-12-21, 1A: the account of a run and of a chat turn comes from a cached timeline per session (account X from time T), read from the `session-owner` lines of the transcripts. A run is split per session and per switch inside a session.
- 2026-12-21, 2A: the dashboard learns the email, org and plan of an account each time it reads `~/.claude.json`, and keeps them. An account with no known email shows as `Account <first 8 characters of its id>`. No name field.
- 2026-12-21, 3B: the Stats page gets an Accounts panel (runs and chats together, per account) and an Account column in "Most expensive runs". No account chip filter.

## Child plans

1. Usage per account on the Stats page: `.plans/20261221-115518-account-usage-insights.md` (written). The session-to-account timeline, the account split of each run line (run log `v: 3`) and of each chat entry, the learned account names, the Accounts panel and the Account column.
2. Usage pills per account: not written yet
   Scope: keep the 5-hour and weekly reading of each account (key `accountUuid`) in place of one reading for all; the pill popover lists every known account with its last reading and when it was read; a reading of an account that is not signed in shows as old after its reset time. Builds on the account names of plan 1.
   Open decisions: whether the launch gate's usage hold (`quotaHoldNow()`) reads only the signed-in account (expected) or also warns about another account.

## Open decisions

- Codex usage: the Stats page counts no Codex tokens today. Whether Codex sessions get their own account split is not decided and is not part of these plans.
