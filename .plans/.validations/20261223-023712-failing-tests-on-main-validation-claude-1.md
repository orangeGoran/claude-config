**Validation round:** 1

## Plan validation: 20261223-023712-failing-tests-on-main.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Consistency sweep] The plan fixes `rmSync()` on a symlink only in `ship.selftest.mjs`, and does not name the sibling uses — `apps/ab-test/judge.mjs:127` (`if (nameExists(file) && lstatSync(file).isSymbolicLink()) rmSync(file);`, then `writeFileSync(file, text)` at :128) and `apps/dashboard/features/test-workers/routes-snapshot.test.mjs:160` (`rmSync(link)`, then `symlinkSync(other, link)`) — `writeBelow()` in `judge.mjs` promises never to write through a symlink that leads out of the copy, and `nameExists()` at :100 covers dangling links on purpose. If the plan's root cause is right, on that Node a dangling link stays and `writeFileSync()` writes through it, outside the copy. AGENTS.md (Code rules) says: search sibling code for the same defect, and fix it or report it. The link of `routes-snapshot.test.mjs:160` is not dangling (its target `root` exists), so it is probably not affected — Name both places in the plan. For `judge.mjs:127`, either add a small step (`unlinkSync`) with its test, or list it as a reported follow-up.
- [Discrepancy] Context says that `origin/sprint/night-1223` and `origin/main` are the same commit `26987a12` — `origin/sprint/night-1223` is now `44c252fc`; its diff to `26987a12` holds only 3 files below `.plans/`. Local `main` is `4c0a8170`, which also changes `apps/dashboard/page/js/shell/scope.js`, `apps/dashboard/test/dashboard-scope-mute.test.mjs` and `docs/plans-dashboard.md` — The test results still hold for the sprint base, because no code changed there. Say "measured on `26987a12`" and drop the present-tense "are the same commit".
- [Discrepancy] The "Chat timing" root cause says that `chatLandWatch()` removes a landed block "only at its next look" — `apps/dashboard/routes/history.mjs:236` also calls `chatLanded()` on each history read — The race is still real: the fake claude writes the log before stdout (`apps/dashboard/test/dashboard-helpers.mjs:103-105`), so the history read of line 116 can come before the block is in `landing`, and lines 117 to 139 read no history again. Correct the sentence.
- [Docs] `apps/dashboard/features/telegram/poll.mjs:56` has the same stale text as the doc line of step 9 ("the dash ledger lines with no ledger file"), from the same commit `d72eb459` — The plan says "one stale line in the docs" and does not name this comment — Report it as left out, or fix it. A change to `poll.mjs` is a server file, so then the "no restart is needed" lines of the plan change too.
- [Not verified] "On the worker, `rmSync()` returned with no error and did not remove the dangling link" is read from the `EEXIST` of the next call. This review ran nothing on the worker. The Node version of the worker is not in the plan — Add the worker's Node version when the run output has it. `unlinkSync()` is correct on every Node version, so the fix does not depend on it.
- [Not verified] The run counts (172/169/3 and 95/93/2) and "pass now" for the other tickets come from the plan's own runs; this review ran no tests.

### Edge cases the plan should address

- A dangling symlink at a hidden test path in `writeBelow()` on the worker's Node — the write can land outside the copy (see the first concern).
- No worker takes step 8 — the plan already covers this (Harness constraints: the report says so under Open items).

### What was checked and holds

- `renderProjectChatDetail()` (`apps/dashboard/features/settings/panel.js:76-85`) gives exactly the strings of step 1: the escaped `title` attribute, the escaped heading, `data-arch="1"` with "Archive chat", `data-arch="0"` with "Unarchive". `34095464` removed the client name and the subtitle on purpose.
- The card text of step 3 is what `statusText()` (`status-text.mjs:65-68`) and `cardHtml()` (`telegram.mjs:123-136`) give: `NEEDS YOU` has no colon, so it is no section head and gets no bold and no empty line. The link has the form `/open?checklist=cd-tg">Open</a>` (`poll.mjs:63`).
- No race between the reply and the card: `chat-actions.mjs:68` removes the ask file before the message goes to claude, and the test waits for that message before it sends `/status`.
- Step 5 cannot pass too early: the turn is over (`busy` false) before it, so the first block was already in `landing`.
- `rmSync(path.join(root, 'src/link'))` is in the template exactly twice (lines 158 and 246). The repo copy is identical to the template today, and no root test runs the repo copy.
- `check-slot.mjs one` takes several files. The lane check gives the same lane and reason as the header.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (two wording errors above)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (no exported symbol changes)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38` and `:53`; no deny rule matches)
- [x] Release note step present

```
Update the plan at .plans/20261223-023712-failing-tests-on-main.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Name the sibling uses of rmSync() on a symlink. For apps/ab-test/judge.mjs:127, add a small step (unlinkSync, with a test) or list it as a reported follow-up; say why routes-snapshot.test.mjs:160 is not affected. (evidence: apps/ab-test/judge.mjs:127-128, apps/dashboard/features/test-workers/routes-snapshot.test.mjs:160)
2. In Context, say that the test runs were measured on 26987a12, and drop the claim that the sprint branch and main are the same commit. (evidence: origin/sprint/night-1223 is 44c252fc)
3. In the "Chat timing" root cause, say that a history read also removes a landed block, and that no history read comes between the first answer and the late message. (evidence: apps/dashboard/routes/history.mjs:236)
4. Report the stale comment of statusCard() as left out, or fix it and then correct the restart lines. (evidence: apps/dashboard/features/telegram/poll.mjs:56)
5. Add the Node version of the Linux worker to the ship self-test root cause when the run output has it, and mark the rmSync() behavior as an inference from the EEXIST.

ADD THESE EDGE CASES:
- A dangling symlink at a hidden test path in writeBelow() of apps/ab-test/judge.mjs, on the Node of the Linux worker.

Do not change anything the validation did not flag.
```
