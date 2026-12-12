## Plan validation (codex): 20261212-140253-side-pane-left-of-chat.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Headless permissions] The browser-test server command starts with `HOME=`, but the run’s dashboard-server allow rule starts with `DASH_PORT=`; no listed rule matches the proposed command — `.plans/20261212-140253-side-pane-left-of-chat.md:108`, `.claude/scripts/auto-pipeline.sh:81`, `.claude/settings.json:5` — the headless run can stop at the test setup. Specify an allowed, isolated setup and verify that every command it needs has a matching rule.
- [Test isolation] The comparison names the dashboard on port 4899 as the old app and then directs clicks and drags on it — `.plans/20261212-140253-side-pane-left-of-chat.md:109`, `apps/dashboard/server.mjs:5`, `apps/dashboard/AGENTS.md:32` — port 4899 is the normal dashboard port, and the plan does not establish that it is an isolated test instance before interaction. Run both old and new versions as isolated test dashboards on free ports, and verify each instance’s project roots before interaction.

### Non-blocking concerns

- [Integration] The noted `chatmid` follow-up must reset the pane’s new width limits as well as its right offset — `.plans/20261212-140253-side-pane-left-of-chat.md:23`, `.plans/20261212-140253-side-pane-left-of-chat.md:69`, `.plans/20261211-175211-dashboard-chats-side-view.md:174` — with a full-width `--chatw`, resetting only `right` still leaves `max-width` near zero. Carry both requirements to that plan.

### Edge cases the plan should address

- A wide chat that caps the pane at the left window edge — `#lsplit` is positioned outside the pane’s left edge, so check that it remains usable when the pane is capped.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run — the listed verification commands have rules; the browser-test server command does not
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-140253-side-pane-left-of-chat.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify an isolated browser-test setup whose server-start command and other required commands have matching headless allow rules. The proposed HOME-first command does not match the DASH_PORT-first server rule. (evidence: .plans/20261212-140253-side-pane-left-of-chat.md:108, .claude/scripts/auto-pipeline.sh:81, .claude/settings.json:5)
2. Compare isolated old and new test dashboards on free ports, and check each instance’s project roots before interaction. Do not direct the test to interact with the normal dashboard on port 4899. (evidence: .plans/20261212-140253-side-pane-left-of-chat.md:109, apps/dashboard/server.mjs:5, apps/dashboard/AGENTS.md:32)

SHOULD FIX:
1. Carry to the chatmid plan the need to reset the pane’s width limits as well as its right offset, because --chatw is the full width in that layout. (evidence: .plans/20261212-140253-side-pane-left-of-chat.md:23, .plans/20261212-140253-side-pane-left-of-chat.md:69, .plans/20261211-175211-dashboard-chats-side-view.md:174)

ADD THESE EDGE CASES:
- Check whether #lsplit remains usable when a wide chat caps the pane at the left edge of the window; the divider is positioned outside the pane. (evidence: apps/dashboard/page/js/drawers/lanes.css:52)

Do not change anything the validation did not flag.
```