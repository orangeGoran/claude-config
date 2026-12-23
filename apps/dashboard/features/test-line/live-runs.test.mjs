import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { argsOf, LOG_LINES, liveRuns, SAMPLE_MS, stdoutFiles } from './live-runs.mjs';

const START = 1_800_000_000_000;

/** Makes a temp pool with a made-up clock, `ps` and `lsof`; `out` is the output file of the group 900. */
function fake(history) {
  const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'live-runs-')));
  const out = path.join(tmp, 'a.output');
  const f = { tmp, out, now: START + 10000, ps: 0, lsof: [], files: { 900: out },
    psText: '900 800 10.0 1024 /bin/sh -c x\n901 900 170.4 2048 node jest\n555 1 99.0 9999 other\n' };
  f.group = (number, pid, at = START) => {
    const file = path.join(tmp, `ticket-${String(number).padStart(12, '0')}.groups`);
    writeFileSync(file, `${pid}\n`);
    utimesSync(file, at / 1000, at / 1000);
  };
  /** Appends `text` to the output file, with the change time `at`. */
  f.write = (text, at) => { appendFileSync(out, text); utimesSync(out, at / 1000, at / 1000); };
  f.read = liveRuns({ CHECK_SLOT_DIR: tmp }, {
    ps: async () => { f.ps++; return f.psText; },
    lsof: async (pids) => { f.lsof.push(pids); return pids.map((p) => `p${p}\nf1\nn${f.files[p] ?? '->0x81'}\n`).join(''); },
    clock: () => f.now, history,
  });
  f.done = () => rmSync(tmp, { recursive: true, force: true });
  return f;
}
const ticket = (o) => ({ number: 7, pid: 800, state: 'run', suite: 'one', part: 1, parts: 1, root: null, project: 'acme-web', ...o });

test('stdoutFiles(): paths only; a pipe or a socket gives nothing', () => {
  assert.deepEqual([...stdoutFiles('p700\nf1\nn/tmp/a b.output\np800\nf1\nn->0x81\n')], [[700, '/tmp/a b.output']]);
  assert.equal(stdoutFiles('').size, 0);
});

test('a running part: the tree, the counts of new bytes, the last output; then the end line with the exit code', async () => {
  const f = fake();
  try {
    f.group(7, 900);
    f.write('Tests:       2 failed, 3 passed, 5 total\n[check-slot] done: exit 1\n[check-slot] one: 1 ticket, 2 workers\n✔ a (1ms)\n', START + 6000);
    let r = await f.read([ticket({}), ticket({ number: 8, state: 'wait' })]);
    assert.equal(r.jobs.length, 1, 'a waiting ticket has no status');
    const s = r.jobs[0].status;
    assert.deepEqual([s.phase, s.elapsedMs, s.cpu, s.rssKb, s.procs, s.silentMs, s.warn], ['test', 10000, 180, 3072, 2, 4000, false]);
    assert.deepEqual([s.pass, s.fail], [1, 0], 'an older run in the same file does not count');
    assert.deepEqual(r.log, [{ at: START, project: 'acme-web', text: 'acme-web one 1/1 started' }]);
    f.now += 5000;
    f.write('✔ b (1ms)\n', f.now - 1000);
    r = await f.read([ticket({})]);
    assert.deepEqual([r.jobs[0].status.pass, r.jobs[0].status.silentMs], [2, 1000]);
    assert.deepEqual(f.lsof, [[900]], 'the output file is looked up once');
    // the ticket goes before the done line: the end line waits for one more read
    f.now += 5000;
    r = await f.read([]);
    assert.equal(r.log.length, 1);
    f.write('[check-slot] done: exit 0\n', START + 20000);
    f.now += 5000;
    r = await f.read([]);
    assert.deepEqual(r.log.at(-1), { at: START + 20000, project: 'acme-web', text: 'acme-web one 1/1 done exit 0 in 20 s · tests 2 passed, 0 failed' });
    assert.equal(f.ps, 2, 'no ps while nothing runs');
  } finally { f.done(); }
});

test('no output file: no last output and no warning; the end time is known only after a short gap', async () => {
  const f = fake();
  try {
    f.group(7, 902);
    f.group(8, 903);
    f.now = START + 500000;
    const r = await f.read([ticket({})]);
    assert.deepEqual([r.jobs[0].status.silentMs, r.jobs[0].status.warn, r.jobs[0].status.pass, r.jobs[0].status.cpu], [null, false, null, null]);
    f.now += 5000;
    assert.equal((await f.read([ticket({ number: 8 })])).log.at(-1).text, 'acme-web one 1/1 ended in 505 s');
    f.now += 3600000;
    assert.equal((await f.read([])).log.at(-1).text, 'acme-web one 1/1 ended');
  } finally { f.done(); }
});

test('a silent part warns after 120 s; a part of a sharded run ends with no exit code', async () => {
  const f = fake();
  try {
    f.group(7, 900);
    f.write('✔ a (1ms)\n', START + 1000);
    f.now = START + 121000;
    const t = ticket({ suite: 'full', part: 2, parts: 4 });
    assert.equal((await f.read([t])).jobs[0].status.warn, true);
    f.now += 5000;
    assert.equal((await f.read([])).log.at(-1).text, 'acme-web full 2/4 ended in 1 s · tests 1 passed, 0 failed');
  } finally { f.done(); }
});

test('two reads at once and a read inside SAMPLE_MS share one sample, with the age', async () => {
  const f = fake();
  try {
    f.group(7, 900);
    await Promise.all([f.read([ticket({})]), f.read([ticket({})])]);
    f.now += SAMPLE_MS - 1;
    const r = await f.read([ticket({})]);
    assert.equal(f.ps, 1);
    assert.equal(r.jobs[0].status.ageMs, SAMPLE_MS - 1);
    f.now += 1;
    await f.read([ticket({})]);
    assert.equal(f.ps, 2);
  } finally { f.done(); }
});

test('the log keeps the newest LOG_LINES lines', async () => {
  const f = fake();
  try {
    const many = Array.from({ length: LOG_LINES + 5 }, (_, i) => ticket({ number: i + 1 }));
    many.forEach((t) => f.group(t.number, 1000 + t.number, START + t.number));
    const { log } = await f.read(many);
    assert.equal(log.length, LOG_LINES);
    assert.equal(log.at(-1).at, START + LOG_LINES + 5);
  } finally { f.done(); }
});

test('argsOf(): the test arguments of the shell of a part', () => {
  const ps = '  900 800 0.0 1 /bin/sh -c x "$@" sh /p/ticket-000000000007.groups src/a src/b \n901 900 0.0 1 sh /p/ticket-000000000008.groups\n902 900 0.0 1 node x\n';
  assert.deepEqual([argsOf(ps, 900), argsOf(ps, 901), argsOf(ps, 902), argsOf(ps, 9)], ['src/a src/b', '', null, null]);
});

test('with a history: the estimate of a running part; a part that ran all its tests goes in, a stopped one does not', async () => {
  const notes = [];
  const f = fake({ note: (p, r) => notes.push([p, r]), expect: (p) => (p.args === 'src/a' ? { ms: 30000, tests: 9 } : null) });
  f.psText = '900 800 1.0 1024 /bin/sh -c x sh /p/ticket-000000000007.groups src/a\n';
  try {
    f.group(7, 900);
    f.write('✔ a (1ms)\n', START + 6000);
    assert.equal(f.read.watching(), false);
    const r = await f.read([ticket({})]);
    assert.deepEqual(r.jobs[0].estimate, { total: 9, usualMs: 30000, leftMs: 20000 });
    assert.equal(f.read.watching(), true);
    f.write('ℹ tests 1\n[check-slot] done: exit 0\n', START + 20000);
    f.now += 15000;
    await f.read([]);
    assert.deepEqual(notes, [[{ project: 'acme-web', suite: 'one', part: 1, parts: 1, args: 'src/a', place: '' }, { ms: 20000, tests: 1 }]]);
    assert.equal(f.read.watching(), false);
    // a run that a signal stopped, in the same output file
    f.group(8, 900, START + 30000);
    f.write('[check-slot] one: 1 ticket, 2 workers\n✔ a (1ms)\n', START + 31000);
    f.now = START + 32000;
    await f.read([ticket({ number: 8 })]);
    f.write('[check-slot] done: exit 143\n', START + 33000);
    f.now += 5000;
    await f.read([]);
    assert.equal(notes.length, 1);
  } finally { f.done(); }
});
