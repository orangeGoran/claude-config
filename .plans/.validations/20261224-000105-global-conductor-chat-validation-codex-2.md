## Plan validation (codex): 20261224-000105-global-conductor-chat.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The plan requires single-quoting unusual repository paths but does not specify how to escape an apostrophe within the path. Its test checks that the guard accepts the generated prefix, but does not execute the generated `dash` command through a shell. A path containing an apostrophe can break the shell argument and invalidate the read-only guarantee. The existing `leadArgs()` escapes embedded apostrophes. — `.plans/20261224-000105-global-conductor-chat.md:44`, `.plans/20261224-000105-global-conductor-chat.md:205`, `apps/dashboard/features/conductor/routes.mjs:251` — Specify shell-safe quoting for `dashPrefix()` and test actual execution with spaces, apostrophes and shell metacharacters in a throwaway path.
- [Integration] The plan says to retain the conductor’s automatic number-linking rules, but also requires a PR with no known URL to remain unlinked. The existing renderer can link `PR #9` to the last project name in preceding text, to the only project’s issues URL, or to a matching local PR. That can present an invented or incorrect link despite the intro’s instruction. — `.plans/20261224-000105-global-conductor-chat.md:50`, `.plans/20261224-000105-global-conductor-chat.md:181`, `apps/dashboard/features/chat/stream.js:201` — Define conservative linking specifically for the global chat and test rendered output for an unlinked unknown PR, an explicit PR URL, and overlapping numbers across repositories.

### Non-blocking concerns

- [Prerequisite] `/api/all-groups` and `epics-words.js` do not yet exist in this checkout. Their integration and final signatures cannot be verified until the plan named in `Waits for` merges. — `.plans/20261224-000105-global-conductor-chat.md:7`, `.plans/20261223-234650-all-groups-page.md:82` — Recheck the merged implementation and its error and field shapes before implementation.
- [Edge cases] The permitted character set does not guarantee that every valid group name works as a CLI argument. For example, the registry accepts `--json` as a group, while `dash ledger` removes it as a flag; `dash epics` treats other leading-hyphen group names as flags. — `apps/dashboard/core/groups.mjs:14`, `apps/dashboard/routes/registry.mjs:46`, `apps/dashboard/bin/dash.mjs:120` — Define how these names are read, or explicitly handle and report the limitation.
- [Test data] The real-model checks require specific counts, blockers and movement, but the browser setup refers to the predecessor’s general fixture without specifying those facts. — `.plans/20261224-000105-global-conductor-chat.md:241`, `.plans/20261224-000105-global-conductor-chat.md:276` — Specify the fixture and expected facts so the three runs can be judged consistently.

### Edge cases the plan should address

- A repository path containing an apostrophe and shell metacharacters — the guard must accept only a command that the shell executes as the intended script.
- A PR number shared by repositories, or preceded by an unrelated project name — the renderer must not invent a link.
- A registered group named `--json` or beginning with a hyphen — its facts must not be silently mistaken for CLI flags.
- The prerequisite merges with changed field names, missing data or different error behavior — the formatter and its tests must follow the actual contract.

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
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261224-000105-global-conductor-chat.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify shell-safe quoting of the script path in dashPrefix(), including embedded apostrophes, and test actual execution of the generated command through a shell with a throwaway path containing spaces, an apostrophe and shell metacharacters. The current test checks guard acceptance but not shell execution; leadArgs() shows the existing escaping pattern. (evidence: .plans/20261224-000105-global-conductor-chat.md:44, .plans/20261224-000105-global-conductor-chat.md:205, apps/dashboard/features/conductor/routes.mjs:251)
2. Define conservative automatic linking for the global chat so a PR without a known URL remains unlinked. Test rendered output for an unknown PR, an explicit PR URL, and overlapping numbers across repositories. The current conductor resolver can infer a URL from an earlier project name, the only repo, or a local PR. (evidence: .plans/20261224-000105-global-conductor-chat.md:50, .plans/20261224-000105-global-conductor-chat.md:181, apps/dashboard/features/chat/stream.js:201)

SHOULD FIX:
1. Require a recheck of the merged all-groups endpoint, exports, field shapes and error behavior before implementation; they do not yet exist in this checkout. (evidence: .plans/20261224-000105-global-conductor-chat.md:7, .plans/20261223-234650-all-groups-page.md:82)
2. Define how the chat reads valid group names that resemble CLI flags, including --json and names starting with a hyphen, or explicitly handle and report the limitation. (evidence: apps/dashboard/core/groups.mjs:14, apps/dashboard/routes/registry.mjs:46, apps/dashboard/bin/dash.mjs:120)
3. Specify the browser fixture and expected counts, blockers and movement needed to judge the real-model checks. (evidence: .plans/20261224-000105-global-conductor-chat.md:241, .plans/20261224-000105-global-conductor-chat.md:276)

ADD THESE EDGE CASES:
- A repository path containing an apostrophe and shell metacharacters.
- A PR number shared by repositories or preceded by an unrelated project name.
- A registered group named --json or beginning with a hyphen.
- The prerequisite merges with changed fields, missing data or different error behavior.

Do not change anything the validation did not flag.
```