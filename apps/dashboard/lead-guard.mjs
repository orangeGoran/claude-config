#!/usr/bin/env node
// The PreToolUse hook of a lead chat (docs/plans-dashboard.md, "The conductor" → Lead chats).
// A lead chat plans: it writes only below <repo root>/.plans/. The repo's own allow rules (for example
// Edit(./**)) still load, so this hook refuses every file edit outside that folder, also one that a rule allows.
// Usage: node lead-guard.mjs <repo root>   (the hook input JSON comes on stdin)
import { realpathSync, existsSync } from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { pathToFileURL } from 'node:url';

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

/**
 * Reads a readable stream to its end, through the event loop, so a blocking pipe and a non-blocking pipe act the same.
 * Gives the text only at the end of input. Gives null on timeout (maxWait ms), read error or terminal, so the hook refuses the edit.
 */
export function readStream(stream, maxWait = 5000) {
  if (!stream || stream.isTTY) return Promise.resolve(null);
  return new Promise((resolve) => {
    const parts = [];
    const finish = (value) => { clearTimeout(timer); stream.removeAllListeners('data'); stream.pause(); resolve(value); };
    const timer = setTimeout(() => { finish(null); stream.destroy(); }, maxWait);
    stream.on('data', (chunk) => parts.push(Buffer.from(chunk)));
    stream.once('end', () => finish(Buffer.concat(parts).toString('utf8')));
    stream.once('error', () => finish(null));
  });
}

// as a URL: a path with a space is written %20 in import.meta.url, and a check that is false lets every edit through
if (import.meta.url === pathToFileURL(realpathSync(process.argv[1] || '')).href) {
  let input = null;
  const text = await readStream(process.stdin); try { input = text === null ? null : JSON.parse(text); } catch {}
  const why = leadDecision(input, process.argv[2] || process.cwd());
  const out = why ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } }) : '';
  // stdin can stay open after a timeout, so the hook exits when its answer is written
  process.stdout.write(out, () => process.exit(0));
}
