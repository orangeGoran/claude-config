import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refusedLine, remoteText, speedText, withRemote, workerPill, workersHtml } from './workers-view.js';

const esc = (x) => (x || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const NOW = 100_000_000;
const HOUR = 60 * 60 * 1000;
// the time that a refusal shows (REFUSED_SHOW_MS of workers-view.js): 24 h
const REFUSED_SHOW_MS = 24 * HOUR;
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

test('workersHtml: an on worker that the book does not hold (it sleeps, but has a place in the order) is not seen', () => {
  const asleep = worker({ name: 'pc', os: null, budget: null, held: 0, seenAt: null, jobs: [], speed: null, rank: 2 });
  const h = workersHtml({ workers: [asleep], jobs: [] }, esc, NOW, () => true);
  assert.match(h, /<tr><td>pc<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td><\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap">not seen<\/td><\/tr>/);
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

// --- the status line of a running job (#344) ---

const status = (o) => ({ seq: 13, phase: 'test', elapsedMs: 125000, cpu: 412, rssKb: 1887436, procs: 14, pass: 233, fail: 1, skip: 0,
  files: ['apps/dashboard/test/x.test.mjs'], fileCount: 1, silentMs: 4000, warn: false, ageMs: 0, ...o });
const GOAL = 'claude-config full 1/3 · test 125 s · cpu 412% · mem 1.8 GB · 14 procs · tests 233 passed, 1 failed · now apps/dashboard/test/x.test.mjs · last output 4 s ago';
/** Gives the status line texts of workersHtml() for one job, with their row class. */
const lines = (st, over = {}, shown = () => true) => [...workersHtml({ workers: [worker({})], jobs: [job({ part: 1, parts: 3, status: st, ...over })] }, esc, NOW, shown)
  .matchAll(/<tr class="(tl-wstatus[^"]*)"><td colspan="7">([^<]*)<\/td><\/tr>/g)].map((m) => ({ cls: m[1], text: m[2] }));

test('workersHtml: a job with a status gets one line after its worker row with the text of the Goal example', () => {
  const h = workersHtml({ workers: [worker({})], jobs: [job({ part: 1, parts: 3, status: status({}) })] }, esc, NOW, () => true);
  assert.match(h, /<td class="tl-nowrap">on<\/td><\/tr><tr class="tl-wstatus"><td colspan="7">/, 'the line comes right after the worker row');
  assert.deepEqual(lines(status({})), [{ cls: 'tl-wstatus', text: GOAL }]);
});

test('workersHtml: the age of the status adds to both times; the warning has the class tl-warn', () => {
  assert.match(lines(status({ ageMs: 5000 }))[0].text, /· test 130 s · .* · last output 9 s ago$/);
  const warn = lines(status({ silentMs: 135000, warn: true }));
  assert.equal(warn[0].cls, 'tl-wstatus tl-warn');
  assert.match(warn[0].text, /· WARNING: no output for 135 s$/);
  assert.doesNotMatch(warn[0].text, /last output/);
});

test('workersHtml: 7 files with 5 names give two names and (+5); skipped shows when more than 0', () => {
  const files = ['a/1.test.mjs', 'a/2.test.mjs', 'a/3.test.mjs', 'a/4.test.mjs', 'a/5.test.mjs'];
  assert.match(lines(status({ files, fileCount: 7 }))[0].text, /· now a\/1\.test\.mjs, a\/2\.test\.mjs \(\+5\) ·/);
  assert.match(lines(status({ files, fileCount: null }))[0].text, /\(\+3\)/, 'no fileCount: the count of the names');
  assert.match(lines(status({ skip: 2 }))[0].text, /tests 233 passed, 1 failed, 2 skipped ·/);
  assert.doesNotMatch(lines(status({ files: [], fileCount: 0 }))[0].text, /now/);
});

test('workersHtml: each null field draws as -, or leaves its part out; never null or NaN', () => {
  const t = lines(status({ elapsedMs: null, cpu: null, rssKb: null, procs: null, silentMs: null }))[0].text;
  assert.equal(t, 'claude-config full 1/3 · test - s · cpu - · mem - · tests 233 passed, 1 failed · now apps/dashboard/test/x.test.mjs · last output -');
  const noTests = lines(status({ pass: null, fail: null, skip: null }))[0].text;
  assert.doesNotMatch(noTests, /tests/);
  assert.match(lines(status({ fail: null, skip: null }))[0].text, /tests 233 passed, - failed, - skipped/);
  assert.match(lines(status({ silentMs: null, warn: true }))[0].text, /WARNING: no output for - s$/);
  assert.match(lines(status({}), { project: null })[0].text, /^full 1\/3 · test/);
  for (const x of [t, noTests]) assert.doesNotMatch(x, /null|NaN|undefined/);
});

test('workersHtml: a hidden project and a job with no status get no line; text with < is escaped', () => {
  assert.deepEqual(lines(status({}), {}, (p) => p !== 'claude-config'), []);
  assert.deepEqual(lines(null), []);
  assert.deepEqual(lines(undefined), []);
  const h = workersHtml({ workers: [worker({})], jobs: [job({ status: status({ files: ['<b>.test.mjs'] }) })] }, esc, NOW, () => true);
  assert.ok(!h.includes('<b>.test'));
  assert.match(h, /now &lt;b&gt;\.test\.mjs/);
});

test('workersHtml: the mem text equals bytesText() of the worker for 204800, 1048575 and 1887436 KB', async () => {
  const { bytesText } = await import('../../../test-worker/job-status.mjs');
  for (const kb of [204800, 1048575, 1887436]) {
    assert.ok(lines(status({ rssKb: kb }))[0].text.includes(`· mem ${bytesText(kb)} ·`), String(kb));
  }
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
    { text: 'workers 6/6', off: 0, refused: 0, lines: ['mini (darwin): 6/6 cores, 1 part, seen 3 s ago'] });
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

test('refusedLine: a refusal of the last 24 h with and with no project; an older one, a bad one or none → empty', () => {
  const r = (o) => worker({ refused: { reason: 'origin not allowed', project: 'acme-web', at: NOW - 180_000, ...o } });
  assert.equal(refusedLine(r({}), NOW), 'last refusal 3 min 0 s ago: origin not allowed (acme-web); the part ran here');
  assert.equal(refusedLine(r({ project: null }), NOW), 'last refusal 3 min 0 s ago: origin not allowed; the part ran here');
  assert.equal(refusedLine(r({ at: NOW - REFUSED_SHOW_MS }), NOW) !== '', true, 'exactly 24 h still shows');
  assert.equal(refusedLine(r({ at: NOW - REFUSED_SHOW_MS - 1 }), NOW), '');
  assert.equal(refusedLine(r({ reason: null }), NOW), '');
  assert.equal(refusedLine(worker({ refused: null }), NOW), '');
  assert.equal(refusedLine(worker({}), NOW), '', 'an older dashboard answer with no refused key');
});

test('workersHtml and workerPill: a refused worker gets a warn line under its row, a refused count and a title part', () => {
  const x = worker({ jobs: [], held: 0, polling: true, refused: { reason: 'origin <not> allowed', project: 'acme-web', at: NOW - 180_000 } });
  const html = workersHtml({ workers: [x], jobs: [] }, esc, NOW, () => true);
  assert.match(html, /<tr class="tl-wstatus tl-warn"><td colspan="7">last refusal 3 min 0 s ago: origin &lt;not&gt; allowed \(acme-web\); the part ran here<\/td><\/tr>/);
  const pill = workerPill({ workers: [x], jobs: [] }, NOW);
  assert.equal(pill.refused, 1);
  assert.match(pill.lines[0], /, last refusal 3 min 0 s ago: origin <not> allowed \(acme-web\); the part ran here$/);
  const old = worker({ jobs: [], held: 0, polling: true, refused: { reason: 'origin not allowed', project: null, at: NOW - REFUSED_SHOW_MS - 1 } });
  assert.doesNotMatch(workersHtml({ workers: [old], jobs: [] }, esc, NOW, () => true), /last refusal/);
  assert.equal(workerPill({ workers: [old], jobs: [] }, NOW).refused, 0);
});
