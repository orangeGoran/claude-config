# Plan: Fix the tests that still fail on main

- **Base**: sprint/night-1223
- **Tickets**: #455, #387, #428, #430
- **Sprint**: night-1223
- **Lane**: full (R6 risky path: skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs)

## Goal

Make the test files that #455, #387, #428 and #430 name pass on every computer that runs the test line, so a red test means a new defect again. Only what still fails, or has a proven race, is in this plan.

## Context

- Parent plan sections: None. This is repair work for sprint `night-1223`.
- Two runs of the named test files on 2026-12-23, both on commit `26987a12`, which was then the tip of `origin/sprint/night-1223` and of `origin/main`. Both branches can move on after that; the run starts from the sprint tip of its own time. Run 1: all 13 files, on a Linux test worker: 172 tests, 169 pass, 3 fail. Run 2: 5 of the files, on this Mac (`CHECK_SLOT_NO_REMOTE=1`): 95 tests, 93 pass, 2 fail.

| Ticket | Named test | Result now |
| --- | --- | --- |
| #455 | `conductor-pure-conductor.test.mjs` "introText: names the group…" | passes: nothing to do |
| #455 | `page-modules-b.test.mjs` "project chat detail escapes names…" | **fails** in both runs |
| #455 | `conductor-conductor-settings.test.mjs` "e2e: DASH_NO_NOTIFY…" | **fails** in both runs |
| #387 | the 3 stale asserts (`dashboard-scope-page`, `dashboard-page-checklist`, `dashboard-project-chat`) | pass: fixed by `eb5c241a` (PR #429) |
| #387 | the 3 timing failures of `dashboard-chat.test.mjs` | pass in both runs; they failed again under load on 2026-12-22 (PR #463). The race is in the test and is still there |
| #428 | the 6 stale tests | pass: fixed by `eb5c241a` (PR #429) |
| #428 | another test of a named file: `test/ship-script.test.mjs` "ship script renders with its self-test…" | **fails** on the Linux worker, passes on this Mac |
| #430 | `features.test.mjs` "feature imports outside their folders are listed" | passes: nothing to do |

Root causes:

- **Status card.** `d72eb459` replaced the `/status` text with the short owner card of `statusText()` in `features/telegram/status-text.mjs`. The first line is now `cd-tg · status · HH:MM` and no line lists the projects of the group. The test waits for `<b>cd-tg · status</b>` and `cd-tg-api, cd-tg-web`, which never come, so it times out after 60 s. The production code works as intended.
- **Chat head.** `34095464` removed the client name (it was only in the hover text) and the "Question / New plan" subtitle from `renderProjectChatDetail()` on purpose; its comment says that the project pill is in the chat header below. The test still wants the client name, `New plan` and `Question`.
- **Chat timing.** `dashboard-chat.test.mjs` sends `late answer` and then waits for any item in `landing`. The server removes a landed block only at its next look at the transcript (`chatLandWatch()` of `chat-session.mjs`, every 200 ms, or a history read through `chatHistory()` of `routes/history.mjs`), so under load the first answer (`answer: why the service?`) can still be there, and the test reads the wrong item. This is the exact failure that #387 shows. The tests "Stop ends…" and "Run in background…" use the same plan chat and failed in the same runs as this test (PR #460, PR #463); a stopped first test leaves its chat session open for them. So they are treated as results of the first failure, which is an inference and not a proof.
- **Ship self-test.** The case "commit records a changed symlink target" of `ship.selftest.mjs` makes a link to the missing file `old`, removes it with `rmSync()` and makes it again. Seen: on the worker, `symlinkSync()` failed with `EEXIST` right after an `rmSync()` that threw no error; on Node v24.21.0 of this Mac the link goes away. Inferred: `rmSync()` of the worker's Node does not remove a dangling link (its Node version is not in the run output). `unlinkSync()` removes the link itself and does not look at its target.

Decisions taken for this plan: see **Decisions taken for the owner**. Open decisions this plan does not take: None.

## Decisions taken for the owner

- **The two stale tests follow the page and the card, not the other way round.** Both texts were changed on purpose in their own commits.
- **The chat race is in this plan although the test passes now.** The ticket names it, the last failure is one day old, and the cause is visible in the test.
- **The ship self-test is in this plan.** It is in a file that #428 names and it fails on the test workers, so each gate that runs there is red.
- **One stale line in the docs goes with the status card.** `docs/plans-dashboard.md` still says that `/status` gives the `dash ledger` lines: the same change (`d72eb459`) made it wrong.
- **The stale comment above `statusCard()` in `features/telegram/poll.mjs` stays out.** It still says "the dash ledger lines". It is only a comment in a server file, and a change there would make this test-only plan need a dashboard restart. The run lists it under Open items.
- **`writeBelow()` in `apps/ab-test/judge.mjs` stays out.** It removes a symlink with `rmSync()` too, but it is production code of a hand-run tool and no named test fails there: follow-up #469, not planned.
- **#413 is not on the Tickets line.** Its two tests are in the 13 files and pass now; no work is left for it.

## Hard rules

- **Restart after dashboard changes.** Not touched: no server, page or feature runtime file changes, only tests, one doc and one template self-test. No restart is needed.
- **No npm dependencies.** Kept: only `node:fs` functions.
- **Public repo: no private data.** Kept: the tests use `<b>"Ana"</b>`, `example.test` and the made-up group `cd-tg`.
- **Global rules affect every project.** The template `ship.selftest.mjs` of the global skill changes, so other projects get it with their next bootstrap upgrade. It is a test fix with no project value.
- **Never stop processes by name.** Not touched: the tests keep `stop()` and `killRelay()`.
- **Tests for logic changes.** The change is in tests; no logic changes.
- **Docs: current state only.** The one changed doc line describes the card of today, with no history.

## Contracts

None.

## Reference implementation

- Closest existing pattern: `eb5c241a` (PR #429), which made stale tests match the current code; and the `until()` wait for the live context size in `dashboard-chat.test.mjs` (issue #322), which waits for the exact state before it reads it.
- Files read: `apps/dashboard/test/page-modules-b.test.mjs` (lines 1–175), `apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs` (lines 1–175), `apps/dashboard/features/telegram/status-text.mjs` and `status-text.test.mjs` (end to end), `apps/dashboard/features/chat/dashboard-chat.test.mjs` (lines 1–400), `FAKE_CLAUDE` in `apps/dashboard/test/dashboard-helpers.mjs`.
- Mirror: the "live context size" `until()` → the new "first answer left the live area" `until()`; the block checks of `status-text.test.mjs` → the status card wait of the e2e test.
- Deviations: None.

## Affected files

- `apps/dashboard/test/page-modules-b.test.mjs` — modified: the chat head test checks the escaped title and the Archive and Unarchive buttons
- `apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs` — modified: the status card wait uses the text of the current card
- `apps/dashboard/features/chat/dashboard-chat.test.mjs` — modified: waits for an empty live area before the late answer
- `skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs` — modified: removes a symlink with unlinkSync
- `.claude/scripts/ship.selftest.mjs` — modified (owner, by hand): the repo copy of the template
- `docs/plans-dashboard.md` — modified: the line about the status command of Telegram
- `changelog.d/20261223-failing-tests-on-main.yaml` — new: the release note

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider.

## Breaking changes

None.

## Steps

1. `apps/dashboard/test/page-modules-b.test.mjs`, test "project chat detail escapes names and distinguishes archived chats": give the first chat the title `<b>"Ana"</b>` and drop its `client`. Check that the HTML of `detail` has `title="&lt;b&gt;&quot;Ana&quot;&lt;/b&gt;"` and `>&lt;b&gt;&quot;Ana&quot;&lt;/b&gt;</h2>`, has no `<b>`, and has `data-arch="1"` with `Archive chat`. For the archived chat, check `data-arch="0"` with `Unarchive`, and no `Archive chat`. Remove the checks for `New plan` and `Question`. Rename the test to "project chat detail escapes the title and distinguishes archived chats".
2. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/test/page-modules-b.test.mjs`.
3. `apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs`, test "e2e: DASH_NO_NOTIFY…": the last `until()` waits for a body whose text starts with `<b>cd-tg · status · ` and includes `NEEDS YOU\n- Nothing right now` and `/open?checklist=cd-tg">Open</a>`. The middle part proves that the card reads the live state: the Telegram reply just before it closed the owner question. Change the comment above it to "/status gives the short status card of the group; the reply closed the owner question".
4. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs`.
5. `apps/dashboard/features/chat/dashboard-chat.test.mjs`, test "the chat continues the plan's session live…": before the `send({ text: 'late answer' })`, add `await until(async () => !(await chat()).landing.length, 'the first answer to leave the live area');` with a one-line comment (the live area drops a landed block at its next look, so an old answer can still be there under load, issue #387). Change nothing else in the file.
6. Run `node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/dashboard-chat.test.mjs`.
7. `skills/bootstrap-project/templates/core/dot-claude/scripts/ship.selftest.mjs`: add `unlinkSync` to the `node:fs` import, and use `unlinkSync(path.join(root, 'src/link'))` in place of `rmSync(path.join(root, 'src/link'))` in both cases that remove `src/link` (the tree mark case and "commit records a changed symlink target"). Leave the other `rmSync` calls.
8. Run `node .claude/scripts/check-slot.mjs one test/ship-script.test.mjs`. Its first test renders the template and runs the self-test.
9. `docs/plans-dashboard.md`, the line that starts with `` `/status <group>` ``: say that it gives a short status card (when the next first change is expected, what needs you, the running plans, the queue, what is done and the settings) with Open. Keep "Other text gives the help."
10. Add `changelog.d/20261223-failing-tests-on-main.yaml` with `/changelog-entry`: `kind: fixed`, `audience: internal`, `scope: tests`.
11. (owner, by hand) Copy the template `ship.selftest.mjs` of step 7 over `.claude/scripts/ship.selftest.mjs`, or take the next bootstrap upgrade of this repo. The run lists this under Open items. No test of `npm test` reads the repo copy, so the gate does not wait for it.

## Tests

### Unit tests

- `page-modules-b.test.mjs`: a title with HTML and a double quote shows escaped in the heading and in its hover text; an open chat has Archive, an archived chat has Unarchive. It fails when `esc()` or `escA()` goes away, or when the two buttons are swapped.
- `test/ship-script.test.mjs`: the rendered ship self-test passes, also on a Node whose `rmSync()` leaves a dangling link.

### End-to-end tests

- `conductor-conductor-settings.test.mjs`: a Telegram `/status cd-tg` gives the status card of the group, with the owner question closed by the reply before it. It fails when the command, the card or the closing of the question breaks.
- `dashboard-chat.test.mjs`: the late answer check reads the late answer, never the answer before it.

### Harness constraints

- The `rmSync()` defect shows only on the Node of the Linux worker. On this Mac the ship self-test passes with and without step 7, so a revert check on a Mac proves nothing there. The proof is the worker run in **Context** (red) and a run of step 8 that check-slot sends to that worker (green). When no worker takes the part, the report says so under Open items.
- The chat race needs load, so a revert check of step 5 on an idle computer also passes. The proof is the code: the live area is empty before the late message goes out.

### AI output

None.

## Browser test

None — no screen, server or page file changes.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/page-modules-b.test.mjs apps/dashboard/features/conductor/conductor-conductor-settings.test.mjs apps/dashboard/features/chat/dashboard-chat.test.mjs apps/dashboard/features/conductor/conductor-pure-conductor.test.mjs test/ship-script.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/sprint/night-1223
node .claude/scripts/changelog-validate.mjs --base origin/main
```
