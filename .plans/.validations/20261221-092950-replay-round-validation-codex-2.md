## Plan validation (codex): 20261221-092950-replay-round.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Path handling] The first pack can fail before creating its destination. `allowedRoot()` requires the path’s real path, but the plan checks `<QA_DIR>/replay` before making that new folder — `.plans/20261221-092950-replay-round.md:94`, `.plans/20261221-092950-replay-round.md:104`; the reference resolves only an already existing script in `skills/browser-usability-test/scripts/run.mjs:19`. Validate a new destination through its existing real ancestor, then create and recheck it; test a destination that does not exist yet.

- [Account isolation] Replay inherits `QA_EMAIL`, `QA_PASSWORD` and `QA_2FA` for entries with an account label — `.plans/20261221-092950-replay-round.md:105`. `pickAccount()` gives inherited email and password precedence over `QA_ACCOUNT` (`skills/browser-usability-test/scripts/profile.mjs:308`), so replay can log in as the wrong account while using the recorded account’s session folder. Clear those credential variables for every entry before setting its recorded account, and test that case.

- [Finding decisions] The last-fix instruction accepts a single `fixed` **step** line as proof that a finding was retested — `.plans/20261221-092950-replay-round.md:118`. A finding can have several steps, and the plan itself requires all of them to pass (`.plans/20261221-092950-replay-round.md:99`). Use the aggregate finding decision from `result.json`, including script-level failures, and clear or mark stale prior results when a replay cannot decide them. Test a finding with both a passing and a broken or failing step.

- [Coverage] Finish runs without `--retest`, although `no replay` is emitted only with that option — `.plans/20261221-092950-replay-round.md:105`, `.plans/20261221-092950-replay-round.md:121`. Scripts are deliberately excluded from the set in some cases (`.plans/20261221-092950-replay-round.md:112`), so Finish can skip those findings or screens and run no agent. Define how Finish identifies and retests every uncovered finding, screen and required width, including excluded scripts; test partial coverage.

- [Evidence] The replay’s log comparison can silently accept missing or untrustworthy evidence. The log is optional and a missing count component becomes zero; only increased counts produce a `log` result — `.plans/20261221-092950-replay-round.md:95`, `.plans/20261221-092950-replay-round.md:97`. The existing skill requires a log for each tested script and says evidence after an auth 429 is unreliable (`skills/browser-usability-test/SKILL.md:81`, `skills/browser-usability-test/SKILL.md:83`). Treat a missing or invalid new log and auth throttling as undecided, with a safe retest path; add tests.

- [Concurrent runs] Every run for the same project and account can pack into the same default `<QA_DIR>/replay/` — `.plans/20261221-092950-replay-round.md:19`, `.plans/20261221-092950-replay-round.md:28`. The existing default is per project and account, not per pipeline run (`skills/browser-usability-test/scripts/lib.mjs:50`). Concurrent or later runs can replace another run’s list and scripts, so its report points at the wrong replay. Give each run an isolated replay location and retain that exact path through Finish and follow-ups; test two runs using the same account.

- [Secrets] The new command prints and persists raw step errors and check messages in `result.json` and `items.json` — `.plans/20261221-092950-replay-round.md:105`. Existing step errors can contain arbitrary exception text (`skills/browser-usability-test/scripts/lib.mjs:612`), while saved browser logs use `redactDeep()` (`skills/browser-usability-test/scripts/log-summary.mjs:207`). Specify redaction before output and every persistent write, including error paths, and test representative secrets and URL queries with fake data.

### Non-blocking concerns

- [Validation] The relative-import rule names `from "./"` and dynamic imports, while the tests also require rejection of a side-effect import, `import "./helpers.mjs"` — `.plans/20261221-092950-replay-round.md:95`, `.plans/20261221-092950-replay-round.md:137`. Make the rule and its tests agree, including supported quote and spacing forms.

- [Cleanup] Killing the Node child alone does not establish that its Chromium descendants have stopped — `.plans/20261221-092950-replay-round.md:105`. Specify and test descendant cleanup by owned process identity without stopping processes by name.

### Edge cases the plan should address

- A finding has one passing step and another broken step, or a previous `fixed` result remains when the latest replay cannot decide it.
- A replay set covers one width of a route but omits another, or omits a script that used explicit credentials.
- A script finishes without a log, receives an auth 429, or replaces an old error with a different error at the same count.
- Two runs use the same project and account at the same time.
- A destination folder does not exist at first pack; a named account is replayed with unrelated credentials in the parent environment.
- A step error or check message contains a token or a URL query containing a secret.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261221-092950-replay-round.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Validate a new pack destination through an existing real ancestor, create it, and recheck its resolved location. Add a first-pack test where the replay folder does not exist. (evidence: .plans/20261221-092950-replay-round.md:94, .plans/20261221-092950-replay-round.md:104, skills/browser-usability-test/scripts/run.mjs:19)
2. Clear inherited QA_EMAIL, QA_PASSWORD and QA_2FA for every replay entry before setting its recorded account. Test a named account with unrelated credentials in the parent environment. (evidence: .plans/20261221-092950-replay-round.md:105, skills/browser-usability-test/scripts/profile.mjs:308)
3. Make the last-fix caller use the aggregate finding decision, including script-level failures, rather than a single fixed step line. Prevent stale prior results from presenting an undecided replay as fixed, and test mixed passing and broken or failing steps. (evidence: .plans/20261221-092950-replay-round.md:99, .plans/20261221-092950-replay-round.md:105, .plans/20261221-092950-replay-round.md:118)
4. Define how Finish finds and retests findings, screens and required widths absent from a partial replay set, including scripts excluded from packing. Add coverage tests; do not rely on no-replay lines that the no-retest invocation cannot produce. (evidence: .plans/20261221-092950-replay-round.md:105, .plans/20261221-092950-replay-round.md:112, .plans/20261221-092950-replay-round.md:121)
5. Treat missing or invalid replay logs and auth throttling as undecided, with a safe retest path. Add tests for both. (evidence: .plans/20261221-092950-replay-round.md:95, .plans/20261221-092950-replay-round.md:97, skills/browser-usability-test/SKILL.md:81, skills/browser-usability-test/SKILL.md:83)
6. Isolate replay sets per pipeline run even when runs share a project and account, and carry the exact set path through Finish and follow-ups. Test two runs sharing an account. (evidence: .plans/20261221-092950-replay-round.md:19, .plans/20261221-092950-replay-round.md:28, skills/browser-usability-test/scripts/lib.mjs:50)
7. Redact step errors and check messages before output and before every persistent write, including error paths. Test fake secrets and URL query values. (evidence: .plans/20261221-092950-replay-round.md:105, skills/browser-usability-test/scripts/lib.mjs:612, skills/browser-usability-test/scripts/log-summary.mjs:207)

SHOULD FIX:
1. Make relative-import validation explicitly cover the side-effect import required by the tests, including supported quote and spacing forms. (evidence: .plans/20261221-092950-replay-round.md:95, .plans/20261221-092950-replay-round.md:137)
2. Specify and test cleanup of the replay child’s browser descendants by owned process identity, without stopping processes by name. (evidence: .plans/20261221-092950-replay-round.md:105)

ADD THESE EDGE CASES:
- A finding has one passing step and another broken step, or a prior fixed result when the replay cannot decide it.
- A replay set covers only one width of a route or excludes a script that used explicit credentials.
- A script has no log, hits an auth 429, or replaces an old error with a different error at the same count.
- Two concurrent runs share the project and account.
- The first pack destination does not exist, and a named replay account has unrelated credentials in the parent environment.
- A step error or check message contains a token or a URL query containing a secret.

Do not change anything the validation did not flag.
```