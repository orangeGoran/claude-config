// Env values of the dashboard server and its route modules. Pure functions; each call reads process.env again.

import os from 'node:os';
import path from 'node:path';

/**
 * Reads the env value `name` as a number of ms. Gives the value when it is a finite number >= 0 and not over `max`.
 * Gives `def` when the value is not set, empty, not a number, below 0 or over `max`. The value '0' gives 0.
 */
export function envMs(name, def, max = Infinity) {
  const raw = String(process.env[name] ?? '').trim();
  const v = raw === '' ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 && v <= max ? v : def;
}

/**
 * Gives the folder that holds the dashboard's own files: the project registry (pipeline-projects.json),
 * pipeline-dashboard/, scout.json and the QA reports. The env value DASH_CLAUDE_DIR sets the folder;
 * when it is not set or empty, the folder is ~/.claude. A test dashboard uses it, so its files can be in
 * a folder whose path has no `.claude` part (Claude Code refuses writes below a `.claude` folder).
 */
export function claudeDir() {
  const raw = String(process.env.DASH_CLAUDE_DIR ?? '').trim();
  return raw ? path.resolve(raw) : path.join(os.homedir(), '.claude');
}
