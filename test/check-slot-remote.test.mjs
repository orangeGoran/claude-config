// Tests of the test-worker spill of the template check-slot.mjs and check-slot-remote.mjs: the wrapper runs as a
// child in a temp repo whose origin is a temp bare repo, with a fake coordinator on a free port.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  argsAllowed, confirmPart, gitEnv, jobState, MAC_ONLY_LINES, MAC_ONLY_RE, macOnlyOf, markedFiles, normalizeOrigin, OFFER_OPTIONS, remoteOutput,
  buildPatch, SPILL_WHY, spillable,
} from '../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs';
import {
  DONE_LINE_RE, startHead, startOf, stillWaits, tryLineLock, withLineLock,
} from '../skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'bootstrap-project', 'templates', 'core', 'dot-claude', 'scripts');
const SCRIPT = path.join(SCRIPTS, 'check-slot.mjs');
const NODE = `"${process.execPath}"`;
const GIT_ENV = { GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example',
  GIT_COMMITTER_EMAIL: 'ana@example.test', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
const WROOT = '/worker-home/jobs/100-1-1';
// the Mac-only mark as the first line of a file (built in a one-line string: this file itself has no mark line)
const MARK = '// test-worker: macos-only\n';

// The fake suite: logs "start <shard or one> <args>" to FAKE_LOG and exits with FAKE_EXIT.
const FAKE = `import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
const part = process.env.CHECK_SLOT_PART ? ' CHECK_SLOT_PART=' + process.env.CHECK_SLOT_PART : '';
if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, 'start ' + args.join(' ') + part + '\\n');
if (process.env.FAKE_SLEEP_MS) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_SLEEP_MS)));
console.log('local run: ' + args.join(' '));
process.exitCode = Number(process.env.FAKE_EXIT || 0);
`;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ENV } }).trim();
const baseEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CHECK_SLOT') && k !== 'CI'));

/**
 * Makes a temp repo (committed, pushed to a temp bare origin), a pool folder with no remote.json yet, and a log file.
 * `shards`: pipeline.shards.full; `files`: the count of x<n>.test.mjs files.
 */
function repo({ shards, files = 3, marked = [] } = {}) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'check-slot-remote-')));
  const root = path.join(dir, 'acme-web');
  const origin = path.join(dir, 'origin.git');
  const pool = path.join(dir, 'pool');
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  mkdirSync(pool);
  mkdirSync(path.join(dir, 'tmp'));
  git(dir, 'init', '-q', '--bare', origin);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', origin);
  const answers = { version: 1, project: { name: 'acme-web' }, stack: { commands: {
    test: shards ? `${NODE} fake-suite.mjs --shard=<shard>/<shards>` : `${NODE} fake-suite.mjs full`,
    testE2e: `${NODE} fake-suite.mjs e2e`, testScoped: `${NODE} fake-suite.mjs one`,
  } }, ...(shards ? { pipeline: { shards: { full: shards } } } : {}) };
  writeFileSync(path.join(root, '.claude', 'bootstrap.json'), JSON.stringify(answers, null, 2));
  writeFileSync(path.join(root, 'fake-suite.mjs'), FAKE);
  for (let i = 1; i <= files; i++) writeFileSync(path.join(root, `x${i}.test.mjs`), marked.includes(i) ? MARK : '');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  git(root, 'push', '-q', '-u', 'origin', 'main');
  const log = path.join(dir, 'suite.log');
  const env = { ...baseEnv(), CHECK_SLOT_DIR: pool, CHECK_SLOT_CORES: '8', CHECK_SLOT_BUDGET: '2', TMPDIR: path.join(dir, 'tmp'),
    FAKE_LOG: log, CHECK_SLOT_OFFER_GAP_MS: '300', CHECK_SLOT_CONFIRM_MS: '500', CHECK_SLOT_LOST_MS: '800' };
  return { dir, root, origin, pool, log, env, starts: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []) };
}

/** Writes the held ticket of the test process: a run ticket of 2 cores, so every part of the wrapper waits. */
function hold(r) {
  const file = path.join(r.pool, 'ticket-000000000001.lock');
  writeFileSync(file, JSON.stringify({ pid: process.pid, start: startOf(process.pid), need: 2, part: 1, parts: 1, state: 'run', cores: 2 }) + '\n');
  return () => rmSync(file, { force: true });
}

/** The wrapper's own ticket files (not the held one). */
const ownTickets = (r) => readdirSync(r.pool).filter((f) => /^ticket-\d{12}\.lock$/.test(f) && f !== 'ticket-000000000001.lock');

/** Writes remote.json of the fake coordinator (the pid of this test process is alive). */
const remoteFile = (r, c, over = {}) => writeFileSync(path.join(r.pool, 'remote.json'), JSON.stringify({ url: c.url, pid: process.pid, ...over }));

/** Starts the wrapper as its own process (stdout to `outFile` when given). */
function launch(r, args, env = {}, { script = SCRIPT, outFile } = {}) {
  const fd = outFile ? openSync(outFile, 'w') : null;
  const child = spawn(process.execPath, [script, ...args], { cwd: r.root, env: { ...r.env, ...env }, stdio: ['ignore', fd ?? 'pipe', 'pipe'] });
  if (fd !== null) closeSync(fd);
  const res = { child, out: '', err: '', code: null };
  child.stdout?.on('data', (d) => { res.out += d; });
  child.stderr.on('data', (d) => { res.err += d; });
  res.exit = new Promise((resolve) => child.on('exit', (code, sig) => { res.code = code ?? sig; resolve(res.code); }));
  return res;
}

async function until(fn, ms = 20000, what = 'condition') {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${what}`);
    await sleep(25);
  }
}

/**
 * Starts a fake coordinator. Each handler gets (body, n) (n: the count of calls of that kind, from 1) and gives a
 * status, [status, object], 'drop' (the socket is closed with no answer) or { delay, answer }. Defaults: offer →
 * reserved by mini, confirm → given, job → done with code 0, cancel → 200, patch (the upload) → 200 { ok: true }.
 */
async function coordinator(h = {}) {
  const calls = { offer: [], confirm: [], job: [], cancel: [], patch: [] };
  const handlers = {
    offer: () => [200, { state: 'reserved', worker: 'mini' }],
    patch: () => [200, { ok: true }],
    confirm: () => [200, { state: 'given' }],
    job: () => [200, { state: 'done', worker: 'mini', code: 0, output: `${WROOT}/x1.test.mjs ok\n[check-slot] done: exit 0\n`, root: WROOT }],
    cancel: () => 200,
    ...h,
  };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (d) => chunks.push(d));
    req.on('end', async () => {
      const u = new URL(req.url, 'http://x');
      const kind = u.pathname.replace('/api/workers/', '');
      if (!calls[kind]) { res.writeHead(404); return res.end(); }
      let body = null;
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : { id: u.searchParams.get('id') }; } catch { body = null; }
      if (kind === 'job') body = { id: u.searchParams.get('id') };
      calls[kind].push({ ...body, at: Date.now() });
      let a = handlers[kind](body, calls[kind].length);
      if (a && typeof a === 'object' && !Array.isArray(a) && 'delay' in a) { await sleep(a.delay); a = a.answer; }
      if (a === 'drop') return req.socket.destroy();
      const [status, obj] = Array.isArray(a) ? a : [a, null];
      res.writeHead(status, obj ? { 'content-type': 'application/json' } : {});
      res.end(obj ? JSON.stringify(obj) : '');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

const doneLines = (text) => text.split('\n').filter((l) => /^\[check-slot\] done: exit/.test(l));

test('a reserved part: the ticket leaves the line, the confirm, the "sent to worker" line, the remote output with the root replaced and the remote code', async () => {
  for (const code of [0, 1]) {
    const r = repo();
    // code 1 also sends a cut output: the wrapper prints the cut line first (one part: on stderr)
    const job = (b) => [200, { state: 'done', worker: 'mini', code, output: `${WROOT}/x1.test.mjs ok\n[check-slot] done: exit ${code}\n`, root: WROOT, id: b.id, ...(code ? { cut: 5 } : {}) }];
    const c = await coordinator({ job });
    const free = hold(r);
    try {
      remoteFile(r, c);
      const outFile = path.join(r.dir, 'run.out');
      const w = launch(r, ['full'], {}, { outFile });
      assert.equal(await w.exit, code);
      const out = readFileSync(outFile, 'utf8');
      assert.match(w.err, /\[check-slot\] part 1\/1 sent to worker mini/);
      if (code) assert.match(w.err, /\[check-slot\] output cut: the first 5 bytes are not shown/);
      else assert.doesNotMatch(w.err, /output cut/);
      assert.ok(out.includes(`${r.root}/x1.test.mjs ok`), out);
      assert.ok(!out.includes(WROOT));
      assert.deepEqual(doneLines(out), [`[check-slot] done: exit ${code}`], 'only the own done line');
      assert.equal(c.calls.offer.length, 1);
      const o = c.calls.offer[0];
      assert.equal(o.origin, normalizeOrigin(r.origin));
      assert.equal(o.sha, git(r.root, 'rev-parse', 'HEAD'));
      assert.equal(o.suite, 'full');
      assert.deepEqual([o.part, o.parts], [1, 1]);
      assert.equal(o.need, 2, 'the need of the ticket: the suite budget of a budget of 2');
      assert.match(o.id, new RegExp(`^${w.child.pid}-\\d+-1$`));
      assert.deepEqual(c.calls.confirm.map((x) => x.id), [o.id]);
      assert.deepEqual(r.starts(), [], 'no local run');
      assert.deepEqual(ownTickets(r), []);
      const wait = spawnSync(process.execPath, [SCRIPT, 'wait', outFile], { cwd: r.root, env: r.env, encoding: 'utf8' });
      assert.equal(wait.status, code, 'check-slot.mjs wait gives the remote code');
    } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
  }
});

/** Runs one full suite whose part gets the lost job answer `answer`; gives the stderr of the run. */
async function lostRun(answer) {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ job: () => { free(); return [200, answer]; }, offer: (b, n) => (n === 1 ? [200, { state: 'reserved', worker: 'mini' }] : 204) });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.deepEqual(r.starts(), ['start full']);
    assert.ok(c.calls.cancel.some((x) => x.id === c.calls.offer[0].id), 'the lost job is cancelled');
    return w.err;
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
}

test('a lost job: the lost line, the part runs locally after the held ticket ends', async () => {
  assert.match(await lostRun({ state: 'lost', worker: 'mini' }), /part 1\/1: worker mini lost; in line again/);
});

test('a lost job with a reason names it; a reason outside [a-z ] gives the line with no reason', async () => {
  assert.match(await lostRun({ state: 'lost', worker: 'mini', reason: 'no beat' }), /part 1\/1: worker mini lost \(no beat\); in line again/);
  const bad = await lostRun({ state: 'lost', worker: 'mini', reason: 'no\nbeat sk-test-0000' });
  assert.match(bad, /part 1\/1: worker mini lost; in line again/);
  assert.doesNotMatch(bad, /sk-test-0000/);
});

test('a job answer 404 (the dashboard restarted) → the lost line, a cancel, and a local run', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ job: () => { free(); return 404; }, offer: (b, n) => (n === 1 ? [200, { state: 'reserved', worker: 'mini' }] : 204) });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.match(w.err, /part 1\/1: worker mini lost \(dashboard restarted\); in line again/);
    assert.deepEqual(r.starts(), ['start full']);
    assert.ok(c.calls.cancel.some((x) => x.id === c.calls.offer[0].id), 'the lost job is cancelled');
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('a refused job: the refused line, a local run, and no second offer', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ job: () => { setTimeout(free, 1500); return [200, { state: 'refused', worker: 'mini', reason: 'install failed' }]; } });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.match(w.err, /part 1\/1: worker mini refused \(install failed\); in line again/);
    assert.deepEqual(r.starts(), ['start full']);
    assert.equal(c.calls.offer.length, 1);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('an offer answer that never arrives → the same id again; 410 → the next try; no reservation until then', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({
    offer: (b, n) => {
      if (n === 1) return { delay: 2500, answer: [200, { state: 'reserved', worker: 'mini' }] };
      if (n === 2) return 410;
      setTimeout(free, 0);
      return 204;
    },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    const ids = c.calls.offer.map((x) => x.id);
    assert.equal(ids[1], ids[0], 'the same id after the timeout');
    assert.equal(ids[2], ids[0].replace(/-1$/, '-2'));
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('a lost first confirm answer: the part stays confirming with no ticket, the second confirm gives it to the worker once', async () => {
  const r = repo();
  const free = hold(r);
  let ticketsAtConfirm2 = null;
  const c = await coordinator({
    confirm: (b, n) => {
      if (n === 1) return 'drop';
      ticketsAtConfirm2 = ownTickets(r);
      return [200, { state: 'waiting' }];
    },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.confirm.length, 2);
    assert.equal(c.calls.confirm[0].id, c.calls.confirm[1].id);
    assert.deepEqual(ticketsAtConfirm2, [], 'no ticket in the line while it confirms');
    assert.equal(c.calls.offer.length, 1);
    assert.deepEqual(r.starts(), [], 'no local run');
    assert.match(w.err, /sent to worker mini/);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('no confirm answer for CHECK_SLOT_CONFIRM_MS → a cancel, then one local run', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ confirm: () => 'drop', offer: (b, n) => (n === 1 ? [200, { state: 'reserved', worker: 'mini' }] : 204),
    cancel: () => { setTimeout(free, 0); return 200; } });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.ok(c.calls.cancel.some((x) => x.id === c.calls.offer[0].id));
    assert.deepEqual(r.starts(), ['start full']);
    assert.doesNotMatch(w.err, /sent to worker/);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('a 204 and a network error each wait the offer gap; the network error sends the same id again', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({
    offer: (b, n) => {
      if (n === 1) return 204;
      if (n === 2) return 'drop';
      setTimeout(free, 0);
      return 204;
    },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    const o = c.calls.offer;
    assert.ok(o.length >= 3);
    assert.ok(o[1].at - o[0].at >= 300, 'the gap after a 204');
    assert.ok(o[2].at - o[1].at >= 300, 'the gap after a network error');
    assert.equal(o[2].id, o[1].id);
    assert.deepEqual(c.calls.cancel, [], 'an answered offer of the same id needs no cancel');
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('an offer answer that never arrives, then the part runs here before the next offer → a cancel of that id', async () => {
  const r = repo();
  const free = hold(r);
  // the dashboard queues the offer, but its answer comes after the 2 s client limit; the held ticket ends at the offer
  const c = await coordinator({ offer: () => { free(); return { delay: 2500, answer: 202 }; } });
  try {
    remoteFile(r, c);
    // a long gap: the part runs here before a second offer could find the entry
    const w = launch(r, ['full'], { CHECK_SLOT_OFFER_GAP_MS: '60000' });
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 1);
    assert.deepEqual(c.calls.cancel.map((x) => x.id), [c.calls.offer[0].id], 'the entry that the offer can have left is cancelled');
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('an offer answer that never arrives, then the ticket is gone → a cancel of that id, the ticket in the line again, one local run', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ offer: () => ({ delay: 2500, answer: 202 }) });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full'], { CHECK_SLOT_OFFER_GAP_MS: '60000' });
    await until(() => c.calls.offer.length >= 1, 20000, 'the offer');
    for (const f of ownTickets(r)) rmSync(path.join(r.pool, f), { force: true });
    // the gone path cancels the id itself, while the line is still held
    await until(() => c.calls.cancel.length >= 1, 8000, 'the cancel of the gone ticket');
    free();
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 1);
    assert.deepEqual(c.calls.cancel.map((x) => x.id), [c.calls.offer[0].id]);
    assert.match(w.err, /ticket \d+ was gone; in line again/);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('an offer answer that never arrives, then SIGTERM → a cancel of that id and the exit is 143', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ offer: () => ({ delay: 2500, answer: 202 }) });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full'], { CHECK_SLOT_OFFER_GAP_MS: '60000' });
    await until(() => c.calls.offer.length >= 1, 20000, 'the offer');
    // after the 2 s client limit of the offer
    await sleep(2300);
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143);
    assert.deepEqual(c.calls.cancel.map((x) => x.id), [c.calls.offer[0].id]);
    assert.deepEqual(r.starts(), []);
    assert.deepEqual(ownTickets(r), [], 'the waiting ticket is given back');
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('stillWaits: own ticket in state wait → true; state run, another pid, a missing file or bad JSON → false', () => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'check-slot-still-')));
  try {
    const t = (name, data) => {
      const file = path.join(dir, name);
      if (data !== undefined) writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
      return { file };
    };
    assert.equal(stillWaits(t('a.lock', { pid: process.pid, state: 'wait' })), true);
    assert.equal(stillWaits(t('b.lock', { pid: process.pid, state: 'run' })), false);
    assert.equal(stillWaits(t('c.lock', { pid: process.pid + 1, state: 'wait' })), false);
    assert.equal(stillWaits(t('d.lock')), false);
    assert.equal(stillWaits(t('e.lock', '{not json')), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a 400 → no more offers in the run', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ offer: () => { setTimeout(free, 2000); return 400; } });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 1);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the tree changes while the part waits → the reservation is cancelled, no confirm, no more offers, one local run', async () => {
  const r = repo();
  const free = hold(r);
  // the owner edits a file after the start: the worker would test the old commit
  const c = await coordinator({ offer: () => {
    writeFileSync(path.join(r.root, 'x1.test.mjs'), '// changed\n');
    setTimeout(free, 1500);
    return [200, { state: 'reserved', worker: 'mini' }];
  } });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 1);
    assert.equal(c.calls.cancel[0]?.id, c.calls.offer[0].id);
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('null job answers for longer than CHECK_SLOT_LOST_MS → the lost line and a local run', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ job: () => 'drop', offer: (b, n) => (n === 1 ? [200, { state: 'reserved', worker: 'mini' }] : 204),
    cancel: () => { setTimeout(free, 0); return 200; } });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.match(w.err, /part 1\/1: worker mini lost \(no answer\); in line again/);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('one: 20 files and one option make one offer with 21 args; an absolute path or a path outside the root makes no offer', async () => {
  const r = repo({ files: 20 });
  const files = Array.from({ length: 20 }, (_, i) => `x${i + 1}.test.mjs`);
  let free = hold(r);
  const c = await coordinator();
  try {
    remoteFile(r, c);
    const w = launch(r, ['one', '--test-reporter=spec', ...files]);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 1);
    assert.equal(c.calls.offer[0].args.length, 21);
    assert.deepEqual([c.calls.offer[0].suite, c.calls.offer[0].part, c.calls.offer[0].parts], ['one', 1, 1]);
    free();
    free = hold(r);
    setTimeout(free, 2500);
    const abs = launch(r, ['one', path.join(r.root, 'x1.test.mjs')]);
    assert.equal(await abs.exit, 0);
    assert.equal(c.calls.offer.length, 1, 'no offer for an absolute path');
    free();
    free = hold(r);
    setTimeout(free, 2500);
    const up = launch(r, ['one', '../origin.git']);
    assert.equal(await up.exit, 0);
    assert.equal(c.calls.offer.length, 1, 'no offer for a path outside the root');
    free();
    free = hold(r);
    setTimeout(free, 2500);
    const imp = launch(r, ['one', '--import=data:text/javascript,1', 'x1.test.mjs']);
    assert.equal(await imp.exit, 0);
    assert.equal(c.calls.offer.length, 1, 'no offer for an option that is not on the list');
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('one with 25 paths: part 2 goes to the worker with only its 5 paths and the options, part 1 runs here, each path once', async () => {
  const r = repo({ files: 25 });
  const files = Array.from({ length: 25 }, (_, i) => `x${i + 1}.test.mjs`);
  const free = hold(r);
  const c = await coordinator({
    offer: (b, n) => { if (n === 1) return [200, { state: 'reserved', worker: 'mini' }]; setTimeout(free, 0); return 204; },
    job: (b) => [200, { state: 'done', worker: 'mini', code: 0, output: 'remote part 2 ok\n', root: WROOT, id: b.id, cut: 7 }],
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['one', '--test-reporter=spec', ...files]);
    assert.equal(await w.exit, 0);
    const o = c.calls.offer[0];
    assert.deepEqual([o.part, o.parts], [2, 2]);
    assert.deepEqual(o.args.filter((a) => a.startsWith('-')), ['--test-reporter=spec']);
    assert.deepEqual(o.args.filter((a) => !a.startsWith('-')), files.slice(20));
    const local = r.starts();
    assert.equal(local.length, 1);
    const ran = local[0].split(' ').filter((a) => a.endsWith('.test.mjs'));
    assert.deepEqual(ran, files.slice(0, 20));
    assert.match(w.out, /\[check-slot\] output cut: the first 7 bytes are not shown\nremote part 2 ok/, 'more parts: the cut line is the first line of the part output');
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('a busy line lock at withdraw → false, a cancel, the part waits for its ticket, the next offer is the next try', async () => {
  const r = repo();
  const free = hold(r);
  let lock = null;
  const c = await coordinator({
    // the held ticket ends only at the second offer, so the second offer always comes
    offer: (b, n) => {
      if (n === 1) { lock = tryLineLock(r.pool); return [200, { state: 'reserved', worker: 'mini' }]; }
      setTimeout(free, 0);
      return 204;
    },
    cancel: () => { lock?.free?.(); lock = null; return 200; },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.cancel[0].id, c.calls.offer[0].id);
    assert.ok(c.calls.offer.length >= 2, 'a second offer');
    assert.equal(c.calls.offer[1].id, c.calls.offer[0].id.replace(/-1$/, '-2'));
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { lock?.free?.(); free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the ticket starts here between the offer and the withdraw → a cancel and one local run', async () => {
  const r = repo();
  const free = hold(r);
  // the held ticket ends at the offer, and the line starts the waiting ticket before the answer reaches the wrapper
  const c = await coordinator({
    offer: (b, n) => {
      if (n > 1) return 204;
      free();
      return { delay: 400, answer: [200, { state: 'reserved', worker: 'mini' }] };
    },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    await until(() => c.calls.offer.length >= 1, 20000, 'the offer');
    await withLineLock(r.pool, (holds) => startHead(r.pool, 10000, 2, { holds }));
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.cancel[0]?.id, c.calls.offer[0].id);
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('no offer: an origin with a login, no remote.json, CHECK_SLOT_NO_REMOTE=1, another URL, a dead pid', async () => {
  const c = await coordinator();
  const dead = execFileSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' }).trim();
  const cases = {
    login: (r) => { remoteFile(r, c); git(r.root, 'remote', 'set-url', 'origin', 'https://ana:sk-test-0000@example.test/acme-web.git'); },
    noFile: () => {},
    noRemote: (r) => { remoteFile(r, c); r.env.CHECK_SLOT_NO_REMOTE = '1'; },
    otherUrl: (r) => remoteFile(r, c, { url: c.url.replace('127.0.0.1', '100.64.0.10') }),
    deadPid: (r) => remoteFile(r, c, { pid: Number(dead) }),
  };
  const repos = [];
  try {
    const results = await Promise.all(Object.entries(cases).map(async ([name, setup]) => {
      const r = repo();
      repos.push(r);
      setup(r);
      const free = hold(r);
      setTimeout(free, 2500);
      const w = launch(r, ['full']);
      const code = await w.exit;
      return { name, code, err: w.err, starts: r.starts() };
    }));
    for (const x of results) {
      assert.equal(x.code, 0, x.name);
      assert.match(x.err, /in line: /, x.name);
      assert.doesNotMatch(x.err, /to worker|worker mini/, x.name);
      assert.deepEqual(x.starts, ['start full'], x.name);
    }
    assert.equal(c.calls.offer.length, 0);
  } finally { await c.close(); for (const r of repos) rmSync(r.dir, { recursive: true, force: true }); }
});

/** Clones origin into a new folder, checks out `base` and applies the base64 patch `data` (none for ""). */
function applyClone(r, base, data, name = 'clone') {
  const dest = path.join(r.dir, name);
  git(r.dir, 'clone', '-q', '--no-checkout', r.origin, dest);
  git(dest, 'checkout', '-q', '--detach', base);
  const file = path.join(r.dir, `${name}.patch`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  if (data) git(dest, 'apply', '--binary', file);
  return dest;
}

/**
 * Runs the wrapper once in a new repo against its own fake coordinator: `setup(r)` changes the repo first,
 * the held ticket ends after `freeAfter` ms. `h` is the handlers object, or a function that gets the `free` of the
 * held ticket and gives the handlers (so a handler can end the ticket at its answer, not on a clock).
 * Gives { r, c, w, code }; the caller removes r.dir.
 */
async function spillRun(setup, h = {}, { freeAfter = 2500, args = ['full'], env = {}, files } = {}) {
  const r = repo(files ? { files } : {});
  const free = hold(r);
  const c = await coordinator(typeof h === 'function' ? h(free) : h);
  const timer = setTimeout(free, freeAfter);
  try {
    remoteFile(r, c);
    setup(r);
    const w = launch(r, args, env);
    const code = await w.exit;
    return { r, c, w, code };
  } finally { clearTimeout(timer); free(); await c.close(); }
}

/** A changed tracked file (x1.test.mjs) and a new untracked file (new.test.mjs). */
const dirty = (r) => {
  writeFileSync(path.join(r.root, 'x1.test.mjs'), 'patched x1\n');
  writeFileSync(path.join(r.root, 'new.test.mjs'), 'new file\n');
};

/**
 * Adds the submodule `contracts` (a temp repo with one file) to the repo r, commits it and pushes it to origin.
 * Gives the path of the submodule folder in r.
 */
const withSubmodule = (r) => {
  const src = path.join(r.dir, 'contracts-src');
  git(r.dir, 'init', '-q', '-b', 'main', src);
  writeFileSync(path.join(src, 'api.yaml'), 'version: 1\n');
  git(src, 'add', '-A');
  git(src, 'commit', '-q', '-m', 'contracts');
  git(r.root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', src, 'contracts');
  git(r.root, 'commit', '-q', '-m', 'add contracts');
  git(r.root, 'push', '-q', 'origin', 'main');
  return path.join(r.root, 'contracts');
};

test('a dirty tree: a patch offer at HEAD, the upload before the confirm, the patch applies in a clean clone, no ignored file, the real and the other index stay', async () => {
  const run = await spillRun((r) => {
    // a tracked file that matches an ignore rule, and an ignored untracked file with a fake key
    writeFileSync(path.join(r.root, '.gitignore'), '.env.test\n*.local\n');
    writeFileSync(path.join(r.root, 'cfg.local'), 'base\n');
    git(r.root, 'add', '.gitignore');
    git(r.root, 'add', '-f', 'cfg.local');
    git(r.root, 'commit', '-q', '-m', 'ignore rules');
    git(r.root, 'push', '-q', 'origin', 'main');
    git(r.root, 'config', 'diff.noprefix', 'true');
    git(r.root, 'config', 'color.diff', 'always');
    dirty(r);
    writeFileSync(path.join(r.root, 'cfg.local'), 'changed\n');
    writeFileSync(path.join(r.root, '.env.test'), 'KEY=sk-test-0000\n');
  }, {}, { freeAfter: 20000, env: { GIT_INDEX_FILE: 'other-index' } });
  const { r, c, w } = run;
  try {
    assert.equal(run.code, 0);
    assert.match(w.err, /\[check-slot\] part 1\/1 sent to worker mini \(with changes\)/);
    const o = c.calls.offer[0];
    assert.equal(o.patch, true);
    assert.equal(o.sha, git(r.root, 'rev-parse', 'HEAD'));
    assert.equal(c.calls.patch.length, 1);
    const up = c.calls.patch[0];
    assert.equal(up.id, o.id);
    assert.ok(up.at <= c.calls.confirm[0].at, 'the upload comes before the confirm');
    assert.equal(up.sha256, createHash('sha256').update(Buffer.from(up.data, 'base64')).digest('hex'));
    const text = Buffer.from(up.data, 'base64').toString('utf8');
    assert.doesNotMatch(text, /sk-test-0000|\.env\.test/, 'no ignored untracked file');
    const clone = applyClone(r, o.sha, up.data);
    assert.equal(readFileSync(path.join(clone, 'x1.test.mjs'), 'utf8'), 'patched x1\n');
    assert.equal(readFileSync(path.join(clone, 'new.test.mjs'), 'utf8'), 'new file\n');
    assert.equal(readFileSync(path.join(clone, 'cfg.local'), 'utf8'), 'changed\n', 'a changed tracked ignored file is in the patch');
    assert.equal(existsSync(path.join(clone, '.env.test')), false);
    assert.equal(git(r.root, 'diff', '--cached', '--name-only'), '', 'the real index did not change');
    assert.equal(existsSync(path.join(r.root, 'other-index')), false, 'the caller index file is not written');
    assert.deepEqual(r.starts(), []);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('the base: a local commit (also on a second remote) → the origin commit; a commit and its revert → an empty patch; an unchanged submodule → a patch offer; no origin ancestor or a changed submodule → no offer', async () => {
  const cases = {
    localCommit: [(r) => {
      const other = path.join(r.dir, 'other.git');
      git(r.dir, 'init', '-q', '--bare', other);
      git(r.root, 'remote', 'add', 'other', other);
      writeFileSync(path.join(r.root, 'new.txt'), 'only here\n');
      git(r.root, 'add', '-A');
      git(r.root, 'commit', '-q', '-m', 'only on other');
      git(r.root, 'push', '-q', 'other', 'main');
    }, 20000],
    revert: [(r) => {
      writeFileSync(path.join(r.root, 'x1.test.mjs'), 'tmp\n');
      git(r.root, 'commit', '-q', '-am', 'change');
      git(r.root, 'revert', '--no-edit', 'HEAD');
    }, 20000],
    noAncestor: [(r) => {
      git(r.root, 'checkout', '-q', '--orphan', 'alone');
      git(r.root, 'commit', '-q', '-m', 'alone');
    }, 2500],
    submodules: [(r) => { const sub = withSubmodule(r); dirty(r); writeFileSync(path.join(sub, 'api.yaml'), 'version: 2\n'); }, 2500],
    subSame: [(r) => { withSubmodule(r); dirty(r); }, 20000],
  };
  const runs = {};
  try {
    await Promise.all(Object.entries(cases).map(async ([name, [setup, freeAfter]]) => {
      runs[name] = await spillRun(setup, {}, { freeAfter });
    }));
    for (const [name, x] of Object.entries(runs)) assert.equal(x.code, 0, name);
    const base = (x) => git(x.r.root, 'rev-parse', 'origin/main');
    const lc = runs.localCommit;
    assert.equal(lc.c.calls.offer[0].patch, true);
    assert.equal(lc.c.calls.offer[0].sha, base(lc), 'the base is the origin commit');
    const clone = applyClone(lc.r, base(lc), lc.c.calls.patch[0].data);
    assert.equal(readFileSync(path.join(clone, 'new.txt'), 'utf8'), 'only here\n', 'the local commit is in the patch');
    assert.deepEqual(lc.r.starts(), []);
    const rv = runs.revert;
    assert.equal(rv.c.calls.offer[0].sha, base(rv));
    assert.equal(rv.c.calls.patch[0].data, '', 'an empty patch');
    assert.equal(rv.c.calls.patch[0].sha256, createHash('sha256').digest('hex'));
    assert.match(rv.w.err, /sent to worker mini \(with changes\)/);
    for (const name of ['noAncestor', 'submodules']) {
      assert.equal(runs[name].c.calls.offer.length, 0, name);
      assert.deepEqual(runs[name].r.starts(), ['start full'], name);
    }
    // the reason of a run with no offer, once
    const said = (x, reason) => x.w.err.split('\n').filter((l) => l === `[check-slot] not offered to test workers (${reason}); waits in the line here`).length;
    assert.equal(said(runs.submodules, SPILL_WHY.submodule), 1, 'the submodule reason, once');
    assert.equal(said(runs.noAncestor, SPILL_WHY.noBase), 1, 'the no-base reason, once');
    const ss = runs.subSame;
    assert.equal(ss.c.calls.offer[0].patch, true, 'a repo with an unchanged submodule sends a patch');
    assert.equal(ss.c.calls.offer[0].sha, git(ss.r.root, 'rev-parse', 'HEAD'));
    assert.match(ss.w.err, /sent to worker mini \(with changes\)/);
    assert.doesNotMatch(ss.w.err, /not offered to test workers/);
    assert.deepEqual(ss.r.starts(), []);
  } finally { for (const x of Object.values(runs)) rmSync(x.r.dir, { recursive: true, force: true }); }
});

test('the upload answers: 404, 400, 413 stop the offers; 503, 410 and a network error offer again after the gap; a confirm 409 and a patch failed refusal run here', async () => {
  const once = (code) => (b, n) => (n === 1 ? code : [200, { ok: true }]);
  // the cases that run here end the held ticket at the answer that sends the part back (a fixed timer lost the race
  // under load: the ticket ended before the spill got that far, and the part ran here with no message)
  const freeAt = (fn) => (free) => (b, n) => { setTimeout(free, 200); return fn(b, n); };
  const cases = {
    none: [(free) => ({ patch: freeAt(once(404))(free) }), 20000],
    bad: [(free) => ({ patch: freeAt(once(400))(free) }), 20000],
    big: [(free) => ({ patch: freeAt(once(413))(free) }), 20000],
    full: [{ patch: once(503) }, 20000],
    gone: [{ patch: once(410) }, 20000],
    error: [{ patch: once('drop') }, 20000],
    dropped: [(free) => ({ confirm: freeAt(() => 409)(free), offer: (b, n) => (n === 1 ? [200, { state: 'reserved', worker: 'mini' }] : 204) }), 20000],
    refused: [(free) => ({ job: freeAt(() => [200, { state: 'refused', worker: 'mini', reason: 'patch failed' }])(free) }), 20000],
  };
  const runs = {};
  try {
    await Promise.all(Object.entries(cases).map(async ([name, [h, freeAfter]]) => {
      runs[name] = await spillRun(dirty, h, { freeAfter });
    }));
    for (const [name, x] of Object.entries(runs)) {
      assert.equal(x.code, 0, name);
      assert.ok(x.c.calls.cancel.some((k) => k.id === x.c.calls.offer[0].id), `${name}: a cancel of the first try`);
    }
    const stops = { none: 'changes not sent \\(no coordinator support\\)', bad: 'changes not sent \\(upload refused\\)', big: 'changes too big for a worker' };
    for (const [name, text] of Object.entries(stops)) {
      const x = runs[name];
      assert.match(x.w.err, new RegExp(`part 1/1: ${text}; runs here`), name);
      assert.equal(x.c.calls.offer.length, 1, `${name}: no more offers`);
      assert.equal(x.c.calls.confirm.length, 0, name);
      assert.deepEqual(x.r.starts(), ['start full'], name);
    }
    for (const name of ['full', 'gone', 'error']) {
      const x = runs[name];
      const o = x.c.calls.offer;
      assert.ok(o.length >= 2, `${name}: a second offer`);
      assert.equal(o[1].id, o[0].id.replace(/-1$/, '-2'), `${name}: the next try`);
      assert.ok(o[1].at - o[0].at >= 300, `${name}: after the offer gap`);
      assert.doesNotMatch(x.w.err, /runs here/, `${name}: no message`);
      assert.match(x.w.err, /sent to worker mini \(with changes\)/, name);
      assert.deepEqual(x.r.starts(), [], name);
    }
    assert.deepEqual(runs.dropped.r.starts(), ['start full']);
    assert.doesNotMatch(runs.dropped.w.err, /sent to worker/);
    assert.match(runs.refused.w.err, /part 1\/1: worker mini refused \(patch failed\); in line again/);
    assert.equal(runs.refused.c.calls.offer.length, 1);
    assert.deepEqual(runs.refused.r.starts(), ['start full']);
  } finally { for (const x of Object.values(runs)) rmSync(x.r.dir, { recursive: true, force: true }); }
});

test('a build failure: a folder with its own .git → patch build failed; CHECK_SLOT_PATCH_MAX=100 with a small or a 1.2 MB patch → too big; no upload, a cancel, a local run', async () => {
  const cases = {
    nested: [(r) => {
      const inner = path.join(r.root, 'inner');
      mkdirSync(inner);
      git(inner, 'init', '-q');
      writeFileSync(path.join(inner, 'a.txt'), 'a\n');
      git(inner, 'add', '-A');
      git(inner, 'commit', '-q', '-m', 'inner');
    }, 'changes not sent \\(patch build failed\\)', {}],
    small: [dirty, 'changes too big for a worker', { CHECK_SLOT_PATCH_MAX: '100' }],
    huge: [(r) => {
      const line = 'a line of a big test file\n';
      writeFileSync(path.join(r.root, 'big.txt'), line.repeat(Math.ceil(1.2 * 1024 * 1024 / line.length)));
    }, 'changes too big for a worker', { CHECK_SLOT_PATCH_MAX: '100' }],
  };
  const runs = {};
  try {
    // the held ticket ends at the cancel that follows the failed build, not on a clock (a slow build lost that race)
    const freeAtCancel = (free) => ({ cancel: () => { setTimeout(free, 200); return 200; } });
    await Promise.all(Object.entries(cases).map(async ([name, [setup, , env]]) => {
      runs[name] = await spillRun(setup, freeAtCancel, { env, freeAfter: 20000 });
    }));
    for (const [name, [, text]] of Object.entries(cases)) {
      const x = runs[name];
      assert.equal(x.code, 0, name);
      assert.match(x.w.err, new RegExp(`part 1/1: ${text}; runs here`), name);
      assert.equal(x.c.calls.patch.length, 0, `${name}: no upload`);
      assert.equal(x.c.calls.offer.length, 1, `${name}: no more offers`);
      assert.equal(x.c.calls.cancel[0]?.id, x.c.calls.offer[0].id, name);
      assert.deepEqual(x.r.starts(), ['start full'], name);
    }
  } finally { for (const x of Object.values(runs)) rmSync(x.r.dir, { recursive: true, force: true }); }
});

test('the patch window: a build or an upload that passes CHECK_SLOT_PATCH_WINDOW_MS → too slow, a cancel, no confirm, no more offers, a local run', async () => {
  const freeAtCancel = (h) => (free) => ({ ...h, cancel: () => { setTimeout(free, 200); return 200; } });
  // a git on PATH whose `git add -A` (only the patch build runs it) takes 8 s
  const fakeBin = mkdtempSync(path.join(os.tmpdir(), 'slow-git-'));
  const realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  writeFileSync(path.join(fakeBin, 'git'), `#!/bin/sh\ncase " $* " in *" add -A "*) sleep 8 </dev/null >/dev/null 2>&1;; esac\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  const slowGit = { PATH: `${fakeBin}${path.delimiter}${process.env.PATH}` };
  const cases = {
    // a window of 1 ms: the build has no time left
    build: [freeAtCancel({}), '1', 0],
    // git add takes 8 s; the window ends at 1.5 s, so the build stops inside the window
    slowBuild: [freeAtCancel({}), '1500', 0, slowGit],
    // the upload answers after 6 s; the window ends at 1.5 s
    upload: [freeAtCancel({ patch: () => ({ delay: 6000, answer: [200, { ok: true }] }) }), '1500', 1],
  };
  const runs = {};
  try {
    await Promise.all(Object.entries(cases).map(async ([name, [h, windowMs, , env = {}]]) => {
      runs[name] = await spillRun(dirty, h, { freeAfter: 20000, env: { ...env, CHECK_SLOT_PATCH_WINDOW_MS: windowMs } });
    }));
    for (const [name, [, , uploads]] of Object.entries(cases)) {
      const x = runs[name];
      assert.equal(x.code, 0, name);
      assert.match(x.w.err, /part 1\/1: changes not sent \(too slow\); runs here/, name);
      assert.equal(x.c.calls.patch.length, uploads, `${name}: uploads`);
      assert.equal(x.c.calls.offer.length, 1, `${name}: no more offers`);
      assert.equal(x.c.calls.confirm.length, 0, name);
      assert.equal(x.c.calls.cancel[0]?.id, x.c.calls.offer[0].id, name);
      assert.ok(x.c.calls.cancel[0].at - x.c.calls.offer[0].at < 5000, `${name}: the cancel comes inside the window, not after the slow answer`);
      assert.deepEqual(x.r.starts(), ['start full'], name);
    }
  } finally {
    for (const x of Object.values(runs)) rmSync(x.r.dir, { recursive: true, force: true });
    rmSync(fakeBin, { recursive: true, force: true });
  }
});

test('a clean start: the first offer has no patch key and no upload; a file that changes while the part waits → the next offer has patch: true', async () => {
  let root = null;
  const run = await spillRun((r) => { root = r.root; }, {
    offer: (b, n) => {
      if (n > 1) return [200, { state: 'reserved', worker: 'mini' }];
      writeFileSync(path.join(root, 'x1.test.mjs'), 'patched x1\n');
      return 204;
    },
  }, { freeAfter: 20000 });
  const { r, c } = run;
  try {
    assert.equal(run.code, 0);
    assert.equal('patch' in c.calls.offer[0], false, 'a clean offer has no patch key');
    assert.equal(c.calls.offer[1].patch, true);
    assert.equal(c.calls.patch.length, 1);
    assert.equal(c.calls.patch[0].id, c.calls.offer[1].id);
    assert.deepEqual(r.starts(), []);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('a tree with changes: a test file that gets the Mac-only mark while the part waits → the next patch offer has os darwin', async () => {
  let root = null;
  const run = await spillRun((r) => { root = r.root; dirty(r); }, {
    offer: (b, n) => {
      if (n > 1) return [200, { state: 'reserved', worker: 'mini' }];
      writeFileSync(path.join(root, 'x1.test.mjs'), '// test-worker: macos-only\npatched x1\n');
      return 204;
    },
  }, { freeAfter: 20000 });
  const { r, c } = run;
  try {
    assert.equal(run.code, 0);
    assert.deepEqual([c.calls.offer[0].patch, c.calls.offer[0].os], [true, 'any']);
    assert.deepEqual([c.calls.offer[1].patch, c.calls.offer[1].os], [true, 'darwin']);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('one with 25 paths: part 1 starts here while part 2 is patching with a slow upload; no second offer meanwhile', async () => {
  const files = Array.from({ length: 25 }, (_, i) => `x${i + 1}.test.mjs`);
  let r0 = null;
  let free0 = null;
  let startsAtConfirm = null;
  const run = await spillRun((r) => { r0 = r; free0 = () => rmSync(path.join(r.pool, 'ticket-000000000001.lock'), { force: true }); dirty(r); }, {
    offer: (b, n) => { if (n === 1) { setTimeout(free0, 0); return [200, { state: 'reserved', worker: 'mini' }]; } return 204; },
    patch: () => ({ delay: 2000, answer: [200, { ok: true }] }),
    confirm: () => { startsAtConfirm = r0.starts(); return [200, { state: 'given' }]; },
    job: (b) => [200, { state: 'done', worker: 'mini', code: 0, output: 'remote part 2 ok\n', root: WROOT, id: b.id }],
  }, { freeAfter: 20000, args: ['one', ...files], env: { FAKE_SLEEP_MS: '4000' }, files: 25 });
  const { r, c, w } = run;
  try {
    assert.equal(run.code, 0);
    assert.deepEqual([c.calls.offer[0].part, c.calls.offer[0].parts, c.calls.offer[0].patch], [2, 2, true]);
    assert.equal(c.calls.offer.length, 1, 'no second offer while part 2 is patching');
    assert.equal(startsAtConfirm?.length, 1, 'part 1 started here before the upload ended');
    assert.deepEqual(startsAtConfirm[0].split(' ').filter((a) => a.endsWith('.test.mjs')), files.slice(0, 20));
    assert.match(w.err, /part 2\/2 sent to worker mini \(with changes\)/);
    assert.equal(r.starts().length, 1);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('a ticket that starts while its part is patching: the cancel comes before the slow upload ends, no confirm, the part runs here', async () => {
  const run = await spillRun(dirty, (free) => ({
    offer: (b, n) => { if (n === 1) { setTimeout(free, 0); return [200, { state: 'reserved', worker: 'mini' }]; } return 204; },
    patch: () => ({ delay: 6000, answer: [200, { ok: true }] }),
  }), { freeAfter: 20000 });
  const { r, c } = run;
  try {
    assert.equal(run.code, 0);
    const id = c.calls.offer[0].id;
    const cancel = c.calls.cancel.find((x) => x.id === id);
    assert.ok(cancel, 'the job of the patching part is cancelled');
    assert.ok(cancel.at - c.calls.patch[0].at < 5000, 'the cancel does not wait for the upload');
    assert.equal(c.calls.confirm.length, 0);
    assert.equal(r.starts().length, 1);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('SIGTERM while the part is patching → a cancel reaches the fake and the exit is 143', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ patch: () => ({ delay: 3000, answer: [200, { ok: true }] }) });
  try {
    remoteFile(r, c);
    dirty(r);
    const w = launch(r, ['full']);
    await until(() => c.calls.patch.length >= 1, 20000, 'the upload');
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143);
    assert.ok(c.calls.cancel.some((x) => x.id === c.calls.offer[0].id));
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), []);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('3 shards that wait → the offer names the highest part', async () => {
  const r = repo({ shards: 3 });
  const free = hold(r);
  const c = await coordinator({
    offer: (b, n) => { if (n === 1) return [200, { state: 'reserved', worker: 'mini' }]; setTimeout(free, 0); return 204; },
    job: (b) => [200, { state: 'done', worker: 'mini', code: 0, output: 'remote shard 3 ok\n', root: WROOT, id: b.id }],
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.deepEqual([c.calls.offer[0].part, c.calls.offer[0].parts], [3, 3]);
    assert.deepEqual(r.starts().sort(), ['start --shard=1/3', 'start --shard=2/3']);
    assert.match(w.out, /remote shard 3 ok/);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('CHECK_SLOT_PART=2/3 runs only shard 2 (its child does not get CHECK_SLOT_PART); 4/3 and a one run exit 2', async () => {
  const r = repo({ shards: 3 });
  try {
    const w = launch(r, ['full'], { CHECK_SLOT_PART: '2/3' });
    assert.equal(await w.exit, 0);
    assert.deepEqual(r.starts(), ['start --shard=2/3']);
    const bad = launch(r, ['full'], { CHECK_SLOT_PART: '4/3' });
    assert.equal(await bad.exit, 2);
    assert.match(bad.err, /full: CHECK_SLOT_PART must be <i>\/<shards> with shards = 3/);
    const one = launch(r, ['one', 'x1.test.mjs'], { CHECK_SLOT_PART: '1/1' });
    assert.equal(await one.exit, 2);
    assert.deepEqual(r.starts(), ['start --shard=2/3']);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('SIGTERM while a part is with a worker → a cancel reaches the fake and the exit is 143', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ job: () => [200, { state: 'run', worker: 'mini' }] });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    await until(() => /sent to worker mini/.test(w.err), 20000, 'the part on the worker');
    await until(() => c.calls.job.length >= 1, 20000, 'a job read');
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143);
    assert.ok(c.calls.cancel.some((x) => x.id === c.calls.offer[0].id));
    assert.deepEqual(r.starts(), []);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: the only part is queued (202), its reads give queued, then reserved; one offer, then reads, then the confirm; it ends on the worker', async () => {
  const r = repo();
  const free = hold(r);
  let confirmed = false;
  const c = await coordinator({
    offer: () => 202,
    job: (b, n) => {
      if (!confirmed) return n <= 3 ? [200, { state: 'queued' }] : [200, { state: 'reserved', worker: 'mini' }];
      return [200, { state: 'done', worker: 'mini', code: 0, output: `${WROOT}/x1.test.mjs ok\n`, root: WROOT }];
    },
    confirm: () => { confirmed = true; return [200, { state: 'given' }]; },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 1, 'one offer for the part');
    const id = c.calls.offer[0].id;
    assert.ok(c.calls.job.length >= 5, 'the queued reads, then the reads of the remote job');
    assert.ok(c.calls.job.every((x) => x.id === id));
    assert.deepEqual(c.calls.confirm.map((x) => x.id), [id]);
    assert.ok(c.calls.offer[0].at <= c.calls.job[0].at, 'the offer first');
    assert.ok(c.calls.job[3].at <= c.calls.confirm[0].at, 'the confirm after the read that gave reserved');
    assert.match(w.err, /part 1\/1 sent to worker mini/);
    assert.deepEqual(c.calls.cancel, []);
    assert.deepEqual(r.starts(), [], 'no local run');
    assert.deepEqual(ownTickets(r), []);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue and a tree with changes: a queued patch part builds and sends its patch after the read that gives reserved; the patch window counts from the last queued read, not from the offer', async () => {
  let confirmed = false;
  const run = await spillRun(dirty, {
    offer: () => 202,
    job: (b, n) => {
      // 5 queued reads (about 5 s) pass the 3 s patch window, counted from the offer
      if (!confirmed) return n <= 5 ? [200, { state: 'queued' }] : [200, { state: 'reserved', worker: 'mini' }];
      return [200, { state: 'done', worker: 'mini', code: 0, output: `${WROOT}/x1.test.mjs ok\n`, root: WROOT }];
    },
    confirm: () => { confirmed = true; return [200, { state: 'given' }]; },
  }, { freeAfter: 30000, env: { CHECK_SLOT_PATCH_WINDOW_MS: '3000' } });
  const { r, c, w } = run;
  try {
    assert.equal(run.code, 0, w.err);
    assert.equal(c.calls.offer.length, 1, 'one offer for the part');
    const o = c.calls.offer[0];
    assert.equal(o.patch, true);
    assert.ok(c.calls.offer[0].at + 3000 < c.calls.job[5].at, 'the reservation comes after the window counted from the offer');
    assert.equal(c.calls.patch.length, 1);
    const up = c.calls.patch[0];
    assert.equal(up.id, o.id);
    assert.ok(c.calls.job[5].at <= up.at, 'the upload after the read that gave reserved');
    assert.ok(up.at <= c.calls.confirm[0].at, 'the upload before the confirm');
    const clone = applyClone(r, o.sha, up.data);
    assert.equal(readFileSync(path.join(clone, 'x1.test.mjs'), 'utf8'), 'patched x1\n');
    assert.equal(readFileSync(path.join(clone, 'new.test.mjs'), 'utf8'), 'new file\n');
    assert.match(w.err, /part 1\/1 sent to worker mini \(with changes\)/);
    assert.doesNotMatch(w.err, /too slow/);
    assert.deepEqual(c.calls.cancel, []);
    assert.deepEqual(r.starts(), [], 'no local run');
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: a queued part whose local ticket starts first → a cancel and one local run', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ offer: () => { setTimeout(free, 0); return 202; }, job: () => [200, { state: 'queued' }] });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 1);
    assert.deepEqual(c.calls.cancel.map((x) => x.id), [c.calls.offer[0].id]);
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: a queued part reads reserved, then its ticket starts here before the withdraw → a cancel, no confirm, one local run', async () => {
  const r = repo();
  const free = hold(r);
  // the held ticket ends at the first read, and the line starts the waiting ticket before the answer reaches the wrapper
  const c = await coordinator({
    offer: (b, n) => (n === 1 ? 202 : 204),
    job: (b, n) => {
      if (n > 1) return [200, { state: 'queued' }];
      free();
      return { delay: 400, answer: [200, { state: 'reserved', worker: 'mini' }] };
    },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    await until(() => c.calls.job.length >= 1, 20000, 'the first read');
    await withLineLock(r.pool, (holds) => startHead(r.pool, 10000, 2, { holds }));
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.cancel[0]?.id, c.calls.offer[0].id);
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: a queued part reads reserved while the line lock is busy → it keeps its place, no cancel, no second offer; the next read confirms it', async () => {
  const r = repo();
  const free = hold(r);
  let lock = null;
  let confirmed = false;
  const c = await coordinator({
    offer: () => 202,
    job: (b, n) => {
      if (confirmed) return [200, { state: 'done', worker: 'mini', code: 0, output: `${WROOT}/x1.test.mjs ok\n`, root: WROOT }];
      // the first read takes the line lock, so the withdraw finds it busy; the second read frees it
      if (n === 1) lock = tryLineLock(r.pool);
      else { lock?.free?.(); lock = null; }
      return [200, { state: 'reserved', worker: 'mini' }];
    },
    confirm: () => { confirmed = true; return [200, { state: 'given' }]; },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    const id = c.calls.offer[0].id;
    assert.equal(c.calls.offer.length, 1, 'no second offer: the part keeps its place in the queue');
    assert.deepEqual(c.calls.cancel, [], 'the reservation is not cancelled');
    assert.ok(c.calls.job.length >= 2, 'a second read after the busy lock');
    assert.deepEqual(c.calls.confirm.map((x) => x.id), [id]);
    assert.ok(c.calls.job[1].at <= c.calls.confirm[0].at, 'the confirm comes after the second read');
    assert.match(w.err, /part 1\/1 sent to worker mini/);
    assert.deepEqual(r.starts(), [], 'no local run');
    assert.deepEqual(ownTickets(r), []);
  } finally { lock?.free?.(); free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: a queued part reads reserved, then the tree changes → a cancel, no confirm, no more offers, one local run', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({
    offer: () => 202,
    job: () => {
      writeFileSync(path.join(r.root, 'x1.test.mjs'), '// changed\n');
      setTimeout(free, 1500);
      return [200, { state: 'reserved', worker: 'mini' }];
    },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 1);
    assert.equal(c.calls.job.length, 1);
    assert.equal(c.calls.cancel[0]?.id, c.calls.offer[0].id);
    assert.equal(c.calls.confirm.length, 0);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: a lost entry and a 404 → a cancel, then the next offer after the gap with the next try id, with no second ticket', async () => {
  for (const answer of [[200, { state: 'lost' }], 404]) {
    const r = repo();
    const free = hold(r);
    let ticketsAtOffer2 = null;
    const c = await coordinator({
      offer: (b, n) => {
        if (n === 1) return 202;
        if (n === 2) ticketsAtOffer2 = ownTickets(r);
        setTimeout(free, 0);
        return 204;
      },
      job: () => answer,
    });
    const what = JSON.stringify(answer);
    try {
      remoteFile(r, c);
      const w = launch(r, ['full']);
      assert.equal(await w.exit, 0, what);
      const [o1, o2] = c.calls.offer;
      assert.ok(o2, `${what}: a second offer`);
      assert.equal(o2.id, o1.id.replace(/-1$/, '-2'), what);
      assert.deepEqual(c.calls.cancel.map((x) => x.id), [o1.id], what);
      assert.ok(o2.at - c.calls.job[0].at >= 300, `${what}: the gap`);
      assert.equal(ticketsAtOffer2?.length, 1, `${what}: the ticket stayed in the line, no second one`);
      assert.equal(c.calls.confirm.length, 0, what);
      assert.deepEqual(r.starts(), ['start full'], what);
    } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
  }
});

test('an offer answer 503 (as an old wrapper sees 202) → the same id again after the gap', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ offer: (b, n) => { if (n === 1) return 503; setTimeout(free, 0); return 204; } });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    const [o1, o2] = c.calls.offer;
    assert.ok(o2, 'a second offer');
    assert.equal(o2.id, o1.id);
    assert.ok(o2.at - o1.at >= 300, 'the gap');
    assert.equal(c.calls.job.length, 0, 'no read: the part is not queued');
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: SIGTERM while a part is queued → a cancel reaches the fake and the exit is 143', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({ offer: () => 202, job: () => [200, { state: 'queued' }] });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    await until(() => c.calls.job.length >= 1, 20000, 'a queued read');
    w.child.kill('SIGTERM');
    assert.equal(await w.exit, 143);
    assert.deepEqual(c.calls.cancel.map((x) => x.id), [c.calls.offer[0].id]);
    assert.deepEqual(r.starts(), []);
    assert.deepEqual(ownTickets(r), [], 'the waiting ticket is given back');
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: while one part of 3 shards is queued, the run sends no offer for its other waiting parts', async () => {
  const r = repo({ shards: 3 });
  const free = hold(r);
  const c = await coordinator({ offer: (b, n) => (n === 1 ? 202 : 204), job: () => [200, { state: 'queued' }] });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    await until(() => c.calls.job.length >= 5, 20000, 'five queued reads');
    assert.equal(c.calls.offer.length, 1, 'one offer while the part is queued');
    assert.equal(c.calls.offer[0].part, 3);
    free();
    assert.equal(await w.exit, 0);
    assert.ok(c.calls.cancel.some((x) => x.id === c.calls.offer[0].id), 'the local start ends the entry');
    assert.deepEqual(r.starts().sort(), ['start --shard=1/3', 'start --shard=2/3', 'start --shard=3/3']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: no answer to the reads of a queued part for CHECK_SLOT_LOST_MS → a cancel, then the next offer with the next try id', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({
    offer: (b, n) => { if (n === 1) return 202; setTimeout(free, 0); return 204; },
    job: () => 'drop',
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    const [o1, o2] = c.calls.offer;
    assert.ok(o2, 'a second offer');
    assert.equal(o2.id, o1.id.replace(/-1$/, '-2'));
    assert.deepEqual(c.calls.cancel.map((x) => x.id), [o1.id]);
    assert.ok(c.calls.job.length >= 2, 'the reads went on until CHECK_SLOT_LOST_MS');
    assert.ok(o2.at - c.calls.job[0].at >= 800, 'not before CHECK_SLOT_LOST_MS');
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: the ticket of a queued part is gone → a cancel, the ticket in the line again, one local run', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator({
    offer: (b, n) => { if (n === 1) return 202; setTimeout(free, 0); return 204; },
    job: () => [200, { state: 'queued' }],
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    await until(() => c.calls.job.length >= 1, 20000, 'a queued read');
    for (const f of ownTickets(r)) rmSync(path.join(r.pool, f), { force: true });
    assert.equal(await w.exit, 0);
    assert.ok(c.calls.cancel.some((x) => x.id === c.calls.offer[0].id), 'the entry is cancelled');
    assert.match(w.err, /ticket \d+ was gone; in line again/);
    assert.deepEqual(r.starts(), ['start full']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the queue: a worker refuses a part of the run while another part is queued → the queued entry is cancelled, no more offers', async () => {
  const r = repo({ shards: 3 });
  const free = hold(r);
  const c = await coordinator({
    offer: (b, n) => (n === 1 ? [200, { state: 'reserved', worker: 'mini' }] : n === 2 ? 202 : 204),
    job: (b) => {
      if (b.id !== c.calls.offer[0].id) return [200, { state: 'queued' }];
      return c.calls.offer.length >= 2 ? [200, { state: 'refused', worker: 'mini', reason: 'commit not on origin' }] : [200, { state: 'run', worker: 'mini' }];
    },
    cancel: () => { setTimeout(free, 0); return 200; },
  });
  try {
    remoteFile(r, c);
    const w = launch(r, ['full']);
    assert.equal(await w.exit, 0);
    assert.equal(c.calls.offer.length, 2, 'no offer after the refusal');
    assert.ok(c.calls.cancel.some((x) => x.id === c.calls.offer[1].id), 'the queued entry is cancelled');
    assert.match(w.err, /worker mini refused/);
    assert.deepEqual(r.starts().sort(), ['start --shard=1/3', 'start --shard=2/3', 'start --shard=3/3']);
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

const RESERVED = [200, { state: 'reserved', worker: 'mini' }];

/**
 * Runs the full suite with remote.json `over` (default: ahead: true) and a free line. `h(r, ctl)` gives the
 * handlers of the fake; `ctl.w` is the wrapper after its start and `ctl.free()` ends the held ticket (with `held`: the
 * line is busy, so a later offer of the run could happen). `during(ctl, c)` runs after the start. The caller
 * removes r.dir.
 */
async function aheadRun(h = () => ({}), { shards, held = false, setup, env = {}, over = { ahead: true }, during } = {}) {
  const r = repo({ shards });
  const ctl = { w: null, free: held ? hold(r) : () => {} };
  const c = await coordinator(h(r, ctl));
  try {
    remoteFile(r, c, over);
    setup?.(r);
    ctl.w = launch(r, ['full'], env);
    await during?.(ctl, c);
    const code = await ctl.w.exit;
    return { r, c, w: ctl.w, code, id: (part) => `${ctl.w.child.pid}-0-${part}`, cancels: c.calls.cancel.map((x) => x.id) };
  } finally {
    chmodSync(r.pool, 0o700);
    ctl.free();
    await c.close();
  }
}
const removeRun = (x) => rmSync(x.r.dir, { recursive: true, force: true });

test('ahead: a reserved part goes to the worker before the line join: the ahead key, the id <pid>-0-1, a confirm, no ticket, the code of the job', async () => {
  const seen = [];
  const x = await aheadRun((r) => {
    const look = (answer) => () => { seen.push(...ownTickets(r)); return answer; };
    return {
      offer: look(RESERVED),
      confirm: look([200, { state: 'given' }]),
      job: look([200, { state: 'done', worker: 'mini', code: 3, output: 'remote ok\n', root: WROOT }]),
    };
  });
  try {
    assert.equal(x.code, 3);
    assert.equal(x.c.calls.offer.length, 1);
    assert.equal(x.c.calls.offer[0].ahead, true);
    assert.equal(x.c.calls.offer[0].id, x.id(1));
    assert.equal(x.c.calls.offer[0].need, 2);
    assert.deepEqual(x.c.calls.confirm.map((k) => k.id), [x.id(1)]);
    assert.match(x.w.err, /\[check-slot\] part 1\/1 sent to worker mini\n/);
    assert.match(x.w.out, /remote ok/);
    assert.deepEqual(seen, [], 'no ticket file while the part is with the worker');
    assert.deepEqual(ownTickets(x.r), []);
    assert.deepEqual(x.r.starts(), []);
  } finally { removeRun(x); }
});

test('ahead: a 204 → one local run at once and no second offer', async () => {
  const x = await aheadRun(() => ({ offer: () => 204 }));
  try {
    assert.equal(x.code, 0);
    assert.deepEqual(x.c.calls.offer.map((o) => [o.id, o.ahead]), [[x.id(1), true]]);
    assert.deepEqual(x.r.starts(), ['start full']);
    assert.deepEqual(x.cancels, []);
  } finally { removeRun(x); }
});

test('ahead: a 204, then the part waits in the line → a plain offer with no ahead key (the workers below this computer)', async () => {
  const x = await aheadRun(() => ({ offer: (b, n) => (n === 1 ? 204 : RESERVED) }), { held: true });
  try {
    assert.equal(x.code, 0);
    assert.deepEqual(x.c.calls.offer.map((o) => o.ahead), [true, undefined]);
    assert.match(x.c.calls.offer[1].id, new RegExp(`^${x.w.child.pid}-[1-9]\\d*-1$`), 'the id of the ticket');
    assert.match(x.w.err, /part 1\/1 sent to worker mini/);
    assert.deepEqual(x.r.starts(), []);
  } finally { removeRun(x); }
});

test('no ahead key in remote.json (or a value that is not true) and a free line → no offer, one local run', async () => {
  for (const over of [{}, { ahead: 'yes' }]) {
    const x = await aheadRun(() => ({}), { over });
    try {
      assert.equal(x.code, 0);
      assert.deepEqual(x.c.calls.offer, []);
      assert.deepEqual(x.r.starts(), ['start full']);
    } finally { removeRun(x); }
  }
});

test('ahead: 3 shards, reserved, reserved, 204 → the offers name 3, 2, 1; parts 3 and 2 go to the worker, part 1 runs here', async () => {
  const x = await aheadRun(() => ({
    offer: (b, n) => (n <= 2 ? RESERVED : 204),
    job: (b) => [200, { state: 'done', worker: 'mini', code: 0, output: `remote ${b.id.split('-')[2]} ok\n`, root: WROOT }],
  }), { shards: 3 });
  try {
    assert.equal(x.code, 0);
    assert.deepEqual(x.c.calls.offer.map((o) => [o.id, o.part, o.parts, o.ahead]), [[x.id(3), 3, 3, true], [x.id(2), 2, 3, true], [x.id(1), 1, 3, true]]);
    assert.match(x.w.err, /part 3\/3 sent to worker mini/);
    assert.match(x.w.err, /part 2\/3 sent to worker mini/);
    assert.deepEqual(x.r.starts(), ['start --shard=1/3']);
    assert.match(x.w.out, /remote 2 ok[\s\S]*remote 3 ok/);
  } finally { removeRun(x); }
});

test('ahead: the job of a sent part is lost → the lost line, a cancel, a ticket in the line and one local run', async () => {
  const x = await aheadRun(() => ({
    offer: (b, n) => (n === 1 ? RESERVED : 204),
    job: () => [200, { state: 'lost', worker: 'mini', reason: 'no beat' }],
  }));
  try {
    assert.equal(x.code, 0);
    assert.match(x.w.err, /part 1\/1: worker mini lost \(no beat\); in line again/);
    assert.deepEqual(x.cancels, [x.id(1)]);
    assert.deepEqual(x.r.starts(), ['start full']);
    assert.deepEqual(ownTickets(x.r), []);
  } finally { removeRun(x); }
});

test('ahead with a dirty tree: patch: true, the upload before the confirm, "(with changes)"', async () => {
  const x = await aheadRun(() => ({}), { setup: dirty });
  try {
    assert.equal(x.code, 0);
    assert.deepEqual(x.c.calls.offer.map((o) => [o.id, o.ahead, o.patch]), [[x.id(1), true, true]]);
    assert.deepEqual(x.c.calls.patch.map((p) => p.id), [x.id(1)]);
    assert.ok(x.c.calls.patch[0].at <= x.c.calls.confirm[0].at, 'the upload comes before the confirm');
    const clone = applyClone(x.r, x.c.calls.offer[0].sha, x.c.calls.patch[0].data);
    assert.equal(readFileSync(path.join(clone, 'new.test.mjs'), 'utf8'), 'new file\n');
    assert.match(x.w.err, /part 1\/1 sent to worker mini \(with changes\)/);
    assert.deepEqual(x.r.starts(), []);
  } finally { removeRun(x); }
});

test('ahead with a dirty tree: an upload answer 413 → too big, a cancel, one local run, no further offer while the part waits', async () => {
  // the line is busy for 1.5 s after the answer (5 offer gaps): without the stop the run would offer the part again
  const x = await aheadRun((r, ctl) => ({ patch: () => { setTimeout(ctl.free, 1500); return 413; } }), { held: true, setup: dirty });
  try {
    assert.equal(x.code, 0);
    assert.match(x.w.err, /part 1\/1: changes too big for a worker; runs here/);
    assert.deepEqual(x.cancels, [x.id(1)]);
    assert.equal(x.c.calls.offer.length, 1);
    assert.equal(x.c.calls.confirm.length, 0);
    assert.deepEqual(x.r.starts(), ['start full']);
  } finally { removeRun(x); }
});

test('ahead: no confirm answer for CHECK_SLOT_CONFIRM_MS, or a confirm 410 → a cancel and one local run', async () => {
  for (const answer of ['drop', 410]) {
    const x = await aheadRun(() => ({ confirm: () => answer }));
    try {
      assert.equal(x.code, 0);
      assert.deepEqual(x.cancels, [x.id(1)]);
      if (answer === 'drop') assert.ok(x.c.calls.cancel[0].at - x.c.calls.confirm[0].at >= 400, 'the confirm is tried for the confirm time');
      else assert.equal(x.c.calls.confirm.length, 1);
      assert.doesNotMatch(x.w.err, /sent to worker/);
      assert.deepEqual(x.r.starts(), ['start full']);
    } finally { removeRun(x); }
  }
});

test('ahead: an offer answer that never arrives, or a 202 of an older dashboard → a cancel of that id and one local run', async () => {
  for (const answer of ['drop', [202, { state: 'queued' }]]) {
    const x = await aheadRun(() => ({ offer: () => answer }));
    try {
      assert.equal(x.code, 0);
      assert.equal(x.c.calls.offer[0].id, x.id(1));
      assert.deepEqual(x.cancels, [x.id(1)]);
      assert.equal(x.c.calls.confirm.length, 0);
      assert.deepEqual(x.r.starts(), ['start full']);
    } finally { removeRun(x); }
  }
});

test('ahead: a commit between the offer and the reservation check → a cancel, no confirm, one local run, no later offer', async () => {
  const x = await aheadRun((r, ctl) => ({
    offer: () => {
      writeFileSync(path.join(r.root, 'later.txt'), 'later\n');
      git(r.root, 'add', '-A');
      git(r.root, 'commit', '-q', '-m', 'later');
      return RESERVED;
    },
    cancel: () => { setTimeout(ctl.free, 1500); return 200; },
  }), { held: true });
  try {
    assert.equal(x.code, 0);
    assert.deepEqual(x.cancels, [x.id(1)]);
    assert.equal(x.c.calls.confirm.length, 0);
    assert.equal(x.c.calls.offer.length, 1);
    assert.deepEqual(x.r.starts(), ['start full']);
  } finally { removeRun(x); }
});

test('ahead: SIGTERM while the other parts wait for the busy line lock of the join → a cancel of the sent job, exit 143', async () => {
  let lock = null;
  let x = null;
  try {
    x = await aheadRun(() => ({ offer: (b, n) => (n === 1 ? RESERVED : 204), job: () => [200, { state: 'run', worker: 'mini' }] }), {
      shards: 3,
      setup: (r) => { lock = tryLineLock(r.pool); assert.ok(lock, 'the test holds the line lock'); },
      during: async (ctl, c) => {
        await until(() => c.calls.offer.length === 2, 20000, 'the second offer');
        await sleep(400);
        assert.equal(ctl.w.code, null, 'the wrapper waits for the lock');
        ctl.w.child.kill('SIGTERM');
      },
    });
    assert.equal(x.code, 143);
    assert.match(x.w.err, /part 3\/3 sent to worker mini/);
    assert.deepEqual(x.cancels, [x.id(3)]);
    assert.deepEqual(x.r.starts(), []);
    assert.deepEqual(ownTickets(x.r), []);
  } finally { lock?.free?.(); if (x) removeRun(x); }
});

test('ahead: the job of a sent part is read while the other parts wait for the busy line lock of the join (the dashboard ends a job with no reader)', async () => {
  let lock = null;
  let x = null;
  try {
    x = await aheadRun(() => ({
      offer: (b, n) => (n === 1 ? RESERVED : 204),
      job: () => [200, lock ? { state: 'run', worker: 'mini' } : { state: 'done', worker: 'mini', code: 0, output: 'remote ok\n', root: WROOT }],
    }), {
      shards: 3,
      env: { CHECK_SLOT_HEARTBEAT_MS: '200' },
      setup: (r) => { lock = tryLineLock(r.pool); assert.ok(lock, 'the test holds the line lock'); },
      during: async (ctl, c) => {
        await until(() => c.calls.job.length >= 3, 8000, 'three reads of the sent job');
        assert.deepEqual([...new Set(c.calls.job.map((k) => k.id))], [`${ctl.w.child.pid}-0-3`]);
        assert.doesNotMatch(ctl.w.err, /3 parts, need/, 'the run did not join the line yet');
        lock.free();
        lock = null;
      },
    });
    assert.equal(x.code, 0);
    assert.deepEqual(x.cancels, []);
    assert.equal(x.r.starts().length, 2, 'parts 1 and 2 run here');
  } finally { lock?.free?.(); if (x) removeRun(x); }
});

test('ahead: a pool error at the join after a sent part → a cancel of its job, "cannot run", exit 2, no local run', { skip: process.getuid?.() === 0 ? 'root can write a read-only folder' : false }, async () => {
  const x = await aheadRun((r) => ({
    offer: (b, n) => { if (n === 1) return RESERVED; chmodSync(r.pool, 0o500); return 204; },
    job: () => [200, { state: 'run', worker: 'mini' }],
  }), { shards: 3 });
  try {
    assert.equal(x.code, 2);
    assert.match(x.w.err, /\[check-slot\] cannot run: pool E[A-Z]+/);
    assert.deepEqual(x.cancels, [x.id(3)]);
    assert.deepEqual(x.r.starts(), []);
  } finally { removeRun(x); }
});

test('ahead: a pool that cannot be written while every part is with the worker → no cancel, the code of the job', { skip: process.getuid?.() === 0 ? 'root can write a read-only folder' : false }, async () => {
  const x = await aheadRun((r) => ({
    offer: () => { chmodSync(r.pool, 0o500); return RESERVED; },
    job: (b, n) => [200, n < 4 ? { state: 'run', worker: 'mini' } : { state: 'done', worker: 'mini', code: 0, output: 'remote ok\n', root: WROOT }],
  }), { env: { CHECK_SLOT_POOL_ERROR_MS: '500' } });
  try {
    assert.equal(x.code, 0, x.w.err);
    assert.match(x.w.out, /remote ok/);
    assert.doesNotMatch(x.w.err, /cannot run/);
    assert.deepEqual(x.cancels, []);
    assert.deepEqual(x.r.starts(), []);
  } finally { removeRun(x); }
});

test('a copy of only check-slot.mjs with no remote.json runs as before', async () => {
  const r = repo();
  try {
    const only = path.join(r.dir, 'only');
    mkdirSync(only);
    copyFileSync(SCRIPT, path.join(only, 'check-slot.mjs'));
    const w = launch(r, ['full'], {}, { script: path.join(only, 'check-slot.mjs') });
    assert.equal(await w.exit, 0);
    assert.deepEqual(r.starts(), ['start full']);
    assert.deepEqual(doneLines(w.out), ['[check-slot] done: exit 0']);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('jobState: a done answer whose body comes 2.6 s after its headers is read; an answer with no headers gives null after about 2 s; a confirm body keeps the 2 s limit; a reader process ends at once', async () => {
  const done = { state: 'done', worker: 'mini', code: 0, output: 'x'.repeat(1024 * 1024), root: WROOT };
  const server = http.createServer((req, res) => {
    if (req.url.includes('id=slow') || req.url === '/api/workers/confirm') {
      req.resume();
      const body = req.url === '/api/workers/confirm' ? { state: 'given' } : done;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.flushHeaders();
      setTimeout(() => res.end(JSON.stringify(body)), 2600);
    } else if (req.url.includes('id=fast')) {
      res.writeHead(200, { 'content-type': 'application/json', connection: 'close' });
      res.end(JSON.stringify({ state: 'running', worker: 'mini' }));
    }
    // id=hang: no answer at all
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const remote = { url: `http://127.0.0.1:${server.address().port}` };
  try {
    const j = await jobState(remote, 'slow');
    assert.equal(j?.state, 'done');
    assert.equal(j.output.length, done.output.length);
    const t0 = Date.now();
    assert.equal(await jobState(remote, 'hang'), null);
    const took = Date.now() - t0;
    assert.ok(took >= 1800 && took < 6000, `the header limit is about 2 s, took ${took} ms`);
    // the other calls keep 2 s for the body: a slow confirm body gives null (try again), not 'given'
    assert.equal(await confirmPart(remote, 'slow-confirm'), null);
    // a process that read one job answer ends at once: no 20 s body timer keeps it alive
    const mod = path.join(SCRIPTS, 'check-slot-remote.mjs');
    const code = `const { jobState } = await import(${JSON.stringify(new URL(`file://${mod}`).href)});
const j = await jobState({ url: ${JSON.stringify(remote.url)} }, 'fast');
console.log(j && j.state);`;
    const t1 = Date.now();
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    const exit = await new Promise((resolve) => child.on('close', resolve));
    const childTook = Date.now() - t1;
    assert.equal(exit, 0);
    assert.equal(out.trim(), 'running');
    assert.ok(childTook < 10000, `the reader process ends at once, took ${childTook} ms`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('confirmPart: 409 and 410 → dropped; 200 given or waiting → that state; 500 → null', async () => {
  const answers = { a409: [409, { error: 'no patch' }], a410: [410, { error: 'gone' }], given: [200, { state: 'given' }],
    waiting: [200, { state: 'waiting' }], a500: [500, { error: 'x' }] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const [status, out] = answers[JSON.parse(body).id];
      res.writeHead(status, { 'content-type': 'application/json', connection: 'close' });
      res.end(JSON.stringify(out));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const remote = { url: `http://127.0.0.1:${server.address().port}` };
  try {
    assert.equal(await confirmPart(remote, 'a409'), 'dropped');
    assert.equal(await confirmPart(remote, 'a410'), 'dropped');
    assert.equal(await confirmPart(remote, 'given'), 'given');
    assert.equal(await confirmPart(remote, 'waiting'), 'waiting');
    assert.equal(await confirmPart(remote, 'a500'), null);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('spillable: a dirty tree gives a base only with patch: true (an old check-slot.mjs gets null); a clean tree gives HEAD either way', async () => {
  const r = repo();
  try {
    const head = git(r.root, 'rev-parse', 'HEAD');
    const clean = { sha: head, dirty: false };
    for (const opts of [undefined, { patch: true }]) {
      const s = await spillable(r.root, 'full', [], opts);
      assert.deepEqual({ sha: s?.sha, dirty: s?.dirty }, clean, JSON.stringify(opts));
    }
    dirty(r);
    assert.equal(await spillable(r.root, 'full', []), null, 'no patch option: a dirty run does not spill');
    assert.equal(await spillable(r.root, 'full', [], { patch: 'yes' }), null, 'only patch: true counts');
    const s = await spillable(r.root, 'full', [], { patch: true });
    assert.deepEqual({ sha: s?.sha, dirty: s?.dirty }, { sha: head, dirty: true });
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('spillable with submodules: a change only outside the submodule spills; another commit, a changed or an untracked file in it, also with ignore = all, gives null and the reason', async () => {
  const r = repo();
  try {
    const sub = withSubmodule(r);
    const head = git(r.root, 'rev-parse', 'HEAD');
    const reasons = [];
    const opts = { patch: true, why: (x) => reasons.push(x) };
    assert.deepEqual((await spillable(r.root, 'full', [], opts))?.dirty, false, 'a clean tree with a submodule');
    dirty(r);
    const s = await spillable(r.root, 'full', [], opts);
    assert.deepEqual({ sha: s?.sha, dirty: s?.dirty }, { sha: head, dirty: true }, 'a change outside the submodule');
    assert.deepEqual(reasons, []);
    const cases = {
      changed: () => writeFileSync(path.join(sub, 'api.yaml'), 'version: 2\n'),
      untracked: () => writeFileSync(path.join(sub, 'new.yaml'), 'x\n'),
      commit: () => { writeFileSync(path.join(sub, 'api.yaml'), 'version: 3\n'); git(sub, 'commit', '-q', '-am', 'next'); },
    };
    for (const [name, make] of Object.entries(cases)) {
      make();
      reasons.length = 0;
      assert.equal(await spillable(r.root, 'full', [], opts), null, name);
      assert.deepEqual(reasons, [SPILL_WHY.submodule], name);
      git(r.root, '-c', 'protocol.file.allow=always', 'submodule', 'update', '-q', '--force', '--checkout');
      git(sub, 'clean', '-fdq');
    }
    // ignore = all hides the submodule from a plain git status: the rule still sees it
    git(r.root, 'config', '-f', '.gitmodules', 'submodule.contracts.ignore', 'all');
    writeFileSync(path.join(sub, 'api.yaml'), 'version: 4\n');
    reasons.length = 0;
    assert.equal(await spillable(r.root, 'full', [], opts), null, 'ignore = all');
    assert.deepEqual(reasons, [SPILL_WHY.submodule]);
    // the other reasons
    reasons.length = 0;
    assert.equal(await spillable(r.root, 'full', [], { why: (x) => reasons.push(x) }), null);
    assert.equal(await spillable(r.root, 'one', ['--import=data:x'], opts), null);
    assert.equal(await spillable(r.root, 'one', ['/etc/x.test.mjs'], opts), null);
    assert.deepEqual(reasons, [SPILL_WHY.patch, SPILL_WHY.args, SPILL_WHY.args]);
    assert.equal(await spillable(r.root, 'full', [], { patch: true, why: 'not a function' }), null, 'a why that is not a function is not called');
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('buildPatch: a removed gitlink → failed (a worker cannot apply it)', async () => {
  const r = repo();
  try {
    const base = git(r.root, 'rev-parse', 'HEAD');
    withSubmodule(r);
    const withSub = git(r.root, 'rev-parse', 'HEAD');
    assert.deepEqual(await buildPatch(r.root, base, { tmp: path.join(r.dir, 'tmp') }), { error: 'failed' }, 'an added gitlink');
    git(r.root, 'rm', '-q', 'contracts');
    assert.deepEqual(await buildPatch(r.root, withSub, { tmp: path.join(r.dir, 'tmp') }), { error: 'failed' }, 'a removed gitlink');
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('buildPatch: new files over max bytes together → too big before git add stores them; a small new file builds', async () => {
  const r = repo();
  try {
    writeFileSync(path.join(r.root, 'a.bin'), 'a'.repeat(60));
    writeFileSync(path.join(r.root, 'b.bin'), 'b'.repeat(60));
    const blob = git(r.root, 'hash-object', 'b.bin');
    assert.deepEqual(await buildPatch(r.root, 'HEAD', { max: 100, tmp: path.join(r.dir, 'tmp') }), { error: 'too big' });
    const stored = spawnSync('git', ['cat-file', '-e', blob], { cwd: r.root });
    assert.notEqual(stored.status, 0, 'the new file is not in the object store');
    rmSync(path.join(r.root, 'b.bin'));
    // an ignored new file of 5000 bytes does not count
    writeFileSync(path.join(r.root, '.gitignore'), '*.big\n');
    writeFileSync(path.join(r.root, 'x.big'), 'x'.repeat(5000));
    const ok = await buildPatch(r.root, 'HEAD', { max: 1000, tmp: path.join(r.dir, 'tmp') });
    assert.match(ok.bytes?.toString('utf8') ?? '', /a\.bin/);
    assert.doesNotMatch(ok.bytes.toString('utf8'), /x\.big/);
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('buildPatch: no time left (ms 0) → slow, not failed', async () => {
  const r = repo();
  try {
    writeFileSync(path.join(r.root, 'a.bin'), 'a\n');
    assert.deepEqual(await buildPatch(r.root, 'HEAD', { ms: 0, tmp: path.join(r.dir, 'tmp') }), { error: 'slow' });
  } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('gitEnv: no GIT_ key of the caller stays; GIT_TERMINAL_PROMPT=0 and the extra keys are added', () => {
  const env = gitEnv({ GIT_DIR: '/tmp/other.git', GIT_INDEX_FILE: '/tmp/other-index', GIT_WORK_TREE: '/tmp/w', HOME: '/home/ana', PATH: '/bin' },
    { GIT_INDEX_FILE: '/tmp/patch-index' });
  assert.deepEqual(env, { HOME: '/home/ana', PATH: '/bin', GIT_TERMINAL_PROMPT: '0', GIT_INDEX_FILE: '/tmp/patch-index' });
});

test('argsAllowed: the listed options, built-in reporters and relative paths pass; code-loading options, other reporters and paths outside fail', () => {
  for (const o of OFFER_OPTIONS) assert.equal(argsAllowed([o]), true, o);
  assert.equal(argsAllowed([]), true);
  assert.equal(argsAllowed(['--test-name-pattern=a|b', '--test-timeout=60000', '-t', 'my test', 'test/a.test.mjs', 'b.test.mjs::name', 'c.test.mjs:12:3', '--test-reporter=spec']), true);
  for (const bad of [
    '--import=data:text/javascript,1', '--import', '--require=./x.cjs', '-r', '--inspect', '--test-reporter=./evil.mjs',
    '--test-reporter', '--test-reporter-destination=out.txt', '-tfoo', '-t=foo', '--loader=x', '--experimental-loader=x',
    '/etc/x.test.mjs', '../x.test.mjs', 'a/../../x.test.mjs', 'a\\..\\x.test.mjs', '', 'a\0b',
  ]) assert.equal(argsAllowed(['ok.test.mjs', bad]), false, JSON.stringify(bad));
  assert.equal(argsAllowed('x'), false);
  assert.equal(argsAllowed([1]), false);
});

test('remoteOutput and normalizeOrigin: the done lines go, the worker root becomes the root; SSH, a slash, a login, a query', () => {
  const text = `${WROOT}/a.test.mjs ok\n[check-slot] done: exit 3\nlast\n`;
  assert.equal(remoteOutput(text, WROOT, '/home/ana/acme-web', DONE_LINE_RE), '/home/ana/acme-web/a.test.mjs ok\nlast\n');
  assert.equal(remoteOutput(text, WROOT, '/r', /^\[check-slot\] done: exit (\d+)$/gm), '/r/a.test.mjs ok\nlast\n');
  assert.equal(normalizeOrigin('git@github.com:example/claude-config.git'), 'https://github.com/example/claude-config.git');
  assert.equal(normalizeOrigin('https://GitHub.com/example/claude-config/'), 'https://github.com/example/claude-config');
  assert.equal(normalizeOrigin('https://ana:sk-test-0000@github.com/example/claude-config.git'), null);
  assert.equal(normalizeOrigin('https://github.com/example/claude-config.git?x=1'), null);
  assert.equal(normalizeOrigin('http://github.com/example/claude-config.git'), null);
  assert.equal(normalizeOrigin('/srv/git/acme-web.git/'), '/srv/git/acme-web.git');
});

/** Makes a temp git repo with the given files ({ path: text }) committed; `untracked` files are written after the commit. */
function markRepo(files, untracked = {}) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'check-slot-mark-')));
  git(root, 'init', '-q', '-b', 'main');
  const write = (o) => {
    for (const [p, text] of Object.entries(o)) {
      mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
      writeFileSync(path.join(root, p), text);
    }
  };
  write(files);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  write(untracked);
  return root;
}

test('macOnlyOf and markedFiles: no mark → any; the suite rule; the one rule (file, selector, folder, glob, options); the # form; line 11; text around the mark; untracked and ignored; not a repo; a : in a path', async () => {
  const plain = markRepo({ 'a.test.mjs': 'x\n' });
  const root = markRepo({
    'apps/mac/build.test.mjs': MARK + 'x\n',
    'apps/web/web.test.mjs': 'x\n',
    'tools/hash.sh': '#!/bin/sh\n# test-worker: macos-only\n',
    'late.test.mjs': `${'x\n'.repeat(MAC_ONLY_LINES)}${MARK}`,
    'last.test.mjs': `${'x\n'.repeat(MAC_ONLY_LINES - 1)}${MARK}`,
    'inline.test.mjs': "const x = '// test-worker: macos-only';\n",
    'odd:name.test.mjs': `  ${MARK}`,
    '.gitignore': 'ignored/\n',
  }, { 'new/new.test.mjs': MARK, 'ignored/i.test.mjs': MARK });
  const notRepo = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'check-slot-norepo-')));
  try {
    for (const suite of ['full', 'e2e', 'one']) assert.equal(await macOnlyOf(plain, suite, ['a.test.mjs']), 'any', suite);
    assert.deepEqual([...await markedFiles(plain)], []);
    assert.deepEqual([...await markedFiles(root)].sort(), ['apps/mac/build.test.mjs', 'last.test.mjs', 'new/new.test.mjs', 'odd:name.test.mjs', 'tools/hash.sh']);
    assert.equal(MAC_ONLY_RE.test('// test-worker: macos-only'), true);
    assert.equal(MAC_ONLY_RE.test("const x = '// test-worker: macos-only'"), false);
    for (const suite of ['full', 'e2e']) {
      assert.equal(await macOnlyOf(root, suite, []), 'darwin', suite);
      assert.equal(await macOnlyOf(root, suite, ['--test-name-pattern=web']), 'darwin', `${suite} with a filter`);
    }
    const one = (...args) => macOnlyOf(root, 'one', args);
    assert.equal(await one('apps/mac/build.test.mjs'), 'darwin');
    assert.equal(await one('apps/mac/build.test.mjs::builds'), 'darwin');
    assert.equal(await one('apps/mac/build.test.mjs:12'), 'darwin');
    assert.equal(await one('./apps/mac/build.test.mjs'), 'darwin');
    assert.equal(await one('apps/web/web.test.mjs'), 'any');
    assert.equal(await one('apps/mac'), 'darwin', 'the folder of the marked file');
    assert.equal(await one('apps'), 'darwin', 'a parent folder');
    assert.equal(await one('apps/web'), 'any', 'a sibling folder');
    assert.equal(await one('.'), 'darwin');
    assert.equal(await one('apps/*/web.test.mjs'), 'darwin', 'a glob');
    assert.equal(await one('tools/hash.sh'), 'darwin', 'the # form');
    assert.equal(await one('last.test.mjs'), 'darwin', 'the mark in line 10 (the last line that counts)');
    assert.equal(await one('late.test.mjs'), 'any', 'the mark in line 11');
    assert.equal(await one('inline.test.mjs'), 'any', 'the mark inside a line with other text');
    assert.equal(await one('new/new.test.mjs'), 'darwin', 'an untracked, not ignored file');
    assert.equal(await one('ignored/i.test.mjs'), 'any', 'an ignored file');
    assert.equal(await one('odd:name.test.mjs'), 'darwin', 'a path with a : is split right');
    assert.equal(await one('Apps/Mac/build.test.mjs'), 'darwin', 'a path in other case (a Mac opens it)');
    assert.equal(await one('APPS'), 'darwin', 'a folder in other case');
    git(root, 'config', 'grep.column', 'true');
    assert.deepEqual([...await markedFiles(root)].sort(), ['apps/mac/build.test.mjs', 'last.test.mjs', 'new/new.test.mjs', 'odd:name.test.mjs', 'tools/hash.sh'], 'grep.column=true changes nothing');
    assert.equal(MAC_ONLY_RE.test('// test-worker: macos-only\r'), true, 'the CR of a CRLF line, as git grep');
    assert.equal(await one('--test-name-pattern=macos-only', 'apps/web/web.test.mjs'), 'any', 'an option is no path');
    assert.equal(await one('--test-name-pattern', 'apps', 'apps/web/web.test.mjs'), 'darwin', 'the value of an option given as its own argument counts as a path');
    assert.equal(await markedFiles(notRepo), null);
    for (const suite of ['full', 'one']) assert.equal(await macOnlyOf(notRepo, suite, ['a.test.mjs']), 'darwin', suite);
  } finally {
    for (const d of [plain, root, notRepo]) rmSync(d, { recursive: true, force: true });
  }
});

test('the repo\'s own marks: exactly the 5 tracked Mac-only test files have a mark line', async () => {
  const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  // markedFiles also reads untracked files by design; a stray file of a local checkout must not fail this test
  const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' }).split('\0'));
  assert.deepEqual([...await markedFiles(repoRoot)].filter((f) => tracked.has(f)).sort(), [
    'apps/ab-test/test/sampler.test.mjs', 'apps/dashboard/test/restart.test.mjs', 'apps/plans-mac/test/build.test.mjs', 'apps/scout/test/scout.test.mjs', 'test/setup-paths.test.mjs',
  ]);
});

test('the offer os: a one part of a marked file → darwin, of an unmarked file → any; full in a repo with a mark → darwin; 25 paths: part 2 with no mark → any', async () => {
  const r = repo({ files: 25, marked: [1] });
  const files = Array.from({ length: 25 }, (_, i) => `x${i + 1}.test.mjs`);
  let free = hold(r);
  const c = await coordinator();
  try {
    remoteFile(r, c);
    for (const [args, want] of [[['one', 'x1.test.mjs'], 'darwin'], [['one', 'x2.test.mjs'], 'any'], [['full'], 'darwin']]) {
      const before = c.calls.offer.length;
      const w = launch(r, args);
      assert.equal(await w.exit, 0, w.err);
      assert.equal(c.calls.offer.length, before + 1, args.join(' '));
      assert.equal(c.calls.offer.at(-1).os, want, args.join(' '));
    }
    free();
    free = hold(r);
    const c2 = await coordinator({ offer: (b, n) => { if (n === 1) return [200, { state: 'reserved', worker: 'pc' }]; setTimeout(free, 0); return 204; } });
    try {
      remoteFile(r, c2);
      const w = launch(r, ['one', ...files]);
      assert.equal(await w.exit, 0, w.err);
      const o = c2.calls.offer[0];
      assert.deepEqual([o.part, o.parts, o.os], [2, 2, 'any'], 'part 2 holds x21 to x25, none marked');
      const part1 = c2.calls.offer.slice(1).filter((later) => later.part === 1);
      assert.ok(part1.length > 0, 'part 1 was offered after part 2');
      for (const later of part1) assert.equal(later.os, 'darwin', 'part 1 holds the marked x1');
    } finally { await c2.close(); }
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});

test('the offer os: an old check-slot-remote.mjs with no markedFiles or macOnlyOf → darwin, also for an unmarked file', async () => {
  const r = repo();
  const free = hold(r);
  const c = await coordinator();
  try {
    const old = path.join(r.dir, 'old');
    mkdirSync(old);
    copyFileSync(SCRIPT, path.join(old, 'check-slot.mjs'));
    const real = JSON.stringify(new URL(`file://${path.join(SCRIPTS, 'check-slot-remote.mjs')}`).href);
    // an old client: every export of the real one except markedFiles and macOnlyOf
    writeFileSync(path.join(old, 'check-slot-remote.mjs'), `export { OFFER_OPTIONS, argsAllowed, normalizeOrigin, spillable, offerPart, confirmPart, jobState, cancelJob, remoteOutput } from ${real};\n`);
    remoteFile(r, c);
    const w = launch(r, ['one', 'x2.test.mjs'], {}, { script: path.join(old, 'check-slot.mjs') });
    assert.equal(await w.exit, 0, w.err);
    assert.equal(c.calls.offer.length, 1);
    assert.equal(c.calls.offer[0].os, 'darwin', 'no mark reader: the part counts as Mac-only');
  } finally { free(); await c.close(); rmSync(r.dir, { recursive: true, force: true }); }
});
