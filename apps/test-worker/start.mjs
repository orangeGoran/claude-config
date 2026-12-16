// start.mjs — starts the test worker with saved settings (npm run worker; `dev worker` with the dev shell function).
//
// Usage: node apps/test-worker/start.mjs [--ask] [--yes] [--config <file>]
//
// The first start asks 4 short questions (dashboard URL, repos, name, cores; the token file only when the default file
// is missing) and saves the answers to ~/.config/claude-test-worker/start.json. A later start shows the saved settings
// and asks "Start? [Y/n/e]": Enter starts, e asks all settings again (also token file, gh login, speed measure) with
// the saved values as defaults, n stops. --ask always asks all, --yes starts with the saved settings and asks nothing.
// On macOS the worker runs under `caffeinate -i`, so the computer does not sleep.
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseOptions } from './worker.mjs';
import { normalizeOrigin } from '../../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';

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

/** The error message when the input ends during a question. */
export const INPUT_ENDED = 'input ended';
const yes = (s) => /^(y|yes)$/i.test(s);
const no = (s) => /^(n|no)$/i.test(s);

/** Gives the error text of the dashboard URL `v`, or null when it is an http or https URL with a host. */
export function urlError(v) {
  let u;
  try { u = new URL(v); } catch { return 'Type the full URL with http://, for example http://laptop:4897.'; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname) return 'The URL must start with http:// or https://.';
  return null;
}

/** Gives the HTTPS origin of the git checkout `dir` (an SSH origin in the HTTPS form), or '' when it has none. */
export function originOf(dir = path.resolve(HERE, '../..')) {
  const r = spawnSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], { encoding: 'utf8' });
  return (r.status === 0 && normalizeOrigin(r.stdout.trim())) || '';
}

/**
 * Asks the settings with `ask(question)` (it gives the typed line, or null at the end of the input: that throws INPUT_ENDED). An empty answer keeps the default in [brackets]:
 * the saved value, else a built-in default (the repo default is `originRepo`, the origin of this checkout). Each
 * answer is checked at once; a bad or missing answer asks only that question again, with the reason. The first start
 * (`all` false) asks the URL, the repos, the name and the budget, and the token file only when `tokenExists(file)` is
 * false; `all` true also asks the token file, the gh login and the speed measure. Gives the settings.
 */
export async function askConfig(ask, saved = {}, {
  all = false, hostName = os.hostname().split('.')[0], originRepo = '', tokenExists = (f) => existsSync(expandHome(f)), log = console.log,
} = {}) {
  /** Asks one question until `check(answer)` gives null. */
  const q = async (help, label, def, check = () => null) => {
    log(`\n${help}`);
    for (;;) {
      const line = await ask(def ? `${label} [${def}]: ` : `${label}: `);
      if (line === null) throw new Error(INPUT_ENDED);
      const a = line.trim() || def || '';
      const err = check(a);
      if (!err) return a;
      log(`  ${err}`);
    }
  };
  const c = { ...saved };
  c.url = await q('Where is the dashboard? Its Tailscale name (or 100.x address) and port 4897.',
    'Dashboard URL', saved.url, (v) => (v ? urlError(v) : 'This one has no default. Type it, for example http://laptop:4897.'));
  const repos = await q('Which repos may this worker test? The HTTPS URL; several with a space between them.',
    'Repos', (saved.repos || []).join(' ') || originRepo, (v) => {
      const list = v.split(/[\s,]+/).filter(Boolean);
      if (!list.length) return 'Type at least one repo URL, for example https://github.com/example/claude-config.git.';
      const bad = list.find((r) => !normalizeOrigin(r));
      return bad ? `${bad} is not an https URL with no login.` : null;
    });
  c.repos = repos.split(/[\s,]+/).filter(Boolean).map(normalizeOrigin);
  c.name = await q('The name of this worker in the dashboard.', 'Name', saved.name || hostName,
    (v) => (/^[A-Za-z0-9._-]{1,40}$/.test(v) ? null : 'Use only letters, digits, ".", "_" and "-" (max 40).'));
  const b = await q('How many CPU cores may the tests use? "-" lets the worker choose.', 'Cores',
    saved.budget ? String(saved.budget) : '-', (v) => (v === '-' || (/^\d+$/.test(v) && +v >= 1 && +v <= 64) ? null : 'Type a number from 1 to 64, or "-".'));
  c.budget = b === '-' ? null : Number(b);
  const tokenDef = saved.tokenFile || TOKEN_FILE;
  if (all || !tokenExists(tokenDef)) {
    c.tokenFile = await q('The file with the worker token (copied from the dashboard computer, see docs/plans-dashboard.md "Copy the token").',
      'Token file', tokenDef, (v) => (tokenExists(v) ? null : `${v} does not exist. Create it first, or type another path.`));
  } else c.tokenFile = tokenDef;
  const yn = (v) => (yes(v) || no(v) ? null : 'Type y or n.');
  if (all) {
    c.ghLogin = yes(await q('Are some repos private on GitHub? Then git logs in through gh.', 'Use gh login (y/n)', saved.ghLogin ? 'y' : 'n', yn));
    c.bench = yes(await q('Measure the speed of this computer once a day (the dashboard gives work to the fastest worker)?',
      'Measure speed (y/n)', saved.bench === 'off' ? 'n' : 'y', yn)) ? 'on' : 'off';
  } else {
    c.ghLogin = !!saved.ghLogin;
    c.bench = saved.bench === 'off' ? 'off' : 'on';
  }
  return c;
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
 * the question (piped input) wait in a queue; the end of the input gives null.
 */
export function lineAsker(rl, out = process.stdout) {
  const lines = [];
  const waiting = [];
  let closed = false;
  rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
  rl.on('close', () => { closed = true; while (waiting.length) waiting.shift()(null); });
  return (q) => {
    out.write(q);
    if (lines.length) return Promise.resolve(lines.shift());
    if (closed) return Promise.resolve(null);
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
      let all = o.ask || (!!saved && !!checkConfig(saved));
      let again = all || !saved;
      if (!again) {
        console.log(`Saved test worker settings (${o.config}):\n${describe(saved)}`);
        const a = ((await ask('Start? [Y/n/e = edit]: ')) ?? 'n').trim().toLowerCase();
        if (a === 'n' || a === 'no') return 0;
        if (a === null) return 0;
        again = all = a === 'e' || a === 'edit';
      }
      if (again) {
        if (!saved) console.log('First start of this test worker: 4 short questions. Enter keeps the value in [brackets].');
        c = await askConfig(ask, saved || {}, { all, originRepo: originOf() });
        const err = checkConfig(c);
        if (err) { console.error(`start: ${err}`); return 2; }
        saveConfig(o.config, c);
        console.log(`Saved to ${o.config}`);
      }
    } catch (e) {
      if (e.message !== INPUT_ENDED) throw e;
      console.error('\nstart: the input ended; nothing saved');
      return 1;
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
