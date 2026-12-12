import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineRuns, whoOf } from './line-rows.mjs';

const proj = (name, parent = '/tmp/x') => ({
  name, root: `${parent}/${name}`, worktrees: `${parent}/worktrees/${name}`, legacyWorktrees: `${parent}/worktrees`,
});
const same = (p) => p;

test('whoOf: a project root, a worktree folder, a legacy folder, an unknown folder', () => {
  const projects = [proj('acme-web', '/tmp/x'), proj('demo-api', '/tmp/y')];
  assert.deepEqual(whoOf('/tmp/x/acme-web', projects, same), { project: 'acme-web', slug: null });
  assert.deepEqual(whoOf('/tmp/x/worktrees/acme-web/20261212-000000-demo', projects, same),
    { project: 'acme-web', slug: '20261212-000000-demo' });
  assert.deepEqual(whoOf('/tmp/y/worktrees/20261212-000000-old', projects, same),
    { project: 'demo-api', slug: '20261212-000000-old' });
  assert.equal(whoOf('/tmp/z/other', projects, same), null);
  assert.equal(whoOf(null, projects, same), null);
});

test('whoOf: compares the real paths (a registry root with a symlink)', () => {
  const projects = [proj('acme-web', '/tmp/x')];
  const real = (p) => p.replace(/^\/tmp\//, '/private/tmp/');
  assert.deepEqual(whoOf('/private/tmp/x/acme-web', projects, real), { project: 'acme-web', slug: null });
});

test('whoOf: a legacy folder that two projects share gives no project', () => {
  const projects = [proj('acme-web', '/tmp/x'), proj('demo-api', '/tmp/x')];
  assert.equal(whoOf('/tmp/x/worktrees/20261212-000000-old', projects, same), null);
  // a worktree folder of one project still wins over the shared legacy folder
  assert.deepEqual(whoOf('/tmp/x/worktrees/demo-api/s1', projects, same), { project: 'demo-api', slug: 's1' });
});

test('lineRuns: groups by pid and root, in place order, with the wait time only while no part runs', () => {
  const now = 1_000_000_000;
  const root = '/tmp/x/acme-web';
  const tickets = [];
  for (let i = 1; i <= 12; i++) {
    tickets.push({ number: i, pid: 100, state: i <= 4 ? 'run' : 'wait', need: 2, cores: i <= 4 ? 2 : null, part: i, parts: 12,
      suite: 'full', root, at: now - 300_000, project: 'acme-web', slug: null, folder: '~/x/acme-web' });
  }
  tickets.push({ number: 13, pid: 200, state: 'wait', need: 1, cores: null, part: 1, parts: 1, suite: 'one',
    root: '/tmp/y/demo-api', at: now - 72_000, project: 'demo-api', slug: null, folder: '~/y/demo-api' });
  const runs = lineRuns(tickets.reverse(), now);
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[0], { place: 1, project: 'acme-web', slug: null, folder: '~/x/acme-web', suite: 'full', pid: 100,
    parts: 12, running: 4, waiting: 8, cores: 8, need: 2, inLineMs: null });
  assert.deepEqual(runs[1], { place: 2, project: 'demo-api', slug: null, folder: '~/y/demo-api', suite: 'one', pid: 200,
    parts: 1, running: 0, waiting: 1, cores: 0, need: 1, inLineMs: 72_000 });
});

test('lineRuns: parts that ended keep counting in the total of the run (the goal example: runs 5 of 12 parts)', () => {
  const tickets = [];
  // parts 1-3 ended and gave their tickets back; 4-8 run, 9-12 wait
  for (let i = 4; i <= 12; i++) {
    tickets.push({ number: i, pid: 100, state: i <= 8 ? 'run' : 'wait', need: 2, cores: i <= 8 ? 2 : null, part: i,
      parts: 12, suite: 'full', root: '/tmp/x/acme-web', at: 1 });
  }
  const [run] = lineRuns(tickets, 10);
  assert.deepEqual([run.parts, run.running, run.waiting, run.cores], [12, 5, 4, 10]);
  // a ticket with no total (an old wrapper) counts its live tickets
  assert.equal(lineRuns([{ number: 1, pid: 1, state: 'run', root: '/r' }, { number: 2, pid: 1, state: 'wait', root: '/r' }], 10)[0].parts, 2);
});

test('lineRuns: no join time gives no wait time; a run whose parts all run has no need', () => {
  const runs = lineRuns([
    { number: 1, pid: 1, state: 'wait', need: 1, root: null, at: null },
    { number: 2, pid: 2, state: 'run', cores: 3, root: '/r', at: 5 },
    { number: 3, pid: 1, state: 'wait', need: 1, root: '/other', at: 5 },
  ], 10);
  assert.equal(runs.length, 3);
  assert.equal(runs[0].inLineMs, null);
  assert.equal(runs[0].project, null);
  assert.deepEqual([runs[1].waiting, runs[1].need, runs[1].cores, runs[1].inLineMs], [0, null, 3, null]);
  assert.equal(runs[2].inLineMs, 5);
  assert.deepEqual(lineRuns([], 10), []);
});

test('lineRuns: a run whose parts ran and ended shows no wait time (the join time also counts the run time)', () => {
  // parts 1-4 ran and ended; parts 5-12 wait again, with the join time of the start of the run
  const tickets = [];
  for (let i = 5; i <= 12; i++) {
    tickets.push({ number: i, pid: 100, state: 'wait', need: 2, part: i, parts: 12, root: '/tmp/x/acme-web', at: 1_000 });
  }
  const [run] = lineRuns(tickets, 601_000);
  assert.deepEqual([run.parts, run.running, run.waiting, run.inLineMs], [12, 0, 8, null]);
  // all 12 parts still wait: the run never started, so it shows its time in line
  const fresh = [];
  for (let i = 1; i <= 12; i++) fresh.push({ number: i, pid: 100, state: 'wait', need: 2, part: i, parts: 12, root: '/r', at: 1_000 });
  assert.equal(lineRuns(fresh, 601_000)[0].inLineMs, 600_000);
});
