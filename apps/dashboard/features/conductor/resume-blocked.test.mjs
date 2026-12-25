// dash resume of a blocked or failed run: the conductor gets it to its PR without the owner, and it can not loop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askPoRoutes, ASK_PO_NEEDS } from './ask-po.mjs';
import { stopOf, ownerOnly, restartHold, RESTART, diagnosisOf, triesOf, addTry, clearTries, restartWaits } from '../../core/resume-blocked.mjs';
import { ledgerText } from './ledger-text.mjs';

const REPORT = '# Run\n\n## Status: BLOCKED — browser test (port 3101 is in use)\n\n## Diagnosis\n\nThe port is in use.\n\n## File map\n\n- x\n';
/** The project acme with the blocked run s1; `run` changes the run of its plan row, `o` changes the server context. */
const world = (t, run = {}, o = {}) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'resume-blocked-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const proj = { name: 'acme', group: 'g', hasPipeline: true, root, plansDir: path.join(root, '.plans'), autoRunsDir: path.join(root, 'runs'), stateDir: path.join(root, 'state') };
  for (const d of [proj.plansDir, proj.autoRunsDir, path.join(root, 'wt', 's1')]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(proj.plansDir, 's1.md'), '# Plan\n');
  const file = path.join(proj.autoRunsDir, 's1.md');
  writeFileSync(file, REPORT);
  const meta = {}, line = [], started = [], chats = new Map();
  let ticks = 0;
  const row = { status: 'BLOCKED — browser test (port 3101 is in use)', outcome: 'failed', blocked: { kind: 'blocked', reason: 'browser test (port 3101 is in use)' }, ...run };
  const ctx = {
    ...Object.fromEntries(ASK_PO_NEEDS.map((k) => [k, () => { throw new Error('unexpected ' + k); }])),
    safeName: (s) => /^[\w.-]+$/.test(String(s)), projByName: (n) => (n === 'acme' ? proj : null), redact: (s) => s,
    conductorNow: () => ({ ownsConductors: () => true, sprintBaseHold: () => null }), sprintsNow: () => ({ mergeWait: () => null }),
    chats, parkedWorking: () => false, loadMeta: () => meta, worktreeOf: (_p, slug) => path.join(root, 'wt', slug),
    listPlans: async () => [{ slug: 's1', run: row }], queueOn: () => true,
    launchNow: () => ({
      pause: { reason: () => null, load: () => ({ runs: line }), add: (project, slug) => line.push({ project, slug }) }, queueTick: () => { ticks++; },
      quotaHoldNow: () => null, RESUME_BUSY: {}, resumeRun: async (_p, slug, _m, before) => { const s = before(); if (s) return { busy: 'stop', output: s }; started.push(slug); return { ok: true }; },
    }), ...o,
  };
  const api = askPoRoutes(ctx);
  return { proj, meta, line, started, chats, row, report: () => readFileSync(file, 'utf8'), ticks: () => ticks, resume: (b = {}) => api.conductorResume({ project: 'acme', slug: 's1', ...b }) };
};

test('stopOf: the kinds that can resume; not a limit stop, a running run or a finished one', () => {
  assert.deepEqual(stopOf({ blocked: { kind: 'lost', reason: 'gone' } }), { kind: 'lost', reason: 'gone' });
  assert.deepEqual(stopOf({ status: 'FAILED: unit tests', outcome: 'failed' }), { kind: 'failed', reason: 'unit tests' });
  for (const r of [null, { status: 'RUNNING', outcome: 'running' }, { status: 'PR OPEN — x', outcome: 'needs-you' }, { status: 'FAILED: x', outcome: 'failed', limitStop: {} }]) assert.equal(stopOf(r), null);
});

test('diagnosisOf: the last Diagnosis section only', () => {
  assert.equal(diagnosisOf(REPORT), 'The port is in use.');
  assert.equal(diagnosisOf(REPORT + '\n## Diagnosis\n\nSecond.\n'), 'Second.');
  assert.equal(diagnosisOf('# Run\n'), '');
});

test('a blocked run goes into the launch line once, with the note in its report', async (t) => {
  const w = world(t);
  assert.deepEqual(await w.resume({ note: 'Use port\n3103' }), { code: 200, body: { ok: true, slug: 's1', queued: true } });
  assert.deepEqual(w.line, [{ project: 'acme', slug: 's1' }]);
  assert.equal(w.ticks(), 1);
  assert.match(w.report(), /^- 20\d\d-\d\d-\d\d \d\d:\d\d:\d\d — conductor decision for this resume \(follow it\): Use port 3103$/m);
  assert.deepEqual(await w.resume(), { code: 200, body: { ok: false, output: 'the resume waits in the launch line already' } });
  assert.equal(triesOf(w.proj, 's1').length, 1, 'a refused call is no try');
});

test('with the launch line off, the run resumes at once', async (t) => {
  const w = world(t, {}, { queueOn: () => false });
  assert.deepEqual(await w.resume(), { code: 200, body: { ok: true, slug: 's1', queued: false } });
  assert.deepEqual(w.started, ['s1']);
});

test('--why reads the stop and changes nothing', async (t) => {
  const w = world(t);
  assert.deepEqual(await w.resume({ why: true }), { code: 200, body: { ok: true, slug: 's1', kind: 'blocked', reason: 'browser test (port 3101 is in use)', diagnosis: 'The port is in use.', tries: 0, owner: null } });
  assert.equal(w.report(), REPORT);
  assert.deepEqual(w.line, []);
});

test('the same reason 2 times, or 5 resumes, goes to the owner; the resume of the owner starts the count again', async (t) => {
  const w = world(t);
  const again = async () => { w.line.length = 0; return w.resume(); };
  await again(); await again();
  const r = await again();
  assert.equal(r.code, 409);
  assert.match(r.body.error, /2 times and it stopped for the same reason: tell the owner/);
  assert.deepEqual(w.line, []);
  // another number in the reason is the same cause; another cause is a new one
  assert.match(ownerOnly({ kind: 'blocked', reason: 'browser test (port 3105 is in use)' }, triesOf(w.proj, 's1')), /same reason/);
  assert.equal(ownerOnly({ kind: 'blocked', reason: 'gh pr create failed' }, triesOf(w.proj, 's1')), null);
  for (const reason of ['a', 'b', 'c']) addTry(w.proj, 's1', { kind: 'blocked', reason });
  assert.match(ownerOnly({ kind: 'lost', reason: 'x' }, triesOf(w.proj, 's1')), /resumed it 5 times: tell the owner/);
  clearTries(w.proj, 's1');
  assert.equal((await again()).body.ok, true);
});

test('what only the owner can resume, and the holds, are refused; nothing is written', async (t) => {
  const cases = [
    [{ blocked: { kind: 'permission', reason: 'denied' } }, /waits for a permission: tell the owner/],
    [{ blocked: { kind: 'blocked', reason: 'pilot pause — do not resume' } }, /do not resume: tell the owner/],
    [{ blocked: null, limitStop: { at: 1 } }, /usage limit/],
    [{ blocked: null, status: 'RUNNING', outcome: 'running' }, /not blocked: RUNNING/],
  ];
  for (const [run, re] of cases) {
    const w = world(t, run), r = await w.resume({ note: 'x' });
    assert.equal(r.code, 409); assert.match(r.body.error, re);
    assert.equal(w.report(), REPORT); assert.deepEqual(w.line, []);
  }
  const held = world(t); held.meta.s1 = { hold: true };
  assert.deepEqual(await held.resume(), { code: 409, body: { error: 'held by you' } });
  const chat = world(t); chat.chats.set('acme/s1', { busy: true, waits: new Map(), bg: new Map() });
  assert.equal((await chat.resume()).body.ok, false);
  const merge = world(t, {}, { sprintsNow: () => ({ mergeWait: () => 'waits for the merge' }) });
  assert.deepEqual(await merge.resume(), { code: 409, body: { error: 'waits for the merge' } });
  assert.deepEqual([...held.line, ...chat.line, ...merge.line], []);
  for (const note of ['', 7, 'x'.repeat(1001)]) assert.equal((await world(t).resume({ note })).code, 400);
});

test('restartHold: a stopped plan with no PR starts again; a PR, a live run, an open parent PR or a third try does not', () => {
  const row = { run: { status: 'BLOCKED: x', outcome: 'failed', blocked: { kind: 'blocked', reason: 'x' } }, live: false, launch: null };
  const hold = (o = {}) => restartHold({ row, slug: 's1', prs: {}, waits: null, tries: [], ...o });
  const pr = (number, state) => ({ number, state });
  assert.equal(hold(), null);
  assert.equal(hold({ row: { run: null } }), null, 'no report is left');
  assert.equal(hold({ row: { run: { status: 'CLEANED — worktree and branch removed 2026-12-25', outcome: 'running' } } }), null);
  assert.match(hold({ row: { run: { status: 'CLEANED — shipped in #3, worktree and branch removed', outcome: 'running' } } }), /has a run already/);
  assert.match(hold({ row: { run: { status: 'COMMITTED — READY TO PUSH', outcome: 'needs-you' } } }), /has a run already/);
  assert.match(hold({ row: { ...row, live: true } }), /has a run already/);
  assert.match(hold({ row: { ...row, launch: { state: 'queued' } } }), /has a run already/);
  assert.equal(hold({ row: { ...row, launch: { state: 'failed' } } }), null, 'a failed launch is no run');
  assert.equal(hold({ prs: { 'auto/s1': pr(12, 'MERGED') } }), 'the plan has PR #12 (MERGED)');
  assert.match(hold({ prs: null }), /cannot be read now/);
  assert.equal(hold({ waits: [{ stackedOn: 7 }], prs: { 'auto/p': pr(7, 'OPEN') } }), 'PR #7 is not merged yet');
  assert.equal(hold({ waits: [{ stackedOn: 7 }], prs: { 'auto/p': pr(7, 'MERGED') } }), null);
  const cause = 'restart:started again';
  assert.equal(RESTART.kind + ':' + RESTART.reason, cause);
  assert.match(hold({ tries: [{ cause }, { cause }] }), /2 times .*tell the owner/);
});

test('restartWaits: a stopped plan with changed or open Waits for lines is checked again; a plan that cannot start again is not', () => {
  const row = { run: { status: 'BLOCKED: x', outcome: 'failed', blocked: { kind: 'blocked', reason: 'x' } }, live: false, worktree: false, pr: null, launch: null };
  const conds = [{ text: 'b merged' }], old = [{ text: 'a merged', met: true }];
  const check = (o = {}) => restartWaits({ row, rec: { state: 'started' }, conds, saved: old, ...o });
  assert.equal(check(), true, 'the lines changed');
  assert.equal(check({ saved: undefined }), true, 'no saved check');
  assert.equal(check({ rec: undefined }), true, 'started by hand');
  assert.equal(check({ saved: [{ text: 'b merged', met: false }] }), true, 'the new line is still open');
  assert.equal(check({ saved: [{ text: 'b merged', met: true }] }), false, 'checked and met');
  assert.equal(check({ row: { ...row, launch: { state: 'failed' } } }), true, 'a failed resume is no run');
  assert.equal(check({ row: { ...row, run: null } }), true, 'no report is left');
  for (const o of [{ live: true }, { worktree: true }, { pr: { number: 3 } }, { launch: { state: 'queued' } }, { run: { status: 'RUNNING', outcome: 'running' } }])
    assert.equal(check({ row: { ...row, ...o } }), false, JSON.stringify(o));
  for (const state of ['pending', 'failed']) assert.equal(check({ rec: { state } }), false, state);
});

test('dash ledger names the block of a stopped run', () => {
  const plans = [{ project: 'acme', slug: 's1', step: 'failed', blocked: { kind: 'blocked', reason: 'port 3101 is in use' } }];
  assert.ok(ledgerText({ group: 'g', chain: { tickets: [{ key: 'acme#1', plans }], untracked: [] } }).includes('  acme s1 failed, blocked (blocked): port 3101 is in use'));
});
