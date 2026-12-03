#!/usr/bin/env node
// The PreToolUse hook of a lead chat (docs/plans-dashboard.md, "The conductor" → Lead chats).
// A lead chat plans: it writes only below <repo root>/.plans/. The repo's own allow rules (for example
// Edit(./**)) still load, so this hook refuses every file edit outside that folder, also one that a rule allows.
// Usage: node lead-guard.mjs <repo root>   (the hook input JSON comes on stdin)
import { realpathSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** The tools that write a file, and the input key of their path. */
export const WRITE_TOOLS = { Edit: 'file_path', Write: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' };

/** The text that the lead chat gets when the hook refuses an edit. */
export const DENY_TEXT = 'A lead chat writes only plan files below .plans/. For a code change, write a plan, or create a ticket.';

/**
 * Gives the real path of `p`: the real path of its deepest existing folder, plus the rest of the path.
 * So a symlink inside .plans/ that points out of the repo counts as the place it points to.
 */
const realish = (p) => {
  let dir = p, rest = [];
  while (!existsSync(dir) && path.dirname(dir) !== dir) { rest.unshift(path.basename(dir)); dir = path.dirname(dir); }
  try { return path.join(realpathSync(dir), ...rest); } catch { return p; }
};

/**
 * Tells if the hook input `input` (the PreToolUse JSON) may run in a lead chat of the repo `root`.
 * Returns null when it may run, else the reason to refuse. A tool that writes no file always may run; an input that
 * cannot be read is refused (the hook runs only for the write tools).
 */
export function leadDecision(input, root) {
  if (!input || typeof input !== 'object') return DENY_TEXT;
  const key = WRITE_TOOLS[input && input.tool_name];
  if (!key) return null;
  const raw = input.tool_input && input.tool_input[key];
  if (typeof raw !== 'string' || !raw) return DENY_TEXT;
  const target = realish(path.resolve(input.cwd || root, raw));
  const plans = path.join(realish(path.resolve(root)), '.plans') + path.sep;
  return target.startsWith(plans) ? null : DENY_TEXT;
}

if (import.meta.url === 'file://' + realpathSync(process.argv[1] || '')) {
  let input = null;
  try { input = JSON.parse(readFileSync(0, 'utf8')); } catch {}
  const why = leadDecision(input, process.argv[2] || process.cwd());
  if (why) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } }));
}
