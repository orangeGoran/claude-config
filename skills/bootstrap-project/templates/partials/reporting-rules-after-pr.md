@@IF MOD_DECISION_SHEET@@
- **When the evidence changes after the PR opened** (a new test result, a fix, a new browser-test report), rebuild the decision sheet and update the PR body and the run report. Each line of the sheet (for example "Browser test") must match the PR body. A rebuild keeps each box that a chat follow-up ticked (`fixed in <sha>` or `answered: …`), ticked, with its note; read those boxes from the live PR body (`gh pr view <number> --json body --jq .body`), not from the sheet file. A chat follow-up outside `/pr-feedback` ticks boxes as `AGENTS.md`, Git, "Follow-ups on an open PR" says; it does not rebuild the sheet.
@@END@@
@@IFNOT MOD_DECISION_SHEET@@
- **When the evidence changes after the PR opened** (a new test result, a fix, a new browser-test report), update the PR body and the run report, so they show the current state.
@@END@@
