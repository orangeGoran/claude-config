import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remoteText, speedText, withRemote, workerPill, workersHtml } from './workers-view.js';

const esc = (x) => (x || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const NOW = 100_000_000;
const HOUR = 60 * 60 * 1000;
const run = (o) => ({ place: 1, project: 'claude-config', slug: null, folder: null, suite: 'full', pid: 4242, parts: 3, running: 2,
  waiting: 0, cores: 4, need: null, ...o });
const job = (o) => ({ id: '4242-7-1', pid: 4242, worker: 'mini', project: 'claude-config', suite: 'full', part: 3, parts: 3,
  state: 'run', since: NOW - 5000, ...o });
const worker = (o) => ({ name: 'mini', os: 'darwin', budget: 6, held: 6, polling: false, seenAt: NOW - 3000, off: false, jobs: ['4242-7-1'], ...o });

test('withRemote: joins a job by pid and project; a null project matches; another pid or project does not', () => {
  const runs = [run({}), run({ place: 2, pid: 42 }), run({ place: 3, pid: 4242, project: 'acme-web' })];
  const before = structuredClone(runs);
  const out = withRemote(runs, [job({})]);
  assert.deepEqual(runs, before, 'the input runs are unchanged');
  assert.notEqual(out, runs);
  assert.deepEqual(out[0].remote, [{ worker: 'mini', part: 3, parts: 3, state: 'run' }]);
  assert.equal(out[1].remote, undefined, 'pid 42 has the same first digits but is another pid');
  assert.equal(out[2].remote, undefined, 'the same pid in another project');
  const nul = withRemote([run({ project: null })], [job({})]);
  assert.equal(nul[0].remote.length, 1, 'a local run with no known project gets its remote parts');
  assert.equal(nul.length, 1);
});

test('withRemote: two jobs of one pid with no run give one remote-only run after the line runs', () => {
  const out = withRemote([run({ pid: 1 })], [job({ id: '9-1-2', pid: 9, part: 2, parts: 2 }), job({ id: '9-1-1', pid: 9, part: 1, parts: 2, worker: 'pc' })]);
  assert.equal(out.length, 2);
  assert.equal(out[0].pid, 1);
  assert.deepEqual(out[1], { place: null, project: 'claude-config', slug: null, folder: null, suite: 'full', pid: 9, parts: 2,
    running: 0, waiting: 0, cores: 0, need: null, remoteOnly: true,
    remote: [{ worker: 'pc', part: 1, parts: 2, state: 'run' }, { worker: 'mini', part: 2, parts: 2, state: 'run' }] });
  assert.equal(remoteText(out[1].remote), '2 of 2 parts on pc, mini');
  assert.deepEqual(withRemote(null, null), []);
  assert.deepEqual(withRemote([run({})], undefined).map((r) => r.remote), [undefined]);
});

test('remoteText: a run with 2 local parts and 1 remote part of 3', () => {
  const [r] = withRemote([run({})], [job({})]);
  assert.equal(remoteText(r.remote), '1 of 3 parts on mini');
  assert.equal(remoteText([{ worker: 'mini', part: 1, parts: 1 }]), '1 of 1 part on mini');
  assert.equal(remoteText(undefined), '');
});

test('workersHtml: no answer, an error answer and an empty list', () => {
  const all = () => true;
  for (const w of [null, { error: 'not found' }]) {
    assert.equal(workersHtml(w, esc, NOW, all), '<div class="tl-workers dim">Test workers: the dashboard did not answer.</div>');
  }
  assert.equal(workersHtml({ workers: [], jobs: [] }, esc, NOW, all), '');
});

test('workersHtml: an on worker with a job and an off worker that never polled', () => {
  const w = { workers: [worker({}), worker({ name: 'pc', os: null, budget: null, held: 0, seenAt: null, off: true, jobs: [] })],
    jobs: [job({ part: 1, parts: 1 })] };
  const h = workersHtml(w, esc, NOW, () => true);
  assert.match(h, /<b>Test workers<\/b>/);
  assert.match(h, /<tr><td>mini<\/td><td class="tl-nowrap">darwin<\/td><td class="tl-nowrap">6\/6<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td>claude-config full 1\/1<\/td><td class="tl-nowrap">3 s ago<\/td><td class="tl-nowrap">on<\/td><\/tr>/);
  assert.match(h, /<tr class="tl-off"><td>pc<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td><\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap">off<\/td><\/tr>/);
});

test('workersHtml: the short cells (OS, cores, speed, last seen, state) never break inside a word; only Parts wraps', () => {
  const w = { workers: [worker({ os: 'darwin', speed: { ms: 40000, at: NOW - 3 * HOUR, v: 1 } })], jobs: [job({ part: 1, parts: 1 })], benchV: 1 };
  const cells = [...workersHtml(w, esc, NOW, () => true).matchAll(/<td( class="tl-nowrap")?(?: title="[^"]*")?>([^<]*)<\/td>/g)].map((m) => [m[2], !!m[1]]);
  assert.deepEqual(cells, [['mini', false], ['darwin', true], ['6/6', true], ['40 s', true], ['claude-config full 1/1', false], ['3 s ago', true], ['on', true]]);
});

test('workersHtml: the Speed column gives the score, its age as the title, (old) for another workload version, – with no score', () => {
  const at = NOW - 3 * HOUR;
  const h = workersHtml({ workers: [worker({ speed: { ms: 40000, at, v: 1 } })], jobs: [], benchV: 1 }, esc, NOW, () => true);
  assert.match(h, /<th>Cores<\/th><th>Speed<\/th><th>Parts<\/th>/);
  assert.match(h, /<td class="tl-nowrap" title="measured 3 h 0 min ago">40 s<\/td>/);
  const old = workersHtml({ workers: [worker({ speed: { ms: 40000, at, v: 2 } })], jobs: [], benchV: 1 }, esc, NOW, () => true);
  assert.match(old, /<td class="tl-nowrap" title="measured 3 h 0 min ago">40 s \(old\)<\/td>/);
  const none = workersHtml({ workers: [worker({ speed: null })], jobs: [], benchV: 1 }, esc, NOW, () => true);
  assert.match(none, /<td class="tl-nowrap" title="not measured yet">–<\/td>/);
  const noV = workersHtml({ workers: [worker({ speed: { ms: 40000, at, v: 7 } })], jobs: [] }, esc, NOW, () => true);
  assert.match(noV, />40 s<\/td>/, 'no benchV in the answer: no (old)');
  assert.deepEqual(speedText({ ms: 40000, at, v: 1 }, 1, NOW), { text: '40 s', title: 'measured 3 h 0 min ago' });
  assert.deepEqual(speedText(null, 1, NOW), { text: '–', title: 'not measured yet' });
  assert.deepEqual(speedText({ ms: 40000, v: 1 }, 1, NOW), { text: '–', title: 'not measured yet' }, 'no number at: no NaN age');
});

test('workersHtml: the This Mac line in the head, and an empty worker list', () => {
  const ws = { workers: [worker({})], jobs: [] };
  const speed = { ms: 35000, at: NOW - 2 * HOUR, v: 1 };
  assert.match(workersHtml({ ...ws, benchV: 1, here: { speed, measuring: false } }, esc, NOW, () => true), /This Mac: 35 s, measured 2 h 0 min ago/);
  assert.match(workersHtml({ ...ws, benchV: 1, here: { speed, measuring: true } }, esc, NOW, () => true), /This Mac: measuring…/);
  assert.match(workersHtml({ ...ws, benchV: 1, here: { speed: null, measuring: false } }, esc, NOW, () => true), /This Mac: not measured yet/);
  assert.doesNotMatch(workersHtml(ws, esc, NOW, () => true), /This Mac/, 'an old dashboard with no here key');
  assert.doesNotMatch(workersHtml({ ...ws, here: null }, esc, NOW, () => true), /This Mac/, 'no worker port');
  const empty = workersHtml({ workers: [], jobs: [], benchV: 1, here: { speed, measuring: false } }, esc, NOW, () => true);
  assert.match(empty, /<b>Test workers<\/b>/);
  assert.match(empty, /This Mac: 35 s, measured 2 h 0 min ago/);
  assert.doesNotMatch(empty, /<table/);
  assert.match(workersHtml({ workers: [], jobs: [], here: { speed: null, measuring: true } }, esc, NOW, () => true), /This Mac: measuring…/);
  assert.equal(workersHtml({ workers: [], jobs: [], benchV: 1, here: { speed: null, measuring: false } }, esc, NOW, () => true), '');
});

test('workersHtml: the box of the table takes the focus with a name (it scrolls sideways at 390 px); the box with no table does not', () => {
  const speed = { ms: 35000, at: NOW - 2 * HOUR, v: 1 };
  const h = workersHtml({ workers: [worker({})], jobs: [], benchV: 1, here: { speed, measuring: false } }, esc, NOW, () => true);
  assert.match(h, /^<div class="tl-workers" tabindex="0" aria-label="Test workers"><div class="tl-suite-head">/);
  const empty = workersHtml({ workers: [], jobs: [], benchV: 1, here: { speed, measuring: false } }, esc, NOW, () => true);
  assert.match(empty, /^<div class="tl-workers"><div class="tl-suite-head">/);
});

test('workersHtml: a hidden project shows +1 hidden, the row and its cores stay; names are escaped; an old poll is not seen', () => {
  const w = { workers: [worker({})], jobs: [job({ part: 1, parts: 1 })] };
  const h = workersHtml(w, esc, NOW, (p) => p !== 'claude-config');
  assert.match(h, /<td>mini<\/td><td class="tl-nowrap">darwin<\/td><td class="tl-nowrap">6\/6<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td>\+1 hidden<\/td>/);
  assert.doesNotMatch(h, /claude-config/);
  const odd = workersHtml({ workers: [worker({ name: '<b>x', jobs: [] })], jobs: [] }, esc, NOW, () => true);
  assert.ok(!odd.includes('<b>x'));
  assert.match(odd, /&lt;b&gt;x/);
  const old = workersHtml({ workers: [worker({ jobs: [], held: 0, seenAt: NOW - 90_000, polling: false })], jobs: [] }, esc, NOW, () => true);
  assert.match(old, /<td class="tl-nowrap">1 min 30 s ago<\/td><td class="tl-nowrap">not seen<\/td>/);
  const polling = workersHtml({ workers: [worker({ jobs: [], held: 0, seenAt: NOW - 90_000, polling: true })], jobs: [] }, esc, NOW, () => true);
  assert.match(polling, /<td class="tl-nowrap">on<\/td>/, 'a live long poll is on');
});

test('workerPill: no answer, no worker, only an old worker, only an off worker with no job → null', () => {
  assert.equal(workerPill(null, NOW), null);
  assert.equal(workerPill({ error: 'not found' }, NOW), null);
  assert.equal(workerPill({ workers: [], jobs: [] }, NOW), null);
  assert.equal(workerPill({ workers: [worker({ jobs: [], held: 0, seenAt: NOW - 180_000 })], jobs: [] }, NOW), null);
  assert.equal(workerPill({ workers: [worker({ jobs: [], held: 0, seenAt: NOW, polling: true, off: true })], jobs: [] }, NOW), null);
});

test('workerPill: mini 6 of 6 held, and an off worker with a job adds its cores and counts in off', () => {
  assert.deepEqual(workerPill({ workers: [worker({})], jobs: [job({})] }, NOW),
    { text: 'workers 6/6', off: 0, lines: ['mini (darwin): 6/6 cores, 1 part, seen 3 s ago'] });
  const two = workerPill({ workers: [worker({}), worker({ name: 'pc', os: 'linux', held: 2, budget: 4, off: true, jobs: ['5-1-1'] })], jobs: [] }, NOW);
  assert.equal(two.text, 'workers 8/10');
  assert.equal(two.off, 1);
  assert.equal(two.lines[1], 'pc (linux): 2/4 cores, 1 part, seen 3 s ago, off');
  const idle = workerPill({ workers: [worker({ jobs: [], held: 0, seenAt: NOW - 30_000 })], jobs: [] }, NOW);
  assert.equal(idle.text, 'workers 0/6', 'an on worker that polled 30 s ago is live');
});

test('workerPill: a worker with a speed score ends its title line with the speed, before off', () => {
  const speed = { ms: 40000, at: NOW - HOUR, v: 1 };
  assert.deepEqual(workerPill({ workers: [worker({ speed })], jobs: [], benchV: 1 }, NOW).lines,
    ['mini (darwin): 6/6 cores, 1 part, seen 3 s ago, speed 40 s']);
  assert.deepEqual(workerPill({ workers: [worker({ speed, off: true })], jobs: [], benchV: 1 }, NOW).lines,
    ['mini (darwin): 6/6 cores, 1 part, seen 3 s ago, speed 40 s, off']);
  assert.deepEqual(workerPill({ workers: [worker({ speed: null })], jobs: [], benchV: 1 }, NOW).lines,
    ['mini (darwin): 6/6 cores, 1 part, seen 3 s ago']);
});
