## Plan validation (codex): 20261129-094556-dashboard-pr-tab-evidence-first.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] `readImage()` follows redirects before checking only the final URL’s scheme. A PR-controlled image address in `body_html` can cause requests to other HTTPS hosts, including local or private services, outside the intended allow rule. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:127](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:127), [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:129](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:129) — Validate every redirect target before requesting it against a defined GitHub host allowlist, with a redirect limit and tests for refused targets.
- [Security] The attachment cache is keyed only by asset ID and is consulted before checking the requested PR’s body. Once one project loads an image, another project or an unrelated PR can retrieve it by supplying that ID. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:132](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:132), [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:134](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:134) — Verify membership in the requested PR before serving cached bytes and scope cache entries to the project and PR; test cross-project and cross-PR requests.
- [Resource limits] The proposed 10 MB limit is checked after `arrayBuffer()` consumes the entire response when `Content-Length` is absent or false. A large response can exhaust server memory. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:129](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:129) — Read the response as a bounded stream, cancel it as soon as the limit is exceeded, and test missing and misleading length headers.
- [Behavior] The fold listener compares each toggle with the value captured at render time. After a section is closed and reopened, reopening equals the initial value and is not saved, so the next render restores the wrong state. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:145](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:145) — Track the last observed state, suppress only the initial insertion event, and test repeated toggles and reload.
- [Integration] Own-repo paths are kept percent-encoded and concatenated into the GitHub API URL. Encoded separators, dot segments, `?`, or `#` can be decoded or interpreted differently by downstream URL handling; this also diverges from the existing route’s segment-by-segment encoding. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:126](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:126), [server.mjs:3897](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3897) — Decode and validate each path segment, reject encoded separators and traversal, then encode each validated segment for the API call; add corresponding tests.

### Non-blocking concerns

- [Verification] The real GitHub `body_html` and signed-address shape are explicitly unverified. The planned post-merge check is needed to establish that private attachment images work. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:183](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:183)
- [Discrepancy] The endpoint access row calls the route loopback-only, but the server applies its explicit remote-address check only when `BIND` differs from `127.0.0.1`. Describe the actual binding and request checks precisely. — [.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:62](/Users/gorantubic/Workspace/claude-config/.plans/20261129-094556-dashboard-pr-tab-evidence-first.md:62), [server.mjs:3748](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3748)

### Edge cases the plan should address

- A redirect chain to an unapproved host or a redirect loop — each hop must be checked before it is fetched.
- A cached image requested under a different project or PR — cached bytes must not bypass PR membership.
- A response with no `Content-Length`, a misleading length, or a stream exceeding the limit — downloading must stop at the limit.
- Closing, reopening, and closing a section before and after a redraw — the saved state must match the last user action.
- Encoded path traversal, separators, query delimiters, and malformed percent escapes — validation and the GitHub API request must agree on the path.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-094556-dashboard-pr-tab-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Validate each image download redirect target against a defined GitHub host allowlist before fetching it, limit redirects, and test refused hosts and loops. The current automatic redirect follows targets before checking only the final scheme. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:127, .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:129)
2. Verify that the attachment belongs to the requested PR before serving cached bytes, scope the cache to the project and PR, and test cross-project and cross-PR requests. The current ID-only cache is read before membership is checked. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:132, .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:134)
3. Replace the unbounded arrayBuffer read with a bounded streaming read that cancels when the limit is exceeded; test absent and misleading Content-Length headers. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:129)
4. Track the last observed section state and suppress only the initial insertion event, so repeated toggles persist the latest state; test toggles and reload. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:145)
5. Decode and validate own-repo path segments, reject encoded separators and traversal, then encode each validated segment for the GitHub API call. Add tests for encoded delimiters and malformed escapes. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:126, apps/dashboard/server.mjs:3897)

SHOULD FIX:
1. Keep the post-merge check of the actual GitHub body_html and signed image address explicit, since their shape is not verified by the offline tests. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:183)
2. Describe the endpoint's actual binding and remote-address checks precisely in its access row. (evidence: .plans/20261129-094556-dashboard-pr-tab-evidence-first.md:62, apps/dashboard/server.mjs:3748)

ADD THESE EDGE CASES:
- Redirects to an unapproved host and redirect loops.
- A cached attachment requested under a different project or PR.
- Missing or misleading Content-Length and a stream that exceeds the limit.
- Repeated section toggles across redraw and reload.
- Encoded traversal, separators, query delimiters, and malformed percent escapes.

Do not change anything the validation did not flag.
```