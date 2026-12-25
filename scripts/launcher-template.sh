#!/usr/bin/env bash
#
# Dashboard launcher template — copy into your repo as .claude/scripts/run-skill.sh
# and edit the two marked spots.
#
#   bash .claude/scripts/run-skill.sh <skill> <plan file> [--dry-run]
#
# Then register it as the launcher command for the project:
#   { "label": "Implement", "cmd": "bash .claude/scripts/run-skill.sh implement {plan}" }
#
# Why a wrapper rather than `claude -p ...` straight from the registry: a
# headless session does not honour the allowlist in .claude/settings.json, and a
# denied tool call is not a pause — it fails. The run then reports problems that
# never happened ("git status failed", "the test suite is missing"). Rules passed
# on the command line via --allowedTools are honoured, so this script reads the
# repo's own settings files and replays them. One source of truth, both modes.
#
# It runs in the repo itself, NOT a worktree. The dashboard spawns generic
# launchers with the repo root as their working directory, so a run edits the
# files you have open in your editor. It refuses a second run of the same plan
# while one is live, but nothing stops two different plans running at once — in
# one tree they would edit each other's work. Launch one at a time, or add
# worktree handling here.
#
# Optional: the dashboard passes $PLAN_REPORT, a file this run (or the skill it
# runs) may write status, outcome and link lines to, for example
#   echo "- **Outcome**: needs-you" >> "$PLAN_REPORT"
#   echo "- **Link**: Open PR | $url" >> "$PLAN_REPORT"
# Without it, the exit code decides. Format: docs/plans-dashboard.md,
# "Pipeline modes and run reports".
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO"

SKILL="${1:-}"
PLAN="${2:-}"
DRY_RUN=false
[ "${3:-}" = "--dry-run" ] && DRY_RUN=true

# --- EDIT 1: the skills this launcher is allowed to run ----------------------
case "$SKILL" in
  implement|review) ;;
  *) echo "usage: run-skill.sh <implement|review> [plan file] [--dry-run]" >&2; exit 2 ;;
esac

command -v claude >/dev/null || { echo "claude CLI not found on PATH" >&2; exit 1; }
command -v jq >/dev/null     || { echo "jq not found on PATH" >&2; exit 1; }
[ -z "$PLAN" ] || [ -f "$PLAN" ] || { echo "plan file not found: $PLAN" >&2; exit 1; }

# --- EDIT 2: rules this run needs beyond the repo's own settings -------------
# Keep it to what the run writes; put everything reusable in .claude/settings.json
# so interactive sessions get it too.
RUN_SETTINGS="$(mktemp "${TMPDIR:-/tmp}/launcher-settings.XXXXXX")"
trap 'rm -f "$RUN_SETTINGS"' EXIT
jq -n --arg repo "$REPO" '($repo | ltrimstr("/")) as $r | {
  permissions: { allow: [
    ("Read(//" + $r + "/.plans/**)"),
    ("Edit(//" + $r + "/.plans/**)")
  ] }
}' > "$RUN_SETTINGS"

ALLOW_RULES=()
while IFS= read -r rule; do
  [ -n "$rule" ] && ALLOW_RULES+=("$rule")
done < <(jq -r -s '[.[].permissions.allow // []] | add | unique | .[]' \
  .claude/settings.json \
  "$( [ -f .claude/settings.local.json ] && echo .claude/settings.local.json || echo "$RUN_SETTINGS" )" \
  "$RUN_SETTINGS" 2>/dev/null)

[ ${#ALLOW_RULES[@]} -gt 0 ] || { echo "no allow rules — is .claude/settings.json valid JSON?" >&2; exit 1; }

# the deny rules too, as --disallowedTools: an untrusted folder ignores the deny rules of a
# settings file, and an allow rule such as git diff* would then also allow --output or --ext-diff
DENY_ARGS=()
while IFS= read -r rule; do
  [ -n "$rule" ] && DENY_ARGS+=("$rule")
done < <(jq -r -s '[.[].permissions.deny // []] | add | unique | .[]' \
  .claude/settings.json \
  "$( [ -f .claude/settings.local.json ] && echo .claude/settings.local.json || echo "$RUN_SETTINGS" )" 2>/dev/null)
[ ${#DENY_ARGS[@]} -eq 0 ] || DENY_ARGS=(--disallowedTools "${DENY_ARGS[@]}")

PROMPT="/$SKILL${PLAN:+ $PLAN}"

if [ "$DRY_RUN" = true ]; then
  echo "cwd:    $REPO"
  echo "prompt: $PROMPT"
  printf '  %s\n' "${ALLOW_RULES[@]}"
  exit 0
fi

# stream-json is not cosmetic: the dashboard parses it into the activity feed, and
# the session ids it carries are how a run's transcripts get tied to this plan.
exec claude -p "$PROMPT" \
  --permission-mode acceptEdits \
  ${DENY_ARGS[@]+"${DENY_ARGS[@]}"} \
  --allowedTools ${ALLOW_RULES[@]+"${ALLOW_RULES[@]}"} \
  --verbose \
  --output-format stream-json
