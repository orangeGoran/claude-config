import { test } from 'node:test';
import { path, assert, readFileSync, readdirSync, fileURLToPath } from './conductor-helpers.mjs';

test('conductor.test.mjs asks for ticks: no timer sleeps, and the tick hook in envFor()', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const src = readdirSync(dir).filter((f) => /^conductor-.*\.test\.mjs$/.test(f) || f === 'conductor-helpers.mjs').sort((a, b) => (a === 'conductor-tick-guard.test.mjs' ? -1 : b === 'conductor-tick-guard.test.mjs' ? 1 : a.localeCompare(b))).map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
  // the searched texts are built from pieces, so these lines do not match themselves
  const T = 'TI' + 'CK';
  assert.ok(!src.includes('* ' + T + ' +'), 'a sleep or a limit of n timer ticks');
  assert.ok(!src.includes('sleep(' + T), 'a sleep of one timer tick');
  assert.ok(!src.includes("DASH_WATCH_MS: '" + '15000' + "'"), 'a server with a 15 s watcher timer');
  const helper = readFileSync(path.join(dir, 'conductor-helpers.mjs'), 'utf8');
  const env = helper.slice(helper.indexOf('const envFor = '), helper.indexOf('const startServer = '));
  // the timer length is used only in its declaration and in envFor(): no wait or limit is counted in timer ticks
  const uses = src.match(new RegExp('\\b' + T + '\\b', 'g')) || [];
  assert.equal(uses.length, 3, 'the timer length outside its declaration and envFor()');
  assert.equal((env.match(new RegExp('\\b' + T + '\\b', 'g')) || []).length, 1, 'envFor() uses the timer length once');
  assert.ok(env.includes("DASH_TEST_" + T + ": '1'"), 'envFor() sets the tick hook');
});
