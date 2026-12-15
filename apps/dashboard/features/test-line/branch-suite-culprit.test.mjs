// Unit tests of the culprit search, the follow-up ticket and the suite events of the branch suites (branch-suite.mjs
// with culprit.mjs), with the fake context of branch-suite-helpers.mjs. No test reaches GitHub: gh is a fake.
//
//   node --test apps/dashboard/features/test-line/branch-suite-culprit.test.mjs
import assert from 'node:assert/strict';
import { it, T0, MIN, A, C, setup, red, by, main, gate, until } from './branch-suite-helpers.mjs';
import { markerOf } from './culprit-core.mjs';

const H1 = '1'.repeat(40), H2 = '2'.repeat(40), D = 'd'.repeat(40);
const FILE = 'test/a.test.mjs';
const HISTORY = [{ sha: H1, subject: 'fix: one' }, { sha: H2, subject: 'Invoice filter (#41)' }, { sha: C, subject: 'docs: two' }];
const OFF = { DASH_BRANCH_SUITE: '0' };
const RED_OUT = red([FILE + ':12:1']);
/** A runner: the full run is red on FILE; the flaky check fails too; a culprit run fails from H2 on. */
const redRunner = (seen = []) => by(RED_OUT, (_file, c) => {
  if (!c.culprit) return { code: 1 };
  seen.push(c.head);
  return { code: [H2, C].includes(c.head) ? 1 : 0 };
});
const greenAt = (tip) => ({ v: 1, running: null, branches: { main: { tip, startedAt: T0 - 120 * MIN, endedAt: T0 - 110 * MIN, result: 'green', noted: 'green', green: tip } } });
const redItem = (tip) => ({ type: 'suite-red', branch: 'main', tip, failed: [{ file: FILE, line: 12 }], culprit: [], ticket: null, reason: null });
/** A saved red entry of tip `tip` with a ticket in `state` and the events `pending`. */
const redAt = (tip, ticket, pending) => ({ v: 1, running: null, branches: { main: { tip, startedAt: T0 - 60 * MIN, endedAt: T0 - 50 * MIN,
  result: 'red', noted: 'red', green: A, failed: [{ file: FILE, line: 12 }], flaky: [], counts: { tests: 3, pass: 2, fail: 1, skipped: 0 },
  culprit: [{ file: FILE, sha: H2, pr: 41, title: 'Invoice filter (#41)' }], culpritReason: null, ticket, pending } } });
const creates = (t) => t.calls.gh.filter((g) => g.args[0] === 'issue');

it('green at A → red at C: one culprit search, the likely PR in the notification, one ticket, one suite-red event, in order', async () => {
  const phases = [];
  const seen = [];
  const t = setup({ tips: { main: C }, env: OFF, history: HISTORY, answer: (c) => {
    if (c.culprit) phases.push(t.state().running.phase);
    return redRunner(seen)(c);
  } });
  t.writeState(greenAt(A));
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 202);
  await t.s.idle();
  // one search over A..C: the bisect runs at H1 (pass), then H2 (fail)
  assert.deepEqual(seen, [H1, H2]);
  assert.deepEqual(phases, ['culprit', 'culprit']);
  assert.equal(t.calls.git.filter((g) => g.args[0] === 'rev-list').length, 1);
  const e = main(t);
  assert.deepEqual(e.culprit, [{ file: FILE, sha: H2, pr: 41, title: 'Invoice filter (#41)' }]);
  assert.equal(t.calls.notes.length, 1);
  assert.ok(t.calls.notes[0].message.endsWith('· likely PR #41'), t.calls.notes[0].message);
  assert.equal(creates(t).length, 1);
  assert.deepEqual(e.ticket, { tip: C, state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52' });
  assert.equal(t.calls.events.length, 1);
  assert.equal(t.calls.events[0].type, 'suite-red');
  assert.equal(t.calls.events[0].ticket, 'example/acme-web#52');
  assert.equal(t.calls.events[0].tip, C);
  assert.deepEqual(e.pending, []);
  assert.deepEqual(t.calls.order.filter((x) => x !== 'culprit'), ['note', 'gh label create', 'gh issue create', 'event']);
});

it('each culprit checkout writes a new phaseAt: the second checkout saves the clock of that checkout', async () => {
  const seen = [];
  const at = [];
  const t = setup({ tips: { main: C }, env: OFF, history: HISTORY, answer: (c) => {
    if (c.culprit) {
      at.push(t.state().running.phaseAt);
      // the clock moves on before the next checkout
      t.setNow(T0 + (at.length * 10) * MIN);
    }
    return redRunner(seen)(c);
  } });
  t.writeState(greenAt(A));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(seen, [H1, H2]);
  assert.equal(at[1], T0 + 10 * MIN);
  assert.ok(at[0] < at[1], at.join(' '));
});

it('a suite-red item waits while its ticket is creating; the next tick finds no marker, fails the ticket and sends the event with no ref', async () => {
  let timeout = true;
  const t = setup({ tips: { main: C }, env: OFF, gh: (args) => (args[0] === 'issue' && timeout ? { ok: false, out: 'timed out after 30000 ms' } : null) });
  t.writeState(redAt(C, { tip: C, state: 'todo' }, [redItem(C)]));
  await t.tick();
  assert.equal(creates(t).length, 1);
  assert.equal(main(t).ticket.state, 'creating');
  assert.equal(t.calls.events.length, 0);
  assert.equal(main(t).pending.length, 1);
  timeout = false;
  await t.tick();
  assert.equal(creates(t).length, 1);
  assert.equal(main(t).ticket.state, 'failed');
  assert.deepEqual(t.calls.events.map((x) => [x.type, x.tip, x.ticket]), [['suite-red', C, null]]);
  assert.deepEqual(main(t).pending, []);
});

it('red → red at a new tip: no culprit run, no ticket call, no event; the old culprit, ticket and pending stay', async () => {
  const seen = [];
  const t = setup({ tips: { main: D }, env: OFF, history: HISTORY, answer: redRunner(seen) });
  const ticket = { tip: C, state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52' };
  t.writeState(redAt(C, ticket, []));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(seen, []);
  assert.equal(t.calls.gh.length, 0);
  assert.equal(t.calls.events.length, 0);
  const e = main(t);
  assert.equal(e.tip, D);
  assert.deepEqual(e.culprit, [{ file: FILE, sha: H2, pr: 41, title: 'Invoice filter (#41)' }]);
  assert.deepEqual(e.ticket, ticket);
  assert.deepEqual(e.pending, []);
});

it('red → green: one suite-green event with the ticket ref; the row has no culprit and no ticket; green is the new tip', async () => {
  const t = setup({ tips: { main: D }, env: OFF });
  const ticket = { tip: C, state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52' };
  t.writeState(redAt(C, ticket, []));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(t.calls.events.map((x) => [x.type, x.tip, x.ticket]), [['suite-green', D, 'example/acme-web#52']]);
  assert.equal(main(t).green, D);
  const row = t.s.view(t.ctx.allProjects()).find((r) => r.branch === 'main');
  assert.deepEqual(row.culprit, []);
  assert.equal(row.culpritReason, null);
  assert.equal(row.ticket, null);
});

it('green → green and flaky: no culprit search, no ticket, no event', async () => {
  for (const answer of [null, by(red([FILE + ':12:1']), () => ({ code: 0 }))]) {
    const t = setup({ tips: { main: C }, env: OFF, history: HISTORY, answer });
    t.writeState(greenAt(A));
    await t.s.runNow('acme-web', 'main');
    await t.s.idle();
    assert.ok(['green', 'flaky'].includes(main(t).result));
    assert.equal(t.calls.run.filter((c) => c.culprit).length, 0);
    assert.equal(t.calls.gh.length, 0);
    assert.equal(t.calls.events.length, 0);
    assert.equal(main(t).green, C);
  }
});

it('a failed install in the culprit search saves no install key: the next run installs again', async () => {
  const boot = { stack: { installCmd: 'npm ci', commands: { test: 'node --test', testScoped: 'node --test <file>' } } };
  // the manifest blob differs per commit, so the culprit step at H1 installs; that install fails
  const t = setup({ tips: { main: C }, env: OFF, history: HISTORY, boot,
    git: (_kind, args) => (args[0] === 'rev-parse' && args[1] === 'HEAD:package.json' ? { ok: true, code: 0, out: 'p-' + t.o.head + '\n', err: '' } : null),
    answer: (c) => (c.kind === 'ci' ? { code: c.head === H1 ? 1 : 0 } : redRunner()(c)) });
  t.writeState(greenAt(A));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(t.calls.run.filter((c) => c.kind === 'ci').map((c) => c.head), [C, H1]);
  assert.match(main(t).culprit[0].reason, /^install failed/);
  assert.equal(main(t).installKey, null);
});

it('red with no failed file: no culprit search; the ticket and the event still go, with the reason', async () => {
  const t = setup({ tips: { main: C }, env: OFF, history: HISTORY, answer: by({ code: 1, text: 'ℹ tests 1\nℹ fail 1\n' }) });
  t.writeState(greenAt(A));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.equal(t.calls.run.filter((c) => c.culprit).length, 0);
  assert.equal(creates(t).length, 1);
  assert.equal(t.calls.events.length, 1);
  assert.equal(t.calls.events[0].reason, 'no failed test file found in the output');
  assert.equal(main(t).culpritReason, 'no failed test file found in the output');
});

it('green field: a plan-1 entry with no green searches from its green tip, also after a restart saved it stopped', async () => {
  let t = setup({ tips: { main: C }, env: OFF, history: HISTORY, answer: redRunner() });
  t.writeState({ v: 1, running: null, branches: { main: { tip: A, startedAt: T0 - 120 * MIN, result: 'green' } } });
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(t.calls.git.find((g) => g.args[0] === 'rev-list').args.at(-1), A + '..' + C);
  t = setup({ tips: { main: C }, env: OFF, history: HISTORY, answer: redRunner() });
  t.writeState({ v: 1, running: { branch: 'main', sha: C, phase: 'full', pid: 4321, startedAt: T0 - 30 * MIN },
    branches: { main: { tip: A, startedAt: T0 - 120 * MIN, result: 'green' } } });
  await t.tick();
  assert.equal(main(t).result, 'stopped');
  assert.equal(main(t).green, A);
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(t.calls.git.find((g) => g.args[0] === 'rev-list').args.at(-1), A + '..' + C);
  assert.equal(main(t).culprit[0].sha, H2);
});

it('catch-up after a restart: a todo ticket and a waiting suite-red → one report job, one create, one event; then nothing', async () => {
  const t = setup({ tips: { main: C }, env: OFF });
  t.writeState(redAt(C, { tip: C, state: 'todo' }, [redItem(C)]));
  await t.tick();
  assert.equal(creates(t).length, 1);
  assert.deepEqual(t.calls.events.map((x) => [x.type, x.ticket]), [['suite-red', 'example/acme-web#52']]);
  assert.equal(main(t).ticket.state, 'made');
  assert.equal(t.state().running, null);
  await t.tick();
  assert.equal(creates(t).length, 1);
  assert.equal(t.calls.events.length, 1);
  assert.equal(t.fulls().length, 0);
});

it('catch-up after a crash in the create: the marker finds the issue (no create); with no hit the ticket fails and the event has no ref', async () => {
  const marker = markerOf('acme-web', 'main', C);
  let t = setup({ tips: { main: C }, env: OFF, gh: (args) => (args[0] === 'api'
    ? { ok: true, out: JSON.stringify([{ url: 'https://github.com/example/acme-web/issues/52', body: marker, association: 'OWNER' }]) } : null) });
  t.writeState(redAt(C, { tip: C, state: 'creating', at: 'x' }, [redItem(C)]));
  await t.tick();
  assert.equal(creates(t).length, 0);
  assert.equal(main(t).ticket.ref, 'example/acme-web#52');
  assert.deepEqual(t.calls.events.map((x) => x.ticket), ['example/acme-web#52']);
  t = setup({ tips: { main: C }, env: OFF });
  t.writeState(redAt(C, { tip: C, state: 'creating', at: 'x' }, [redItem(C)]));
  await t.tick();
  assert.equal(creates(t).length, 0);
  assert.equal(main(t).ticket.state, 'failed');
  assert.ok(main(t).ticket.error.startsWith('the create result is not known'));
  assert.deepEqual(t.calls.events.map((x) => x.ticket), [null]);
});

it('catch-up: runs with DASH_BRANCH_SUITE=0; no full suite starts while a report job runs; a blocking recovery stops it', async () => {
  // suite on: a due branch waits while the report job runs
  const g = gate();
  let t = setup({ tips: { main: D }, gh: async (args) => { if (args[0] === 'issue') await g.p; return null; } });
  t.writeState(redAt(C, { tip: C, state: 'todo' }, [redItem(C)]));
  await t.s.suiteTick(t.ctx.allProjects(), new Map());
  await until(() => creates(t).length === 1);
  await t.s.suiteTick(t.ctx.allProjects(), new Map());
  assert.equal(t.fulls().length, 0);
  g.open();
  await t.s.idle();
  assert.equal(t.calls.events.length, 1);
  await t.tick();
  assert.equal(t.fulls().length, 1);
  // a live leftover run blocks the recovery, so no catch-up runs
  t = setup({ tips: { main: C }, env: OFF });
  const st = redAt(C, { tip: C, state: 'todo' }, [redItem(C)]);
  st.running = { branch: 'main', sha: C, phase: 'full', pid: 4321, startedAt: T0 - 5 * MIN };
  t.writeState(st);
  t.alive.add(4321);
  await t.tick();
  assert.equal(t.calls.gh.length, 0);
  assert.equal(t.calls.events.length, 0);
});

it('a report job and Run now: 202 queued, the branch is not running in the view, the run starts when the report ends', async () => {
  const g = gate();
  const t = setup({ tips: { main: C }, env: OFF, gh: async (args) => { if (args[0] === 'issue') await g.p; return null; } });
  t.writeState(redAt(A, { tip: A, state: 'todo' }, [redItem(A)]));
  await t.s.suiteTick(t.ctx.allProjects(), new Map());
  await until(() => creates(t).length === 1);
  const r = await t.s.runNow('acme-web', 'main');
  assert.deepEqual([r.code, r.body.queued], [202, true]);
  const row = t.s.view(t.ctx.allProjects()).find((x) => x.branch === 'main');
  assert.equal(row.running, false);
  assert.equal(row.queued, true);
  assert.equal(t.fulls().length, 0);
  g.open();
  await t.s.idle();
  assert.equal(t.fulls().length, 1);
});

it('lost lock before the record: the creating write fails → no gh call, the ticket stays todo', async () => {
  const t = setup({ tips: { main: C }, env: OFF, lockAfter: 1 });
  t.writeState(redAt(C, { tip: C, state: 'todo' }, [redItem(C)]));
  await t.tick();
  assert.equal(t.calls.gh.length, 0);
  assert.deepEqual(main(t).ticket, { tip: C, state: 'todo' });
  assert.equal(t.calls.events.length, 0);
});

it('lost lock before an event: the write that removes the item fails → no addEvents call; the item stays', async () => {
  // writes: 1 the creating record, 2 the made ticket, 3 the removal of the item
  const t = setup({ tips: { main: C }, env: OFF, lockAfter: 3 });
  t.writeState(redAt(C, { tip: C, state: 'todo' }, [redItem(C)]));
  await t.tick();
  assert.equal(creates(t).length, 1);
  assert.equal(main(t).ticket.state, 'made');
  assert.equal(t.calls.events.length, 0);
  assert.equal(main(t).pending.length, 1);
});

it('a failed report, then a run that turns green: the todo ticket fails; the red event (no ref) goes, then the green event', async () => {
  const t = setup({ tips: { main: D }, env: OFF });
  t.writeState(redAt(C, { tip: C, state: 'todo' }, [redItem(C)]));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.deepEqual(main(t).ticket, { tip: C, state: 'failed', error: 'green again before the ticket was written' });
  assert.equal(creates(t).length, 0);
  assert.deepEqual(t.calls.events.map((x) => [x.type, x.tip, x.ticket]), [['suite-red', C, null], ['suite-green', D, null]]);
  assert.deepEqual(t.calls.events[0].failed, [{ file: FILE, line: 12 }]);
  assert.deepEqual(main(t).pending, []);
});

it('a turn to green keeps a creating ticket: the marker search finds the issue, no create; both events name it', async () => {
  const marker = markerOf('acme-web', 'main', C);
  const t = setup({ tips: { main: D }, env: OFF, gh: (args) => (args[0] === 'api'
    ? { ok: true, out: JSON.stringify([{ url: 'https://github.com/example/acme-web/issues/52', body: marker, association: 'OWNER' }]) } : null) });
  t.writeState(redAt(C, { tip: C, state: 'creating', at: 'x' }, [redItem(C)]));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  // a todo ticket fails on a turn to green; a creating one may exist on GitHub, so it is looked up, never failed blind
  assert.equal(main(t).result, 'green');
  assert.equal(creates(t).length, 0);
  assert.equal(main(t).ticket.state, 'made');
  assert.equal(main(t).ticket.ref, 'example/acme-web#52');
  assert.deepEqual(t.calls.events.map((x) => [x.type, x.tip, x.ticket]),
    [['suite-red', C, 'example/acme-web#52'], ['suite-green', D, 'example/acme-web#52']]);
  assert.deepEqual(main(t).pending, []);
});

it('green → green clears an old culprit and culpritReason; the ticket and the waiting events stay, nothing is sent', async () => {
  const t = setup({ tips: { main: C }, env: OFF });
  const ticket = { tip: A, state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52' };
  const waiting = [{ type: 'suite-green', branch: 'main', tip: A, ticket: 'example/acme-web#52' }];
  const st = greenAt(A);
  Object.assign(st.branches.main, { culprit: [{ file: FILE, sha: H2, pr: 41, title: 'Invoice filter (#41)' }], culpritReason: 'x', ticket, pending: waiting });
  t.writeState(st);
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  const e = main(t);
  assert.deepEqual([e.result, e.tip, e.green], ['green', C, C]);
  assert.deepEqual(e.culprit, []);
  assert.equal(e.culpritReason, null);
  assert.deepEqual(e.ticket, ticket);
  assert.deepEqual(e.pending, waiting);
  assert.equal(t.calls.gh.length, 0);
  assert.equal(t.calls.events.length, 0);
});

it('a waiting green event, then a new red turn: the green event keeps the ticket of its own red turn, the red event gets the new one', async () => {
  const t = setup({ tips: { main: D }, env: OFF });
  const green = { type: 'suite-green', branch: 'main', tip: C, ticket: 'example/acme-web#50' };
  t.writeState(redAt(D, { tip: D, state: 'todo' }, [green, redItem(D)]));
  await t.tick();
  assert.equal(creates(t).length, 1);
  assert.deepEqual(t.calls.events.map((x) => [x.type, x.tip, x.ticket]),
    [['suite-green', C, 'example/acme-web#50'], ['suite-red', D, 'example/acme-web#52']]);
  assert.deepEqual(main(t).pending, []);
});

it('restart during a culprit checkout: phaseAt 1 minute ago blocks; 6 minutes ago with no live PID saves stopped', async () => {
  const st = (phaseAt) => ({ v: 1, running: { branch: 'main', sha: C, phase: 'culprit', pid: null, startedAt: T0 - 31 * MIN, phaseAt },
    branches: { main: { tip: A, result: 'green', noted: 'green', green: A } } });
  let t = setup({ tips: { main: C }, env: OFF });
  t.writeState(st(T0 - MIN));
  await t.tick();
  assert.ok(t.state().running);
  assert.equal((await t.s.runNow('acme-web', 'main')).code, 409);
  t = setup({ tips: { main: C }, env: OFF });
  t.writeState(st(T0 - 6 * MIN));
  await t.tick();
  assert.equal(t.state().running, null);
  assert.equal(main(t).result, 'stopped');
});

it('a red turn with no Test (one file) command: no culprit run, culpritReason names it; the ticket and the event still go', async () => {
  const t = setup({ tips: { main: C }, env: OFF, history: HISTORY, boot: { stack: { commands: { test: 'node --test', testScoped: '' } } }, answer: redRunner() });
  t.writeState(greenAt(A));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.equal(t.calls.run.filter((c) => c.culprit).length, 0);
  assert.equal(main(t).culpritReason, 'no Test (one file) command: no culprit search');
  assert.equal(creates(t).length, 1);
  assert.equal(t.calls.events.length, 1);
});

it('a throwing addEvents keeps the result and the ticket, removes the item (lost, not repeated) and logs', async (tt) => {
  const logs = [];
  tt.mock.method(console, 'log', (m) => logs.push(String(m)));
  const t = setup({ tips: { main: C }, env: OFF, eventsThrow: true });
  t.writeState(redAt(C, { tip: C, state: 'todo' }, [redItem(C)]));
  await t.tick();
  assert.equal(t.calls.events.length, 1);
  assert.equal(main(t).ticket.state, 'made');
  assert.deepEqual(main(t).pending, []);
  assert.ok(logs.some((l) => l.includes('event not sent')), logs.join('\n'));
  await t.tick();
  assert.equal(t.calls.events.length, 1);
});

it('a project with no group: the event still goes to addEvents', async () => {
  const t = setup({ tips: { main: C }, env: OFF, group: null });
  t.writeState(redAt(C, { tip: C, state: 'todo' }, [redItem(C)]));
  await t.tick();
  assert.equal(t.calls.events.length, 1);
});

it('view: a red row has culprit with the PR URL, culpritReason and ticket; a green row has [], null and null', async () => {
  const t = setup({ tips: { main: C }, env: OFF });
  const ticket = { tip: C, state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52' };
  const st = redAt(C, ticket, []);
  st.branches.main.culprit.push({ file: 'test/b.test.mjs', reason: 'not searched (only the first 3 files are)' });
  st.branches.main.culpritReason = 'x';
  st.branches['sprint/lang-demo'] = { tip: A, result: 'green', noted: 'green', culprit: [{ file: FILE, sha: H2, pr: 41 }], ticket };
  t.writeState(st);
  const rows = t.s.view(t.ctx.allProjects());
  const r = rows.find((x) => x.branch === 'main'), g = rows.find((x) => x.branch === 'sprint/lang-demo');
  assert.equal(r.culprit[0].url, 'https://github.com/example/acme-web/pull/41');
  assert.equal(r.culprit[1].url, null);
  assert.equal(r.culpritReason, 'x');
  assert.deepEqual(r.ticket, { state: 'made', url: 'https://github.com/example/acme-web/issues/52', ref: 'example/acme-web#52', error: null });
  assert.deepEqual([g.culprit, g.culpritReason, g.ticket], [[], null, null]);
  // no GitHub repo: no PR URL
  const t2 = setup({ tips: { main: C }, env: OFF, issuesUrl: null });
  t2.writeState(redAt(C, ticket, []));
  assert.equal(t2.s.view(t2.ctx.allProjects())[0].culprit[0].url, null);
});

it('the plan-1 case: green and red at the same tip A gives no merge to search and no likely PR', async () => {
  const t = setup({ tips: { main: A }, env: OFF, answer: by(red([FILE + ':12:1']), () => ({ code: 1 })) });
  t.writeState(greenAt(A));
  await t.s.runNow('acme-web', 'main');
  await t.s.idle();
  assert.equal(t.calls.notes[0].message, '1 fail: test/a.test.mjs:12');
  assert.ok(main(t).culpritReason.endsWith('no merge to search'));
});
