## Plan validation (codex): 20261203-205827-conductor-go.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The validation-file prefix rule includes files belonging to longer plan slugs and ignored pre-round snapshots. The validation workflow explicitly excludes longer-plan files and says Git must skip ignored snapshots; passing those snapshots as explicit `git add` paths can fail. The proposed commit can also include another plan’s files. — `.plans/20261203-205827-conductor-go.md:49`, `.claude/skills/skill-auto-validate-plan/SKILL.md:36`, `.claude/skills/skill-auto-validate-plan/SKILL.md:122` — Define exact ownership and Git-aware selection of validation files, and test overlapping slugs and ignored snapshots.
- [Validation] A round log’s existence does not establish that validation ended READY: the workflow can end with OPEN ITEMS or BLOCKED. The proposed route can therefore push an unready plan despite the plan’s stated guard. — `.plans/20261203-205827-conductor-go.md:40`, `.plans/20261203-205827-conductor-go.md:48`, `.claude/skills/skill-auto-validate-plan/SKILL.md:96`, `.claude/skills/skill-auto-validate-plan/SKILL.md:110` — Define a durable, verifiable READY signal tied to the current plan contents and refuse stale or non-READY results.
- [Validation] A `Contracts jump` header alone is treated as proof that the fixed template wrote a plan, but `parseJumpLine()` only parses a valid header path. Any edited or unrelated plan can carry that header and bypass validation in both routes. — `.plans/20261203-205827-conductor-go.md:50`, `apps/dashboard/contracts-jump.mjs:96`, `apps/dashboard/server.mjs:6332` — Verify the trusted generated content or its provenance before granting the exception, and test an altered or forged jump plan.
- [Integration] Jump plans with selected PRs contain `Waits for` lines, and `conductorLaunch()` refuses every such plan before its validation check. The plan instructs the conductor to push and launch jump plans without distinguishing this case, so a valid batch jump produces a failure instead of proceeding as intended. — `.plans/20261203-205827-conductor-go.md:18`, `apps/dashboard/contracts-jump.mjs:168`, `apps/dashboard/server.mjs:6335` — Direct the conductor to leave pushed waiting plans to the watcher and launch only jump-now plans; add coverage for both.
- [Security] The push failure response includes the raw Git reason. `gitIn()` returns stderr, which can contain a remote URL or other sensitive Git diagnostics; the plan specifies no redaction before returning it to the CLI and conductor. — `.plans/20261203-205827-conductor-go.md:51`, `apps/dashboard/server.mjs:2774` — Specify redaction of credentials, tokens and URL queries before any response or log, and test a secret-bearing failure.
- [Integration] `pullRoot(proj, base)` runs `git pull --ff-only` using the branch’s configured upstream, rather than the specified `origin/<base>`. A checkout tracking a different upstream can be fast-forwarded to the wrong branch before the later equality check refuses the push. — `.plans/20261203-205827-conductor-go.md:48`, `apps/dashboard/server.mjs:2778` — Fast-forward explicitly and only to the fetched `origin/<base>`, with a test for a different configured upstream.

### Non-blocking concerns

- [Documentation] The planned documentation edits cover “The conductor,” but the existing Contracts jump section still says the dashboard never commits or pushes a jump plan. — `.plans/20261203-205827-conductor-go.md:133`, `docs/plans-dashboard.md:719` — Update that section to describe the new conductor path and the manual path.
- [Verification] The requested `git ls-files` inventory completed with sandbox-related Git warnings; the resulting list was available. Live behavior, real branch protection and model interpretation of a go were not verified, as the skill requires a read-only review. Local-origin tests and the plan’s proposed owner check would provide that evidence.

### Edge cases the plan should address

- A plan changes after validation or while a push is assembling its commit — ensure the validated content is the content committed.
- A push runs concurrently with another checkout operation or a Git hook changes files — recheck the exact commit and avoid pushing unrelated changes.
- A waiting jump’s selected PR closes without merging — report the blocked step instead of treating it as completed.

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
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define exact ownership and Git-aware selection of validation files. Exclude files belonging to longer plan slugs and ignored pre-round snapshots; test both cases. (evidence: .plans/20261203-205827-conductor-go.md:49; .claude/skills/skill-auto-validate-plan/SKILL.md:36,122)
2. Define a durable READY signal tied to the current plan contents, and refuse stale, OPEN ITEMS or BLOCKED validation results rather than accepting any round log. (evidence: .plans/20261203-205827-conductor-go.md:40,48; .claude/skills/skill-auto-validate-plan/SKILL.md:96,110)
3. Verify generated jump-plan content or provenance before bypassing validation; test an altered or forged Contracts jump header. (evidence: .plans/20261203-205827-conductor-go.md:50; apps/dashboard/contracts-jump.mjs:96; apps/dashboard/server.mjs:6332)
4. Tell the conductor to leave pushed jump plans with Waits for lines to the watcher and launch only jump-now plans; test both paths. (evidence: .plans/20261203-205827-conductor-go.md:18; apps/dashboard/contracts-jump.mjs:168; apps/dashboard/server.mjs:6335)
5. Redact credentials, tokens and URL queries from Git failures before returning or logging them; test a secret-bearing failure. (evidence: .plans/20261203-205827-conductor-go.md:51; apps/dashboard/server.mjs:2774)
6. Fast-forward explicitly and only to fetched origin/<base>, rather than using pullRoot's configured upstream; test a branch tracking another upstream. (evidence: .plans/20261203-205827-conductor-go.md:48; apps/dashboard/server.mjs:2778)

SHOULD FIX:
1. Update the Contracts jump documentation as well as The conductor section so it describes both the conductor push and manual push paths. (evidence: .plans/20261203-205827-conductor-go.md:133; docs/plans-dashboard.md:719)

ADD THESE EDGE CASES:
- A plan changes after validation or while the push assembles its commit; ensure the committed content is the validated content.
- Another checkout operation or Git hook changes the repository during a push; check the exact commit before pushing.
- A selected upstream PR closes without merging; report the waiting jump as blocked.

Do not change anything the validation did not flag.
```