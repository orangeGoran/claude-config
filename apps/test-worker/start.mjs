// start.mjs — starts the test worker with saved settings (npm run worker; `dev worker` with the dev shell function).
//
// Usage: node apps/test-worker/start.mjs [--ask] [--yes] [--config <file>]
//
// The first start asks for the worker settings (dashboard URL, token file, repos, name, budget, gh login, speed
// measure) and saves them to ~/.config/claude-test-worker/start.json. A later start shows the saved settings and
// asks "Start? [Y/n/e]": Enter starts, e asks again with the saved values as defaults, n stops. --ask always asks
// again, --yes starts with the saved settings and asks nothing. On macOS the worker runs under `caffeinate -i`, so the
// computer does not sleep. Each answer is checked with the worker's own option check before the save.
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseOptions } from './worker.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The default file of the saved settings. */
export const CONFIG_FILE = path.join(os.homedir(), '.config', 'claude-test-worker', 'start.json');
/** The default token file (as in the worker guide). */
export const TOKEN_FILE = '~/.config/claude-test-worker/token';

/** Gives `p` with a leading `~` changed to the home folder. */
export function expandHome(p, home = os.homedir()) {
  const s = String(p || '');
  return s === '~' ? home : s.startsWith('~/') ? path.join(home, s.slice(2)) : s;
}

/** Gives the worker command line of the settings `c`. */
export function argvOf(c, home = os.homedir()) {
  const a = ['--url', c.url, '--token-file', expandHome(c.tokenFile, home)];
  for (const r of c.repos || []) a.push('--repo', r);
  if (c.name) a.push('--name', c.name);
  if (c.budget) a.push('--budget', String(c.budget));
  if (c.ghLogin) a.push('--gh-login');
  if (c.bench === 'off') a.push('--bench', 'off');
  return a;
}

/** Gives the error text of the settings `c` (the worker's own option check), or null when they are good. */
export function checkConfig(c) {
  const o = parseOptions(argvOf(c));
  return o.error || null;
}

/** Reads the saved settings of `file`. Gives null when the file is missing or broken. */
export function loadConfig(file) {
  try {
    const c = JSON.parse(readFileSync(file, 'utf8'));
    return c && typeof c === 'object' && !Array.isArray(c) ? c : null;
  } catch { return null; }
}

/** Writes the settings `c` to `file` (a temp file, then a rename). */
export function saveConfig(file, c) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(c, null, 2)}\n`);
  renameSync(tmp, file);
}

/** Gives the settings `c` as readable lines. */
export function describe(c) {
  return [
    `  dashboard URL: ${c.url}`,
    `  token file:    ${c.tokenFile}`,
    `  repos:         ${(c.repos || []).join(', ')}`,
    `  name:          ${c.name || os.hostname().split('.')[0]}`,
    `  budget:        ${c.budget || '(the worker default)'}`,
    `  gh login:      ${c.ghLogin ? 'yes' : 'no'}`,
    `  speed measure: ${c.bench === 'off' ? 'off' : 'on'}`,
  ].join('\n');
}

const yes = (s) => /^(y|yes)$/i.test(s);

/**
 * Asks each setting with `ask(question)` (it gives the typed line). An empty answer keeps the default: the saved
 * value, else the built-in default. Asks again until the worker's option check passes. Gives the settings.
 */
export async function askConfig(ask, saved = {}, { hostName = os.hostname().split('.')[0], log = console.log } = {}) {
  for (;;) {
    const q = async (label, def) => {
      const a = (await ask(def ? `${label} [${def}]: ` : `${label}: `)).trim();
      return a || def || '';
    };
    const c = {};
    c.url = await q('Dashboard URL (for example http://laptop:4897)', saved.url);
    c.tokenFile = await q('Token file', saved.tokenFile || TOKEN_FILE);
    c.repos = (await q('Repo HTTPS URLs (separate several with a space or a comma)', (saved.repos || []).join(' ')))
      .split(/[\s,]+/).filter(Boolean);
    c.name = await q('Worker name', saved.name || hostName);
    const b = await q('Core budget (1-64, "-" for the worker default)', saved.budget ? String(saved.budget) : '-');
    c.budget = /^\d+$/.test(b) ? Number(b) : null;
    if (b !== '-' && c.budget === null) { log('  The budget must be a whole number or "-".'); continue; }
    c.ghLogin = yes(await q('Log in through gh for private GitHub repos (y/n)', saved.ghLogin ? 'y' : 'n'));
    c.bench = yes(await q('Measure the speed score (y/n)', saved.bench === 'off' ? 'n' : 'y')) ? 'on' : 'off';
    const err = checkConfig(c);
    if (!err) return c;
    log(`  ${err}. Please answer again.`);
    saved = c;
  }
}

/** Gives the program and its arguments that start the worker with `argv` (under `caffeinate -i` on macOS). */
export function commandOf(argv, { platform = process.platform, hasCaffeinate = platform === 'darwin' } = {}) {
  const node = [process.execPath, path.join(HERE, 'worker.mjs'), ...argv];
  return hasCaffeinate ? ['caffeinate', ['-i', ...node]] : [node[0], node.slice(1)];
}

/** Parses the start.mjs options. Gives `{ ask, yes, config }` or `{ error }`. */
export function parseStartOptions(argv) {
  const o = { ask: false, yes: false, config: CONFIG_FILE };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--ask') o.ask = true;
    else if (k === '--yes') o.yes = true;
    else if (k === '--config' && argv[i + 1]) o.config = path.resolve(argv[++i]);
    else return { error: `unknown option ${k}` };
  }
  if (o.ask && o.yes) return { error: '--ask and --yes cannot go together' };
  return o;
}

/**
 * Gives an ask function over the readline `rl`: it prints the question and gives the next line. Lines that come before
 * the question (piped input) wait in a queue; the end of the input gives an empty answer.
 */
export function lineAsker(rl, out = process.stdout) {
  const lines = [];
  const waiting = [];
  let closed = false;
  rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
  rl.on('close', () => { closed = true; while (waiting.length) waiting.shift()(''); });
  return (q) => {
    out.write(q);
    if (lines.length) return Promise.resolve(lines.shift());
    if (closed) return Promise.resolve('');
    return new Promise((r) => waiting.push(r));
  };
}

/** Asks for (or reads) the settings, saves them and runs the worker. Gives the exit code. */
export async function main(argv) {
  const o = parseStartOptions(argv);
  if (o.error) { console.error(`start: ${o.error}`); return 2; }
  const saved = loadConfig(o.config);
  let c = saved;
  if (o.yes) {
    if (!saved) { console.error(`start: no saved settings in ${o.config}; run without --yes first`); return 2; }
    const err = checkConfig(saved);
    if (err) { console.error(`start: the saved settings are not valid: ${err}`); return 2; }
  } else {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ask = lineAsker(rl);
    try {
      let again = o.ask || !saved || !!checkConfig(saved);
      if (!again) {
        console.log(`Saved test worker settings (${o.config}):\n${describe(saved)}`);
        const a = (await ask('Start? [Y/n/e = edit]: ')).trim().toLowerCase();
        if (a === 'n' || a === 'no') return 0;
        again = a === 'e' || a === 'edit';
      }
      if (again) {
        if (!saved) console.log('No saved test worker settings yet. Press Enter to keep a value in [brackets].');
        c = await askConfig(ask, saved || {});
        saveConfig(o.config, c);
        console.log(`Saved to ${o.config}`);
      }
    } finally { rl.close(); }
  }
  const hasCaffeinate = process.platform === 'darwin' && spawnSync('which', ['caffeinate']).status === 0;
  const [cmd, args] = commandOf(argvOf(c), { hasCaffeinate });
  console.log(`Starting: ${[cmd, ...args].join(' ')}`);
  // Control-C goes to the whole process group: the worker stops itself, and this process waits for its exit.
  // A SIGTERM to this process alone goes on to the worker.
  const child = spawn(cmd, args, { stdio: 'inherit', cwd: path.resolve(HERE, '../..') });
  process.on('SIGINT', () => {});
  process.on('SIGTERM', () => child.kill('SIGTERM'));
  return new Promise((resolve) => {
    child.on('error', (e) => { console.error(`start: ${e.message}`); resolve(1); });
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
