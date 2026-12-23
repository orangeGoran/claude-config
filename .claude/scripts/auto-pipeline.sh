#!/usr/bin/env bash
# auto-pipeline.sh — launch unattended plan runs, one git worktree per plan.
#
# Each plan gets its own worktree + auto/<slug> branch (from origin/<plan base>; push the plan first)
# and a background headless Claude session that runs /skill-auto-pipeline:
# /skill-2-implement -> /skill-3-test -> /skill-4-verify -> plan to done/ + one commit for the plan ->
# optionally /skill-5-ship (merge the base branch, push auto/<slug>, open a DRAFT PR).
# The plan base is the plan's `- **Base**:` line ($BASE_BRANCH or sprint/<name>); no line = $BASE_BRANCH.
# Progress goes to .plans/auto-runs/<slug>.md. Only --to-pr pushes, and only auto/<slug>.
# Template: claude-config skills/bootstrap-project. The project values are in the
# CONFIG block below; the rest is the same in every repo.
#
# Usage:
#   bash .claude/scripts/auto-pipeline.sh [--stop-at-verify | --full | --to-pr] [--fast] [--trust-worktree] [--stack-on=auto/<slug>] <plan-file>...
#   bash .claude/scripts/auto-pipeline.sh --resume <slug> [--stop-at-verify | --full | --to-pr]
#   bash .claude/scripts/auto-pipeline.sh --status
#   bash .claude/scripts/auto-pipeline.sh --cleanup <slug>
#
#   <plan-file>       filename in .plans/ (basename or path)
#   --resume <slug>   continue a BLOCKED/FAILED/ENDED run in its existing worktree
#   --stop-at-verify  stop after checks + code review; nothing is committed or pushed
#   --full            also move the plan to .plans/done/ and make one commit; nothing is pushed
#   --to-pr           also merge the base branch, push auto/<slug> and open a DRAFT PR
#   --fast            run the fast lane (one session, short chain) when the plan's lane line is "fast"; else a full run
#   (no mode flag)    asks in a terminal [default: stop at verify]
#   --trust-worktree  mark each new worktree trusted in ~/.claude.json, without the terminal question
#   --stack-on=auto/<slug>  start the one plan from origin/auto/<slug> (an open PR on the plan base); its PR goes to the plan base
#   --status          list all runs and their status
#   --cleanup <slug>  remove a run's worktree and auto/<slug> branch (after merge)
#   --describe        print the modes as JSON (read by the plans dashboard)
#   --chat-rules <slug>  print the allow rules of a run's overlay (read by the plans dashboard chat)
# AUTO_PIPELINE_FRESH_SESSIONS: unset or 1 (default) = every step starts in a fresh session that reads the handoff file;
# 3 = three sessions (verify and ship fresh);
# 0 = one session for the whole run.
# AUTO_PIPELINE_COMPACT_WINDOW: unset = 200000: each session compacts itself at about this context (CLAUDE_CODE_AUTO_COMPACT_WINDOW),
# with the compact-hooks.mjs hooks; 0 = off (the session keeps the window of the user settings). Off also with AUTO_PIPELINE_FRESH_SESSIONS=0.
# AUTO_PIPELINE_ENGINE_CODE_REVIEW, AUTO_PIPELINE_ENGINE_TEST_REVIEW (set by the plans dashboard): claude (default) or codex: the engine of the review steps of verify;
# AUTO_PIPELINE_ENGINE_IMPLEMENT, AUTO_PIPELINE_ENGINE_TEST (set by the plans dashboard): claude (default) or codex: the launcher runs the implement or test step
# as one codex exec session with full access (no sandbox); a test step with a browser test stays on Claude.
# AUTO_PIPELINE_ENGINE_NOTE: why the dashboard set a step back to claude.
# A start saves these engine values in .plans/auto-runs/<slug>-engines.env; a --resume with none of the four step values set reads them from it, and starts the implement or test step that it resumes on the engine of that step.
# AUTO_PIPELINE_BIG_FILE_RULE: unset or any value but 0 = a Read hook (big-file-guard.mjs) refuses a whole read of a file over 800 lines and a range over 200 lines,
# and logs each read of such a file to ~/.claude/pipeline-dashboard/big-file-reads.jsonl; 0 = off.
# AUTO_PIPELINE_LEAN_START: unset or 1 (default) = each session starts lean: no claude.ai connectors, no MCP servers,
# no auto memory, no git instructions, no ~/.claude/CLAUDE.md, LEAN_OFF_TOOLS off, and the skills that no run calls off; 0 = off.
# DASH_RELATED_REPOS (set by the plans dashboard): the other repos of the project's group, for tickets.
# DASH_LOCAL_REPOS (set by the plans dashboard): the roots of the other repos of the project's group, for read-only git rules.
#
# Every launch and resume runs a preflight first: the allow rules of the commands a run
# needs, PREFLIGHT_CMDS and the browser-test profile in the worktree, and plan-lanes.
# A failure stops the launch with the reason, before the headless session starts.
set -euo pipefail
# codex is often installed in ~/.local/bin, which a non-login shell does not have.
# Append it, so the owner's PATH still decides which claude runs.
export PATH="$PATH:$HOME/.local/bin"

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKTREES_ROOT="$(dirname "$REPO")/worktrees"
WORKTREES_DIR="$WORKTREES_ROOT/$(basename "$REPO")"
RUNS_DIR="$REPO/.plans/auto-runs"

# ============================ CONFIG (claude-config) ============================
# Written by /bootstrap-project from .claude/bootstrap.json. Change the values here
# (or re-run /bootstrap-project --upgrade); keep the rest of the file generic.
# EDIT 1: the branch that worktrees start from and PRs go to.
BASE_BRANCH="main"
# EDIT 2: the install step in a new worktree. Empty INSTALL_CMD = no install step.
# It runs only when INSTALL_MANIFEST exists in the worktree.
INSTALL_CMD=""
INSTALL_MANIFEST="package.json"
# EDIT 2b: a command that runs once in the main checkout before any worktree install;
# empty = none. Example: the first use of a newly pinned pnpm installs that version by
# itself. Parallel worktree installs at that moment can leave a half-built *_tmp_* folder,
# and later installs crash. `pnpm --version` builds it once, before any worktree install.
# INSTALL_PREWARM_FIX is the hint that a failed prewarm prints; empty = no hint.
INSTALL_PREWARM_CMD=""
INSTALL_PREWARM_FIX=""
# EDIT 3: untracked files the main checkout copies into each new worktree.
ENV_FILES=('.env')
# EDIT 4: extra allow rules for every run (install, services, migrations). A command
# the plan's "How to verify" uses must be here or in .claude/settings.json, or the
# headless run is BLOCKED. Never put push or PR rules here: the PR overlay below has them.
RUN_EXTRA_ALLOW=('Bash(DASH_PORT=* node apps/dashboard/server.mjs*)' 'Bash(node .claude/scripts/suite-mark.mjs *)' 'Bash(node .claude/scripts/run-report.mjs *)' 'Bash(node .claude/scripts/check-slot.mjs *)' 'Bash(bash .claude/scripts/workflow-complete-step.sh*)' 'Bash(command -v codex)' 'Bash(test -x ~/.local/bin/codex)' 'Bash(codex exec*)' 'Bash(codex login status*)' 'Bash(~/.local/bin/codex exec*)' 'Bash(~/.local/bin/codex login status*)' "Bash($HOME/.local/bin/codex exec*)" "Bash($HOME/.local/bin/codex login status*)" 'Bash(node scripts/test-cost.mjs*)' 'Read(~/.claude/skills/browser-usability-test/**)' 'Read(~/.claude/browser-usability-test/**)' 'Bash(node ~/.claude/skills/browser-usability-test/scripts/*)' 'Bash(QA_*=* node ~/.claude/skills/browser-usability-test/scripts/*)' "Bash(node $HOME/.claude/skills/browser-usability-test/scripts/*)" "Bash(QA_*=* node $HOME/.claude/skills/browser-usability-test/scripts/*)" 'Bash(curl -s -o /dev/null -w *)')
# EDIT 5: the mode the dashboard preselects (verify | commit | pr).
DEFAULT_MODE="pr"
# EDIT 6: bare commands every run needs (for example a generator the browser test reads).
# The preflight runs each once in the new worktree; each must also have an allow rule.
PREFLIGHT_CMDS=()
# EDIT 7: the browser-usability-test project of this repo; empty = no browser test.
BROWSER_TEST_PROJECT="plans-dashboard"
# EDIT 8: 1 = one run at a time: a launch or a resume is refused while the session chain
# of another run is live, and a launch takes one plan only. For a repo whose runs share
# one local app, one database or one rate limit. 0 = runs in parallel (the default).
ONE_RUN_AT_A_TIME=0
# ===================================================================================
# settings that a CONFIG block from an older template does not have
[ -n "${PREFLIGHT_CMDS+x}" ] || PREFLIGHT_CMDS=()
BROWSER_TEST_PROJECT="${BROWSER_TEST_PROJECT:-}"
INSTALL_PREWARM_CMD="${INSTALL_PREWARM_CMD:-}"
INSTALL_PREWARM_FIX="${INSTALL_PREWARM_FIX:-}"
ONE_RUN_AT_A_TIME="${ONE_RUN_AT_A_TIME:-0}"

# Lean start (lean_start): the tools that no pipeline skill calls. deny_args adds them to the
# --disallowedTools of each claude -p call. A run keeps Bash, Read, Edit, Write, Agent, Skill,
# ToolSearch, TaskStop, Monitor and SendMessage: runs load TaskStop and Monitor with ToolSearch
# (stop or watch a background shell) and continue a browser-test helper with SendMessage.
LEAN_OFF_TOOLS=(CronCreate CronDelete CronList EnterWorktree ExitWorktree ListAgents McpTaskCheck NotebookEdit
  PushNotification RemoteTrigger ReportFindings SavePlugin ScheduleWakeup WebSearch Workflow)
# Lean start: the built-in skills that no pipeline skill calls. write_run_settings turns them off
# (skillOverrides), with the user skills and the synced claude.ai skills. code-review stays on.
LEAN_OFF_SKILLS=(batch claude-api claude-approvals dataviz debug deep-research design-sync doctor eval-builder
  fewer-permission-prompts init keybindings-help loop plugin-authoring run run-skill-generator schedule
  security-review simplify update-config verify workflow-authoring)
# Lean start: the repo skills that only a person starts. write_run_settings turns them off with no
# folder check (they are the repo's own skills). Not contracts-jump: the dashboard starts a jump plan
# as a pipeline run (contracts-jump/SKILL.md).
LEAN_OFF_REPO_SKILLS=(plans-parallel skill-1-plan skill-auto-validate-plan skill-validate-plan staging-review)

# --add-dir for a browser-test run: run.mjs runs click scripts only from a temp folder, and a
# headless session writes only in its working directories. /tmp/claude-<uid> holds the
# session scratchpad, so the click script can be written there. The flow library of the
# project (~/.claude/browser-usability-test/projects/<project>/flows) is added too, so the
# browser test can save a reusable script there.
add_dir_args() {
  ADD_DIR_ARGS=()
  [ -n "$BROWSER_TEST_PROJECT" ] || return 0
  local d
  d="$(cd /tmp && pwd -P)/claude-$(id -u)"
  mkdir -p "$d" && ADD_DIR_ARGS=(--add-dir "$d")
  local f="$HOME/.claude/browser-usability-test/projects/$BROWSER_TEST_PROJECT/flows"
  mkdir -p "$f" && ADD_DIR_ARGS+=(--add-dir "$f")
  return 0
}

# The deny rules of the settings files and the run overlay, passed as --disallowedTools: a
# worktree is untrusted, so the deny rules of a settings file may not apply there (lesson 5).
# With lean start on, the tools of LEAN_OFF_TOOLS are added.
deny_args() {
  DENY_ARGS=()
  local rules=(${DENY_RULES[@]+"${DENY_RULES[@]}"})
  [ "$(lean_start)" != on ] || rules+=("${LEAN_OFF_TOOLS[@]}")
  [ "${#rules[@]}" -gt 0 ] && DENY_ARGS=(--disallowedTools "${rules[@]}")
  return 0
}

usage() { sed -n '2,51p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 1; }

now() { date '+%Y-%m-%d %H:%M:%S'; }

# sed -i is different on macOS (BSD) and Linux (GNU)
sed_i() { if sed --version >/dev/null 2>&1; then sed -i "$@"; else sed -i '' "$@"; fi; }

# prints the worktree that has auto/<slug> checked out, or nothing
worktree_of_branch() { # $1 = slug
  git -C "$REPO" worktree list --porcelain \
    | awk -v ref="branch refs/heads/auto/$1" '/^worktree /{ wt = substr($0, 10) } $0 == ref { print wt }'
}

# git knows the real path; without an auto/<slug> entry (a worktree that moved to another
# branch) try the current folder, then the older flat one ($WORKTREES_ROOT/<slug>)
existing_worktree() { # $1 = slug
  local wt
  wt="$(worktree_of_branch "$1")"
  [ -n "$wt" ] || { [ -d "$WORKTREES_ROOT/$1" ] && [ ! -d "$WORKTREES_DIR/$1" ] && wt="$WORKTREES_ROOT/$1"; } || true
  echo "${wt:-$WORKTREES_DIR/$1}"
}

# The report's Outcome and Link lines feed the plans dashboard. Contract:
# claude-config docs/plans-dashboard.md, "Pipeline modes and run reports".
# Only this script writes them, at launch, at resume and after each session.
report_status() { sed -n 's|^## Status: *||p' "$1" | head -n 1; }
report_mode() { sed -n 's|^- \*\*Mode\*\*: *\([a-z]*\).*|\1|p' "$1" | head -n 1; }

# Prints the run base of a report: the value of the first `- **Base**:` line, with backticks,
# a trailing \r and trailing spaces taken off. Prints nothing when the report has no such line
# (an old report: the caller then uses $BASE_BRANCH). Returns 0.
report_base() { # $1 = report
  sed -n 's|^- \*\*Base\*\*: *||p' "${1:-}" 2>/dev/null | head -n 1 | tr -d '`\r' | sed 's/[[:space:]]*$//' || true
}

# Reads a plan on stdin. Prints `=<value>` for each Base line of the plan header (the lines
# before the first `## ` line), one per line. A Base line starts with optional spaces, then `-`
# or `*`, then `**Base**:`. Optional backticks and trailing spaces are taken off. An empty value
# prints `=`: the marker keeps an empty value apart from a missing line. Prints nothing when the
# header has no Base line. Returns 0 (it runs in a pipe under set -o pipefail).
plan_base_line() {
  awk '
    /^## / { exit }
    /^[ \t]*[-*][ \t]*\*\*Base\*\*:/ {
      v = $0; sub(/^[ \t]*[-*][ \t]*\*\*Base\*\*:/, "", v)
      gsub(/`/, "", v); gsub(/\r/, "", v)
      sub(/^[ \t]+/, "", v); sub(/[ \t]+$/, "", v)
      print "=" v
    }
  ' || true
  return 0
}

# Prints the reason why a value cannot be a run base, or nothing when it can. A run base is
# $BASE_BRANCH or sprint/<name>, where <name> matches the pattern of SPRINT_NAME_RE
# (apps/dashboard/features/sprints/sprints.mjs of claude-config). Returns 0.
base_problem() { # $1 = base
  if [ "${1-}" = "$BASE_BRANCH" ]; then return 0; fi
  if printf '%s\n' "${1-}" | grep -Eq '^sprint/[a-z0-9][a-z0-9-]{0,39}$'; then return 0; fi
  printf 'Base "%s" is not %s or sprint/<name>\n' "${1-}" "$BASE_BRANCH"
  return 0
}

# Prints the reason why a value cannot be the stacked base of a run, or nothing when it can. A
# stacked base is auto/<slug>: <slug> matches ^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$, has no "..",
# does not end in ".lock", and is not the run's own slug. The dashboard's runBase() uses the same
# rules. Returns 0.
stack_problem() { # $1 = branch, $2 = the run's own slug
  local b="${1-}" s re='^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$'
  s="${b#auto/}"
  if [ "$s" = "$b" ] || ! [[ "$s" =~ $re ]] || [[ "$s" == *..* ]] || [[ "$s" == *.lock ]] || [ "$s" = "${2-}" ]; then
    printf -- '--stack-on "%s" is not auto/<slug>\n' "$b"
  fi
  return 0
}

# Prints the value of the first `- **Final base**:` line of a report (the base where a stacked
# run lands), as report_base does. Prints nothing when the report has no such line. Returns 0.
report_final_base() { # $1 = report
  sed -n 's|^- \*\*Final base\*\*: *||p' "${1:-}" 2>/dev/null | head -n 1 | tr -d '`\r' | sed 's/[[:space:]]*$//' || true
}

# Prints the value of the first `- **Stacked on**:` line of a report (#<n> of the parent PR), as
# report_base does. Prints nothing when the report has no such line. Returns 0.
report_stacked_on() { # $1 = report
  sed -n 's|^- \*\*Stacked on\*\*: *||p' "${1:-}" 2>/dev/null | head -n 1 | tr -d '`\r' | sed 's/[[:space:]]*$//' || true
}

# Prints why the Base line of a report cannot be the base of a resume or of --chat-rules, or
# nothing when it can. No Base line gives $BASE_BRANCH; an empty value stays empty. A good value
# is a run base (base_problem), or a stacked base (stack_problem, with the slug of the report file
# name) together with a Final base line that is a run base. Returns 0.
report_base_problem() { # $1 = report
  local rb fb
  rb="$(report_base "$1")"
  [ -n "$rb" ] || grep -q '^- \*\*Base\*\*:' "$1" 2>/dev/null || rb="$BASE_BRANCH"
  [ -n "$(base_problem "$rb")" ] || return 0
  fb="$(report_final_base "$1")"
  if [ -z "$(stack_problem "$rb" "$(basename "$1" .md)")" ] && [ -n "$fb" ] && [ -z "$(base_problem "$fb")" ]; then return 0; fi
  printf 'The report'"'"'s Base "%s" is not %s or sprint/<name>\n' "$rb" "$BASE_BRANCH"
  return 0
}

# Prints the base where the run of a report lands: the Final base of a good stacked pair (see
# report_base_problem), else the report Base when it is a run base, else $BASE_BRANCH. Read only:
# a bad value never stops the caller. Returns 0.
report_landed_base() { # $1 = report
  local rb fb
  rb="$(report_base "$1")"
  fb="$(report_final_base "$1")"
  if [ -n "$rb" ] && [ -z "$(stack_problem "$rb" "$(basename "$1" .md)")" ] && [ -n "$fb" ] && [ -z "$(base_problem "$fb")" ]; then
    printf '%s\n' "$fb"; return 0
  fi
  if [ -n "$rb" ] && [ -z "$(base_problem "$rb")" ]; then printf '%s\n' "$rb"; return 0; fi
  printf '%s\n' "$BASE_BRANCH"
  return 0
}

# Asks GitHub for the open PR whose head is the stacked branch. Prints `ok <number>` when exactly
# one open PR of this repo has that head and goes to the plan base, else `bad <reason>`. The gh
# error text goes to a temp file in $RUNS_DIR, which is removed after the read. Returns 0.
stack_pr_of() { # $1 = branch, $2 = plan base
  local err out first count fork prbase n
  if ! command -v gh >/dev/null 2>&1; then
    printf 'bad gh cannot read the PRs of %s: gh not found\n' "$1"; return 0
  fi
  err="$(mktemp "$RUNS_DIR/.stack-gh.XXXXXX")"
  if ! out="$(cd "$REPO" && gh pr list --head "$1" --state open --json number,baseRefName,isCrossRepository --limit 2 2>"$err")"; then
    first="$(head -n 1 "$err" 2>/dev/null || true)"
    rm -f "$err"
    printf 'bad gh cannot read the PRs of %s: %s\n' "$1" "${first:-gh failed}"; return 0
  fi
  rm -f "$err"
  count="$(printf '%s' "$out" | jq -r 'if type == "array" then length else "x" end' 2>/dev/null || true)"
  case "$count" in
    0) printf 'bad %s has no open PR\n' "$1"; return 0 ;;
    1) ;;
    ''|*[!0-9]*) printf 'bad gh gave no PR number for %s\n' "$1"; return 0 ;;
    *) printf 'bad %s has %s open PRs\n' "$1" "$count"; return 0 ;;
  esac
  fork="$(printf '%s' "$out" | jq -r '.[0].isCrossRepository' 2>/dev/null || true)"
  if [ "$fork" = true ]; then printf 'bad the PR of %s comes from a fork\n' "$1"; return 0; fi
  prbase="$(printf '%s' "$out" | jq -r '.[0].baseRefName // ""' 2>/dev/null || true)"
  if [ "$prbase" != "$2" ]; then printf 'bad the PR of %s goes to %s, not to %s\n' "$1" "$prbase" "$2"; return 0; fi
  n="$(printf '%s' "$out" | jq -r '.[0].number // ""' 2>/dev/null || true)"
  if ! [[ "$n" =~ ^[0-9]+$ ]]; then printf 'bad gh gave no PR number for %s\n' "$1"; return 0; fi
  printf 'ok %s\n' "$n"
  return 0
}

# Prints the run base of a plan on $BASE_REF: `ok <base>`, or `bad <reason>`. No Base line in
# the plan header gives $BASE_BRANCH. An empty value, a value that base_problem refuses, and two
# Base lines with different values give `bad`. Returns 0.
run_base_of() { # $1 = plan file name in .plans/ on $BASE_REF
  local lines line v first="" seen=no problem
  lines="$(git -C "$REPO" show "$BASE_REF:.plans/$1" 2>/dev/null | plan_base_line)" || true
  if [ -z "$lines" ]; then printf 'ok %s\n' "$BASE_BRANCH"; return 0; fi
  while IFS= read -r line; do
    v="${line#=}"
    if [ "$seen" = no ]; then first="$v"; seen=yes; continue; fi
    # two different values: refused with the D2 text for the second one, also when that one alone is good
    if [ "$v" != "$first" ]; then printf 'bad Base "%s" is not %s or sprint/<name>\n' "$v" "$BASE_BRANCH"; return 0; fi
  done <<< "$lines"
  problem="$(base_problem "$first")"
  if [ -n "$problem" ]; then printf 'bad %s\n' "$problem"; return 0; fi
  printf 'ok %s\n' "$first"
  return 0
}

# Prints the fast-lane value of the report: the value of the first `- **Lane**: ` line of its
# header (the lines before the first `## ` line), with a trailing \r and trailing spaces removed,
# or "none" when the header has no such line or the report is missing. A resume passes --fast
# only when it prints exactly "fast". Returns 0.
report_lane() { # $1 = report
  local v
  v="$(awk '/^## / { exit } /^- \*\*Lane\*\*:/ { sub(/^- \*\*Lane\*\*:[ \t]*/, ""); sub(/[ \t\r]+$/, ""); print; exit }' "${1:-}" 2>/dev/null || true)"
  printf '%s\n' "${v:-none}"
  return 0
}

# Prints the fast-lane value of a launch, for the report line `- **Lane**: <value>`. Not asked
# (no --fast) → "full". Asked → "fast" when the plan header (the lines before the first `## `
# line) has the lane line `- **Lane**: fast` exactly (a trailing \r and trailing spaces removed),
# else "full (plan lane: <value or none>)". The launcher never makes a full plan fast. Returns 0.
launch_lane() { # $1 = "yes" when --fast was asked, else "no"; $2 = the plan file
  local v
  if [ "${1:-}" != yes ]; then printf 'full\n'; return 0; fi
  v="$(awk '/^## / { exit } /^- \*\*Lane\*\*:/ { sub(/^- \*\*Lane\*\*:[ \t]*/, ""); sub(/[ \t\r]+$/, ""); print; exit }' "${2:-}" 2>/dev/null || true)"
  if [ "$v" = fast ]; then printf 'fast\n'; else printf 'full (plan lane: %s)\n' "${v:-none}"; fi
  return 0
}

# sets `- **<key>**: <value>` directly after the Mode line, and drops an older copy
set_report_line() { # $1 = report path, $2 = key, $3 = value
  awk -v k="$2" -v v="$3" '
    BEGIN { pre = "- **" k "**:"; line = pre " " v }
    index($0, pre) == 1 { if (!done) print line; done = 1; next }
    { print }
    /^- \*\*Mode\*\*:/ && !done { print line; done = 1 }
  ' "$1" > "$1.tmp.$$" && mv "$1.tmp.$$" "$1"
}

# true when the status is where a run in this mode is meant to stop
is_final_status() { # $1 = status, $2 = mode
  case "$1" in
    BLOCKED*|FAILED*|"NEEDS DECISION"*) return 0 ;;
    VERIFIED*) [ "$2" = verify ] ;;
    COMMITTED*) [ "$2" = commit ] ;;
    "PR OPEN"*) [ "$2" = pr ] ;;
    *) return 1 ;;
  esac
}

# derives Outcome (and the PR Link) from the current status
sync_report_outcome() { # $1 = report path
  local status mode outcome url
  status="$(report_status "$1")"
  mode="$(report_mode "$1")"
  case "$status" in
    BLOCKED*|FAILED*|ENDED*) outcome=failed ;;
    "PR OPEN"*|COMMITTED*|"NEEDS DECISION"*) outcome=needs-you ;;
    VERIFIED*) if [ "$mode" = verify ]; then outcome=needs-you; else outcome=running; fi ;;
    *) outcome=running ;;
  esac
  set_report_line "$1" Outcome "$outcome"
  url="$(sed -n 's|^PR: *\(https://[^ ]*\).*|\1|p' "$1" | tail -n 1)"
  case "$status" in
    "PR OPEN"*) [ -n "$url" ] && set_report_line "$1" Link "Open PR | $url" ;;
  esac
  return 0
}

mode_label() {
  case "$1" in
    verify) echo 'stop at verify (nothing committed or pushed)' ;;
    pr) echo "to PR (ship: merge the run's base, push auto/*, draft PR)" ;;
    *) echo 'full (plan to done/ + one local commit, nothing pushed)' ;;
  esac
}

# A headless session can exit early. Then the report keeps a non-final status and the
# dashboard shows the run in progress forever. This marks such a report ENDED.
mark_ended_if_unfinished() { # $1 = report path, $2 = claude exit code
  local old
  old="$(report_status "$1")"
  if ! is_final_status "$old" "$(report_mode "$1")"; then
    sed_i 's|^## Status: .*|## Status: ENDED — session exited before finishing; Resume|' "$1"
    echo "- $(now) — headless session exited (exit code $2) while status was $old; resume to continue" >> "$1"
  fi
  sync_report_outcome "$1"
}

# The install tool must run before any worktree install. A no-op while the repo has
# no INSTALL_MANIFEST (a new repo) or no INSTALL_CMD.
check_install_tool() {
  [ -n "$INSTALL_CMD" ] && [ -f "$REPO/$INSTALL_MANIFEST" ] || return 0
  local tool="${INSTALL_CMD%% *}"
  command -v "$tool" >/dev/null 2>&1 || {
    echo "FATAL: $tool is not on PATH (INSTALL_CMD in the CONFIG block)."; exit 1; }
  # the prewarm command (INSTALL_PREWARM_CMD) runs once here, before any worktree install
  [ -n "$INSTALL_PREWARM_CMD" ] || return 0
  local argv=()
  read -r -a argv <<< "$INSTALL_PREWARM_CMD"
  ( cd "$REPO" && "${argv[@]}" ) >/dev/null 2>&1 || {
    echo "FATAL: \`$INSTALL_PREWARM_CMD\` failed in the main checkout (INSTALL_PREWARM_CMD in the CONFIG block)."
    [ -z "$INSTALL_PREWARM_FIX" ] || echo "       Try: $INSTALL_PREWARM_FIX"
    exit 1; }
  return 0
}

# A Read rule for a symlinked folder (~/.claude/skills/<skill> -> a claude-config checkout)
# also needs the real path: the session reads the files where the link points.
real_read_rules() {
  local rule dir real
  for rule in ${RUN_EXTRA_ALLOW[@]+"${RUN_EXTRA_ALLOW[@]}"}; do
    case "$rule" in 'Read(~/'*'/**)') ;; *) continue ;; esac
    dir="${rule#'Read(~/'}"
    dir="$HOME/${dir%'/**)'}"
    [ -L "$dir" ] || continue
    real="$(cd "$dir" 2>/dev/null && pwd -P)" || continue
    echo "Read(/$real/**)"
  done
  return 0
}

# A Bash rule for a tool in the home folder (~/.local/bin/codex) also needs the absolute
# spelling: a session whose PATH lacks the folder calls the tool by its full path, which
# the ~ rule does not match.
home_bash_rules() {
  local rule
  for rule in ${RUN_EXTRA_ALLOW[@]+"${RUN_EXTRA_ALLOW[@]}"}; do
    case "$rule" in 'Bash(~/'*) echo "Bash($HOME/${rule#'Bash(~/'}" ;; esac
  done
  return 0
}

# Read-only git rules for exact paths, for a session that reads with git -C <absolute path>:
# ref verbs (no file content) for the main checkout, the other projects of the dashboard group
# (DASH_LOCAL_REPOS, one root per line) and the submodules of the main checkout; also the
# content verbs for the run worktree and its submodules. A path with a space or another
# special character gets none (the submoduleAllow() rule).
local_git_rules() { # $1 = the run worktree (may be empty)
  [ -n "${REPO:-}" ] || return 0
  local wt="${1:-}" r p v line
  local subs=() refs=("$REPO") content=()
  if [ -f "$REPO/.gitmodules" ]; then
    while IFS= read -r line; do
      p="${line#* }"
      [ -n "$p" ] && [ "$p" != "$line" ] && subs+=("$p")
    done < <(git config -f "$REPO/.gitmodules" --get-regexp '^submodule\..*\.path$' 2>/dev/null || true)
  fi
  while IFS= read -r line; do
    line="${line%/}"
    [ -n "$line" ] && [ -d "$line" ] && [ "$line" != "$REPO" ] && refs+=("$line")
  done <<< "${DASH_LOCAL_REPOS:-}"
  for p in ${subs[@]+"${subs[@]}"}; do refs+=("$REPO/$p"); done
  if [ -n "$wt" ] && [ -d "$wt" ]; then
    content+=("$wt")
    for p in ${subs[@]+"${subs[@]}"}; do content+=("$wt/$p"); done
  fi
  for r in "${refs[@]}" ${content[@]+"${content[@]}"}; do
    [[ "$r" =~ ^[A-Za-z0-9_./-]+$ ]] || continue
    for v in merge-base rev-parse ls-tree; do echo "Bash(git -C $r $v*)"; done
    echo "Bash(git -C $r branch --show-current)"
  done
  # rev-list only where the content verbs are allowed: its --format prints commit messages
  for r in ${content[@]+"${content[@]}"}; do
    [[ "$r" =~ ^[A-Za-z0-9_./-]+$ ]] || continue
    for v in rev-list log show cat-file status diff ls-files; do echo "Bash(git -C $r $v*)"; done
  done
  return 0
}

# the browser test looks for the dev-server port; generic code, so a kept CONFIG block gets
# the rules too
browser_port_rules() {
  if [ -n "${BROWSER_TEST_PROJECT:-}" ]; then
    echo 'Bash(lsof -i*)'
    echo 'Bash(lsof -nP -i*)'
  fi
  return 0
}

# per-run permission overlay: local commit rights + report writing in the MAIN repo
write_run_settings() { # $1 = output path, $2 = mode (verify|commit|pr), $3 = the run worktree, $4 = the slug (both optional)
  # push + PR rights only in pr mode. The push names the run's own branch exactly: a prefix
  # rule on auto/* also matches a refspec (auto/x:main), a second branch or --force.
  local pr_rules='[]'
  # RUN_BASE = the base of the run that the settings are for (empty: $BASE_BRANCH); RUN_FINAL_BASE =
  # the Final base of a stacked run (empty: none): Ship can switch to it (ship.mjs base) in the session
  local fb="${RUN_FINAL_BASE:-}"
  [ "$fb" != "${RUN_BASE:-$BASE_BRANCH}" ] || fb=""
  [ "${2:-}" = "pr" ] && pr_rules="$(jq -n --arg b "${RUN_BASE:-$BASE_BRANCH}" --arg s "${4:-}" --arg f "$fb" '[
    "Bash(git fetch origin " + $b + ")", "Bash(git merge --no-edit origin/" + $b + ")",
    "Bash(git merge --abort)", "Bash(git rev-list*)",
    "Bash(node .claude/scripts/ship.mjs merge --report * --base " + $b + ")",
    "Bash(node .claude/scripts/ship.mjs base --report *)",
    "Bash(gh pr create --draft*)", "Bash(gh pr view*)", "Bash(gh pr edit*)",
    "Bash(gh issue comment*)", "Bash(gh issue edit*)", "Bash(gh project item-add*)",
    "Bash(gh issue create*)", "Bash(gh label create*)",
    "Bash(gh api repos/*/issues -X GET -f labels=from-pipeline*)"]
    + (if $s == "" then [] else ["Bash(git push -u origin auto/" + $s + ")", "Bash(git push origin auto/" + $s + ")",
      "Bash(git merge --ff-only origin/auto/" + $s + ")"] end)
    + (if $f == "" then [] else ["Bash(git fetch origin " + $f + ")", "Bash(git merge --no-edit origin/" + $f + ")",
      "Bash(node .claude/scripts/ship.mjs merge --report * --base " + $f + ")"] end)')"
  # gh issue edit is only for --add-assignee (skill-6-finish): in pr mode the run refuses its
  # other options, so text that the run reads (a ticket comment) cannot retitle or rewrite an issue
  local pr_deny='[]'
  [ "${2:-}" = "pr" ] && pr_deny='["Bash(gh issue edit*--title*)", "Bash(gh issue edit*--body*)",
    "Bash(gh issue edit* -t*)", "Bash(gh issue edit* -b*)", "Bash(gh issue edit* -F*)",
    "Bash(gh issue edit*--remove*)", "Bash(gh issue edit*--add-label*)", "Bash(gh issue edit* -l*)",
    "Bash(gh issue edit*--add-project*)", "Bash(gh issue edit*--milestone*)", "Bash(gh issue edit* -m*)"]'
  # rules derived from RUN_EXTRA_ALLOW and local facts, one per line (a rule can hold spaces and *)
  local derived=() rule
  while IFS= read -r rule; do [ -n "$rule" ] && derived+=("$rule"); done < <(real_read_rules; home_bash_rules; local_git_rules "${3:-}"; browser_port_rules)
  # the compaction hooks (compact-hooks.mjs of the main checkout, not the worktree copy that the
  # run edits): only for a run with a slug and the compaction window on (compact_window). The window
  # also goes into env: an env value of the user settings would else override the exported one.
  # The report guard (PreToolUse, compact-hooks.mjs guard) is on for every run with a slug, also
  # with the window off: a session without compaction can still remove Timeline lines with an edit
  local hooks=off window="" guard=off
  # the Read hook (big-file-guard.mjs of the main checkout): only for a run with a slug, unless
  # AUTO_PIPELINE_BIG_FILE_RULE=0
  local read_guard=off
  if [ -n "${4:-}" ]; then
    window="$(compact_window)"
    case "$window" in off*) ;; *) hooks=on ;; esac
    guard=on
    [ "${AUTO_PIPELINE_BIG_FILE_RULE:-1}" = "0" ] || read_guard=on
  fi
  # lean start (lean_start): no claude.ai connectors, no auto memory, no built-in git
  # instructions, no ~/.claude/CLAUDE.md (claudeMdExcludes: the user settings stay), and these
  # skills off: the user-level skills, the synced claude.ai skills (~/.claude/skills/synced/<id>/<name>)
  # and LEAN_OFF_SKILLS. browser-usability-test and the names that the repo has in .claude/skills/
  # stay on (the repo's own skill wins over a user skill of that name). The repo skills of
  # LEAN_OFF_REPO_SKILLS (only a person starts them) are off with no folder check.
  local lean=off skills='{}' d name own="${3:-$REPO}" names=()
  if [ "$(lean_start)" = on ]; then
    lean=on
    for d in "$HOME"/.claude/skills/*/ "$HOME"/.claude/skills/synced/*/*/ ${LEAN_OFF_SKILLS[@]+"${LEAN_OFF_SKILLS[@]}"}; do
      case "$d" in
        */) [ -f "${d}SKILL.md" ] || continue; name="$(basename "$d")" ;;
        *) name="$d" ;;
      esac
      [ "$name" != browser-usability-test ] || continue
      [ ! -d "$own/.claude/skills/$name" ] || continue
      names+=("$name")
    done
    names+=(${LEAN_OFF_REPO_SKILLS[@]+"${LEAN_OFF_REPO_SKILLS[@]}"})
    skills="$(jq -n '$ARGS.positional | unique | map({ key: ., value: "off" }) | from_entries' --args ${names[@]+"${names[@]}"})"
  fi
  jq -n --arg repo "$REPO" --argjson pr "$pr_rules" --argjson prdeny "$pr_deny" --arg hooks "$hooks" --arg window "$window" \
    --arg guard "$guard" --arg lean "$lean" --argjson skills "$skills" --arg userMd "$HOME/.claude/CLAUDE.md" \
    --arg script "$REPO/.claude/scripts/compact-hooks.mjs" --arg report "${RUNS_DIR:-$REPO/.plans/auto-runs}/${4:-}.md" \
    --arg readGuard "$read_guard" --arg guardScript "$REPO/.claude/scripts/big-file-guard.mjs" --arg slug "${4:-}" --arg project "$(basename "$REPO")" \
    --args '($repo | ltrimstr("/")) as $r
  | (if $hooks == "on" then {
      PreCompact: [{ matcher: "auto", hooks: [{ type: "command", command: ("node " + ($script|@sh) + " pre --report " + ($report|@sh)) }] }],
      SessionStart: [{ matcher: "compact", hooks: [{ type: "command", command: ("node " + ($script|@sh) + " post --report " + ($report|@sh)) }] }]
    } else {} end) as $compact
  | ((if $guard == "on" then [
      { matcher: "Edit|MultiEdit|Write", hooks: [{ type: "command", command: ("node " + ($script|@sh) + " guard --report " + ($report|@sh)) }] }
    ] else [] end)
    + (if $readGuard == "on" then [
      { matcher: "Read", hooks: [{ type: "command", command: ("node " + ($guardScript|@sh) + " --report " + ($report|@sh) + " --slug " + ($slug|@sh) + " --project " + ($project|@sh)) }] }
    ] else [] end)) as $pre
  | (if $pre == [] then {} else { PreToolUse: $pre } end) as $guardHooks
  | {
    permissions: { deny: $prdeny, allow: ([
      "Bash(git add*)",
      "Bash(git commit*)",
      "Bash(node .claude/scripts/ship.mjs commit --report *)",
      "Bash(git restore*)",
      "Bash(git mv*)",
      "Bash(git rev-parse*)",
      "Bash(git hash-object*)",
      "Bash(mkdir*)",
      ("Read(//" + $r + "/.plans/auto-runs/**)"),
      ("Edit(//" + $r + "/.plans/auto-runs/**)")
    ] + $ARGS.positional + $pr) }
  } + (((if $hooks == "on" then { CLAUDE_CODE_AUTO_COMPACT_WINDOW: $window } else {} end)
    + (if $lean == "on" then { CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: "1" } else {} end))
    | if . == {} then {} else { env: . } end)
  + (if ($compact + $guardHooks) == {} then {} else { hooks: ($compact + $guardHooks) } end)
  + (if $lean == "on" then { disableClaudeAiConnectors: true, skillOverrides: $skills, claudeMdExcludes: [$userMd] } else {} end)' ${RUN_EXTRA_ALLOW[@]+"${RUN_EXTRA_ALLOW[@]}"} ${derived[@]+"${derived[@]}"} > "$1"
}

# the related repos of the run (DASH_RELATED_REPOS, set by the plans dashboard) as a run file:
# the run opens its tickets for defects of another repo there. A bad value gives no file.
write_related() { # $1 = output path, $2 = report, $3 = "resume" on a resume
  if [ -z "${DASH_RELATED_REPOS+x}" ]; then
    # not set: a resume by hand keeps the file of the launch; a launch by hand gets no list
    [ "${3:-}" = "resume" ] || rm -f "$1"
    return 0
  fi
  if printf '%s' "$DASH_RELATED_REPOS" | jq -e '(.self | type == "string") and (.self | test("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")) and (.related | type == "array" and length > 0) and all(.related[]; (.repo | type == "string") and (.repo | test("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")))' >/dev/null 2>&1; then
    printf '%s' "$DASH_RELATED_REPOS" | jq . > "$1"
  else
    rm -f "$1"
    if [ -n "$DASH_RELATED_REPOS" ] && [ -f "${2:-}" ]; then
      echo "- $(now) — related repos ignored: DASH_RELATED_REPOS is not valid" >> "$2"
    fi
  fi
  return 0
}

# merge the repo allowlist + per-run overlay into ALLOW_RULES, passed via --allowedTools:
# CLI rules are honored in untrusted worktrees, settings-file allowlists are not
build_allow_rules() { # $1 = run-settings path
  local files=("$1") f
  for f in "$REPO/.claude/settings.json" "$REPO/.claude/settings.local.json"; do
    [ -f "$f" ] && files+=("$f")
  done
  ALLOW_RULES=()
  while IFS= read -r rule; do
    [ -n "$rule" ] && ALLOW_RULES+=("$rule")
  done < <(jq -r -s 'map(.permissions.allow // []) | add | unique | .[]' \
    "${files[@]}" 2>/dev/null)
  DENY_RULES=()
  while IFS= read -r rule; do
    [ -n "$rule" ] && DENY_RULES+=("$rule")
  done < <(jq -r -s 'map(.permissions.deny // []) | add | unique | .[]' \
    "${files[@]}" 2>/dev/null)
}

# --- preflight ----------------------------------------------------------------
# A run that hits a refused command or a broken generator stops hours later as BLOCKED.
# The preflight finds that before the session starts.

# true when one of the rules ($2...) matches the command $1 the way Claude Code matches
# Bash(...) rules: "*" is any text, a trailing ":*" is a prefix
rule_matches() {
  local cmd="$1" rule pat
  shift
  for rule in "$@"; do
    case "$rule" in 'Bash('*')') ;; *) continue ;; esac
    pat="${rule#Bash(}"
    pat="${pat%)}"
    case "$pat" in *':*') pat="${pat%:\*}*" ;; esac
    # only "*" is a wildcard in a rule: "[", "]" and "?" are plain text
    pat="${pat//\[/\\[}"
    pat="${pat//\]/\\]}"
    pat="${pat//\?/\\?}"
    # shellcheck disable=SC2053 # the rule is a glob pattern
    [[ "$cmd" == $pat ]] && return 0
  done
  return 1
}

# the commands a run will need, one per line, written the way the session runs them.
# The repo's own commands with "run": true come from .claude/bootstrap.json at each launch,
# so a kept CONFIG block cannot hide a new one. They are checked, never run.
run_commands() {
  local c
  for c in ${PREFLIGHT_CMDS[@]+"${PREFLIGHT_CMDS[@]}"}; do echo "$c"; done
  # the suite marks of the test, verify and ship steps
  echo "node .claude/scripts/suite-mark.mjs check full --report x.md"
  # the test line of the full test rows (test, verify, ship)
  echo "node .claude/scripts/check-slot.mjs full"
  # the ship script of the document and ship steps
  echo "node .claude/scripts/ship.mjs case --report x.md --base x"
  # the guard of a fast run (phase-fast.md)
  echo "node .claude/scripts/lane-check.mjs diff --base origin/x"
  if [ -f "${REPO:-}/.claude/bootstrap.json" ]; then
    jq -r '.stack.extraCommands[]? | select(.run == true) | .cmd // empty | gsub("^\\s+|\\s+$"; "")' "${REPO:-}/.claude/bootstrap.json" 2>/dev/null \
      || echo "(.claude/bootstrap.json cannot be read, so its run commands were not checked)"
  fi
  if [ -n "$BROWSER_TEST_PROJECT" ]; then
    echo "node $HOME/.claude/skills/browser-usability-test/scripts/profile.mjs resolve"
    echo "QA_APP_URL=http://localhost:3999 node $HOME/.claude/skills/browser-usability-test/scripts/smoke.mjs /"
    echo "node $HOME/.claude/skills/browser-usability-test/scripts/compare.mjs items.json"
    echo "QA_ACCOUNT=x node $HOME/.claude/skills/browser-usability-test/scripts/run.mjs /tmp/flow.mjs"
    echo "curl -s -o /dev/null -w %{http_code} https://github.com/user-attachments/assets/x"
  fi
  return 0
}

# deletes the suite marks of exactly one slug (a mark of an earlier run never counts),
# and the .tmp-<pid> file that a killed record leaves;
# the suite part has no "-", so <slug>-suite-other-suite-full.json of another slug stays
drop_suite_marks() {
  local f rest
  for f in "$RUNS_DIR/$1"-suite-*; do
    [ -e "$f" ] || continue
    rest="${f#"$RUNS_DIR/$1"-suite-}"
    [[ "$rest" =~ ^[a-z0-9]+(\.pending)?\.json(\.tmp-[0-9]+)?$ ]] && rm -f "$f"
  done
  return 0
}

# exits when a tool that a launch or a resume needs is missing; the preflight reads its
# rules with jq, so without this check a missing jq looks like a bad .claude/bootstrap.json
need_tools() {
  command -v claude >/dev/null || { echo "claude CLI not found"; exit 1; }
  command -v jq >/dev/null || { echo "jq not found"; exit 1; }
}

# --- trust --------------------------------------------------------------------
# An untrusted workspace makes a session ignore .claude/settings.json.

# true when ~/.claude.json marks the path $1 trusted (its trust dialog was accepted)
is_trusted() { # $1 = path
  [ -f "$HOME/.claude.json" ] || return 1
  [ "$(jq -r --arg p "$1" '.projects[$p].hasTrustDialogAccepted // false' "$HOME/.claude.json" 2>/dev/null)" = "true" ]
}

# An untrusted main checkout is a warning, never a stop. The run gets its allow rules through
# --allowedTools (build_allow_rules), which a headless session honours whether or not the
# workspace is trusted; a session outside the launcher (a chat that continues the run) may
# ignore .claude/settings.json. Call it after need_tools (it reads ~/.claude.json with jq).
warn_if_untrusted() {
  if ! is_trusted "$REPO"; then
    echo "WARNING: $REPO is not trusted in ~/.claude.json — the run uses --allowedTools; .claude/settings.json may be ignored."
    echo "         To trust it: run 'claude' once in $REPO and accept the trust dialog."
  fi
  return 0
}

# --- one run at a time ----------------------------------------------------------
# ONE_RUN_AT_A_TIME=1 (CONFIG): the runs of this repo share one local app, one database or
# one rate limit, so two live runs break each other. The lock is the <slug>-chain.pid file
# that start_session writes for each run and removes when the chain ends. A file whose pid
# is gone is stale (a killed chain) and does not count.

# Prints "<slug> (pid <pid>)" of the first run whose session chain is live, and returns 0.
# Returns 1 when no run is live.
live_run() {
  local f pid
  for f in "$RUNS_DIR"/*-chain.pid; do
    [ -e "$f" ] || continue
    pid="$(cat "$f" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      echo "$(basename "$f" -chain.pid) (pid $pid)"
      return 0
    fi
  done
  return 1
}

# exits when ONE_RUN_AT_A_TIME is 1 and another run is live; a no-op when it is 0
refuse_if_run_live() {
  [ "$ONE_RUN_AT_A_TIME" = 1 ] || return 0
  local holder
  holder="$(live_run)" || return 0
  echo "REFUSED: another run is live: $holder."
  echo "         One run at a time (ONE_RUN_AT_A_TIME=1 in the CONFIG block): the runs share one local app, database or rate limit."
  echo "         Watch it with: bash .claude/scripts/auto-pipeline.sh --status"
  exit 1
}

# exits when a needed command matches no allow rule, or matches a deny rule
check_run_permissions() {
  local cmd
  local refused=()
  while IFS= read -r cmd; do
    [ -n "$cmd" ] || continue
    # the read error of run_commands() is refused before the rules: a wide rule such as Bash(*) must not hide it
    case "$cmd" in '(.claude/bootstrap.json cannot be read'*) refused+=("$cmd"); continue ;; esac
    if rule_matches "$cmd" ${DENY_RULES[@]+"${DENY_RULES[@]}"}; then
      refused+=("$cmd   (a deny rule matches)")
    elif ! rule_matches "$cmd" ${ALLOW_RULES[@]+"${ALLOW_RULES[@]}"}; then
      refused+=("$cmd")
    fi
  done < <(run_commands)
  [ "${#refused[@]}" -eq 0 ] && return 0
  echo "FATAL: preflight — the headless run would be refused these commands:"
  printf '  %s\n' "${refused[@]}"
  echo "Add an allow rule for each (pipeline.runAllow or pipeline.preflight in .claude/bootstrap.json,"
  echo "then /bootstrap-project --upgrade; or RUN_EXTRA_ALLOW in this script's CONFIG). A stack.extraCommands row with"
  echo "\"run\": true gets its rule when the upgrade takes the answers (--reset-config --apply .claude/scripts/auto-pipeline.sh)."
  echo "When .claude/bootstrap.json cannot be read, make it valid JSON first. Nothing was launched."
  exit 1
}

# prints the reason when plan-lanes fails or cannot read the plan's files (stale roots)
lanes_problem() { # $1 = slug
  local out
  [ -f "$REPO/.claude/scripts/plan-lanes.mjs" ] || return 0
  out="$(cd "$REPO" && node .claude/scripts/plan-lanes.mjs --json 2>/dev/null)" \
    || { echo "plan-lanes.mjs --json failed (run it in the repo to see why)"; return 0; }
  printf '%s' "$out" | jq -e . >/dev/null 2>&1 || { echo "plan-lanes.mjs --json did not print JSON"; return 0; }
  printf '%s' "$out" | jq -r --arg s "$1" '
    [(.excluded // [])[] | select(.slug == $s and ((.unresolvedNames // []) | length) > 0
      and ((.reason // "") | startswith("names no code files")))][0] // empty
    | "plan-lanes cannot place the plan: unresolved \(.unresolvedNames | join(", ")); check layout.folders in .claude/bootstrap.json and the roots in plan-lanes.mjs"'
  return 0
}

# runs the needed commands once in the worktree; prints the first problem, or nothing
worktree_problem() { # $1 = worktree, $2 = log, $3 = "fresh" when the tree must stay clean
  local c out dirty
  local argv=()
  for c in ${PREFLIGHT_CMDS[@]+"${PREFLIGHT_CMDS[@]}"}; do
    read -r -a argv <<< "$c"
    echo "-> preflight: $c" >> "$2"
    ( cd "$1" && "${argv[@]}" ) >> "$2" 2>&1 || { echo "\`$c\` failed in the worktree (see the log)"; return 0; }
  done
  if [ -n "$BROWSER_TEST_PROJECT" ]; then
    echo "-> preflight: browser-test profile resolve" >> "$2"
    out="$(cd "$1" && node "$HOME/.claude/skills/browser-usability-test/scripts/profile.mjs" resolve 2>&1)" \
      || { echo "the browser-test profile resolve failed: $(printf '%s' "$out" | tail -n 1)"; return 0; }
    printf '%s' "$out" | jq -e --arg p "$BROWSER_TEST_PROJECT" '.project == $p and ((.missing // []) | length) == 0' >/dev/null 2>&1 \
      || { echo "the browser-test profile is not \"$BROWSER_TEST_PROJECT\" with nothing missing: $(printf '%s' "$out" | jq -c '{project, missing}' 2>/dev/null)"; return 0; }
  fi
  if [ "${3:-}" = fresh ]; then
    dirty="$(git -C "$1" status --porcelain | head -n 5 | tr '\n' ' ')"
    [ -z "$dirty" ] || { echo "the preflight changed files in the worktree (${dirty% }) — gitignore that output"; return 0; }
  fi
  return 0
}

# marks the report BLOCKED with the preflight reason
block_preflight() { # $1 = report, $2 = reason
  sed_i 's|^## Status: .*|## Status: BLOCKED: preflight — see Diagnosis|' "$1"
  printf -- '- %s — preflight failed: %s\n\n## Diagnosis\n\nPreflight: %s. Fix the cause, then Resume.\n' "$(now)" "$2" "$2" >> "$1"
  sync_report_outcome "$1"
}

# --- session compaction -------------------------------------------------------
# The owner often continues a run in VS Code hours later, after the prompt cache expired, and
# each follow-up turn then reads the whole run again (often 400k+ tokens). Right after the run
# the cache is still warm, so a /compact costs one cache read plus the summary, and later turns
# read only the summary. AUTO_PIPELINE_COMPACT_MIN_TOKENS: compact only a context of at least
# this size; 0 turns compaction off.
COMPACT_MIN_TOKENS="${AUTO_PIPELINE_COMPACT_MIN_TOKENS:-150000}"

# what the summary must keep: the owner's follow-ups ("1A 2B", "why is F3 open?") need it
compact_instructions() {
  cat <<'EOF'
This headless auto-pipeline run has ended. The owner continues this session later to ask follow-up questions. Write a summary that keeps, with exact values:
1. The plan slug, the branch, the worktree path, the PR number and URL, the last commit (hash and subject), and what is pushed, what is only committed, and what is uncommitted.
2. The final report status, the phase where the run stopped, and why.
3. Every finding, numbered as the run numbered it, with file:line, a one-line gist, and its state (fixed, deferred, decided, open).
4. Every open decision question exactly as it was written (Question N, the facts, Option A and Option B, the recommended option), so that a reply like "1A 2B" still makes sense.
5. Commands that failed or were refused, checks that were skipped, and manual steps left for the owner.
6. Checks that ran and their results (tests with counts, revert checks, the browser test with its report link), and what was not measured.
7. The paths of the plan, the run report, the validation files, the decision sheet and the evidence files.
8. Background jobs that are still running.
9. Standing rules that the owner gave during the run.
10. The browser test report: its link, its file, the path of its items.json, the QA_DIR and the account that took the shots, and the screenshot names of each finding. Keep this rule word for word: "When a later turn fixes a browser-test finding, or the owner says they fixed one, re-read section 8 of ~/.claude/skills/browser-usability-test/SKILL.md, retake that finding's shots with QA_PHASE=after, set its result in the same items.json and run compare.mjs again, before you say the fix is done."
A code-review fix that changes a screen gets a new browser test of that screen.
Before answering a follow-up, re-read the run report, git and gh. Do not answer from this summary alone.
A later turn that changes code or answers an open question of the PR ends with the steps of .claude/skills/skill-5-ship/follow-ups.md (read it first).
EOF
}

# the transcript folder of a working directory (the same rule as vscode-session-copy.mjs)
session_dir() { echo "$HOME/.claude/projects/$(printf '%s' "$1" | sed 's/[^a-zA-Z0-9]/-/g')"; }

# Prints the session id of the run that just ended, or nothing. The log is shared by every
# session of the plan (launch, each resume, each compaction), so this reads the log only
# after byte $2, and accepts a transcript only when it changed after the marker file $4.
run_session_id() { # $1 = log, $2 = log offset, $3 = session dir, $4 = start marker
  local id f
  id="$(tail -c +"$(( $2 + 1 ))" "$1" 2>/dev/null | grep -F '"subtype":"init"' \
    | jq -rR 'fromjson? | select(.type == "system" and .subtype == "init") | .session_id // empty' 2>/dev/null \
    | head -n 1)"
  if [ -z "$id" ] && [ -d "$3" ]; then
    # transcript names are UUIDs in a folder without spaces, so word splitting is safe
    for f in $(ls -t "$3"/*.jsonl 2>/dev/null); do
      [ "$f" -nt "$4" ] || break
      head -c 65536 "$f" | grep -q '"entrypoint":"sdk-cli"' || continue
      head -c 65536 "$f" | grep -qF '/skill-auto-pipeline ' || continue
      id="$(basename "$f" .jsonl)"; break
    done
  fi
  printf '%s' "$id"
}

# --- fresh sessions -------------------------------------------------------------
# A run is a chain of up to 12 headless sessions per launch or resume: implement, test, verify,
# document + ship, finish.
# The skill (with --fresh-sessions=all) ends its session at a cut: it writes the handoff file and
# the Timeline line "handoff: written; <Phase> starts in a new session".
# AUTO_PIPELINE_FRESH_SESSIONS=3 gives three sessions (the cuts before verify and document);
# 0 gives one session for the whole run.

# Prints the report's lines that mark a cut ("handoff: written; " anywhere in the line, so a
# Timeline line with other text before it counts too), in file order. Prints nothing when there
# is none or the report is missing; returns 0.
cut_lines() { # $1 = report
  grep -F -- 'handoff: written; ' "$1" 2>/dev/null || true
}

# Prints the last cut line, in file order, that the session added: a cut line of the report that
# the copy file (the cut lines before the session) does not hold. It compares as a multiset, so a
# new line with the same text as an old line (the same second) still counts. A missing or empty
# copy file makes every cut line new. Prints nothing when the session added none; returns 0.
# Why not the last cut line of the file: run-report.mjs timeline inserts lines at the end of the
# ## Timeline section, while the launcher, the hooks and the model's own Edit appends put lines at
# the end of the file, so the last cut line of the file is not always the newest.
new_cut_line() { # $1 = report, $2 = the file with the cut lines before the session
  local copy="$2"
  [ -f "$copy" ] || copy=/dev/null
  # FILENAME == ARGV[1], not NR == FNR: with an empty copy file, NR == FNR is also true for the report lines
  cut_lines "$1" | awk 'FILENAME == ARGV[1] { c[$0]++; next } { if (c[$0] > 0) c[$0]--; else last = $0 } END { if (last != "") print last }' "$copy" - || true
}

# Prints the rank of a chain phase (test 1, verify 2, document 3, finish 4).
# Prints 0 for an unknown phase. Returns 0.
phase_rank() { # $1 = phase
  case "$1" in
    test) echo 1 ;; verify) echo 2 ;; document) echo 3 ;; finish) echo 4 ;; *) echo 0 ;;
  esac
}

# Prints the phase of the next fresh session (test, verify, document or finish), or nothing.
# A cut needs a cut line that the session added (new_cut_line, against
# the copy of the cut lines before the session) and the handoff file. The phase comes from that
# line, and the status must fit its kind.
# The chain goes only forward (test < verify < document < finish): a phase needs a rank above every phase this chain started. Returns 0.
next_fresh_phase() { # $1 = report, $2 = handoff file, $3 = the file with the cut lines before the session (cut_lines), $4 = the phases this chain started (space-separated)
  local status line phase="" rank max=0 p
  status="$(report_status "$1")"
  line="$(new_cut_line "$1" "${3:-}")"
  { [ -n "$line" ] && [ -f "$2" ]; } || return 0
  case "$line" in
    *"Test starts"*) [ "$status" = IMPLEMENTED ] && phase=test ;;
    *"Verify starts"*) [ "$status" = TESTED ] && phase=verify ;;
    *"Document starts"*)
      if [ "$status" = VERIFIED ]; then
        case "$(report_mode "$1")" in commit|pr) phase=document ;; esac
      fi ;;
    *"Finish starts"*)
      case "$status" in
        "PR OPEN"*) [ "$(report_mode "$1")" = pr ] && phase=finish ;;
      esac ;;
  esac
  [ -n "$phase" ] || return 0
  for p in ${4:-}; do
    rank="$(phase_rank "$p")"
    [ "$rank" -le "$max" ] || max="$rank"
  done
  rank="$(phase_rank "$phase")"
  [ "$rank" -gt "$max" ] && echo "$phase"
  return 0
}

# Prints the fresh-sessions option of the skill for AUTO_PIPELINE_FRESH_SESSIONS: nothing for 0,
# " --fresh-sessions" for 3 (three sessions), else " --fresh-sessions=all" (every step).
# Returns 0.
fresh_flag() {
  case "${AUTO_PIPELINE_FRESH_SESSIONS:-1}" in
    0) ;;
    3) printf ' --fresh-sessions' ;;
    *) printf ' --fresh-sessions=all' ;;
  esac
  return 0
}

# Prints the skill options of a fresh-sessions run: the option of fresh_flag, and on a resume
# with an existing handoff file also " --handoff=<file>". Prints nothing when
# AUTO_PIPELINE_FRESH_SESSIONS is 0. Returns 0.
fresh_args() { # $1 = handoff file, $2 = "resume" on a resume
  local flag
  flag="$(fresh_flag)"
  [ -n "$flag" ] || return 0
  printf '%s' "$flag"
  if [ "${2:-}" = resume ] && [ -f "${1:-}" ]; then printf ' --handoff=%s' "$1"; fi
  return 0
}

# Prints the engine options of the skill from the plans dashboard setting: " --code-review-engine=codex"
# or " --code-review-engine=claude-lean" when AUTO_PIPELINE_ENGINE_CODE_REVIEW is exactly that value, then
# " --test-review-engine=codex" when AUTO_PIPELINE_ENGINE_TEST_REVIEW is exactly codex. Any other value prints nothing (the default claude).
# Returns 0.
engine_args() {
  case "${AUTO_PIPELINE_ENGINE_CODE_REVIEW:-}" in codex|claude-lean) printf ' --code-review-engine=%s' "$AUTO_PIPELINE_ENGINE_CODE_REVIEW" ;; esac
  [ "${AUTO_PIPELINE_ENGINE_TEST_REVIEW:-}" != codex ] || printf ' --test-review-engine=codex'
  return 0
}

# Adds the Timeline line "engines requested: implement <i>, test <s>, code-review <c>, test-review <t>"
# to the report. A value is codex only when the env value is exactly codex, else claude; code-review can also be
# claude-lean. A set value that is not claude or codex (for code-review, also not claude-lean) adds
# "; <NAME>=<value> is not claude or codex" (only [A-Za-z0-9._-] kept, max 40 characters). A note of the dashboard (AUTO_PIPELINE_ENGINE_NOTE) adds " (<note>)" (one line, max 160
# characters). Returns 0.
engine_line() { # $1 = report
  local line name val i s c t note nl=$'\n' cr=$'\r'
  i=claude; s=claude; c=claude; t=claude
  [ "${AUTO_PIPELINE_ENGINE_IMPLEMENT:-}" != codex ] || i=codex
  [ "${AUTO_PIPELINE_ENGINE_TEST:-}" != codex ] || s=codex
  case "${AUTO_PIPELINE_ENGINE_CODE_REVIEW:-}" in codex|claude-lean) c="$AUTO_PIPELINE_ENGINE_CODE_REVIEW" ;; esac
  [ "${AUTO_PIPELINE_ENGINE_TEST_REVIEW:-}" != codex ] || t=codex
  line="engines requested: implement $i, test $s, code-review $c, test-review $t"
  for name in AUTO_PIPELINE_ENGINE_IMPLEMENT AUTO_PIPELINE_ENGINE_TEST AUTO_PIPELINE_ENGINE_CODE_REVIEW AUTO_PIPELINE_ENGINE_TEST_REVIEW; do
    val="${!name:-}"
    case "$val" in
      ''|claude|codex) ;;
      claude-lean) [ "$name" = AUTO_PIPELINE_ENGINE_CODE_REVIEW ] || line="$line; $name=claude-lean is not claude or codex" ;;
      *) val="${val//[^A-Za-z0-9._-]/}"; line="$line; $name=${val:0:40} is not claude or codex" ;;
    esac
  done
  note="${AUTO_PIPELINE_ENGINE_NOTE:-}"
  note="${note//$cr/ }"; note="${note//$nl/ }"
  [ -z "$note" ] || line="$line (${note:0:160})"
  echo "- $(now) — $line" >> "$1"
  return 0
}

# Saves the engines of this start in the file $1 (the engines file <slug>-engines.env), so a resume
# with no engine env uses them again. Only when at least one of the four step variables is set. Writes one
# NAME=value line for each step whose value is exactly claude or codex (code-review: also claude-lean), and
# the note line AUTO_PIPELINE_ENGINE_NOTE (only [A-Za-z0-9._ ;:%-] kept, one line, max 160 characters).
# Example: AUTO_PIPELINE_ENGINE_TEST=codex writes "AUTO_PIPELINE_ENGINE_TEST=codex". Writes $1.tmp, then
# moves it to $1; on a failed write or move it removes $1.tmp and keeps the old $1. Returns 0.
engines_save() { # $1 = file
  local name val note keep='[^A-Za-z0-9._ ;:%-]' any=0 out=''
  for name in AUTO_PIPELINE_ENGINE_IMPLEMENT AUTO_PIPELINE_ENGINE_TEST AUTO_PIPELINE_ENGINE_CODE_REVIEW AUTO_PIPELINE_ENGINE_TEST_REVIEW; do
    [ -z "${!name+x}" ] || any=1
  done
  [ "$any" = 1 ] || return 0
  note="${AUTO_PIPELINE_ENGINE_NOTE:-}"
  note="${note//$keep/}"
  for name in AUTO_PIPELINE_ENGINE_IMPLEMENT AUTO_PIPELINE_ENGINE_TEST AUTO_PIPELINE_ENGINE_CODE_REVIEW AUTO_PIPELINE_ENGINE_TEST_REVIEW; do
    val="${!name:-}"
    case "$val" in
      claude|codex) out+="$name=$val"$'\n' ;;
      claude-lean) [ "$name" != AUTO_PIPELINE_ENGINE_CODE_REVIEW ] || out+="$name=$val"$'\n' ;;
    esac
  done
  out+="AUTO_PIPELINE_ENGINE_NOTE=${note:0:160}"$'\n'
  # one write: its exit code covers the whole file, so a part-written file never replaces the last complete one
  printf '%s' "$out" > "$1.tmp" 2>/dev/null && mv -f "$1.tmp" "$1" 2>/dev/null || rm -f "$1.tmp" 2>/dev/null || true
  return 0
}

# Restores the engines of the last start from the file $1 (see engines_save), only when none of the four
# step variables is set (the env wins) and $1 is a file. Accepts a step line only for the four names with
# exactly claude or codex (code-review: also claude-lean), and the note line; skips any other line. Exports
# each accepted value. When it accepted at least one step value, it then sets the note to its first 120
# characters plus "; restored from the last start" (only "restored from the last start" for an empty note),
# unless the note holds that text already; with no accepted step value it does not change the note.
# Example: a file with "AUTO_PIPELINE_ENGINE_TEST=codex" exports AUTO_PIPELINE_ENGINE_TEST=codex.
# A missing or unreadable file changes nothing. Returns 0.
engines_restore() { # $1 = file
  local name val note='' keep='[^A-Za-z0-9._ ;:%-]' mark='restored from the last start' got=0
  for name in AUTO_PIPELINE_ENGINE_IMPLEMENT AUTO_PIPELINE_ENGINE_TEST AUTO_PIPELINE_ENGINE_CODE_REVIEW AUTO_PIPELINE_ENGINE_TEST_REVIEW; do
    [ -z "${!name+x}" ] || return 0
  done
  [ -f "$1" ] && [ -r "$1" ] || return 0
  while IFS='=' read -r name val || [ -n "$name" ]; do
    case "$name" in
      AUTO_PIPELINE_ENGINE_IMPLEMENT|AUTO_PIPELINE_ENGINE_TEST|AUTO_PIPELINE_ENGINE_TEST_REVIEW)
        case "$val" in claude|codex) export "$name=$val"; got=1 ;; esac ;;
      AUTO_PIPELINE_ENGINE_CODE_REVIEW)
        case "$val" in claude|codex|claude-lean) export "$name=$val"; got=1 ;; esac ;;
      AUTO_PIPELINE_ENGINE_NOTE)
        val="${val//$keep/}"; note="${val:0:160}" ;;
    esac
  done < "$1" || true
  [ "$got" = 1 ] || return 0
  case "$note" in
    *"$mark"*) ;;
    '') note="$mark" ;;
    *) note="${note:0:120}; $mark" ;;
  esac
  export AUTO_PIPELINE_ENGINE_NOTE="$note"
  return 0
}

# Prints the compaction window of a session for AUTO_PIPELINE_COMPACT_WINDOW: a whole number from
# 100000 to 9999999 (unset or empty = 200000), or "off: <reason>". The reasons, the first that
# matches wins: AUTO_PIPELINE_FRESH_SESSIONS=0, AUTO_PIPELINE_COMPACT_WINDOW=0, not a whole number,
# under 100000, over 9999999. A pure case on the values: it never fails under set -e. Returns 0.
compact_window() {
  local w="${AUTO_PIPELINE_COMPACT_WINDOW:-200000}"
  case "${AUTO_PIPELINE_FRESH_SESSIONS:-1}" in
    0) echo "off: AUTO_PIPELINE_FRESH_SESSIONS=0"; return 0 ;;
  esac
  case "$w" in
    *[!0-9]*) echo "off: AUTO_PIPELINE_COMPACT_WINDOW is not a whole number ($w)"; return 0 ;;
  esac
  # leading zeros (for example 0150000 or 00): left out, so the value is base 10, not octal,
  # and the length check below sees only the real digits
  local n="${w#"${w%%[!0]*}"}"
  case "$n" in
    '') echo "off: AUTO_PIPELINE_COMPACT_WINDOW=0"; return 0 ;;
  esac
  # more than 7 digits: over 9999999, checked by the length before any number test
  if [ "${#n}" -gt 7 ]; then echo "off: AUTO_PIPELINE_COMPACT_WINDOW $w is over 9999999"; return 0; fi
  if [ "$n" -lt 100000 ]; then echo "off: AUTO_PIPELINE_COMPACT_WINDOW $w is under 100000"; return 0; fi
  echo "$n"
  return 0
}

# Prints the lean start state of a session for AUTO_PIPELINE_LEAN_START: "on" (unset, empty or
# any value but 0), or "off: AUTO_PIPELINE_LEAN_START=0". On: the run settings turn off the
# claude.ai connectors, the skills that the run does not use (also the repo skills that only a
# person starts, LEAN_OFF_REPO_SKILLS), ~/.claude/CLAUDE.md, auto memory and
# the built-in git instructions (write_run_settings), and both claude -p calls get --strict-mcp-config
# (no MCP server of the repo or the user) and the tools of LEAN_OFF_TOOLS in --disallowedTools (deny_args). A pure case on the value: it never fails under set -e.
lean_start() {
  case "${AUTO_PIPELINE_LEAN_START:-1}" in
    0) echo "off: AUTO_PIPELINE_LEAN_START=0" ;;
    *) echo "on" ;;
  esac
  return 0
}

# the context size of a transcript, in tokens: what the last main-thread answer reported,
# or the size after the last compaction when no answer came after it
context_tokens() { # $1 = transcript
  grep -E '"type":"assistant"|"subtype":"compact_boundary"' "$1" 2>/dev/null | jq -rR 'fromjson?
    | if .type == "assistant" and .isSidechain != true and .message.usage != null then .message.usage
        | (.input_tokens // 0) + (.cache_read_input_tokens // 0) + (.cache_creation_input_tokens // 0)
      elif .subtype == "compact_boundary" then .compactMetadata.postTokens // empty
      else empty end' 2>/dev/null \
    | tail -n 1
}

compact_skip() { echo "- $(now) — compaction skipped: $1" >> "$2"; } # $1 = reason, $2 = report

# Compacts the session of the run that just ended, and writes one Timeline line either way.
# It never changes the run status. Call it with `|| true`: it must not stop the VS Code copy.
compact_session() { # $1 = worktree, $2 = report, $3 = log, $4 = run settings, $5 = log offset, $6 = start marker
  local dir id file before after boundaries rc=0
  case "$COMPACT_MIN_TOKENS" in
    ''|*[!0-9]*) compact_skip "AUTO_PIPELINE_COMPACT_MIN_TOKENS is not a number ($COMPACT_MIN_TOKENS)" "$2"; return 0 ;;
  esac
  [ "$COMPACT_MIN_TOKENS" -gt 0 ] || { compact_skip "turned off (AUTO_PIPELINE_COMPACT_MIN_TOKENS=0)" "$2"; return 0; }
  dir="$(session_dir "$1")"
  id="$(run_session_id "$3" "$5" "$dir" "$6")"
  [ -n "$id" ] || { compact_skip "no session id in the log or in $dir" "$2"; return 0; }
  file="$dir/$id.jsonl"
  [ -f "$file" ] || { compact_skip "no transcript $file" "$2"; return 0; }
  before="$(context_tokens "$file")"
  [ -n "$before" ] || { compact_skip "no context size in the transcript of session $id" "$2"; return 0; }
  if [ "$before" -lt "$COMPACT_MIN_TOKENS" ]; then
    compact_skip "context $(( before / 1000 ))k is under the $(( COMPACT_MIN_TOKENS / 1000 ))k threshold (session $id)" "$2"
    return 0
  fi
  # the dashboard does not see this process as the run: say why the VS Code copy is not there yet
  echo "- $(now) — compacting session $id ($(( before / 1000 ))k) before the VS Code copy" >> "$2"
  boundaries="$(grep -cF '"subtype":"compact_boundary"' "$file")"
  echo "-> compacting session $id ($before tokens)"
  add_dir_args
  # the same tool list as the session (deny_args), so the resume keeps its prompt cache
  deny_args
  local lean_args=()
  [ "$(lean_start)" != on ] || lean_args=(--strict-mcp-config)
  # AUTO_PIPELINE_RUN_ENDED=1: the SessionStart hook (compact-hooks.mjs post) says "the run has ended"
  ( cd "$1" && AUTO_PIPELINE_RUN_ENDED=1 claude -p "/compact $(compact_instructions)" --resume "$id" \
      --permission-mode acceptEdits --settings "$4" ${ADD_DIR_ARGS[@]+"${ADD_DIR_ARGS[@]}"} \
      ${DENY_ARGS[@]+"${DENY_ARGS[@]}"} ${lean_args[@]+"${lean_args[@]}"} \
      --verbose --output-format stream-json ) || rc=$?
  if [ "$(grep -cF '"subtype":"compact_boundary"' "$file")" -le "$boundaries" ]; then
    echo "- $(now) — compaction failed (exit code $rc): session $id keeps its full context" >> "$2"
    return 0
  fi
  after="$(grep -F '"subtype":"compact_boundary"' "$file" | tail -n 1 \
    | jq -r '.compactMetadata.postTokens // empty | . / 1000 | floor' 2>/dev/null)"
  echo "- $(now) — session compacted $(( before / 1000 ))k -> ${after:-?}k (session $id)" >> "$2"
}

# the watchdog of one Codex step, in seconds (macOS has no timeout command)
CODEX_STEP_TIMEOUT="${CODEX_STEP_TIMEOUT:-5400}"
# a value that is not a whole number would make the watchdog test fail on each loop, so it never fires
case "$CODEX_STEP_TIMEOUT" in ''|*[!0-9]*) CODEX_STEP_TIMEOUT=5400 ;; esac
# the time limit of the scoped gate after a Codex test session (codex-step.mjs gate reads it), in seconds
CODEX_GATE_TIMEOUT="${CODEX_GATE_TIMEOUT:-5400}"
case "$CODEX_GATE_TIMEOUT" in ''|*[!0-9]*|0) CODEX_GATE_TIMEOUT=5400 ;; esac
export CODEX_GATE_TIMEOUT

# Prints "codex" when the step $1 (implement or test) runs as one codex exec session, else nothing.
# Codex only when the env value of the step (AUTO_PIPELINE_ENGINE_IMPLEMENT or AUTO_PIPELINE_ENGINE_TEST)
# is exactly codex, the run is not fast, every step starts fresh (fresh_flag), the worktree has
# .codex/skills/pipeline-<phase>/SKILL.md, and (test only) codex-step.mjs stays says the plan and the
# handoff file let the test step leave Claude. When the value is codex and a condition fails, it writes
# "<phase> engine: claude (<reason>)" to the report. It runs inside the `set -euo pipefail` background
# block of start_session, so every command is guarded. Returns 0.
codex_phase_for() { # $1 = implement or test, $2 = report, $3 = worktree, $4 = plan base, $5 = handoff file, $6 = "fast" for a fast run
  local var reason="" out="" src=0
  case "$1" in
    implement) var=AUTO_PIPELINE_ENGINE_IMPLEMENT ;;
    test) var=AUTO_PIPELINE_ENGINE_TEST ;;
    *) return 0 ;;
  esac
  [ "${!var:-}" = codex ] || return 0
  if [ -n "${6:-}" ]; then
    reason="fast run"
  elif [ "$(fresh_flag)" != " --fresh-sessions=all" ]; then
    case "${AUTO_PIPELINE_FRESH_SESSIONS:-1}" in
      0) reason="fresh sessions off" ;;
      *) reason="fresh sessions 3" ;;
    esac
  elif [ ! -f "$3/.codex/skills/pipeline-$1/SKILL.md" ]; then
    reason="no .codex/skills/pipeline-$1"
  elif [ "$1" = test ]; then
    out="$(node "$REPO/.claude/scripts/codex-step.mjs" stays --plan "$3/.plans/$4" --handoff "$5" 2>/dev/null)" || src=$?
    case "$src" in
      0) reason="$(printf '%s\n' "$out" | head -n 1 || true)"; reason="${reason:-plan not read}" ;;
      # exit 1 alone is also a crash of node: only the line codex lets the step go to Codex
      1) [ "$out" = codex ] || reason="stays check failed" ;;
      *) reason="plan not read" ;;
    esac
  fi
  if [ -n "$reason" ]; then
    echo "- $(now) — $1 engine: claude ($reason)" >> "$2" || true
    return 0
  fi
  printf 'codex'
  return 0
}

# Prints the step that a resume starts as a Codex step (implement or test), or nothing for a Claude
# first session. The step comes from the cut lines of the report: "Test starts" gives test, no cut
# line gives implement, a later cut line or a PR line gives nothing. Codex starts only when the report
# is clear: a stop state, a section of the step, open lint errors, a failed hook check, an earlier
# fallback that left open work, a missing handoff file or an empty submodule folder keeps Claude, with
# the line "<step> engine: claude (<reason>)" in the report. Then codex_phase_for decides, as at a launch.
# Every command is guarded for `set -euo pipefail`. Returns 0.
# Example: the last cut line says "Test starts", AUTO_PIPELINE_ENGINE_TEST=codex, and the earlier
# fallback was "test engine: codex → claude (quota or rate limit)" → prints "test".
resume_codex_phase() { # $1 = report, $2 = handoff file, $3 = worktree, $4 = plan base
  local step=implement section="## Implementation" engine="${AUTO_PIPELINE_ENGINE_IMPLEMENT:-}"
  local cuts status reason="" lint fixed lint_at fixed_at why sub
  ! grep -q '^PR: ' "$1" 2>/dev/null || return 0
  cuts="$(cut_lines "$1")"
  case "$cuts" in
    *"Verify starts"*|*"Document starts"*|*"Finish starts"*) return 0 ;;
    *"Test starts"*) step=test; section="## Tests"; engine="${AUTO_PIPELINE_ENGINE_TEST:-}" ;;
  esac
  [ "$engine" = codex ] || return 0
  status="$(report_status "$1" 2>/dev/null || true)"
  case "$status" in
    "NEEDS DECISION"*) reason="resume after NEEDS DECISION" ;;
    FAILED*) reason="resume after FAILED" ;;
    "BLOCKED: preflight"*)
      # with no session yet there is no work to read; a later failed preflight hides an earlier stop state:
      # a stop of a session, or FAILED: install and FAILED: submodules of the launch (their Timeline lines)
      ! grep -qE -- 'pipeline session started|— (install|submodule checkout) failed' "$1" || reason="resume after BLOCKED" ;;
    BLOCKED*) reason="resume after BLOCKED" ;;
  esac
  if [ -z "$reason" ] && grep -qF -- 'lane: fast → full' "$1"; then reason="run left the fast lane"; fi
  if [ -z "$reason" ] && grep -q "^$section *\$" "$1"; then reason="$step section is in the report"; fi
  if [ -z "$reason" ] && grep -qE -- 'codex hook checks: (failed|not run)' "$1"; then
    reason="codex hook checks failed before"
  fi
  if [ -z "$reason" ]; then
    lint="$(grep -cF -- 'codex hook checks: lint errors' "$1" || true)"
    fixed="$(grep -cF -- 'codex lint fixed' "$1" || true)"
    # the times of the last line of each kind: the launcher adds its lines at the end of the file, a
    # session adds its lines inside ## Timeline, so the order in the file is not the order of the events
    lint_at="$(grep -oE -- '[0-9]{2}:[0-9]{2}:[0-9]{2} — codex hook checks: lint errors' "$1" | tail -n 1 || true)"
    fixed_at="$(grep -oE -- '[0-9]{2}:[0-9]{2}:[0-9]{2} — codex lint fixed' "$1" | tail -n 1 || true)"
    # a new Codex step would delete the lint file that the line names; a lint line with no later fixed
    # line is open, also when an earlier lint line has two fixed lines. A session line has no date, so
    # a fix after midnight looks older than its lint line: Claude goes on, the safe side
    if [ "${lint:-0}" -gt "${fixed:-0}" ] ||
      { [ -n "$lint_at" ] && ! [[ "${lint_at%% *}" < "${fixed_at%% *}" ]]; }; then
      reason="lint errors of codex are open"
    fi
  fi
  if [ -z "$reason" ]; then
    why="$(sed -n "s/^- .* — $step engine: codex → claude (\(.*\)) *\$/\1/p" "$1" | tail -n 1 || true)"
    case "$why" in
      ""|"quota or rate limit"|"codex not available"|"mark failed") ;;
      *) reason="codex fell back before: $why" ;;
    esac
  fi
  if [ -z "$reason" ] && [ "$step" = test ] && [ ! -f "$2" ]; then reason="no handoff file"; fi
  if [ -z "$reason" ] && [ -f "$3/.gitmodules" ]; then
    # -z gives "<key>\n<path>" per entry: the key holds the submodule name, which can have a space
    while IFS= read -r -d '' sub; do
      sub="${sub#*$'\n'}"
      { [ -n "$sub" ] && [ -z "$(ls -A "$3/$sub" 2>/dev/null || true)" ]; } || continue
      reason="submodule $sub is not checked out"
      break
    done < <(git config -z -f "$3/.gitmodules" --get-regexp '^submodule\..*\.path$' 2>/dev/null || true)
  fi
  if [ -n "$reason" ]; then
    echo "- $(now) — $step engine: claude ($reason)" >> "$1" || true
    return 0
  fi
  if [ "$(codex_phase_for "$step" "$1" "$3" "$4" "$2" "")" = codex ]; then printf '%s' "$step"; fi
  return 0
}

# Runs one Codex step of the chain: the tree mark, one codex exec session with the pipeline-<phase>
# skill, for a test step that ended with exit 0 the scoped gate (codex-step.mjs gate: the scope, the
# scoped run and the sort, written into the result block, within CODEX_GATE_TIMEOUT seconds), the hook
# checks (codex-step.mjs check), the post-edit lint of each changed file, a second check after the lint,
# then codex-step.mjs finish. Sets CODEX_RESULT to cut (finish wrote the section, the
# status, the handoff file and the cut line), fallback (the Claude session of the same phase runs next;
# CODEX_REASON says why) or failed (the report is FAILED: <phase>; the chain ends). CODEX_CHANGED holds
# the paths that the first check printed. Each node and codex command runs under the tag
# "auto-pipeline codex: /skill-auto-pipeline <plan> <phase>", so the dashboard and --resume see the
# run as live. Codex runs in its own process group; the watchdog stops that group by its PID after
# CODEX_STEP_TIMEOUT seconds. Every command is guarded: it runs inside the `set -euo pipefail` block.
# With $7 set (the first step of a resume), the prompt also says that the worktree can hold the work of an
# earlier session, and names the run report and the handoff file.
# Returns 0.
codex_step() { # $1 = phase, $2 = worktree, $3 = report, $4 = run log, $5 = plan base, $6 = handoff file, $7 = "yes" for a resumed step (optional)
  # one lint file per phase: a Codex test step right after a Codex implement step must not remove
  # the implement lint file that its Timeline line names (nobody fixed it yet)
  local last="${3%.md}-codex-$1.txt" out="${3%.md}-codex-$1.out" mark="${3%.md}-codex-mark.json" lint="${3%.md}-codex-$1-lint.txt"
  local tag="auto-pipeline codex: /skill-auto-pipeline $5 $1" step_js="$REPO/.claude/scripts/codex-step.mjs"
  local cli="" prompt again="" files rc=0 crc=0 frc=0 grc=0 glog="" cpid wpid changed="" checks=0 linted f lrc err n=0 line
  CODEX_RESULT=fallback; CODEX_REASON=""; CODEX_CHANGED=""
  rm -f "$last" "$out" "$lint" || true
  cli="$(command -v codex 2>/dev/null || true)"
  if [ -z "$cli" ] && [ -x "$HOME/.local/bin/codex" ]; then cli="$HOME/.local/bin/codex"; fi
  if [ -z "$cli" ] || ! "$cli" login status >/dev/null 2>&1; then
    CODEX_REASON="codex not available"; return 0
  fi
  rm -f "$mark" 2>/dev/null || true
  ( cd "$2" && sh -c '"$@"; exit $?' "$tag" node "$step_js" mark --worktree "$2" --out "$mark" ) >> "$4" 2>&1 || rc=$?
  if [ "$rc" -ne 0 ] || [ ! -f "$mark" ]; then
    # Codex has not run: the tree is as the last session left it
    CODEX_REASON="mark failed"; return 0
  fi
  sed_i 's|^## Status: .*|## Status: RUNNING|' "$3" || true
  echo "- $(now) — codex $1: started" >> "$3" || true
  echo "$(now) codex $1: started (output: $out)" >> "$4" || true
  if [ -n "${7:-}" ]; then
    files="the run report $3"
    [ ! -f "$6" ] || files="$files and the handoff file $6"
    again=" An earlier session of this step stopped: the worktree can hold its uncommitted work. Read git status and git diff first, keep the work that matches the plan, and do the rest. Read $files for the state and the decisions of the run; never write them."
  fi
  prompt="Use the pipeline-$1 skill from this repository (.codex/skills/pipeline-$1/SKILL.md) and follow it exactly. Plan: .plans/$5. Base: ${RUN_BASE:-$BASE_BRANCH}. Read the skill file first.$again Your final message must be only the result block of the skill."
  rc=0
  (
    # its own process group, so the watchdog stops Codex and every command that it started
    set -m
    # append mode (the file was removed above): a later Codex write never overwrites the timeout line of the watchdog.
    # full access (owner decision on #112): in the workspace-write sandbox the tests cannot open a port, and with
    # its network on the suite still fails; the skill limits Codex to the worktree, and the hook checks run after it
    ( cd "$2" && exec sh -c '"$@"; exit $?' "$tag" "$cli" exec --sandbox danger-full-access \
        -o "$last" "$prompt" ) < /dev/null >> "$out" 2>&1 &
    cpid=$!
    set +m
    (
      n=0 limit="$CODEX_STEP_TIMEOUT"
      while kill -0 "$cpid" 2>/dev/null; do
        if [ "$n" -ge "$limit" ]; then
          echo "auto-pipeline: codex step timeout after $limit s" >> "$out" || true
          kill -TERM -- "-$cpid" 2>/dev/null || true
          # a group that ignores TERM gets KILL after 10 s, so the wait below never hangs
          n=0
          while kill -0 "$cpid" 2>/dev/null && [ "$n" -lt 10 ]; do sleep 1; n=$(( n + 1 )); done
          kill -KILL -- "-$cpid" 2>/dev/null || true
          break
        fi
        sleep 1
        n=$(( n + 1 ))
      done
    ) &
    wpid=$!
    crc=0
    wait "$cpid" || crc=$?
    wait "$wpid" || true
    exit "$crc"
  ) || rc=$?
  echo "$(now) codex $1: exit $rc" >> "$4" || true
  # the scoped gate of a done test session runs here, not in Codex (Codex polls a long run), and before the
  # hook checks: the check and the lint then also cover what the tests wrote. It rewrites the result block.
  if [ "$1" = test ] && [ "$rc" -eq 0 ] && ! grep -q '^auto-pipeline: codex step timeout' "$out" 2>/dev/null; then
    echo "- $(now) — codex test: gate started" >> "$3" || true
    glog="${3%.md}-codex-gate.out"
    ( cd "$2" && sh -c '"$@"; exit $?' "$tag" node "$step_js" gate --worktree "$2" --base "origin/${RUN_BASE:-$BASE_BRANCH}" \
        --out "$last" --log "$glog" ) >> "$4" 2>&1 || grc=$?
  fi
  # the hook checks, whatever the exit of Codex; once more after a lint run (the lint can rewrite files)
  while :; do
    crc=0
    changed="$( cd "$2" && sh -c '"$@"; exit $?' "$tag" node "$step_js" check --worktree "$2" --mark "$mark" --report "$3" --phase "$1" 2>> "$4" )" || crc=$?
    if [ "$crc" -eq 1 ]; then
      CODEX_RESULT=failed; CODEX_REASON="hook checks failed"; return 0
    fi
    if [ "$crc" -ne 0 ]; then
      # fail closed: an unchecked tree never goes on
      sed_i "s|^## Status: .*|## Status: FAILED: $1|" "$3" || true
      echo "- $(now) — codex hook checks: not run (exit $crc)" >> "$3" || true
      printf '\n## Diagnosis\n\n- the hook check after Codex could not run (exit %s); check the tree by hand, then Resume.\n' "$crc" >> "$3" || true
      CODEX_RESULT=failed; CODEX_REASON="hook checks not run"; return 0
    fi
    checks=$(( checks + 1 ))
    [ "$checks" -eq 1 ] || break
    CODEX_CHANGED="$changed"
    linted=0
    if [ -n "$changed" ] && [ -f "$2/.claude/scripts/post-edit-lint.sh" ]; then
      while IFS= read -r f; do
        [ -n "$f" ] && [ -f "$2/$f" ] && [ ! -L "$2/$f" ] || continue
        linted=1
        lrc=0
        err="$( jq -n --arg p "$2/$f" '{tool_input:{file_path:$p}}' \
          | ( cd "$2" && CLAUDE_PROJECT_DIR="$2" sh -c '"$@"; exit $?' "$tag" bash .claude/scripts/post-edit-lint.sh 2>&1 >/dev/null ) )" || lrc=$?
        if [ "$lrc" -eq 2 ]; then
          n=$(( n + 1 ))
          { echo "== $f"; printf '%s\n' "$err"; } >> "$lint" || true
        fi
      done <<< "$changed"
      [ "$n" -eq 0 ] || echo "- $(now) — codex hook checks: lint errors in $n files ($lint)" >> "$3" || true
    fi
    [ "$linted" -eq 1 ] || break
  done
  if grep -q '^auto-pipeline: codex step timeout' "$out" 2>/dev/null; then
    CODEX_REASON="timeout"; return 0
  fi
  if [ "$rc" -ne 0 ]; then
    # only after a failed exit: a done step can print these words from the files it read
    if grep -qiE 'quota|usage limit|rate limit|billing' "$out" 2>/dev/null; then
      CODEX_REASON="quota or rate limit"
    else
      CODEX_REASON="codex exit $rc"
    fi
    return 0
  fi
  if [ "$1" = implement ] && [ -z "$CODEX_CHANGED" ] && ! grep -q '^## Result: failed' "$last" 2>/dev/null; then
    # exit 0 and a done block are no proof of work: Codex can read the plan and stop with no change (#112);
    # a failed block keeps its own reason (finish below gives it)
    CODEX_REASON="no change"; return 0
  fi
  if [ "$grc" -gt 1 ]; then
    # the gate could not rewrite the block (exit 2): the Claude test session runs; exit 1 is a block that falls back in finish
    CODEX_REASON="gate exit $grc"; return 0
  fi
  line=""
  if [ -f "$lint" ]; then
    line="$( cd "$2" && sh -c '"$@"; exit $?' "$tag" node "$step_js" finish --phase "$1" --report "$3" --out "$last" --handoff "$6" \
      --plan ".plans/$5" --base "origin/${RUN_BASE:-$BASE_BRANCH}" --worktree "$2" --lint "$lint" 2>> "$4" )" || frc=$?
  else
    line="$( cd "$2" && sh -c '"$@"; exit $?' "$tag" node "$step_js" finish --phase "$1" --report "$3" --out "$last" --handoff "$6" \
      --plan ".plans/$5" --base "origin/${RUN_BASE:-$BASE_BRANCH}" --worktree "$2" 2>> "$4" )" || frc=$?
  fi
  case "$frc" in
    0) CODEX_RESULT=cut ;;
    1) CODEX_REASON="$(printf '%s\n' "$line" | head -n 1 || true)"; CODEX_REASON="${CODEX_REASON:-finish exit 1}" ;;
    *) CODEX_REASON="finish exit $frc" ;;
  esac
  return 0
}

# runs the headless session in the background; $1 = worktree, $2 = prompt, $3 = report,
# $4 = log, $5 = run settings, $6 = the chain prompt (optional; empty = no chain),
# $7 = the first Codex phase (implement or test; optional, empty for a Claude first session).
# A prompt with " --resume — RESUME MODE" is a resume: its first Codex step gets the resume text of codex_step.
# A Codex pass runs codex_step instead of claude -p: a cut goes on as after a Claude session,
# a fallback runs the Claude session of the same phase, a failed check ends the chain.
# With a chain prompt, a session that ends at a cut (next_fresh_phase) is followed at once by
# a fresh session with "<chain prompt> --start-at=<phase> --handoff=<handoff file>". At most 12 sessions. Only the last session is compacted.
# The <slug>-chain.pid file lives as long as the chain: --resume and the one-run-at-a-time
# lock (live_run) read it.
start_session() {
  (
    cd "$1"
    # each session compacts itself at about this context, with the hooks of the run settings;
    # written before the background block, so the line comes before "pipeline session started"
    local window
    window="$(compact_window)"
    case "$window" in
      off*)
        unset CLAUDE_CODE_AUTO_COMPACT_WINDOW
        echo "- $(now) — compaction window: off (${window#off: })" >> "$3" ;;
      *)
        export CLAUDE_CODE_AUTO_COMPACT_WINDOW="$window"
        echo "- $(now) — compaction window: $(( window / 1000 ))k (AUTO_PIPELINE_COMPACT_WINDOW)" >> "$3" ;;
    esac
    # lean start: the run settings hold its keys; the launcher adds --strict-mcp-config
    local lean_args=()
    case "$(lean_start)" in
      on)
        lean_args=(--strict-mcp-config)
        echo "- $(now) — lean start: on" >> "$3" ;;
      *) echo "- $(now) — lean start: off (AUTO_PIPELINE_LEAN_START=0)" >> "$3" ;;
    esac
    # the Read hook of the run settings (write_run_settings): one line per launch or resume
    if [ "${AUTO_PIPELINE_BIG_FILE_RULE:-1}" = "0" ]; then
      echo "- $(now) — big-file rule: off (AUTO_PIPELINE_BIG_FILE_RULE=0)" >> "$3"
    else
      echo "- $(now) — big-file rule: on (over 800 lines, max 200-line ranges)" >> "$3"
    fi
    { trap '' HUP
      local chain="${6:-}" prompt="$2" handoff="${3%.md}-handoff.md"
      local started="" phase="" pass=0 rc=0
      # where the last session starts in the shared log, for compact_session; set before the first
      # session, so a chain that runs only Codex never compacts an old session of the log
      local log_offset start_mark cuts_before=""
      log_offset="$(wc -c < "$4" | tr -d ' ')"
      start_mark="$(mktemp)"
      # yes = a resume: only the first pass can be a Codex step that an earlier session started
      local resumed=""
      case "$2" in *" --resume — RESUME MODE"*) resumed=yes ;; esac
      # keep the Mac awake during the run (macOS only)
      local awake=()
      command -v caffeinate >/dev/null && awake=(caffeinate -i)
      # wait for background subagents and shells (browser test, dev server) instead of
      # stopping them 10 min after the last turn; that ended runs as "session exited"
      export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0
      add_dir_args
      deny_args
      # the Codex phase of the next pass (implement or test; empty = a Claude pass); the plan
      # base comes from the report name: the report is <plan base>.md
      local codex_phase="${7:-}" codex_done="" plan_base
      plan_base="$(basename "$3" .md).md"
      while :; do
        pass=$(( pass + 1 ))
        rc=0
        [ -z "$cuts_before" ] || rm -f "$cuts_before"
        cuts_before="$(mktemp)"
        cut_lines "$3" > "$cuts_before"
        if [ -n "$codex_phase" ]; then
          # a Codex pass: no claude -p; log_offset and start_mark stay on the last Claude session of
          # this chain, or on the chain start when none ran yet
          codex_done="$codex_phase"
          codex_phase=""
          if [ "$pass" -eq 1 ]; then
            codex_step "$codex_done" "$1" "$3" "$4" "$plan_base" "$handoff" "$resumed"
          else
            codex_step "$codex_done" "$1" "$3" "$4" "$plan_base" "$handoff"
          fi
          case "$CODEX_RESULT" in
            failed) break ;;
            fallback)
              echo "- $(now) — $codex_done engine: codex → claude ($CODEX_REASON)" >> "$3"
              if [ "$codex_done" = test ]; then
                prompt="$chain --start-at=test --handoff=$handoff"
              elif [ -n "$CODEX_CHANGED" ] && [ -z "$resumed" ]; then
                prompt="$2 --resume — RESUME MODE: Codex started the Implement phase and stopped (see the Timeline). Skip the clean-tree preflight. Read the report, git status and git diff, then run the Implement phase; keep the work in the tree that matches the plan."
              else
                # no changed file, or a resume: its prompt says already that a session stopped partway
                prompt="$2"
              fi
              [ "$pass" -lt 12 ] || break
              continue ;;
          esac
        else
          log_offset="$(wc -c < "$4" | tr -d ' ')"
          [ -z "$start_mark" ] || rm -f "$start_mark"
          start_mark="$(mktemp)"
          nohup ${awake[@]+"${awake[@]}"} claude -p "$prompt" \
            --permission-mode acceptEdits \
            --settings "$5" \
            ${ADD_DIR_ARGS[@]+"${ADD_DIR_ARGS[@]}"} \
            ${DENY_ARGS[@]+"${DENY_ARGS[@]}"} \
            ${lean_args[@]+"${lean_args[@]}"} \
            --allowedTools ${ALLOW_RULES[@]+"${ALLOW_RULES[@]}"} \
            --verbose \
            --output-format stream-json || rc=$?
        fi
        { [ -n "$chain" ] && [ "$pass" -lt 12 ]; } || break
        phase="$(next_fresh_phase "$3" "$handoff" "$cuts_before" "$started")"
        [ -n "$phase" ] || break
        started="${started:+$started }$phase"
        if [ "$phase" = test ] && [ "$(codex_phase_for test "$3" "$1" "$plan_base" "$handoff" "")" = codex ]; then
          codex_phase=test
        else
          echo "- $(now) — fresh session for $phase started" >> "$3"
          prompt="$chain --start-at=$phase --handoff=$handoff"
        fi
      done
      mark_ended_if_unfinished "$3" "$rc"
      # now, while the prompt cache is warm; the copy below must start from the summary
      compact_session "$1" "$3" "$4" "$5" "$log_offset" "$start_mark" || true
      rm -f "$start_mark"
      rm -f "$cuts_before"
      # the VS Code extension hides headless sessions; fork this one into a copy it lists
      node "$REPO/.claude/scripts/vscode-session-copy.mjs" "$1" || true
      rm -f "${3%.md}-chain.pid"
    } >> "$4" 2>&1 &
    # --resume reads it: the chain is live also while no session runs (no claude -p)
    echo "$!" > "${3%.md}-chain.pid"
    echo "- $(now) — pipeline session started (pid $!)" >> "$3"
  )
}

# the base of the current run: each launch, resume and --chat-rules sets it; a RUN_BASE that the
# caller exported never counts (else it reaches the preflight settings)
RUN_BASE=""
# the Final base of the current run when it is stacked (empty: not stacked); set wherever RUN_BASE is set
RUN_FINAL_BASE=""

# --- subcommand: describe -----------------------------------------------------
case "${1:-}" in
  --describe)
    cat <<JSON
{"default":"$DEFAULT_MODE","modes":[
  {"id":"verify","flag":"--stop-at-verify","label":"stop at verify — I review by hand"},
  {"id":"commit","flag":"--full","label":"full — through local commit"},
  {"id":"pr","flag":"--to-pr","label":"to PR — push auto/* and open a draft PR"}]}
JSON
    exit 0 ;;
  # The allow rules of a run's overlay, for the plans dashboard chat that continues the run.
  # Printed from this script, not read from the run folder, which the run can write.
  # Nothing is launched.
  --chat-rules)
    slug="${2:-}"
    [[ "$slug" =~ ^[A-Za-z0-9._-]+$ ]] || exit 1
    [ -f "$RUNS_DIR/$slug.md" ] || exit 1
    mode="$(report_mode "$RUNS_DIR/$slug.md")"
    case "$mode" in verify|commit|pr) ;; *) exit 1 ;; esac
    # the run base of the report goes into the PR rules: the run can edit its report, so a bad value stops
    run_base="$(report_base "$RUNS_DIR/$slug.md")"
    # only a missing line means $BASE_BRANCH; an empty value fails the check below
    [ -n "$run_base" ] || grep -q '^- \*\*Base\*\*:' "$RUNS_DIR/$slug.md" || run_base="$BASE_BRANCH"
    # a run base, or a stacked base auto/<slug> with a good Final base line
    problem="$(report_base_problem "$RUNS_DIR/$slug.md")"
    [ -z "$problem" ] || { echo "$problem" >&2; exit 1; }
    RUN_BASE="$run_base"
    RUN_FINAL_BASE=""
    [ -n "$(stack_problem "$run_base" "$slug")" ] || RUN_FINAL_BASE="$(report_final_base "$RUNS_DIR/$slug.md")"
    tmp="$(mktemp)"
    trap 'rm -f "$tmp"' EXIT
    write_run_settings "$tmp" "$mode" "$(existing_worktree "$slug")" "$slug"
    jq -r '.permissions.allow[]' "$tmp"
    exit 0 ;;
esac

# --- subcommand: status -------------------------------------------------------
# The state comes from plan-lanes.mjs, not from the report's `## Status:` line. That line
# stops changing when the session ends, so a merged run still reads "PR OPEN". plan-lanes.mjs
# reads the worktree, .plans/done/ and git instead. The report line is shown as a note.
if [ "${1:-}" = "--status" ]; then
  ls "$RUNS_DIR"/*.md >/dev/null 2>&1 || { echo "No runs yet."; exit 0; }
  # one run at a time: name the run that holds the lock, so the owner knows what to wait for
  if [ "$ONE_RUN_AT_A_TIME" = 1 ]; then
    if holder="$(live_run)"; then echo "Live run: $holder (one run at a time)"; else echo "No live run (one run at a time)."; fi
  fi
  states="$(node "$(dirname "$0")/plan-lanes.mjs" --json 2>/dev/null \
    | jq -r '[.inFlight[], .awaitingReview[], .needsCleanup[], .staleReports[]]
             | unique_by(.slug) | .[]
             | [.slug, .state, (.shippedCommit // "-")] | @tsv')" || true
  if [ -z "$states" ]; then
    # without plan-lanes, a run whose plan is in .plans/done/ on the last fetched
    # origin/<base> has landed; any other run shows its report status line
    echo "Could not get the run states from plan-lanes.mjs. State from the reports and origin/$BASE_BRANCH (or the run's sprint base):"
    for r in "$RUNS_DIR"/*.md; do
      case "$r" in *-pr-body.md|*-pr-body-live.md|*-test-review.md|*-ticket-D[0-9]*.md|*-handoff.md) continue ;; esac
      slug="$(basename "$r" .md)"
      # where the run lands: the Final base of a stacked run, else the report base;
      # a missing line or a bad value reads as $BASE_BRANCH (read only)
      rb="$(report_landed_base "$r")"
      if git -C "$REPO" cat-file -e "origin/$rb:.plans/done/$slug.md" 2>/dev/null; then
        landed="$(git -C "$REPO" log -1 --format=%h "origin/$rb" -- ".plans/done/$slug.md" 2>/dev/null || true)"
        note="landed in ${landed:-origin/$rb}$([ -d "$(existing_worktree "$slug")" ] && echo ' — needs --cleanup' || true)"
      else
        note="$(report_status "$r" | cut -c1-70)"
      fi
      printf '%-55s %s\n' "$slug" "$note"
    done
    exit 1
  fi
  printf '%-55s %-16s %s\n' "RUN" "STATE" "NOTE"
  while IFS="$(printf '\t')" read -r slug state commit; do
    case "$state" in
      awaiting-review) note="uncommitted in $(existing_worktree "$slug") — review it" ;;
      in-flight)       note="$(report_status "$RUNS_DIR/$slug.md" 2>/dev/null | cut -c1-60 || true)" ;;
      shipped)         note="landed in ${commit}$([ -d "$(existing_worktree "$slug")" ] && echo ' — needs --cleanup' || true)" ;;
      *)               note="report kept for history; no worktree, no branch" ;;
    esac
    printf '%-55s %-16s %s\n' "$slug" "$state" "$note"
  done <<< "$states"
  exit 0
fi

# --- subcommand: cleanup ------------------------------------------------------
if [ "${1:-}" = "--cleanup" ]; then
  slug="${2:?usage: --cleanup <slug>}"
  wt="$(existing_worktree "$slug")"
  branch="auto/$slug"
  if [ -d "$wt" ]; then
    # refuse on real uncommitted work; a moved submodule pointer alone is not work
    if [ -n "$(git -C "$wt" status --porcelain --ignore-submodules=all)" ]; then
      echo "Worktree has uncommitted changes — commit/ship them first, or if truly abandoning:"
      echo "  git -C \"$REPO\" worktree remove --force \"$wt\""
      exit 1
    fi
    if [ -f "$wt/.gitmodules" ]; then
      # uncommitted files inside a submodule are work too: deinit -f would delete them
      if [ -n "$(git -C "$wt" submodule foreach --quiet --recursive 'git status --porcelain' 2>/dev/null)" ]; then
        echo "A submodule in the worktree has uncommitted changes — commit or drop them first, or if truly abandoning:"
        echo "  git -C \"$REPO\" worktree remove --force \"$wt\""
        exit 1
      fi
      # submodules block `git worktree remove`: deinit them, then drop the worktree's
      # modules/ store (git refuses while .git/worktrees/<id>/modules exists, even after deinit)
      git -C "$wt" submodule deinit -f --all >/dev/null 2>&1 || true
      wt_gitdir="$(git -C "$wt" rev-parse --absolute-git-dir 2>/dev/null || true)"
      case "$wt_gitdir" in */.git/worktrees/*) rm -rf "$wt_gitdir/modules" ;; esac
    fi
    git -C "$REPO" worktree remove "$wt" \
      || { echo "Removal refused. Re-check, then: git -C \"$REPO\" worktree remove --force \"$wt\""; exit 1; }
    echo "Removed worktree $wt"
  fi
  if git -C "$REPO" show-ref --verify --quiet "refs/heads/$branch"; then
    git -C "$REPO" branch -d "$branch" \
      || { echo "Branch $branch not merged. If you are sure: git -C \"$REPO\" branch -D $branch"; exit 1; }
    echo "Deleted branch $branch"
  fi
  rm -f "$RUNS_DIR/$slug-chain.pid"
  rm -f "$RUNS_DIR/$slug-settings.json"
  drop_suite_marks "$slug"
  # the ticket bodies are on GitHub; these files hold defect evidence
  rm -f "$RUNS_DIR/$slug-related.json" "$RUNS_DIR/$slug-pr-body-live.md" "$RUNS_DIR/$slug"-ticket-D*.md
  # the handoff file and the engines file of the run
  rm -f "$RUNS_DIR/$slug-handoff.md"
  rm -f "$RUNS_DIR/$slug-engines.env"
  # the files of a Codex implement or test step (codex_step)
  rm -f "$RUNS_DIR/$slug-codex-implement.txt" "$RUNS_DIR/$slug-codex-test.txt" "$RUNS_DIR/$slug-codex-implement.out" \
    "$RUNS_DIR/$slug-codex-test.out" "$RUNS_DIR/$slug-codex-mark.json" "$RUNS_DIR/$slug-codex-implement-lint.txt" \
    "$RUNS_DIR/$slug-codex-test-lint.txt" "$RUNS_DIR/$slug-codex-gate.out"
  rm -rf "$RUNS_DIR/$slug-gh"
  if [ -f "$RUNS_DIR/$slug.md" ]; then
    # the commit that put the plan in .plans/done/ on origin/<base>, when there is one: the PR
    # merges on GitHub and the local base branch is often behind (the --status fallback reads origin too)
    # where the run lands: the Final base of a stacked run, else the report base;
    # a missing line or a bad value reads as $BASE_BRANCH (read only)
    rb="$(report_landed_base "$RUNS_DIR/$slug.md")"
    landed="$(git -C "$REPO" log -1 --format=%h "origin/$rb" -- ".plans/done/$slug.md" 2>/dev/null || true)"
    sed_i "s|^## Status:.*|## Status: CLEANED — ${landed:+shipped in $landed, }worktree and branch removed $(date +%Y-%m-%d)|" "$RUNS_DIR/$slug.md"
    sed_i '/^- \*\*Outcome\*\*:/d' "$RUNS_DIR/$slug.md"
  fi
  # drop remote-tracking refs of merged and deleted branches (origin/auto/<slug>)
  git -C "$REPO" fetch --prune --quiet origin 2>/dev/null || true
  echo "Kept report + log in .plans/auto-runs/ for history (status stamped CLEANED)."
  exit 0
fi

# --- subcommand: resume -------------------------------------------------------
if [ "${1:-}" = "--resume" ]; then
  slug="${2:?usage: --resume <slug> [--stop-at-verify | --full | --to-pr]}"
  shift 2
  STOP_AFTER=""
  for arg in "$@"; do
    case "$arg" in
      --stop-at-verify) STOP_AFTER="verify" ;;
      --full) STOP_AFTER="commit" ;;
      --to-pr) STOP_AFTER="pr" ;;
    esac
  done
  wt="$(existing_worktree "$slug")"
  report="$RUNS_DIR/$slug.md"
  log="$RUNS_DIR/$slug.log"
  run_settings="$RUNS_DIR/$slug-settings.json"
  plan_base="$slug.md"
  [ -d "$wt" ] || { echo "No worktree at $wt — nothing to resume."; exit 1; }
  [ -f "$report" ] || { echo "No report for $slug — nothing to resume."; exit 1; }
  # the report keeps the base that the worktree really has; the run can edit its report, so a bad value stops
  run_base="$(report_base "$report")"
  # only a missing line means $BASE_BRANCH; an empty value fails the check below
  [ -n "$run_base" ] || grep -q '^- \*\*Base\*\*:' "$report" || run_base="$BASE_BRANCH"
  # a run base, or a stacked base auto/<slug> with a good Final base line
  problem="$(report_base_problem "$report")"
  [ -z "$problem" ] || { echo "$problem"; exit 1; }
  # a stacked run: fetch the parent branch. When it is gone on origin (its PR merged and GitHub
  # deleted it), the run keeps the stacked base while the local ref origin/<parent> exists (Ship
  # switches to the Final base: ship.mjs base); with no local ref, ship.mjs base switches here,
  # after the live-run checks below, or the resume stops
  stack_gone=no
  RUN_FINAL_BASE=""
  if [ -z "$(stack_problem "$run_base" "$slug")" ]; then
    RUN_FINAL_BASE="$(report_final_base "$report")"
    if ! git -C "$REPO" fetch --quiet origin "+refs/heads/$run_base:refs/remotes/origin/$run_base" >/dev/null 2>&1; then
      if git -C "$REPO" rev-parse --verify --quiet "refs/remotes/origin/$run_base" >/dev/null 2>&1; then
        echo "NOTE: $slug: $run_base is gone on origin; the run keeps the local ref, and Ship switches to the final base when the parent PR merged"
      else
        stack_gone=yes
      fi
    fi
  fi
  need_tools
  # an untrusted main checkout: a warning, never a stop
  warn_if_untrusted
  check_install_tool
  if pgrep -f "claude -p /skill-auto-pipeline $plan_base" >/dev/null 2>&1; then
    echo "A pipeline session for $slug is already running."; exit 1
  fi
  if pgrep -f "auto-pipeline codex: /skill-auto-pipeline $plan_base" >/dev/null 2>&1; then
    echo "A Codex step of $slug is still running."; exit 1
  fi
  chain_pid="$(cat "$RUNS_DIR/$slug-chain.pid" 2>/dev/null || true)"
  if [ -n "$chain_pid" ] && kill -0 "$chain_pid" 2>/dev/null; then
    echo "The session chain of $slug is still running (pid $chain_pid in $RUNS_DIR/$slug-chain.pid)."; exit 1
  fi
  # one run at a time (ONE_RUN_AT_A_TIME): another run's live chain blocks this resume
  refuse_if_run_live
  # the parent branch and its local ref are gone: switch to the Final base when the parent PR
  # merged after the plan commit (ship.mjs base of the main checkout, run in the worktree)
  if [ "$stack_gone" = yes ]; then
    rc=0
    base_out="$(cd "$wt" && node "$REPO/.claude/scripts/ship.mjs" base --report "$report" 2>/dev/null)" || rc=$?
    base_stack="$(printf '%s\n' "$base_out" | sed -n 's/^stack: //p' | head -n 1)"
    if [ "$rc" = 0 ] && [ "$base_stack" = switched ]; then
      run_base="$(report_base "$report")"
      problem="$(report_base_problem "$report")"
      [ -z "$problem" ] || { echo "$problem"; exit 1; }
      RUN_FINAL_BASE=""
      [ -n "$(stack_problem "$run_base" "$slug")" ] || RUN_FINAL_BASE="$(report_final_base "$report")"
      echo "NOTE: $slug: the parent PR merged; the run base is now $run_base"
    elif [ "$rc" = 1 ] && [ -n "$base_stack" ]; then
      echo "$base_stack"; exit 1
    else
      echo "git fetch origin $run_base failed: the branch is not on origin, or no connection (a merged parent PR can delete it)"; exit 1
    fi
  fi
  if [ -z "$STOP_AFTER" ]; then
    if [ -t 0 ]; then
      printf 'Stop at verify for hands-on review? [Y/n] '
      read -r ans
      case "$ans" in n|N|no|NO) STOP_AFTER="commit" ;; *) STOP_AFTER="verify" ;; esac
    else
      echo "No terminal to ask for mode — pass --stop-at-verify, --full or --to-pr."; exit 1
    fi
  fi
  # a worktree from an older script may have empty submodule folders: check them out
  [ ! -f "$wt/.gitmodules" ] || git -C "$wt" submodule update --init --recursive >> "$log" 2>&1 || true
  RUN_BASE="$run_base"
  write_run_settings "$run_settings" "$STOP_AFTER" "$wt" "$slug"
  write_related "$RUNS_DIR/$slug-related.json" "$report" resume
  related_arg=""
  [ ! -f "$RUNS_DIR/$slug-related.json" ] || related_arg=" --related=$RUNS_DIR/$slug-related.json"
  build_allow_rules "$run_settings"
  check_run_permissions
  problem="$(worktree_problem "$wt" "$log" resume)"
  if [ -n "$problem" ]; then
    echo "SKIP: preflight failed for $slug — $problem"
    block_preflight "$report" "$problem"
    exit 1
  fi
  echo "- $(now) — resume requested (mode: $STOP_AFTER)" >> "$report"
  # a resume with no engine env uses the engines of the last start (the engines file)
  engines_restore "$RUNS_DIR/$slug-engines.env"
  engines_save "$RUNS_DIR/$slug-engines.env"
  engine_line "$report"
  set_report_line "$report" Mode "$STOP_AFTER ($(mode_label "$STOP_AFTER"))"
  set_report_line "$report" Outcome running
  # fresh sessions: the resume reads the handoff file when there is one; the chain adds its own --handoff
  fresh_arg="$(fresh_args "$RUNS_DIR/$slug-handoff.md" resume)"
  engine_arg="$(engine_args)"
  # the fast lane: the report line owns it after the launch; a run that fell back reads "full (guard: …)"
  fast_arg=""
  if [ "$(report_lane "$report")" = fast ]; then
    fast_arg=" --fast"
    fresh_arg=""
  fi
  chain=""
  [ -z "$fresh_arg" ] || chain="/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$run_base$related_arg$(fresh_flag)$engine_arg"
  # the step that the resume continues starts on Codex when its engine is codex and the report is clear;
  # a fast run and a run with fresh sessions off have no chain: they stay on Claude
  codex_first=""
  [ -z "$chain" ] || codex_first="$(resume_codex_phase "$report" "$RUNS_DIR/$slug-handoff.md" "$wt" "$plan_base")"
  start_session "$wt" "/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$run_base$related_arg$fresh_arg$engine_arg$fast_arg --resume — RESUME MODE: a prior session stopped partway (see the report's Status/Timeline). Skip the clean-tree preflight. Read the report, git log and git status, then continue from the first incomplete phase; do not redo completed phases. Do not trust prior claims that a command was permission-blocked: re-run it once before declaring it blocked." \
    "$report" "$log" "$run_settings" "$chain" "$codex_first"
  echo "Resumed $slug."
  echo "   report: .plans/auto-runs/$slug.md"
  echo "   watch:  tail -f .plans/auto-runs/$slug.log"
  exit 0
fi

# --- launch -------------------------------------------------------------------
STOP_AFTER=""
TRUST_WT="ask"
FAST="no"
# --stack-on: STACK_SET says that the option was given, apart from its value (an empty value is refused)
STACK_SET="no"
STACK_ON=""
STACK_NEEDS="REFUSED: --stack-on needs auto/<slug> (write --stack-on=auto/<slug>)"
PLANS=()
for arg in "$@"; do
  case "$arg" in
    --stop-at-verify) STOP_AFTER="verify" ;;
    --full) STOP_AFTER="commit" ;;
    --to-pr) STOP_AFTER="pr" ;;
    --fast) FAST="yes" ;;
    --trust-worktree) TRUST_WT="yes" ;;
    --stack-on) echo "$STACK_NEEDS"; exit 1 ;;
    --stack-on=*)
      [ "$STACK_SET" = no ] || { echo "REFUSED: --stack-on is given twice"; exit 1; }
      STACK_SET="yes"
      STACK_ON="${arg#--stack-on=}" ;;
    -h|--help) usage ;;
    *) PLANS+=("$arg") ;;
  esac
done
[ "${#PLANS[@]}" -gt 0 ] || usage
# one run at a time (ONE_RUN_AT_A_TIME): one plan per launch, and no other run may be live
if [ "$ONE_RUN_AT_A_TIME" = 1 ] && [ "${#PLANS[@]}" -gt 1 ]; then
  echo "REFUSED: one run at a time (ONE_RUN_AT_A_TIME=1 in the CONFIG block): launch one plan, not ${#PLANS[@]}."
  exit 1
fi
# a stacked launch: a value, and one plan (its PR goes to the plan base)
if [ "$STACK_SET" = yes ]; then
  [ -n "$STACK_ON" ] || { echo "$STACK_NEEDS"; exit 1; }
  if [ "${#PLANS[@]}" -gt 1 ]; then echo "REFUSED: --stack-on takes one plan, not ${#PLANS[@]}."; exit 1; fi
fi
check_install_tool
refuse_if_run_live

if [ -z "$STOP_AFTER" ]; then
  if [ -t 0 ]; then
    printf 'Stop at verify for hands-on review? [Y/n] '
    read -r ans
    case "$ans" in n|N|no|NO) STOP_AFTER="commit" ;; *) STOP_AFTER="verify" ;; esac
  else
    echo "No terminal to ask for mode — pass --stop-at-verify, --full or --to-pr."; exit 1
  fi
fi
echo "Mode: $(mode_label "$STOP_AFTER")"

# each worktree is a new path Claude Code treats as untrusted — ask once per invocation,
# unless --trust-worktree already said yes
if [ "$TRUST_WT" = "ask" ]; then
  if [ -t 0 ]; then
    printf 'Trust the new worktree(s) in ~/.claude.json so the headless run can use your allowlist? [Y/n] '
    read -r tans
    case "$tans" in n|N|no|NO) TRUST_WT="no" ;; *) TRUST_WT="yes" ;; esac
  else
    echo "Note: no terminal to ask about worktree trust — rules come from --allowedTools only."
    TRUST_WT="no"
  fi
fi
if [ "$TRUST_WT" = "yes" ] && [ -f "$HOME/.claude.json" ]; then
  cp "$HOME/.claude.json" "$HOME/.claude.json.bak-auto-pipeline"
fi

need_tools
# an untrusted main checkout: a warning, never a stop. With trust on, each pass below marks
# the main checkout trusted together with its worktree, so the warning is not needed then.
[ "$TRUST_WT" = "yes" ] || warn_if_untrusted
# worktrees are created FROM the remote $BASE_BRANCH, so local unpushed commits stay out
BASE_REF="origin/$BASE_BRANCH"
echo "-> fetching $BASE_REF"
git -C "$REPO" fetch --quiet origin "$BASE_BRANCH" \
  || { echo "git fetch origin $BASE_BRANCH failed — check the network and try again."; exit 1; }
git -C "$REPO" cat-file -e "$BASE_REF:.claude/skills/skill-auto-pipeline/SKILL.md" 2>/dev/null \
  || { echo "auto-pipeline skill is not on $BASE_REF yet — push the pipeline system first."; exit 1; }
mkdir -p "$RUNS_DIR" "$WORKTREES_DIR"

# preflight, part 1: the allow rules, once for all plans, before any worktree exists
write_run_settings "$RUNS_DIR/.preflight-settings.json" "$STOP_AFTER"
build_allow_rules "$RUNS_DIR/.preflight-settings.json"
rm -f "$RUNS_DIR/.preflight-settings.json"
check_run_permissions

for plan in "${PLANS[@]}"; do
  plan_base="$(basename "$plan")"
  plan_file="$REPO/.plans/$plan_base"
  [ -f "$plan_file" ] || { echo "SKIP: plan not found: .plans/$plan_base"; continue; }

  slug="${plan_base%.md}"
  branch="auto/$slug"
  wt="$WORKTREES_DIR/$slug"
  report="$RUNS_DIR/$slug.md"
  log="$RUNS_DIR/$slug.log"
  run_settings="$RUNS_DIR/$slug-settings.json"

  existing_wt="$(worktree_of_branch "$slug")"
  [ -z "$existing_wt" ] || { echo "SKIP: worktree $existing_wt already has branch $branch (use --cleanup $slug first)"; continue; }
  if git -C "$REPO" show-ref --verify --quiet "refs/heads/$branch"; then
    echo "SKIP: branch $branch already exists (use --cleanup $slug first)"; continue
  fi
  [ ! -d "$wt" ] || { echo "SKIP: worktree $wt already exists (use --cleanup $slug first)"; continue; }
  if ! git -C "$REPO" cat-file -e "$BASE_REF:.plans/$plan_base" 2>/dev/null; then
    echo "SKIP: plan not on $BASE_REF: .plans/$plan_base — push it first"; continue
  fi
  # the run base: the plan's Base line ($BASE_BRANCH or sprint/<name>), else $BASE_BRANCH
  base_check="$(run_base_of "$plan_base")"
  if [ "${base_check%% *}" != ok ]; then
    echo "SKIP: $slug — ${base_check#bad }"; continue
  fi
  run_base="${base_check#ok }"
  run_ref="origin/$run_base"
  if [ "$run_base" != "$BASE_BRANCH" ]; then
    # the fetch output is not printed: it can hold a remote URL with a token
    if ! git -C "$REPO" fetch --quiet origin "+refs/heads/$run_base:refs/remotes/origin/$run_base" >/dev/null 2>&1; then
      echo "SKIP: $slug — git fetch origin $run_base failed: the branch is not on origin, or no connection"; continue
    fi
    if ! git -C "$REPO" cat-file -e "$run_ref:.claude/skills/skill-auto-pipeline/SKILL.md" 2>/dev/null; then
      echo "SKIP: $slug — the pipeline skill is not on $run_ref"; continue
    fi
    # the run's worktree must hold the plan as a tracked file: the same blob on both branches
    plan_blob_run="$(git -C "$REPO" rev-parse --verify --quiet "$run_ref:.plans/$plan_base" 2>/dev/null || true)"
    plan_blob_base="$(git -C "$REPO" rev-parse --verify --quiet "$BASE_REF:.plans/$plan_base" 2>/dev/null || true)"
    if [ -z "$plan_blob_run" ] || [ "$plan_blob_run" != "$plan_blob_base" ]; then
      echo "SKIP: $slug — the plan on $run_ref is missing or differs from $BASE_REF: push the same plan to both"; continue
    fi
    if git -C "$REPO" cat-file -e "$run_ref:.plans/done/$plan_base" 2>/dev/null; then
      echo "SKIP: $slug — the plan is done on $run_ref already"; continue
    fi
  fi
  # a stacked run (--stack-on): the worktree starts from the branch of an open PR on the plan
  # base; the PR goes to the plan base (the final base)
  final_base="$run_base"
  stacked_pr=""
  if [ "$STACK_SET" = yes ]; then
    problem="$(stack_problem "$STACK_ON" "$slug")"
    [ -z "$problem" ] || { echo "SKIP: $slug — $problem"; continue; }
    pr_check="$(stack_pr_of "$STACK_ON" "$final_base")"
    if [ "${pr_check%% *}" != ok ]; then
      echo "SKIP: $slug — ${pr_check#bad }"; continue
    fi
    stacked_pr="${pr_check#ok }"
    # the fetch output is not printed: it can hold a remote URL with a token
    if ! git -C "$REPO" fetch --quiet origin "+refs/heads/$STACK_ON:refs/remotes/origin/$STACK_ON" >/dev/null 2>&1; then
      echo "SKIP: $slug — git fetch origin $STACK_ON failed: the branch is not on origin, or no connection"; continue
    fi
    if ! git -C "$REPO" cat-file -e "origin/$STACK_ON:.claude/skills/skill-auto-pipeline/SKILL.md" 2>/dev/null; then
      echo "SKIP: $slug — the pipeline skill is not on origin/$STACK_ON"; continue
    fi
    # the worktree must hold the plan as a tracked file: the same blob as on $BASE_REF
    plan_blob_run="$(git -C "$REPO" rev-parse --verify --quiet "origin/$STACK_ON:.plans/$plan_base" 2>/dev/null || true)"
    plan_blob_base="$(git -C "$REPO" rev-parse --verify --quiet "$BASE_REF:.plans/$plan_base" 2>/dev/null || true)"
    if [ -z "$plan_blob_run" ] || [ "$plan_blob_run" != "$plan_blob_base" ]; then
      echo "SKIP: $slug — the plan on origin/$STACK_ON is missing or differs from $BASE_REF: merge $final_base into $STACK_ON first"; continue
    fi
    if git -C "$REPO" cat-file -e "origin/$STACK_ON:.plans/done/$plan_base" 2>/dev/null; then
      echo "SKIP: $slug — the plan is done on origin/$STACK_ON already"; continue
    fi
    run_base="$STACK_ON"
    run_ref="origin/$STACK_ON"
  fi
  problem="$(lanes_problem "$slug")"
  [ -z "$problem" ] || { echo "SKIP: preflight failed for $slug — $problem"; continue; }

  echo "== $slug =="
  drop_suite_marks "$slug"
  # a run never reads the handoff file of an earlier run
  rm -f "$RUNS_DIR/$slug-handoff.md"
  rm -f "$RUNS_DIR/$slug-codex-implement.txt" "$RUNS_DIR/$slug-codex-test.txt" "$RUNS_DIR/$slug-codex-implement.out" \
    "$RUNS_DIR/$slug-codex-test.out" "$RUNS_DIR/$slug-codex-mark.json" "$RUNS_DIR/$slug-codex-implement-lint.txt" \
    "$RUNS_DIR/$slug-codex-test-lint.txt" "$RUNS_DIR/$slug-codex-gate.out"
  # the engines of this start, for a resume with no engine env
  rm -f "$RUNS_DIR/$slug-engines.env"
  engines_save "$RUNS_DIR/$slug-engines.env"
  fresh_arg="$(fresh_args "$RUNS_DIR/$slug-handoff.md")"
  # the engine per review step of verify, from the plans dashboard setting
  engine_arg="$(engine_args)"
  echo "-> creating worktree $wt on $branch (from $run_ref)"
  git -C "$REPO" worktree add --no-track "$wt" -b "$branch" "$run_ref" >/dev/null
  # the fast lane (phase-fast.md): read from the worktree copy of the plan (the pushed plan);
  # set in each pass, so a fast plan does not make the next plan of this launch fast
  run_lane="$(launch_lane "$FAST" "$wt/.plans/$plan_base")"
  fast_arg=""
  if [ "$run_lane" = fast ]; then
    # one session: no fresh sessions, so no chain
    fast_arg=" --fast"
    fresh_arg=""
  elif [ "$FAST" = yes ]; then
    lane_value="${run_lane#full (plan lane: }"
    echo "NOTE: $slug: the plan's lane line is not fast (${lane_value%)}): full run"
  fi
  env_missing=()
  for env_file in ${ENV_FILES[@]+"${ENV_FILES[@]}"}; do
    if [ -f "$REPO/$env_file" ]; then
      mkdir -p "$(dirname "$wt/$env_file")"
      cp "$REPO/$env_file" "$wt/$env_file"
    else
      env_missing+=("$env_file")
    fi
  done
  # a missing env file is often a stale ENV_FILES path (the app moved): say it
  [ "${#env_missing[@]}" -eq 0 ] || echo "WARNING: not in the main checkout, not copied: ${env_missing[*]} (ENV_FILES in the CONFIG block)"

  # set on every pass, so a sprint base never leaks into the next plan's rules
  RUN_BASE="$run_base"
  RUN_FINAL_BASE=""
  [ "$STACK_SET" != yes ] || RUN_FINAL_BASE="$final_base"
  write_run_settings "$run_settings" "$STOP_AFTER" "$wt" "$slug"
  build_allow_rules "$run_settings"

  if [ "$TRUST_WT" = "yes" ] && [ -f "$HOME/.claude.json" ]; then
    tmp_json="$(mktemp)"
    if jq --arg wt "$wt" --arg repo "$REPO" \
        '.projects[$wt].hasTrustDialogAccepted = true | .projects[$repo].hasTrustDialogAccepted = true' \
        "$HOME/.claude.json" > "$tmp_json"; then
      mv "$tmp_json" "$HOME/.claude.json"
      echo "-> worktree marked trusted (backup: ~/.claude.json.bak-auto-pipeline)"
    else
      rm -f "$tmp_json"
      echo "WARNING: could not update ~/.claude.json."
    fi
  fi

  # a stacked run: the Final base and Stacked on lines come right after the Base line
  base_lines="- **Base**: \`$run_base\`"
  [ "$STACK_SET" != yes ] || base_lines="$base_lines
- **Final base**: \`$final_base\`
- **Stacked on**: #$stacked_pr"
  cat > "$report" <<EOF
# Auto-pipeline run: $slug

- **Plan**: .plans/$plan_base
- **Branch**: \`$branch\`
$base_lines
- **Worktree**: \`$wt\`
- **Log**: \`.plans/auto-runs/$slug.log\`
- **Mode**: $STOP_AFTER ($(mode_label "$STOP_AFTER"))
- **Lane**: $run_lane
- **Outcome**: running
- **Launched**: $(now)

## Status: LAUNCHED

## Timeline

- $(now) — worktree created
EOF
  [ "${#env_missing[@]}" -eq 0 ] || echo "- $(now) — env files not in the main checkout, not copied: ${env_missing[*]}" >> "$report"
  # each plan of the loop starts with no list
  related_arg=""
  write_related "$RUNS_DIR/$slug-related.json" "$report"
  [ ! -f "$RUNS_DIR/$slug-related.json" ] || related_arg=" --related=$RUNS_DIR/$slug-related.json"

  # a new worktree has empty submodule folders; generators, checks and contract
  # syncs read them, so check them out at the commit the base branch pins
  if [ -f "$wt/.gitmodules" ]; then
    echo "-> git submodule update --init --recursive (worktree)"
    git -C "$wt" submodule update --init --recursive >> "$log" 2>&1 \
      || { echo "FAIL: submodule checkout failed for $slug — see $log"
           sed_i 's|^## Status: .*|## Status: FAILED: submodules — see log|' "$report"
           sync_report_outcome "$report"
           echo "- $(now) — submodule checkout failed (access to the submodule remote?); fix the cause and Resume" >> "$report"
           continue; }
    echo "- $(now) — submodules checked out" >> "$report"
  fi

  if [ -n "$INSTALL_CMD" ] && [ -f "$wt/$INSTALL_MANIFEST" ]; then
    echo "-> $INSTALL_CMD (worktree)"
    read -r -a install_argv <<< "$INSTALL_CMD"
    ( cd "$wt" && "${install_argv[@]}" ) >> "$log" 2>&1 \
      || { echo "FAIL: install failed for $slug — see $log"
           # the tool, node and PATH that the install saw: a wrong PATH is a common cause
           { echo "FAIL: install failed at $(now)"
             echo "${install_argv[0]}: $(command -v "${install_argv[0]}" || echo 'NOT ON PATH')  node: $(command -v node || echo 'NOT ON PATH') $(node --version 2>/dev/null || true)"
             echo "PATH=$PATH"
           } >> "$log"
           sed_i 's|^## Status: .*|## Status: FAILED: install — see log|' "$report"
           sync_report_outcome "$report"
           echo "- $(now) — install failed; fix the cause and Resume" >> "$report"
           continue; }
  fi

  # preflight, part 2: the run's commands once in the new worktree
  problem="$(worktree_problem "$wt" "$log" fresh)"
  if [ -n "$problem" ]; then
    echo "SKIP: preflight failed for $slug — $problem (worktree kept; fix the cause, then Resume)"
    block_preflight "$report" "$problem"
    continue
  fi
  echo "- $(now) — preflight passed" >> "$report"

  echo "-> launching headless pipeline (log: .plans/auto-runs/$slug.log)"
  chain=""
  [ -z "$fresh_arg" ] || chain="/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$run_base$related_arg$fresh_arg$engine_arg"
  engine_line "$report"
  # the first step on Codex (codex_phase_for); the chain itself decides the test step at its cut
  codex_fast=""
  [ -z "$fast_arg" ] || codex_fast=fast
  codex_first="$(codex_phase_for implement "$report" "$wt" "$plan_base" "$RUNS_DIR/$slug-handoff.md" "$codex_fast")"
  [ "$codex_first" = codex ] && [ -n "$chain" ] && codex_first=implement || codex_first=""
  # a fast run, or fresh sessions off or at 3: the chain never reaches a test cut (cut (0) needs
  # --fresh-sessions=all), so the reason line is written now
  { [ -n "$chain" ] && [ "$(fresh_flag)" = " --fresh-sessions=all" ]; } \
    || codex_phase_for test "$report" "$wt" "$plan_base" "$RUNS_DIR/$slug-handoff.md" "$codex_fast" >/dev/null
  start_session "$wt" "/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$run_base$related_arg$fresh_arg$engine_arg$fast_arg" \
    "$report" "$log" "$run_settings" "$chain" "$codex_first"
  echo "   report: .plans/auto-runs/$slug.md"
  echo "   watch:  tail -f .plans/auto-runs/$slug.log"
done

echo
echo "Watch progress:  bash .claude/scripts/auto-pipeline.sh --status"
