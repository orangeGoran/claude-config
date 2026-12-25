#!/usr/bin/env node
// The PreToolUse hook of the chat for all groups (docs/plans-dashboard.md, "The chat for all groups"). It runs for every
// tool and refuses all that is not one command of CHAT_COMMANDS, also when an allow rule of the user settings allows it.
// Usage: node guard.mjs <start text>   (the text of dashPrefix(); the hook input JSON comes on stdin)
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readStream } from '../../lead-guard.mjs';
import { CHAT_COMMANDS } from './global-chat.mjs';

/** The text that the chat gets when the hook refuses a tool. */
export const DENY_TEXT = 'This chat can run only the dash commands ' + CHAT_COMMANDS.join(', ')
  + ', one command per call, exactly as your first instructions show them. No other tool or command runs here.';

// words of safe characters with one space between them: no quote, pipe, variable, redirection or line end, so no command
// can hold a sentence (the server adds the owner's words to a `tell`)
const WORDS_RE = /^[A-Za-z0-9._-]+(?: [A-Za-z0-9._-]+)*$/;

/**
 * Tells if the hook input `input` (the PreToolUse JSON) may run in the chat. `prefix` is the text of dashPrefix().
 * Returns null when it may run, else the reason to refuse. An input that cannot be read is refused.
 */
export function guardDecision(input, prefix) {
  const command = input && input.tool_name === 'Bash' && input.tool_input ? input.tool_input.command : null;
  if (!prefix || typeof command !== 'string' || !command.startsWith(prefix + ' ')) return DENY_TEXT;
  const rest = command.slice(prefix.length + 1);
  return WORDS_RE.test(rest) && CHAT_COMMANDS.includes(rest.split(' ')[0]) ? null : DENY_TEXT;
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1] || '')).href) {
  let input = null;
  const text = await readStream(process.stdin); try { input = text === null ? null : JSON.parse(text); } catch {}
  const why = guardDecision(input, process.argv[2]);
  const out = why ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } }) : '';
  // stdin can stay open after a timeout, so the hook exits when its answer is written
  process.stdout.write(out, () => process.exit(0));
}
