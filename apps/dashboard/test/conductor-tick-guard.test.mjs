import { test, beforeEach } from 'node:test';
import { path, assert, readFileSync, readdirSync, fileURLToPath, sleep, tick, ticks, tmp, bin, ghDir, claudeDir, setEnvFor, startServer as helperStartServer, server as sharedServer } from './conductor-helpers.mjs';

let server;
beforeEach(() => { server = sharedServer; });

const TICK = 1000;
const envFor = (h, p, extra = {}) => ({
  ...process.env, HOME: h, DASH_PORT: String(p), QA_REPORTS_PORT: '0', QA_HOME: '',
  CLAUDE_TMP: path.join(tmp, 'claude-tmp'), DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', SCOUT_NO_NOTIFY: '1',
  PATH: bin + ':' + process.env.PATH, FAKE_GH_DIR: ghDir, FAKE_CLAUDE_DIR: claudeDir, DASH_WATCH_MS: String(TICK),
  DASH_NO_NOTIFY: '1', DASH_NOTIFIER: '', DASH_STATE_CACHE_MS: '0',
  // no watcher timer: each test asks for its ticks (tick(), ticks(), settle())
  DASH_TEST_TICK: '1', ...extra,
});

const startServer = helperStartServer;
setEnvFor(envFor);

test('conductor.test.mjs asks for ticks: no timer sleeps, and the tick hook in envFor()', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const src = readdirSync(dir).filter((f) => /^conductor-.*\.test\.mjs$/.test(f) || f === 'conductor-helpers.mjs').sort((a, b) => (a === 'conductor-tick-guard.test.mjs' ? -1 : b === 'conductor-tick-guard.test.mjs' ? 1 : a.localeCompare(b))).map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
  // the searched texts are built from pieces, so these lines do not match themselves
  const T = 'TI' + 'CK';
  assert.ok(!src.includes('* ' + T + ' +'), 'a sleep or a limit of n timer ticks');
  assert.ok(!src.includes('sleep(' + T), 'a sleep of one timer tick');
  assert.ok(!src.includes("DASH_WATCH_MS: '" + '15000' + "'"), 'a server with a 15 s watcher timer');
  const env = src.slice(src.indexOf('const envFor = '), src.indexOf('const startServer = '));
  // the timer length is used only in its declaration and in envFor(): no wait or limit is counted in timer ticks
  const uses = src.match(new RegExp('\\b' + T + '\\b', 'g')) || [];
  assert.equal(uses.length, 5, 'the timer length outside its declaration and envFor()');
  assert.equal((env.match(new RegExp('\\b' + T + '\\b', 'g')) || []).length, 1, 'envFor() uses the timer length once');
  assert.ok(env.includes("DASH_TEST_" + T + ": '1'"), 'envFor() sets the tick hook');
});
