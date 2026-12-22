// start.mjs — starts the test worker with saved settings (npm run worker; `dev worker` with the dev shell function).
//
// Usage: node apps/test-worker/start.mjs [--ask] [--yes] [--url <url>] [--config <file>]
//
// The first start finds the dashboard on the Tailscale devices (the peer whose worker port answers 401) for the URL
// default, and asks 3 short questions (dashboard URL, name, cores; the token file only when the default file
// is missing) and saves the answers to ~/.config/claude-test-worker/start.json. A later start shows the saved settings
// and asks "Start? [Y/n/e]": Enter starts, e asks all settings again (also token file, gh login, speed measure) with
// the saved values as defaults, n stops. --ask always asks all, --yes starts with the saved settings and asks nothing.
// --url (the command of the dashboard's "Add a worker" dialog) takes the URL, the name and the cores with no question
// and asks only the token; Enter keeps a token file that is there.
// On macOS the worker runs under `caffeinate -i`, so the computer does not sleep.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseOptions } from './worker.mjs';
import { WORKER_PORT } from '../dashboard/features/test-workers/routes.mjs';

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

/** Gives the worker command line of the settings `c`. The worker opens its page in the browser (`--open on`). */
export function argvOf(c, home = os.homedir()) {
  const a = ['--url', c.url, '--token-file', expandHome(c.tokenFile, home)];
  if (c.name) a.push('--name', c.name);
  if (c.budget) a.push('--budget', String(c.budget));
  if (c.ghLogin) a.push('--gh-login');
  if (c.bench === 'off') a.push('--bench', 'off');
  a.push('--open', 'on');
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

/** Tells if `v` is a worker token (the form that the dashboard makes). */
export const isToken = (v) => /^[0-9a-f]{64}$/.test(v);

/** Writes the token to `file` (a leading `~` is the home folder); only this user can read the file. */
export function saveToken(file, token) {
  const f = expandHome(file);
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, token + '\n', { mode: 0o600 });
  chmodSync(f, 0o600);
}

/** Gives the settings `c` as readable lines. */
export function describe(c) {
  return [
    `  dashboard URL: ${c.url}`,
    `  token file:    ${c.tokenFile}`,
    '  repos:         all that the dashboard sends (its projects with test workers on)',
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

/** The Tailscale command: `tailscale` on the PATH, else the one inside the Mac app, else null. */
export function tailscaleBin({ which = (c) => spawnSync('which', [c]).status === 0, exists = existsSync } = {}) {
  if (which('tailscale')) return 'tailscale';
  const app = '/Applications/Tailscale.app/Contents/MacOS/Tailscale';
  return exists(app) ? app : null;
}

/** Gives the online peers of `tailscale status --json` output `j` as `{ name, ip }` (the first IPv4 address). */
export function peersOf(j) {
  return Object.values(j?.Peer || {})
    .filter((p) => p && p.Online)
    .map((p) => ({ name: String(p.DNSName || p.HostName || '').split('.')[0], ip: (p.TailscaleIPs || []).find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a)) }))
    .filter((p) => p.ip);
}

/** Asks `GET <url>/worker/next` with no token. Gives the HTTP status, or null when nothing answers in `ms`. */
export function probe(url, ms = 2000) {
  return new Promise((resolve) => {
    let req;
    try {
      req = http.get(`${url.replace(/\/+$/, '')}/worker/next`, { timeout: ms }, (res) => { res.resume(); resolve(res.statusCode); });
    } catch { resolve(null); return; }
    req.on('timeout', () => { req.destroy(); });
    req.on('error', () => resolve(null));
  });
}

/**
 * Finds the dashboards on the Tailscale network: each online peer whose worker port answers 401 (the port asks for
 * the token). Gives `[{ name, url }]`, empty when Tailscale is missing or no peer answers.
 */
export async function findDashboards({ bin = tailscaleBin(), port = WORKER_PORT, check = probe } = {}) {
  if (!bin) return [];
  const r = spawnSync(bin, ['status', '--json'], { encoding: 'utf8', timeout: 5000 });
  let peers = [];
  try { peers = r.status === 0 ? peersOf(JSON.parse(r.stdout)) : []; } catch { peers = []; }
  const found = await Promise.all(peers.map(async (p) => {
    const url = `http://${p.ip}:${port}`;
    return (await check(url)) === 401 ? { name: p.name, url } : null;
  }));
  return found.filter(Boolean);
}

/**
 * Asks the settings with `ask(question)` (it gives the typed line, or null at the end of the input: that throws INPUT_ENDED). An empty answer keeps the default in [brackets]:
 * the saved value, else a built-in default. Each
 * answer is checked at once; a bad or missing answer asks only that question again, with the reason. The first start
 * (`all` false) asks the URL, the name and the budget, and the token file only when `tokenExists(file)` is
 * false (a pasted token goes to the default file with `writeToken`); with `url` it asks the URL only when that one does
 * not answer, takes the defaults of the name and the cores, and always asks the token; `all` true also asks the token file, the gh login and the speed measure. Gives the settings.
 */
export async function askConfig(ask, saved = {}, {
  all = false, url = null, writeToken = saveToken, hostName = os.hostname().split('.')[0], dashboards = [], check = null, tokenExists = (f) => existsSync(expandHome(f)), log = console.log,
} = {}) {
  /** Asks one question until `check(answer)` gives null. */
  const q = async (help, label, def, check = () => null, quick = false) => {
    if (quick && def && !check(def)) return def;
    if (help) log(`\n${help}`);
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
  const found = dashboards.length
    ? `Found: ${dashboards.map((d) => `${d.name} (${d.url})`).join(', ')}.`
    : `No dashboard found on your Tailscale devices. On the dashboard computer, check that the dashboard runs and that ~/.claude/pipeline-dashboard/workers.json has "bind" (see docs/plans-dashboard.md "Test workers").`;
  const urlDef = url || saved.url || dashboards[0]?.url;
  let quickUrl = !!url;
  for (;;) {
    c.url = await q([
      'Where is the dashboard? The dashboard computer (your laptop) gives test runs to this worker. The worker asks it',
      `for work at this URL over Tailscale and sends the results back to it. Port ${WORKER_PORT} is its worker port.`,
      found,
    ].join('\n'), 'Dashboard URL', urlDef, (v) => (v ? urlError(v) : `Type it, for example http://laptop:${WORKER_PORT}.`), quickUrl);
    quickUrl = false;
    if (!check) break;
    const code = await check(c.url);
    if (code === 401) { log('  OK: the dashboard answers.'); break; }
    log(code === null ? `  Nothing answers at ${c.url}.` : `  ${c.url} answers ${code}, not as a dashboard worker port (401).`);
    const keep = await q('', 'Use it anyway (y/n)', 'n', (v) => (yes(v) || no(v) ? null : 'Type y or n.'));
    if (yes(keep)) break;
  }
  // the worker takes every repo that the dashboard sends: a saved repo list of an older start is dropped
  delete c.repos;
  c.name = await q('The name of this worker in the dashboard.', 'Name', saved.name || hostName,
    (v) => (/^[A-Za-z0-9._-]{1,40}$/.test(v) ? null : 'Use only letters, digits, ".", "_" and "-" (max 40).'), !!url);
  const b = await q('How many CPU cores may the tests use? "-" lets the worker choose.', 'Cores',
    saved.budget ? String(saved.budget) : '-', (v) => (v === '-' || (/^\d+$/.test(v) && +v >= 1 && +v <= 64) ? null : 'Type a number from 1 to 64, or "-".'), !!url);
  c.budget = b === '-' ? null : Number(b);
  const tokenDef = saved.tokenFile || TOKEN_FILE;
  if (all || url || !tokenExists(tokenDef)) {
    const t = await q('Paste the worker token (dashboard computer: Settings → Test workers → Add a worker → Copy token), or type the path of its file.',
      'Token', tokenExists(tokenDef) ? tokenDef : '', (v) => (isToken(v) || (v && tokenExists(v)) ? null : 'This is not a token (64 characters, 0-9 and a-f) and not a file.'));
    c.tokenFile = isToken(t) ? tokenDef : t;
    if (isToken(t)) writeToken(tokenDef, t);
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

/** Parses the start.mjs options. Gives `{ ask, yes, url, config }` or `{ error }`. */
export function parseStartOptions(argv) {
  const o = { ask: false, yes: false, url: null, config: CONFIG_FILE };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--ask') o.ask = true;
    else if (k === '--yes') o.yes = true;
    else if (k === '--url' && argv[i + 1]) {
      o.url = argv[++i];
      const err = urlError(o.url);
      if (err) return { error: `--url: ${err}` };
    } else if (k === '--config' && argv[i + 1]) o.config = path.resolve(argv[++i]);
    else return { error: `unknown option ${k}` };
  }
  if (o.ask && o.yes) return { error: '--ask and --yes cannot go together' };
  if (o.url && (o.ask || o.yes)) return { error: '--url cannot go together with --ask or --yes' };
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
      let all = o.ask || (!o.url && !!saved && !!checkConfig(saved));
      let again = all || !saved || !!o.url;
      if (!again) {
        console.log(`Saved test worker settings (${o.config}):\n${describe(saved)}`);
        const a = ((await ask('Start? [Y/n/e = edit]: ')) ?? 'n').trim().toLowerCase();
        if (a === 'n' || a === 'no') return 0;
        if (a === null) return 0;
        again = all = a === 'e' || a === 'edit';
      }
      if (again) {
        if (!saved && !o.url) console.log('First start of this test worker: 4 short questions. Enter keeps the value in [brackets].');
        if (!o.url) console.log('Looking for the dashboard on your Tailscale devices...');
        const dashboards = o.url ? [] : await findDashboards();
        c = await askConfig(ask, saved || {}, { all, url: o.url, dashboards, check: probe });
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
