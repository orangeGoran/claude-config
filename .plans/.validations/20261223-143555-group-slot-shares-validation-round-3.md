**Validation round:** 3 (one round, `--max-rounds 1`; reason: PR #480 and PR #481 are merged into `main`)
**Target:** .plans/20261223-143555-group-slot-shares.md, checked against `c581e37d`
**Validators:** Claude ON (NEEDS REWORK), Codex ON (NEEDS REWORK)

Regressions from the previous round: none (first round of this run).

| F# | Raised by | Severity | Verdict | Action taken |
| --- | --- | --- | --- | --- |
| F1 | Claude, Codex | Blocking | VALID | `refreshOrder()` reads `goUnfetched` (`watcher.mjs:662`) and `watchProject()` writes it (`:549`, `:553`). Step 8, the Wiring row, Affected files: `startReadyReader(ctx)` gives both. Test in `routes-watcher.test.mjs`. |
| F2 | Claude | Blocking | VALID | A plan in line can have `launch.held` (`features/launch/routes.mjs:566-569`, `:658`). Rule 2, step 2: such a plan is not ready. Unit case and server test. |
| F3 | Codex | Blocking | INVALID | The `FEATURE_PAGES` rule is for the page (`page/js/main.js`). A feature page file imports another feature directly today: `features/palette/palette.js:1`, `:5`, `:6`. `KNOWN_USES` in `test/features.test.mjs` is the documented place for it, and step 16 adds the pair. The plan names the deviation. |
| F4 | Codex | Blocking | INVALID | The skip ends also when the list of ready plans changes (step 2, `nextHolds`), not only when the count goes up. A ready plan that starts is live, starting or has a run, so it leaves the list, also when another run of the group ends at the same time. |
| F5 | Codex | Blocking | PARTIALLY VALID | True: "the first save" was not exact, because an unchanged card posts nothing. That is how the run limit works in the same form (`features/settings/panel.js:422`). Rule 12 and the decision now say "the first save of a change". No new field and no new save path. |
| F6 | Codex | Blocking | INVALID | Same as F4 of round 2: the shared handler answers a JSON `null` body with 500 for every POST route (`server.mjs:711`, `:714`). The Contracts section says so, and nothing is saved. A change of the shared handler is outside this plan. |
| F7 | Claude | Concern | VALID | The plan view shows `not started: <reason>` (`plan-detail.js:117`, `:149`). Browser test table and the decision corrected. |
| F8 | Claude | Concern | VALID | `features/epics/epics.mjs:70`, `:84` use `slotReason()`. Breaking changes, Browser test and How to verify name it. |
| F9 | Claude | Concern | VALID | Step 7: the share check is directly before `holds.check()`, so it costs no `git fetch`. |
| F10 | Claude | Concern | VALID | Step 8: `watcher.mjs` has 800 lines. |
| F11 | Claude | Concern | VALID | Four test files added to How to verify. |
| F12 | Codex | Concern | VALID | Step 22: plan 2a is built and is in `.plans/done/`. |
| F13 | Claude | Edge cases | VALID | Rule 8 names the go plan with a failed fetch and the hold that is known for `DASH_GATE_FRESH_MS` only. |

Raised by one validator only: F2, F7 to F11, F13 (Claude); F3 to F6, F12 (Codex).

## Final edits check

- Fixed by the lead, read by no validator: step 1 names the sources that the context test reads today and says that the hold checks of the line stay in `routes.mjs`.
- Fixed by the lead, read by no validator: the new server test of a held plan uses a question for the PO, not a paused sprint, because `writeSprint()` writes only to the main HOME (`watcher-helpers.mjs:751`).
- Step numbers, rule numbers and citations in the edited parts are right.
- Lane check: `full (R1 size: 12 files, limit 4)`, as in the header.
- Unresolved problems: none.

Status: READY (round 1 edits self-checked). No validator read the edits of this round.

## Validation response

```
## Validation response — .plans/20261223-143555-group-slot-shares.md

Accepted and fixed:
- F1: startReadyReader(ctx) gives refreshOrder and the goUnfetched map; test added.
- F2: a plan in line with launch.held is not ready; unit case and server test added.
- F7 to F13: plan view, epics consumer, place of the share check, line count, test list, roadmap step, edge cases.

Partially accepted:
- F5: the text now says that the first save of a change writes the file. An unchanged card posts nothing, as the run limit does in the same form.

Rejected:
- F3: feature page files import other features directly (features/palette/palette.js:1, :5, :6); KNOWN_USES records the pair.
- F4: nextHolds() also ends a skip when the list of ready plans changes, and a started plan leaves that list.
- F6: the shared 500 for a JSON null body is the same on every POST route and is stated in the plan.

Status: all blocking items resolved; the edits were self-checked
```
