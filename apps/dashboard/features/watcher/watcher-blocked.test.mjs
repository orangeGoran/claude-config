// Server tests of a blocked pipeline run (docs/plans-dashboard.md, "Pipeline modes and run reports" and "Alerts"):
// a permission block and a lost session ring "run blocked" with the reason and the next step, a lost session rings once
// per PID (also after a restart), an old lost session rings nothing, a busy chat on a lost run gives a running event with
// lostChat, and a run that a usage limit stopped is not blocked.
// The run logs and the run reports are files that the test writes; the lost sessions are child PIDs that the test stops.
//
//   node .claude/scripts/check-slot.mjs one apps/dashboard/features/watcher/watcher-blocked.test.mjs
import { test } from 'node:test';
import { assert, writeFileSync, existsSync, readFileSync, utimesSync, path, makeRepo, register, unregister, report, settle,
  tick, quiet, events, ofType, watchJson, notes, plan, liveHelper, startServer, envFor, freePort, stop, extraServers,
  mkdirSync, tmp, bin, port, post, stateDir } from './watcher-helpers.mjs';

const MIN = 60 * 1000;
const two = (n) => String(n).padStart(2, '0');
// local time as the launcher writes it: 2026-12-16 10:00:00
const localTime = (d = new Date()) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' '
  + two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds());
const plans = (...slugs) => Object.fromEntries(slugs.map((s) => [s, '# Plan: ' + s + '\n\n## Goal\n\nDo it.\n']));
const reportFile = (root, slug) => path.join(root, '.plans', 'auto-runs', slug + '.md');
/** Writes the run report of `slug` with the status `status`, the Outcome line `outcome` and the launcher's session line of `pid`. */
const pidReport = (root, slug, status, pid, outcome = 'running') =>
  report(root, slug, status, '\n- **Outcome**: ' + outcome + '\n\n## Timeline\n\n- ' + localTime() + ' — pipeline session started (pid ' + pid + ')\n');
/** Sets the modify time of the run report of `slug` to `ms` ms ago. */
const age = (root, slug, ms) => { const t = new Date(Date.now() - ms); utimesSync(reportFile(root, slug), t, t); };
/** Writes a run log of one Claude session whose last result line has `lines` (extra stream-json objects before it). */
const writeLog = (root, slug, lines) => writeFileSync(path.join(root, '.plans', 'auto-runs', slug + '.log'),
  [{ type: 'system', subtype: 'init', session_id: 's1' }, ...lines].map((o) => JSON.stringify(o)).join('\n') + '\n');
/** Stops the child `c` by its PID and waits for its exit. */
const kill = async (c) => {
  if (c.exitCode != null || c.signalCode != null) return;
  const gone = new Promise((r) => c.once('exit', r));
  try { process.kill(c.pid, 'SIGKILL'); } catch {}
  await gone;
};
const outcomeEvents = async (name, slug, p = port) => ofType(await events(name, p), 'run-outcome').filter((e) => e.slug === slug);
const linesOf = (list, name, slug) => list.filter((l) => l.includes('-title ' + name + ' · ') && l.includes('?sel=' + name + '%2F' + slug));
// a PID that is never alive (above the PID range of macOS and Linux)
const NEVER = 2147483646;

test('blocked run: a permission block rings run blocked with the reason and the next step', async () => {
  const root = makeRepo('blk-perm', { plans: plans('a') });
  try {
    report(root, 'a', 'RUNNING');
    register([{ name: 'blk-perm', root }]);
    await settle(() => watchJson('blk-perm')?.outcomes?.a, 'the first tick');
    writeLog(root, 'a', [{ type: 'result', subtype: 'success', is_error: false, permission_denials: [
      { tool_name: 'Bash', tool_input: { command: 'git submodule update --init' } }] }]);
    report(root, 'a', 'BLOCKED: permission denied for git submodule update');
    const ev = await settle(async () => (await outcomeEvents('blk-perm', 'a')).find((e) => e.outcome === 'failed'), 'the failed event');
    assert.equal(ev.blocked?.kind, 'permission');
    assert.equal(ev.blocked.reason, 'permission denied for git submodule update; last denied: Bash: git');
    const lines = await settle(() => { const l = linesOf(notes(), 'blk-perm', 'a'); return l.length && l; }, 'the notification');
    assert.equal(lines.length, 1);
    assert.match(lines[0], /-title blk-perm · run blocked -subtitle a -message permission denied for git submodule update; last denied: Bash: git\. Next: Add an allow rule/);
  } finally { unregister(['blk-perm']); }
});

test('blocked run: FAILED to BLOCKED rings run blocked once; a blocked run that stays blocked rings nothing', async () => {
  const root = makeRepo('blk-f2b', { plans: plans('a') });
  try {
    report(root, 'a', 'FAILED: test');
    register([{ name: 'blk-f2b', root }]);
    await settle(() => watchJson('blk-f2b')?.outcomes?.a, 'the first tick');
    writeLog(root, 'a', [{ type: 'result', subtype: 'success', is_error: false, permission_denials: [
      { tool_name: 'Bash', tool_input: { command: 'git submodule update --init' } }] }]);
    report(root, 'a', 'BLOCKED: permission denied for git submodule update');
    const ev = await settle(async () => (await outcomeEvents('blk-f2b', 'a')).find((e) => e.blocked), 'the blocked event');
    assert.equal(ev.previous, 'failed');
    assert.equal(ev.blocked.kind, 'permission');
    const lines = await settle(() => { const l = linesOf(notes(), 'blk-f2b', 'a'); return l.length && l; }, 'the notification');
    assert.equal(lines.length, 1);
    assert.match(lines[0], /-title blk-f2b · run blocked -subtitle a -message permission denied for git submodule update/);
    // another BLOCKED text: the saved entry was blocked, so no second notification
    report(root, 'a', 'BLOCKED: permission denied for git submodule update --init');
    const ev2 = await settle(async () => (await outcomeEvents('blk-f2b', 'a')).find((e) => e.previousBlocked), 'the second blocked event');
    assert.equal(ev2.previousBlocked, 'permission');
    await quiet();
    assert.equal(linesOf(notes(), 'blk-f2b', 'a').length, 1);
  } finally { unregister(['blk-f2b']); }
});

test('blocked run: a busy chat on a lost run makes it running again; the event carries lostChat and rings nothing', async () => {
  const root = makeRepo('blk-chat', { plans: plans('a') });
  mkdirSync(path.join(stateDir('blk-chat'), 'ask'), { recursive: true });
  writeFileSync(path.join(stateDir('blk-chat'), 'ask', 'a.json'), JSON.stringify({ root: true }));
  try {
    pidReport(root, 'a', 'RUNNING', NEVER);
    age(root, 'a', 2 * MIN);
    register([{ name: 'blk-chat', root }]);
    await settle(async () => (await plan('blk-chat', 'a')).run?.blocked, 'the lost run');
    await settle(() => watchJson('blk-chat')?.outcomes?.a?.outcome === 'failed', 'the saved failed outcome');
    const before = linesOf(notes(), 'blk-chat', 'a').length;
    assert.deepEqual(await post('/api/chat/send', { project: 'blk-chat', slug: 'a', text: 'look at it' }), { ok: true });
    const ev = await settle(async () => (await outcomeEvents('blk-chat', 'a')).find((e) => e.outcome === 'running'), 'the running event');
    assert.equal(ev.previous, 'failed');
    assert.equal(ev.lostChat, true, 'the conductor skips it (conductorSkips)');
    const row = (await plan('blk-chat', 'a')).run;
    assert.equal(row.outcome, 'running');
    assert.equal('lostChat' in row, false, '/api/state does not send it');
    await quiet();
    assert.equal(linesOf(notes(), 'blk-chat', 'a').length, before, 'a running event rings nothing');
  } finally {
    await post('/api/chat/stop', { project: 'blk-chat', slug: 'a' });
    unregister(['blk-chat']);
  }
});

test('blocked run: a lost session turns blocked and rings once; a live launcher and a report Outcome that is not running stay', async () => {
  const root = makeRepo('blk-lost', { plans: plans('a', 'b', 'c') });
  const ca = liveHelper(), cb = liveHelper();
  try {
    pidReport(root, 'a', 'RUNNING', ca.pid);
    pidReport(root, 'b', 'RUNNING', cb.pid);
    pidReport(root, 'c', 'RUNNING', NEVER, 'failed');
    age(root, 'b', 2 * MIN);
    age(root, 'c', 2 * MIN);
    register([{ name: 'blk-lost', root }]);
    await settle(() => watchJson('blk-lost')?.outcomes?.a, 'the first tick');
    const a0 = (await plan('blk-lost', 'a')).run;
    assert.equal(a0.outcome, 'running');
    assert.equal(a0.blocked, undefined);
    await kill(ca);
    age(root, 'a', 2 * MIN);
    const a = await settle(async () => { const r = (await plan('blk-lost', 'a')).run; return r.blocked && r; }, 'the lost run');
    assert.match(a.status, /^BLOCKED: lost session — the run process \(pid \d+\) is gone; Resume$/);
    assert.equal(a.outcome, 'failed');
    assert.equal(a.blocked.kind, 'lost');
    assert.equal(a.blocked.pid, ca.pid);
    const lines = await settle(() => { const l = linesOf(notes(), 'blk-lost', 'a'); return l.length && l; }, 'the notification');
    assert.match(lines[0], /-title blk-lost · run blocked -subtitle a -message the run process \(pid \d+\) is gone; the report said RUNNING\. Next: Resume the run\./);
    assert.equal((await outcomeEvents('blk-lost', 'a')).filter((e) => e.blocked).length, 1);
    await tick();
    await quiet();
    assert.equal(linesOf(notes(), 'blk-lost', 'a').length, 1, 'one notification');
    // b: the launcher is alive between two sessions; c: its own Outcome line says failed (a chat moved the status on)
    const b = (await plan('blk-lost', 'b')).run, c = (await plan('blk-lost', 'c')).run;
    assert.equal(b.outcome, 'running');
    assert.equal(b.blocked, undefined);
    assert.equal(c.blocked, undefined);
    assert.equal(c.status, 'RUNNING');
    // the report file does not change
    assert.match(readFileSync(reportFile(root, 'a'), 'utf8'), /^## Status: RUNNING$/m);
    assert.equal(watchJson('blk-lost').lostRung.a, ca.pid);
    // a resumed launcher that died before the watcher saw it running: a new lost PID rings once more, though the
    // outcome was failed already
    pidReport(root, 'a', 'RUNNING', NEVER);
    age(root, 'a', 2 * MIN);
    const lines2 = await settle(() => { const l = linesOf(notes(), 'blk-lost', 'a'); return l.length === 2 && l; }, 'the new PID notification');
    assert.match(lines2[1], new RegExp('-title blk-lost · run blocked -subtitle a -message the run process \\(pid ' + NEVER + '\\) is gone'));
    const ev2 = (await outcomeEvents('blk-lost', 'a')).filter((e) => e.blocked).at(-1);
    assert.equal(ev2.previous, 'failed');
    assert.equal(ev2.blocked.pid, NEVER);
    assert.notEqual(ev2.blocked.repeat, true);
    await tick();
    await quiet();
    assert.equal(linesOf(notes(), 'blk-lost', 'a').length, 2, 'one notification per PID');
    // a new session (another PID) removes the mark, so a later lost session with the old PID (PID reuse) rings again
    assert.equal(watchJson('blk-lost').lostRung.a, NEVER);
    pidReport(root, 'a', 'RUNNING', cb.pid);
    await settle(() => watchJson('blk-lost')?.lostRung && watchJson('blk-lost').lostRung.a === undefined, 'the mark goes at a new session');
  } finally {
    unregister(['blk-lost']);
    await kill(ca); await kill(cb);
  }
});

test('blocked run: a lost session that flips back does not ring again, also after a restart', async () => {
  const name = 'blk-flip';
  const h = path.join(tmp, name + '-home'), log = path.join(tmp, name + '-notify.log');
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  const root = makeRepo(name, { plans: plans('a') });
  const extra = { DASH_NO_NOTIFY: '', DASH_NOTIFIER: path.join(bin, 'notifier'), NOTIFY_LOG: log };
  const own = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : []);
  const ca = liveHelper();
  let s = null;
  try {
    register([{ name, root }], h);
    let p = await freePort();
    s = await startServer(envFor(h, p, await freePort(), extra));
    extraServers.push(s);
    pidReport(root, 'a', 'RUNNING', ca.pid);
    await settle(() => watchJson(name, h)?.outcomes?.a, 'the first tick', undefined, p);
    await kill(ca);
    age(root, 'a', 2 * MIN);
    await settle(() => linesOf(own(), name, 'a').length === 1, 'the first notification', undefined, p);
    // flip: a report under 60 s old is running again, then lost again with the same PID
    const count = async (o) => (await outcomeEvents(name, 'a', p)).filter((e) => e.outcome === o).length;
    const flip = async () => {
      const [r0, f0] = [await count('running'), await count('failed')];
      age(root, 'a', 0);
      await settle(async () => await count('running') === r0 + 1, 'running again', undefined, p);
      age(root, 'a', 2 * MIN);
      return settle(async () => { const l = (await outcomeEvents(name, 'a', p)).filter((e) => e.outcome === 'failed'); return l.length === f0 + 1 && l.at(-1); }, 'lost again', undefined, p);
    };
    const again = await flip();
    assert.equal(again.blocked?.repeat, true);
    assert.equal(watchJson(name, h).lostRung.a, ca.pid);
    await quiet();
    assert.equal(linesOf(own(), name, 'a').length, 1, 'no second notification for the same PID');
    // a restart on the same HOME keeps the mark
    await stop(s);
    p = await freePort();
    s = await startServer(envFor(h, p, await freePort(), extra));
    extraServers.push(s);
    await tick(p);
    const third = await flip();
    assert.equal(third.blocked?.repeat, true);
    await quiet();
    assert.equal(linesOf(own(), name, 'a').length, 1, 'the mark survived the restart');
  } finally {
    unregister([name], h);
    await kill(ca);
    await stop(s);
  }
});

test('blocked run: an old lost session writes the event and rings nothing', async () => {
  const root = makeRepo('blk-old', { plans: plans('a') });
  const ca = liveHelper();
  try {
    pidReport(root, 'a', 'RUNNING', ca.pid);
    register([{ name: 'blk-old', root }]);
    await settle(() => watchJson('blk-old')?.outcomes?.a, 'the first tick');
    await kill(ca);
    age(root, 'a', 25 * 60 * MIN);
    const ev = await settle(async () => (await outcomeEvents('blk-old', 'a')).find((e) => e.outcome === 'failed'), 'the event');
    assert.equal(ev.blocked?.kind, 'lost');
    assert.equal(ev.blocked.old, true);
    await tick();
    await quiet();
    assert.deepEqual(linesOf(notes(), 'blk-old', 'a'), []);
  } finally {
    unregister(['blk-old']);
    await kill(ca);
  }
});

test('blocked run: a run that a usage limit stopped is not blocked', async () => {
  const root = makeRepo('blk-limit', { plans: plans('a') });
  try {
    report(root, 'a', 'RUNNING');
    register([{ name: 'blk-limit', root }]);
    await settle(() => watchJson('blk-limit')?.outcomes?.a, 'the first tick');
    // the shape of writeLog() of watcher-limit-resume.test.mjs; the reset 3 days ahead, so no auto-resume starts
    writeLog(root, 'a', [
      { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: Math.floor((Date.now() + 3 * 24 * 60 * MIN) / 1000) } },
      { type: 'result', subtype: 'error_during_execution', is_error: true, result: 'stopped' }]);
    report(root, 'a', 'ENDED — session exited before finishing; Resume', '\n- **Outcome**: failed\n');
    const ev = await settle(async () => (await outcomeEvents('blk-limit', 'a')).find((e) => e.outcome === 'failed'), 'the failed event');
    assert.equal(ev.blocked, undefined);
    const run = (await plan('blk-limit', 'a')).run;
    assert.ok(run.limitStop, 'the limit stop is known');
    assert.equal(run.blocked, undefined);
    const lines = await settle(() => { const l = linesOf(notes(), 'blk-limit', 'a'); return l.length && l; }, 'the notification');
    assert.match(lines[0], /-title blk-limit · run failed /);
  } finally { unregister(['blk-limit']); }
});
