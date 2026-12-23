import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftText, refusedLine, remoteText, runEstimate, runProgress, speedText, statusLine, withRemote, workerPill, workerPills, workersHtml } from './workers-view.js';

const esc = (x) => (x || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const NOW = 100_000_000;
/** The fold attributes of a drawer with no open fold. */
const fold = (key) => ' data-tlfold="' + key + '"';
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
  for (const w of [null, { error: 'not found' }]) {
    assert.equal(workersHtml(w, esc, NOW, fold), '<div class="tl-sec dim">Test workers: the dashboard did not answer.</div>');
  }
  assert.equal(workersHtml({ workers: [], jobs: [] }, esc, NOW, fold), '');
});

test('workersHtml: an on worker with a job and an off worker that never polled', () => {
  const w = { workers: [worker({}), worker({ name: 'pc', os: null, budget: null, held: 0, seenAt: null, off: true, jobs: [] })],
    jobs: [job({ part: 1, parts: 1 })] };
  const h = workersHtml(w, esc, NOW, fold);
  assert.match(h, /<b>Test workers<\/b>/);
  assert.match(h, /<tr><td>mini<\/td><td class="tl-nowrap">darwin<\/td><td class="tl-nowrap">6\/6<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td class="tl-nowrap">3 s ago<\/td><td class="tl-nowrap">on<\/td><td class="tl-nowrap">–<\/td><\/tr>/);
  assert.match(h, /<tr class="tl-off"><td>pc<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap">off<\/td><td class="tl-nowrap">–<\/td><\/tr>/);
});

test('workersHtml: an on worker that the book does not hold (it sleeps, but has a place in the order) is not seen', () => {
  const asleep = worker({ name: 'pc', os: null, budget: null, held: 0, seenAt: null, jobs: [], speed: null, rank: 2 });
  const h = workersHtml({ workers: [asleep], jobs: [] }, esc, NOW, fold);
  assert.match(h, /<tr><td>pc<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap" title="not measured yet">–<\/td><td class="tl-nowrap">–<\/td><td class="tl-nowrap">not seen<\/td><td class="tl-nowrap">–<\/td><\/tr>/);
});

test('workersHtml: the short cells (OS, cores, speed, last seen, state) never break inside a word', () => {
  const w = { workers: [worker({ os: 'darwin', speed: { ms: 40000, at: NOW - 3 * HOUR, v: 1 } })], jobs: [job({ part: 1, parts: 1 })], benchV: 1 };
  const cells = [...workersHtml(w, esc, NOW, fold).matchAll(/<td( class="tl-nowrap")?(?: title="[^"]*")?>([^<]*)<\/td>/g)].map((m) => [m[2], !!m[1]]);
  assert.deepEqual(cells, [['mini', false], ['darwin', true], ['6/6', true], ['40 s', true], ['3 s ago', true], ['on', true], ['–', true]]);
});

test('workersHtml: the Speed column gives the score, its age as the title, (old) for another workload version, – with no score', () => {
  const at = NOW - 3 * HOUR;
  const h = workersHtml({ workers: [worker({ speed: { ms: 40000, at, v: 1 } })], jobs: [], benchV: 1 }, esc, NOW, fold);
  assert.match(h, /<th>Cores<\/th><th>Speed<\/th><th>Last seen<\/th>/);
  assert.match(h, /<td class="tl-nowrap" title="measured 3 h 0 min ago">40 s<\/td>/);
  const old = workersHtml({ workers: [worker({ speed: { ms: 40000, at, v: 2 } })], jobs: [], benchV: 1 }, esc, NOW, fold);
  assert.match(old, /<td class="tl-nowrap" title="measured 3 h 0 min ago">40 s \(old\)<\/td>/);
  const none = workersHtml({ workers: [worker({ speed: null })], jobs: [], benchV: 1 }, esc, NOW, fold);
  assert.match(none, /<td class="tl-nowrap" title="not measured yet">–<\/td>/);
  const noV = workersHtml({ workers: [worker({ speed: { ms: 40000, at, v: 7 } })], jobs: [] }, esc, NOW, fold);
  assert.match(noV, />40 s<\/td>/, 'no benchV in the answer: no (old)');
  assert.deepEqual(speedText({ ms: 40000, at, v: 1 }, 1, NOW), { text: '40 s', title: 'measured 3 h 0 min ago' });
  assert.deepEqual(speedText(null, 1, NOW), { text: '–', title: 'not measured yet' });
  assert.deepEqual(speedText({ ms: 40000, v: 1 }, 1, NOW), { text: '–', title: 'not measured yet' }, 'no number at: no NaN age');
});

test('workersHtml: the This Mac line in the head, and an empty worker list', () => {
  const ws = { workers: [worker({})], jobs: [] };
  const speed = { ms: 35000, at: NOW - 2 * HOUR, v: 1 };
  assert.match(workersHtml({ ...ws, benchV: 1, here: { speed, measuring: false } }, esc, NOW, fold), /This Mac: 35 s, measured 2 h 0 min ago/);
  assert.match(workersHtml({ ...ws, benchV: 1, here: { speed, measuring: true } }, esc, NOW, fold), /This Mac: measuring…/);
  assert.match(workersHtml({ ...ws, benchV: 1, here: { speed: null, measuring: false } }, esc, NOW, fold), /This Mac: not measured yet/);
  assert.doesNotMatch(workersHtml(ws, esc, NOW, fold), /This Mac/, 'an old dashboard with no here key');
  assert.doesNotMatch(workersHtml({ ...ws, here: null }, esc, NOW, fold), /This Mac/, 'no worker port');
  const empty = workersHtml({ workers: [], jobs: [], benchV: 1, here: { speed, measuring: false } }, esc, NOW, fold);
  assert.match(empty, /<b>Test workers<\/b>/);
  assert.match(empty, /This Mac: 35 s, measured 2 h 0 min ago/);
  assert.doesNotMatch(empty, /<table/);
  assert.match(workersHtml({ workers: [], jobs: [], here: { speed: null, measuring: true } }, esc, NOW, fold), /This Mac: measuring…/);
  assert.equal(workersHtml({ workers: [], jobs: [], benchV: 1, here: { speed: null, measuring: false } }, esc, NOW, fold), '');
});

test('workersHtml: the box of the table takes the focus with a name (it scrolls sideways at 390 px); the box with no table does not', () => {
  const speed = { ms: 35000, at: NOW - 2 * HOUR, v: 1 };
  const h = workersHtml({ workers: [worker({})], jobs: [], benchV: 1, here: { speed, measuring: false } }, esc, NOW, fold);
  assert.match(h, /<div class="tl-scroll" tabindex="0" role="region" aria-label="Test workers"><table/);
  const empty = workersHtml({ workers: [], jobs: [], benchV: 1, here: { speed, measuring: false } }, esc, NOW, fold);
  assert.doesNotMatch(empty, /tabindex/);
});

test('workersHtml: names are escaped; an old poll is not seen', () => {
  const odd = workersHtml({ workers: [worker({ name: '<b>x', jobs: [] })], jobs: [] }, esc, NOW, fold);
  assert.ok(!odd.includes('<b>x'));
  assert.match(odd, /&lt;b&gt;x/);
  const old = workersHtml({ workers: [worker({ jobs: [], held: 0, seenAt: NOW - 90_000, polling: false })], jobs: [] }, esc, NOW, fold);
  assert.match(old, /<td class="tl-nowrap">1 min 30 s ago<\/td><td class="tl-nowrap">not seen<\/td>/);
  const polling = workersHtml({ workers: [worker({ jobs: [], held: 0, seenAt: NOW - 90_000, polling: true })], jobs: [] }, esc, NOW, fold);
  assert.match(polling, /<td class="tl-nowrap">on<\/td>/, 'a live long poll is on');
});

test('workersHtml: a worker with old code gets an Update button; up to date none; updating, a failed update and code that cannot update say so', () => {
  const v = 'a1b2c3d' + '0'.repeat(33);
  const html = (o) => workersHtml({ workers: [worker({ version: v, canUpdate: true, updating: false, updateError: null, behind: 2, refused: null, ...o })], jobs: [] }, esc, NOW, fold);
  assert.match(html({}), /mini runs old code \(a1b2c3d, 2 changes behind\)<\/span><button type="button" class="tl-doupdate" data-tlupdate="mini"/);
  assert.match(html({}), /<td class="tl-nowrap">a1b2c3d<\/td><\/tr>/);
  for (const behind of [0, null]) assert.doesNotMatch(html({ behind }), /tl-update/);
  const busy = html({ updating: true, seenAt: NOW - 10 * 60000 });
  assert.match(busy, /mini updates: it starts again after its running tests/);
  assert.match(busy, /1 updating/);
  assert.doesNotMatch(busy, /data-tlupdate|not seen/);
  assert.match(html({ updating: true, held: 0, seenAt: NOW - 10 * 60000 }), /1 not seen/, 'a worker that never came back');
  assert.match(html({ updateError: 'merge' }), /The last update failed: its claude-config checkout has local commits or changes<\/span><button/);
  const old = html({ version: null, canUpdate: false, behind: null });
  assert.match(old, /cannot update itself\. Once by hand/);
  assert.doesNotMatch(old, /data-tlupdate/);
});

// --- the status line of a running job (#344) ---

const status = (o) => ({ seq: 13, phase: 'test', elapsedMs: 125000, cpu: 412, rssKb: 1887436, procs: 14, pass: 233, fail: 1, skip: 0,
  files: ['apps/dashboard/test/x.test.mjs'], fileCount: 1, silentMs: 4000, warn: false, ageMs: 0, ...o });
const GOAL = 'claude-config full 1/3 · test 125 s · cpu 412% · mem 1.8 GB · 14 procs · tests 233 passed, 1 failed · now apps/dashboard/test/x.test.mjs · last output 4 s ago';
/** Gives the status line of one job with the status `st`, in a list ([] with no line). */
const lines = (st, over = {}) => [statusLine(job({ part: 1, parts: 3, status: st, ...over }))].filter(Boolean).map((text) => ({ text }));

test('statusLine: the text of the Goal example', () => {
  assert.deepEqual(lines(status({})), [{ text: GOAL }]);
});

test('runProgress: sums the counts of the parts, takes the longest time, and keeps the silence of a part that warns', () => {
  const p = (...st) => runProgress(st.map((s) => ({ status: s })));
  assert.equal(p(), null);
  assert.equal(p(null, undefined), null);
  assert.deepEqual(p(status({ ageMs: 5000 }), status({ elapsedMs: 9000, pass: 7, fail: 0 })), { ms: 130000, pass: 240, fail: 1, phase: null, silentMs: null });
  assert.deepEqual(p(status({ phase: 'install', elapsedMs: null, pass: null, fail: null })), { ms: null, pass: null, fail: null, phase: 'install', silentMs: null });
  assert.equal(p(status({ silentMs: 999000 }), status({ silentMs: 135000, warn: true, ageMs: 1000 })).silentMs, 136000, 'only a part that warns');
  assert.equal(p(status({ silentMs: null, warn: true })).silentMs, 0);
});

test('statusLine: the age of the status adds to both times; the warning replaces the last output', () => {
  assert.match(lines(status({ ageMs: 5000 }))[0].text, /· test 130 s · .* · last output 9 s ago$/);
  const warn = lines(status({ silentMs: 135000, warn: true }));
  assert.match(warn[0].text, /· WARNING: no output for 135 s$/);
  assert.doesNotMatch(warn[0].text, /last output/);
});

test('statusLine: 7 files with 5 names give two names and (+5); skipped shows when more than 0', () => {
  const files = ['a/1.test.mjs', 'a/2.test.mjs', 'a/3.test.mjs', 'a/4.test.mjs', 'a/5.test.mjs'];
  assert.match(lines(status({ files, fileCount: 7 }))[0].text, /· now a\/1\.test\.mjs, a\/2\.test\.mjs \(\+5\) ·/);
  assert.match(lines(status({ files, fileCount: null }))[0].text, /\(\+3\)/, 'no fileCount: the count of the names');
  assert.match(lines(status({ skip: 2 }))[0].text, /tests 233 passed, 1 failed, 2 skipped ·/);
  assert.doesNotMatch(lines(status({ files: [], fileCount: 0 }))[0].text, /now/);
});

test('statusLine: each null field draws as -, or leaves its part out; never null or NaN', () => {
  const t = lines(status({ elapsedMs: null, cpu: null, rssKb: null, procs: null, silentMs: null }))[0].text;
  assert.equal(t, 'claude-config full 1/3 · test - s · cpu - · mem - · tests 233 passed, 1 failed · now apps/dashboard/test/x.test.mjs · last output -');
  const noTests = lines(status({ pass: null, fail: null, skip: null }))[0].text;
  assert.doesNotMatch(noTests, /tests/);
  assert.match(lines(status({ fail: null, skip: null }))[0].text, /tests 233 passed, - failed, - skipped/);
  assert.match(lines(status({ silentMs: null, warn: true }))[0].text, /WARNING: no output for - s$/);
  assert.match(lines(status({}), { project: null })[0].text, /^full 1\/3 · test/);
  for (const x of [t, noTests]) assert.doesNotMatch(x, /null|NaN|undefined/);
});

test('statusLine: a job with no status gets no line', () => {
  assert.deepEqual(lines(null), []);
  assert.deepEqual(lines(undefined), []);
});

test('workersHtml: the fold summary counts the workers per state and the cores of the workers that are on', () => {
  const idle = { jobs: [], held: 0 };
  const h = workersHtml({ workers: [worker({}), worker({ name: 'pc', budget: 8, held: 2 }), worker({ name: 'old', off: true, ...idle }),
    worker({ name: 'lost', seenAt: NOW - 90_000, ...idle })], jobs: [] }, esc, NOW, fold);
  assert.match(h, /<details data-tlfold="workers"><summary><b>Test workers<\/b> <span class="dim">2 on · 8\/14 cores · 1 off<\/span><span class="tl-warn"> · 1 not seen<\/span><\/summary>/);
  const open = workersHtml({ workers: [worker({ held: 0, off: true })], jobs: [] }, esc, NOW, () => ' open');
  assert.match(open, /<details open><summary><b>Test workers<\/b> <span class="dim">0 on · 1 off<\/span><\/summary>/);
});

test('statusLine: the mem text equals bytesText() of the worker for 204800, 1048575 and 1887436 KB', async () => {
  const { bytesText } = await import('../../../test-worker/job-status.mjs');
  for (const kb of [204800, 1048575, 1887436]) {
    assert.ok(lines(status({ rssKb: kb }))[0].text.includes(`· mem ${bytesText(kb)} ·`), String(kb));
  }
});

test('workerPills: one pill per worker with its cores; off and not seen in words; no worker gives nothing', () => {
  assert.equal(workerPills(null, esc, NOW), '');
  assert.equal(workerPills({ workers: [] }, esc, NOW), '');
  const idle = { held: 0, jobs: [] };
  const h = workerPills({ workers: [worker({ budget: 8 }), worker({ name: '<b>pc', ...idle }), worker({ name: 'old', off: true, ...idle }),
    worker({ name: 'ends', off: true, held: 2 }), worker({ name: 'lost', seenAt: NOW - 90_000, ...idle })] }, esc, NOW);
  assert.deepEqual([...h.matchAll(/<button type="button" class="([^"]*)"[^>]*>(.*?) <b>(.*?)<\/b><\/button>/g)].map((m) => m.slice(1)), [['chip tl-busy', 'mini', '6/8'],
    ['chip', '&lt;b&gt;pc', '0/6'], ['chip', 'old', 'off'], ['chip tl-busy', 'ends', '2/6 · off'], ['chip tl-warn', 'lost', 'not seen']]);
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

test('workersHtml and workerPill: a refused worker gets its own fold in the warn colour with the details, a refused count and a title part', () => {
  const x = worker({ jobs: [], held: 0, polling: true, refused: { reason: 'origin <not> allowed', project: 'acme-web', at: NOW - 180_000 } });
  const html = workersHtml({ workers: [x], jobs: [] }, esc, NOW, fold);
  assert.match(html, /<summary class="tl-warn">mini: last refusal 3 min 0 s ago: origin &lt;not&gt; allowed \(acme-web\); the part ran here<\/summary>.*older code.*<\/details><details/);
  const full = worker({ refused: { reason: 'setup failed', project: 'acme-web', at: NOW, suite: 'full', part: 2, parts: 3, sha: 'abcdef1234567',
    detail: { step: 'fetch', code: 128, timedOut: false, text: 'fatal: <no> route' } } });
  const f = workersHtml({ workers: [full], jobs: [] }, esc, NOW, fold);
  assert.match(f, /<div>Git could not get the commit on the worker[^<]*<\/div><div>test run: full 2\/3 at abcdef1 · failed step: fetch · exit 128<\/div><pre class="tl-log">fatal: &lt;no&gt; route<\/pre>/);
  assert.doesNotMatch(f, /older code/);
  full.refused.detail = { step: 'install', code: 143, timedOut: true, text: '' };
  assert.match(workersHtml({ workers: [full], jobs: [] }, esc, NOW, fold), /failed step: install · stopped: too slow<\/div><\/div>/);
  const pill = workerPill({ workers: [x], jobs: [] }, NOW);
  assert.equal(pill.refused, 1);
  assert.match(pill.lines[0], /, last refusal 3 min 0 s ago: origin <not> allowed \(acme-web\); the part ran here$/);
  const old = worker({ jobs: [], held: 0, polling: true, refused: { reason: 'origin not allowed', project: null, at: NOW - REFUSED_SHOW_MS - 1 } });
  assert.doesNotMatch(workersHtml({ workers: [old], jobs: [] }, esc, NOW, fold), /last refusal/);
  assert.equal(workerPill({ workers: [old], jobs: [] }, NOW).refused, 0);
});

test('runEstimate: the sums and the longest time left; null with no earlier run, undefined when nothing can be said', () => {
  const j = (est, st) => ({ status: status({ pass: 30, fail: 1, skip: 1, ...st }), estimate: est });
  const a = { total: 40, usualMs: 60000, leftMs: 5000 }, b = { total: 60, usualMs: 90000, leftMs: 20000 };
  assert.deepEqual(runEstimate([j(a), j(b)]), { done: 64, total: 100, usualMs: 90000, leftMs: 20000 });
  assert.deepEqual(runEstimate([j({ ...a, total: null }, { pass: null })]), { done: null, total: null, usualMs: 60000, leftMs: 5000 });
  assert.equal(runEstimate([j(a), j(null)]), null);
  for (const jobs of [[], [j(undefined)], [j(a, { phase: 'fetch' })], [j(a), { estimate: null }]]) assert.equal(runEstimate(jobs), undefined);
});

test('leftText: the time left, almost done, over the usual time, no estimate', () => {
  const at = (leftMs) => leftText({ usualMs: 600000, leftMs });
  assert.deepEqual([at(210000), at(0), at(-60000), at(-120000), leftText(null), leftText(undefined)],
    ['~3 min 30 s left', 'almost done', 'almost done', '2 min 0 s over the usual time', 'no estimate yet', '']);
});
