## Plan validation (codex): 20261213-205033-bootstrap-keep-mcp-servers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The unattended upgrade can exit without saving the recovered list. The plan assumes a missing answers field always makes the saved hash differ, but `renderHash()` fingerprints rendered files, not the answers object. If the saved hash was produced with the same list, deleting the field leaves the recovered render unchanged. An empty list also renders the same as a missing field. When there are no other changes, `upgradeInWorktree()` exits before `--apply`; if other work exists, `paramsWrites` can also miss this answers-file write. — `skills/bootstrap-project/scripts/render.mjs:1445`, `skills/bootstrap-project/scripts/upgrade-run.mjs:845`, `skills/bootstrap-project/scripts/upgrade-run.mjs:899`, `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:37` — Detect the missing field and recoverable list independently of the render hash in both decisions, and test the unattended runner’s early-exit and check paths.

### Non-blocking concerns

- [Accuracy] The plan says `checkParams()` handles a non-object `rules`, but it does not explicitly validate that `rules` is an object. — `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:85`, `skills/bootstrap-project/scripts/render.mjs:150` — Correct the claim and specify the desired validation behavior.
- [Test coverage] The proposed tests do not cover unreadable settings files, duplicate names, or an empty list recovered from the repo. — `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:34`, `.plans/20261213-205033-bootstrap-keep-mcp-servers.md:35` — Add focused cases for those promised behaviors.

### Edge cases the plan should address

- A saved hash already matches the render with the recovered non-empty list — the runner must still persist the missing answer.
- An empty list is present in settings but absent from answers — its rendered output has the same hash as a missing list, yet the plan distinguishes “answered none” from “not answered.”
- A recovered list contains duplicate names — the plan promises to preserve them.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261213-205033-bootstrap-keep-mcp-servers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the unattended upgrade flow to detect an absent rules.enabledMcpServers field with a recoverable settings list independently of renderHash. Prevent the early “nothing to upgrade” exit and count the bootstrap.json write in paramsWrites even when the saved and current hashes match. Add tests of both runner decisions, including a non-empty list whose saved hash already matches and an empty list. (evidence: skills/bootstrap-project/scripts/render.mjs:1445, skills/bootstrap-project/scripts/upgrade-run.mjs:845, skills/bootstrap-project/scripts/upgrade-run.mjs:899, .plans/20261213-205033-bootstrap-keep-mcp-servers.md:37)

SHOULD FIX:
1. Correct the statement that checkParams explicitly handles non-object rules, and specify the desired validation behavior. (evidence: .plans/20261213-205033-bootstrap-keep-mcp-servers.md:85, skills/bootstrap-project/scripts/render.mjs:150)
2. Add focused tests for an unreadable settings file, duplicate server names, and an empty list recovered from settings. (evidence: .plans/20261213-205033-bootstrap-keep-mcp-servers.md:34, .plans/20261213-205033-bootstrap-keep-mcp-servers.md:35)

ADD THESE EDGE CASES:
- The saved hash already matches the render with the recovered non-empty list.
- Settings contains an empty list while the answers field is missing.
- The recovered list contains duplicate names.

Do not change anything the validation did not flag.
```