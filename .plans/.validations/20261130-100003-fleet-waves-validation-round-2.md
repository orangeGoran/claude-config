# Validation round 2: 20261130-100003-fleet-waves.md

- Claude (plan-validator): ON — `-validation-claude-2.md`, APPROVE WITH CHANGES
- Codex: ON — `-validation-codex-2.md`, NEEDS REWORK
- Regressions from step a (diff of pre-round-1 → pre-round-2): one, found by both validators (F1 below): the round 1 adoption rule broke the "upgrade PR #n is open" case. Fixed this round.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B2 | An open PR of the same `renderHash` from before the wave is never adopted (time rule) → timeout, blocked canary | VALID, REGRESSION of round 1 F3 (`server.mjs` `bootstrapUpgrade()` answers "PR open" only for an older run) | Rule (a): an open `pr` run with `hash === renderHash` counts with no time bound; unit + e2e; the e2e older-templates case uses another `hash` |
| F2 | Codex B3 | Retry inside the 5 s slack re-adopts the failed run | VALID | `skipRun` = the failed run's `runId` (phase 2 field); unit test |
| F3 | Codex B4 | `run.error` stored and shown unredacted (`upgrade-run.mjs` `upgrade()` catch writes `e.message`) | VALID | `redact()` on every status/command text; e2e case |
| F4 | Codex B1 | A bad fleet file is replaced by a baseline | VALID | `loadFleet()` gives `{ bad: true }`; the fleet stops, GET/POST say why; e2e case |
| F5 | Claude S1 | 100002 guard is `mutedNow(proj.name)`, test regex `/notifyMac\((?!proj, \|voice, )/` | VALID (`.plans/20261130-100002-mute-per-project.md` lines 24, 63, 158) | Context, Breaking changes; `FLEET_PROJ` name `(fleet)` (not a `safeName()`) |
| F6 | Claude S2 | Fleet server env keeps `DASH_NO_NOTIFY: '1'` | VALID (`watcher.test.mjs` `envFor()`, `mainEnv()`) | Env as `mainEnv()` |
| F7 | Claude S3 | Fake script reads the hash from env fixed at server start | VALID | Reads a file the test writes |
| F8 | Claude S4 | "already live" canary reset starts a second project when the live run is the owner's | VALID | Stays `starting` when no status or the wave's templates; reset only for older templates |
| F9 | Claude S5 | Baseline write on a missing file calls `fence()` with the watcher off | VALID | `writeFleet()` without fence for every action write when not holder |
| F10 | Claude S6 | "when it gives a promise" clause contradicts the rule | VALID | `startBootstrapCollect()` is synchronous; step 0 checks it |
| F11 | Claude S7 | `ownRepo()` per project per drawer reload | VALID | `lastSelf` from the tick |
| F12 | Claude S8 | Ignored files change the hash but not the ready check | VALID | `status --porcelain --ignored` |
| F13 | Claude S9 | `post()` already shows `output` | VALID (`app.js` `post()`) | Handler shows nothing more |
| F14 | Claude S10 | A member removed from the registry → `bootstrapUpgrade(undefined)` | VALID | `skipped`, "not registered any more" |
| F15 | Codex S1 | Step 0 checks names only | VALID | Step 0 reads the merged functions and checks answers and fields |
| F16 | Codex S2 | Harness: tpl hash vs real render inputs | VALID | Harness constraints explain both sources |

Findings only one validator raised: Codex F2, F3, F4, F15, F16; Claude F5–F14.

## Validation response

16 findings, all valid, applied to the plan. One was a regression of round 1 (F1), raised by both. No owner decision was needed. Round 2 is the last round (`--max-rounds 2`), so step e checked the edits.

## Final edits check

`diff -u .plans/.validations/20261130-100003-fleet-waves-pre-round-2.md .plans/20261130-100003-fleet-waves.md` read hunk by hunk.

- Propagation checked: the adoption rule (Decisions, Contracts `skipRun`/`runId`, step 1 `memberState`, step 6 start answers, step 7 retry, unit and e2e tests); the bad-file rule (Decisions, step 4 `loadFleet()`, step 5, step 7, `fleetView()`, e2e); `writeFleet()`/`saveFleet()` (Decisions, step 4, step 7, Affected files); the 100002 call shape (Context, Decisions, step 6, Breaking changes).
- Fixes made in this check: Breaking changes line of the 100002 test now quotes its real regex; Affected files names `writeFleet()`.
- Unresolved: none. No step numbers changed, so no cross-reference moved.
