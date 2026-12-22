// Unit tests of apps/dashboard/features/sprints/sprint-merge.mjs, the merge of the base branch into a sprint branch.
// A fake server context over a temporary folder, fake git calls and a fake script runner; one case runs a real child.
//
//   node --test apps/dashboard/features/sprints/sprint-merge.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sprintMerge, childRunner } from './sprint-merge.mjs';
import { sprintText, parseSprint } from './sprints.mjs';

const DIRS = [];
after(() => { for (const d of DIRS) rmSync(d, { recursive: true, force: true }); });

const MH = 'MERGE_HEAD';
const BASE_TIP = 'b'.repeat(40);
const SPRINT_TIP = 'c'.repeat(40);

/**
 * A fake context: group acme with the pipeline repos acme-api and acme-web (base main), sprint demo (long, active).
 * `git` answers each git call as `git(kind, where, args)` (where: the project name, or `wt:<project>` in a worktree);
 * a missing answer is a good empty answer. `script` is the fake runner's answer.
 */
const setup = ({ git = () => null, script = { stdout: 'RESULT: pushed\n', timedOut: false }, lock = true, status = 'active', projects = ['acme-api', 'acme-web'] } = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sprint-merge-'));
  DIRS.push(dir);
  const calls = { git: [], run: [], events: [], notes: [], fence: 0, logs: [] };
  const busy = new Map();
  const where = (p) => {
    const rel = path.relative(dir, p);
    return rel.startsWith('wt' + path.sep) ? 'wt:' + rel.split(path.sep)[1] : rel.split(path.sep)[1];
  };
  const gitCall = (kind) => async (at, args) => {
    const w = where(at);
    calls.git.push({ kind, at: w, args });
    const r = git(kind, w, args);
    if (r) return r;
    if (args[0] === 'rev-parse' && args.includes(MH)) return { ok: false, code: 1, out: '', err: '' };
    if (args[0] === 'rev-parse' && args[1] === 'refs/remotes/origin/main') return { ok: true, code: 0, out: BASE_TIP + '\n', err: '' };
    if (args[0] === 'rev-parse' && args[1] === 'refs/remotes/origin/sprint/demo') return { ok: true, code: 0, out: SPRINT_TIP + '\n', err: '' };
    if (args[0] === 'rev-list') return { ok: true, code: 0, out: '0\n', err: '' };
    if (args[0] === 'branch' && args[1] === '--show-current') return { ok: true, code: 0, out: 'sprint/demo\n', err: '' };
    if (args[0] === 'rev-parse' && args.includes('--git-common-dir')) return { ok: true, code: 0, out: path.join(dir, 'common') + '\n', err: '' };
    return { ok: true, code: 0, out: '', err: '' };
  };
  const ctx = {
    ENV: {}, DASH_REPO: '/repo',
    ledgerNow: () => ({ LEDGER_DIR: path.join(dir, 'groups') }),
    loadJson: (f, fb) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return fb; } },
    holdsLock: () => lock,
    fence: () => { calls.fence++; },
    tilde: (p) => p.replace(dir, '~'),
    worktreeOf: (p, slug) => path.join(dir, 'wt', p.name, slug),
    pidAlive: (pid) => pid === 4242,
    pipelineBase: () => 'main',
    allProjects: () => projects.map((name) => ({ name, group: 'acme', hasPipeline: true, root: path.join(dir, 'repos', name) })),
    groupChatProj: (g) => ({ name: 'group:' + g, group: g }),
    addEvents: (proj, list) => calls.events.push(...list),
    canNotify: () => true,
    mutedNow: () => false,
    notifyMac: (voice, parts) => calls.notes.push(parts),
    dashPushNow: () => ({ busyOf: (r) => busy.get(r) || { push: false, pulls: 0 }, busySet: (r, v) => busy.set(r, v) }),
    gitIn: gitCall('gitIn'),
    gitRaw: gitCall('gitRaw'),
  };
  const sprints = [{ name: 'demo', sprint: { ...parseSprint(sprintText({ name: 'demo', goal: 'Demo', deadline: '2027-01-30 12:00', tickets: ['#41 Language'], priority: 1, kind: 'long' })), status } }];
  let runAnswer = script;
  const run = async (s, base, wt, ms) => { calls.run.push({ s, base, wt: where(wt), ms }); return typeof runAnswer === 'function' ? runAnswer() : runAnswer; };
  const m = sprintMerge(ctx, { load: () => sprints, run });
  // an existing worktree folder for each repo: the plain path of most cases (no root lock, no worktree add)
  for (const p of projects) mkdirSync(path.join(dir, 'wt', p, 'sprint-demo'), { recursive: true });
  const stateFile = path.join(dir, 'groups', 'acme', 'sprint-merge.json');
  const state = () => { try { return JSON.parse(readFileSync(stateFile, 'utf8')); } catch { return null; } };
  const writeState = (s) => { mkdirSync(path.dirname(stateFile), { recursive: true }); writeFileSync(stateFile, JSON.stringify(s)); };
  const projOf = (name) => ctx.allProjects().find((p) => p.name === name);
  return { dir, ctx, calls, m, state, writeState, projOf, busy, sprints, setRun: (a) => { runAnswer = a; } };
};
const aborts = (calls) => calls.git.filter((c) => c.args[0] === 'merge' && c.args[1] === '--abort').length;
const mergeHeadThere = (files) => (kind, w, args) => {
  if (!w.startsWith('wt:')) return null;
  if (args[0] === 'rev-parse' && args.includes(MH)) return { ok: true, code: 0, out: 'f'.repeat(40), err: '' };
  if (args[0] === 'diff') return { ok: true, code: 0, out: files.join('\n') + '\n', err: '' };
  return null;
};

test('mergeRepo: RESULT pushed gives pushed, saves baseTip, clears noted, and sends no event; up-to-date too', async () => {
  const t = setup();
  t.writeState({ demo: { 'acme-api': { result: 'conflicts', noted: 'conflicts:x:a.ts', planTry: 5 } } });
  const r = await t.m.mergeRepo('acme', 'demo', t.projOf('acme-api'), 'command');
  assert.equal(r.result, 'pushed');
  const e = t.state().demo['acme-api'];
  assert.equal(e.result, 'pushed');
  assert.equal(e.baseTip, BASE_TIP);
  assert.equal(e.noted, undefined);
  assert.equal(e.planTry, 5);
  assert.match(e.day, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(t.calls.run, [{ s: path.join('/repo', 'skills/merge-parent/merge-parent.mjs'), base: 'main', wt: 'wt:acme-api', ms: 600000 }]);
  assert.deepEqual(t.calls.events, []);
  t.setRun({ stdout: 'Already up to date.\nRESULT: up-to-date\n', timedOut: false });
  assert.equal((await t.m.mergeRepo('acme', 'demo', t.projOf('acme-api'), 'daily')).result, 'up-to-date');
  assert.deepEqual(t.calls.events, []);
  assert.ok(t.calls.fence >= 2);
});

test('mergeRepo: a conflict gives conflicts with the files, one abort, one event and one notification; the same again gives none', async () => {
  const s = afterRun(['src/i18n.ts', 'README.md'], 'Conflicts (2)\nRESULT: conflicts\n');
  const m = s.m;
  const r = await m.mergeRepo('acme', 'demo', s.projOf('acme-web'), 'command');
  assert.deepEqual(r.files, ['src/i18n.ts', 'README.md']);
  assert.equal(r.result, 'conflicts');
  assert.equal(aborts(s.calls), 1);
  assert.equal(s.state().demo['acme-web'].noted, 'conflicts:' + SPRINT_TIP + ':README.md,src/i18n.ts');
  assert.equal(s.calls.events.length, 1);
  assert.deepEqual(s.calls.events[0], { type: 'sprint-merge-conflict', sprint: 'demo', repo: 'acme-web', base: 'main',
    files: ['src/i18n.ts', 'README.md'], worktree: '~/wt/acme-web/sprint-demo' });
  assert.equal(s.calls.notes.length, 1);
  s.calls.run.length = 0;
  await m.mergeRepo('acme', 'demo', s.projOf('acme-web'), 'command');
  assert.equal(s.calls.events.length, 1);
});

/** A setup whose worktree has MERGE_HEAD after the runner ran, with `files`, and an abort that works when `abortOk`. */
const afterRun = (files, stdout, { abortOk = true, timedOut = false } = {}) => {
  const s = setup();
  const orig = s.ctx.gitRaw, origIn = s.ctx.gitIn;
  s.ctx.gitRaw = async (at, args) => {
    if (s.calls.run.length && args[0] === 'rev-parse' && args.includes(MH)) { s.calls.git.push({ kind: 'gitRaw', at: 'wt', args }); return { ok: true, code: 0, out: 'f', err: '' }; }
    if (s.calls.run.length && args[0] === 'diff') return { ok: true, code: 0, out: files.join('\n'), err: '' };
    return orig(at, args);
  };
  s.ctx.gitIn = async (at, args) => {
    if (args[0] === 'merge' && args[1] === '--abort') { s.calls.git.push({ kind: 'gitIn', at: 'wt', args }); return { ok: abortOk, code: abortOk ? 0 : 1, out: '', err: '' }; }
    return origIn(at, args);
  };
  const m = sprintMerge(s.ctx, { load: () => s.sprints, run: async () => { s.calls.run.push(1); return { stdout, timedOut }; } });
  return { ...s, m };
};

test('mergeRepo: the word is read also when the child exited with 2 (only the RESULT line counts)', async () => {
  const s = afterRun(['src/i18n.ts'], 'STOP: x\nRESULT: conflicts\n');
  assert.equal((await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command')).result, 'conflicts');
});

test('mergeRepo: a failed abort gives stopped with the not-clean text', async () => {
  const s = afterRun(['src/i18n.ts'], 'RESULT: conflicts\n', { abortOk: false });
  const r = await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(r.result, 'stopped');
  assert.equal(r.reason, '~/wt/acme-api/sprint-demo is not clean: the merge abort failed');
  assert.equal(s.calls.events[0].type, 'sprint-merge-stopped');
});

test('mergeRepo: RESULT stopped with MERGE_HEAD and no files gives stopped and one abort', async () => {
  const s = afterRun([], 'STOP: version\nRESULT: stopped\n');
  const r = await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(r.result, 'stopped');
  assert.equal(r.reason, 'the merge script stopped; run /merge-parent main in ~/wt/acme-api/sprint-demo to see why');
  assert.equal(aborts(s.calls), 1);
});

test('mergeRepo: RESULT conflicts with no conflict file gives stopped, not conflicts', async () => {
  const s = afterRun([], 'RESULT: conflicts\n');
  assert.equal((await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command')).result, 'stopped');
});

test('mergeRepo: a runner timeout gives stopped, and an abort when MERGE_HEAD is there', async () => {
  const s = afterRun(['a.ts'], 'RESULT: conflicts\n', { timedOut: true });
  const r = await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(r.result, 'stopped');
  assert.equal(aborts(s.calls), 1);
  const plain = setup({ script: { stdout: '', timedOut: true } });
  assert.equal((await plain.m.mergeRepo('acme', 'demo', plain.projOf('acme-api'), 'command')).result, 'stopped');
  assert.equal(aborts(plain.calls), 0);
});

test('mergeRepo: an open merge, changes or unpushed commits before the run give stopped with no runner call', async () => {
  const open = setup({ git: mergeHeadThere(['a.ts']) });
  const r = await open.m.mergeRepo('acme', 'demo', open.projOf('acme-api'), 'command');
  assert.equal(r.reason, 'a merge is open in ~/wt/acme-api/sprint-demo: finish it with /merge-parent --finish or git merge --abort, then run dash sprint-merge');
  assert.equal(aborts(open.calls), 0);
  const dirty = setup({ git: (k, w, args) => (w.startsWith('wt:') && args[0] === 'status' ? { ok: true, code: 0, out: ' M a.ts\n', err: '' } : null) });
  assert.equal((await dirty.m.mergeRepo('acme', 'demo', dirty.projOf('acme-api'), 'command')).reason,
    '~/wt/acme-api/sprint-demo has changes: commit or drop them, then run dash sprint-merge');
  // edited files inside a submodule are not a change: git leaves them out only with this flag
  const sub = setup({ git: (k, w, args) => (w.startsWith('wt:') && args[0] === 'status' && !args.includes('--ignore-submodules=dirty') ? { ok: true, code: 0, out: ' M contracts\n', err: '' } : null) });
  assert.equal((await sub.m.mergeRepo('acme', 'demo', sub.projOf('acme-api'), 'command')).result, 'pushed');
  const ahead = setup({ git: (k, w, args) => (w.startsWith('wt:') && args[0] === 'rev-list' ? { ok: true, code: 0, out: '1\n', err: '' } : null) });
  const a = await ahead.m.mergeRepo('acme', 'demo', ahead.projOf('acme-api'), 'command');
  assert.equal(a.reason, '~/wt/acme-api/sprint-demo has commits that are not on origin/sprint/demo: push them or drop them, then run dash sprint-merge');
  assert.equal(ahead.calls.events[0].type, 'sprint-merge-stopped');
  for (const x of [open, dirty, ahead]) assert.deepEqual(x.calls.run, []);
});

test('mergeRepo: a left index.lock in the sprint worktree gives stopped with its own text and no runner call (F6)', async () => {
  const s = setup({ git: (k, w, args) => (w.startsWith('wt:') && args[0] === 'rev-parse' && args.includes('--git-path') ? { ok: true, code: 0, out: 'gitdir/index.lock\n', err: '' } : null) });
  const r1 = await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(r1.result, 'pushed');
  const lockDir = path.join(s.dir, 'wt', 'acme-api', 'sprint-demo', 'gitdir');
  mkdirSync(lockDir, { recursive: true });
  writeFileSync(path.join(lockDir, 'index.lock'), '');
  s.calls.run.length = 0;
  const r = await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(r.result, 'stopped');
  assert.equal(r.reason, '~/wt/acme-api/sprint-demo has a left index.lock (a killed git run): remove it when no git runs there, then run dash sprint-merge');
  assert.deepEqual(s.calls.run, []);
});

test('mergeRepo: a missing origin branch or a folder that is not the sprint worktree gives stopped', async () => {
  const gone = setup({ git: (k, w, args) => (args[0] === 'ls-remote' ? { ok: false, code: 2, out: '', err: '' } : null) });
  assert.equal((await gone.m.mergeRepo('acme', 'demo', gone.projOf('acme-api'), 'command')).reason, 'origin/sprint/demo is missing: run dash sprint-branch');
  const other = setup({ git: (k, w, args) => (args[0] === 'branch' ? { ok: true, code: 0, out: 'main\n', err: '' } : null) });
  assert.equal((await other.m.mergeRepo('acme', 'demo', other.projOf('acme-api'), 'command')).reason, '~/wt/acme-api/sprint-demo is not the sprint worktree of acme-api');
  for (const x of [gone, other]) assert.deepEqual(x.calls.run, []);
  // F3: the missing branch of a just confirmed sprint is saved, but sends no event and keeps the saved problem key
  assert.deepEqual(gone.calls.events, []);
  assert.deepEqual(gone.calls.notes, []);
  assert.equal(gone.state().demo['acme-api'].result, 'stopped');
  assert.equal(gone.state().demo['acme-api'].reason, 'origin/sprint/demo is missing: run dash sprint-branch');
  assert.equal(other.calls.events.length, 1);
  const kept = setup({ git: (k, w, args) => (args[0] === 'ls-remote' ? { ok: false, code: 2, out: '', err: '' } : null) });
  kept.writeState({ demo: { 'acme-api': { result: 'conflicts', noted: 'conflicts:x:a.ts' } } });
  await kept.m.mergeRepo('acme', 'demo', kept.projOf('acme-api'), 'daily');
  assert.equal(kept.state().demo['acme-api'].noted, 'conflicts:x:a.ts');
  assert.deepEqual(kept.calls.events, []);
});

test('mergeRepo: a folder on the sprint branch whose git common dir is another repo is not the sprint worktree (D3)', async () => {
  const s = setup({ git: (k, w, args) => (w.startsWith('wt:') && args.includes('--git-common-dir')
    ? { ok: true, code: 0, out: '/elsewhere/.git\n', err: '' } : null) });
  const r = await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(r.result, 'stopped');
  assert.equal(r.reason, '~/wt/acme-api/sprint-demo is not the sprint worktree of acme-api');
  assert.deepEqual(s.calls.run, []);
});

test('mergeRepo: a missing folder is made under the root lock with worktree add -B; a local branch with own commits stops', async () => {
  const s = setup();
  rmSync(path.join(s.dir, 'wt', 'acme-api', 'sprint-demo'), { recursive: true });
  const r = await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(r.result, 'pushed');
  const root = s.calls.git.filter((c) => c.at === 'acme-api').map((c) => c.args.join(' '));
  assert.ok(root.includes('worktree prune'));
  assert.ok(root.includes('worktree add -B sprint/demo ' + path.join(s.dir, 'wt', 'acme-api', 'sprint-demo') + ' refs/remotes/origin/sprint/demo'));
  assert.equal(s.busy.get(path.join(s.dir, 'repos', 'acme-api')).push, false);
  const own = setup({ git: (k, w, args) => (args[0] === 'merge-base' ? { ok: false, code: 1, out: '', err: '' } : null) });
  rmSync(path.join(own.dir, 'wt', 'acme-api', 'sprint-demo'), { recursive: true });
  const o = await own.m.mergeRepo('acme', 'demo', own.projOf('acme-api'), 'command');
  assert.equal(o.reason, 'the local branch sprint/demo of acme-api has commits that are not on origin');
  assert.equal(own.calls.git.some((c) => c.args[0] === 'worktree' && c.args[1] === 'add'), false);
});

test('mergeRepo: a busy root lock with a missing folder gives no result and no state write; the next call tries again', async () => {
  const s = setup();
  rmSync(path.join(s.dir, 'wt', 'acme-api', 'sprint-demo'), { recursive: true });
  const root = path.join(s.dir, 'repos', 'acme-api');
  s.busy.set(root, { push: true, pulls: 0 });
  assert.deepEqual(await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'daily'), { busy: true });
  assert.equal(s.state(), null);
  assert.deepEqual(s.calls.run, []);
  assert.equal(existsSync(path.join(s.dir, 'wt', 'acme-api', 'sprint-demo.merge-lock')), false);
  s.busy.set(root, { push: false, pulls: 0 });
  assert.equal((await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'daily')).result, 'pushed');
});

test('mergeRepo: a worktree lock of a live PID blocks; one of a dead PID is taken and removed after the run', async () => {
  const s = setup();
  const lock = path.join(s.dir, 'wt', 'acme-api', 'sprint-demo.merge-lock');
  writeFileSync(lock, JSON.stringify({ pid: 4242, at: 'x' }));
  assert.deepEqual(await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command'), { busy: true });
  assert.deepEqual(s.calls.run, []);
  assert.equal(s.state(), null);
  writeFileSync(lock, JSON.stringify({ pid: 999999, at: 'x' }));
  let during = null;
  s.setRun(() => { during = JSON.parse(readFileSync(lock, 'utf8')).pid; return { stdout: 'RESULT: pushed\n', timedOut: false }; });
  assert.equal((await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command')).result, 'pushed');
  assert.equal(during, process.pid);
  assert.equal(existsSync(lock), false);
});

test('mergeRepo: another dashboard that takes a stale worktree lock first keeps it; this one does not run', async () => {
  const s = setup();
  const lock = path.join(s.dir, 'wt', 'acme-api', 'sprint-demo.merge-lock');
  writeFileSync(lock, JSON.stringify({ pid: 999999, at: 'x' }));
  const fresh = JSON.stringify({ pid: 4242, at: 'y' });
  // between this dashboard's read of the dead PID and its reclaim, the other dashboard removes the stale lock and takes it
  s.ctx.pidAlive = (pid) => { if (pid === 999999) { rmSync(lock); writeFileSync(lock, fresh); } return pid === 4242; };
  assert.deepEqual(await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command'), { busy: true });
  assert.deepEqual(s.calls.run, []);
  assert.equal(readFileSync(lock, 'utf8'), fresh, "the other dashboard's lock is back in place");
  assert.equal(existsSync(lock + '.stale.' + process.pid), false);
});

test('mergeRepo: two calls for the same repo give one runner call; two repos that end together both land in the state file', async () => {
  const s = setup();
  let release;
  const gate = new Promise((res) => { release = res; });
  s.setRun(async () => { await gate; return { stdout: 'RESULT: pushed\n', timedOut: false }; });
  const a = s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'daily');
  const b = s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(a, b);
  const c = s.m.mergeRepo('acme', 'demo', s.projOf('acme-web'), 'daily');
  await new Promise((res) => setTimeout(res, 20));
  release();
  await Promise.all([a, c]);
  assert.equal(s.calls.run.length, 2);
  assert.deepEqual(Object.keys(s.state().demo).sort(), ['acme-api', 'acme-web']);
  assert.equal(s.state().demo['acme-web'].result, 'pushed');
});

test('mergeRepo: the lock names the script child; a lock of a dead dashboard whose child still runs blocks', async () => {
  const s = setup();
  const lock = path.join(s.dir, 'wt', 'acme-api', 'sprint-demo.merge-lock');
  let during = null;
  const m = sprintMerge(s.ctx, { load: () => s.sprints, run: async (sc, base, wt, ms, onSpawn) => {
    onSpawn(5151);
    during = JSON.parse(readFileSync(lock, 'utf8'));
    return { stdout: 'RESULT: pushed\n', timedOut: false };
  } });
  assert.equal((await m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command')).result, 'pushed');
  assert.equal(during.pid, process.pid);
  assert.equal(during.child, 5151);
  assert.equal(existsSync(lock), false);
  // a restart: the old dashboard (999999) is gone, its detached script child (4242) still runs
  writeFileSync(lock, JSON.stringify({ pid: 999999, child: 4242, at: 'x' }));
  assert.deepEqual(await m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command'), { busy: true });
  // the child ended too: the lock is stale and taken
  writeFileSync(lock, JSON.stringify({ pid: 999999, child: 999998, at: 'x' }));
  assert.equal((await m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command')).result, 'pushed');
});

test('mergeRepo: two sprints of one repo root merge one after the other, also from two chains', async () => {
  const s = setup();
  s.sprints.push({ name: 'other', sprint: { ...s.sprints[0].sprint } });
  const releases = [];
  s.setRun(() => new Promise((res) => releases.push(() => res({ stdout: 'RESULT: pushed\n', timedOut: false }))));
  const a = s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'daily');
  const b = s.m.mergeRepo('acme', 'other', s.projOf('acme-api'), 'plan');
  for (let i = 0; i < 100 && !s.calls.run.length; i++) await new Promise((res) => setTimeout(res, 10));
  await new Promise((res) => setTimeout(res, 30));
  assert.equal(s.calls.run.length, 1, 'the second merge of the repo waits');
  releases[0]();
  await a;
  for (let i = 0; i < 100 && s.calls.run.length < 2; i++) await new Promise((res) => setTimeout(res, 10));
  assert.equal(s.calls.run.length, 2);
  releases[1]();
  assert.equal((await b).result, 'pushed');
});

test('mergeRepo: a merge that throws saves its day (and the plan try), so the next tick does not try again', async () => {
  const s = setup();
  s.ctx.gitRaw = async () => { throw new Error('git is gone'); };
  const log = console.log;
  console.log = () => {};
  try { assert.deepEqual(await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'plan'), { failed: true }); }
  finally { console.log = log; }
  const e = s.state().demo['acme-api'];
  assert.match(e.day, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(typeof e.planTry, 'number');
  assert.equal(e.result, undefined);
});

test('mergeRepo: with no watcher lock nothing is written and no event goes out', async () => {
  const s = setup({ lock: false, git: mergeHeadThere(['a.ts']) });
  await s.m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');
  assert.equal(s.state(), null);
  assert.deepEqual(s.calls.events, []);
});

test('a merge session holds its sprint worktree: no server merge starts there, the other repo merges', async () => {
  const s = setup();
  const m = sprintMerge(s.ctx, { load: () => s.sprints, held: (g, n, p) => p === 'acme-web', run: async () => { s.calls.run.push(1); return { stdout: 'RESULT: pushed\n', timedOut: false }; } });
  assert.deepEqual(m.mergeSprint('acme', 'demo', 'command'), { started: ['acme-api'], running: [], sessions: ['acme-web'] });
  assert.deepEqual(await m.mergeRepo('acme', 'demo', s.projOf('acme-web'), 'daily'), { busy: true });
  await m.mergeRepo('acme', 'demo', s.projOf('acme-api'), 'command');   // the running merge is reused
  assert.equal(s.calls.run.length, 1);
  assert.equal(s.state().demo['acme-web'], undefined, 'the held merge writes no state');
});

test('mergeSprint: starts each repo once and gives started and running at once', async () => {
  const s = setup();
  const first = s.m.mergeSprint('acme', 'demo', 'command');
  assert.deepEqual(first, { started: ['acme-api', 'acme-web'], running: [], sessions: [] });
  assert.deepEqual(s.m.mergeSprint('acme', 'demo', 'command'), { started: [], running: ['acme-api', 'acme-web'], sessions: [] });
  for (let i = 0; i < 100 && !(s.state() && s.state().demo && s.state().demo['acme-web'] && s.state().demo['acme-web'].result); i++) await new Promise((res) => setTimeout(res, 10));
  assert.equal(s.calls.run.length, 2);
  assert.equal(s.m.lastOf('acme', 'demo')['acme-api'].result, 'pushed');
});

test('mergeSprint: a repo that waits in the chain does not start when the sprint ends during the run before it (D7)', async () => {
  const s = setup();
  let release;
  const gate = new Promise((res) => { release = res; });
  s.setRun(async () => { await gate; return { stdout: 'RESULT: pushed\n', timedOut: false }; });
  s.m.mergeSprint('acme', 'demo', 'command');
  for (let i = 0; i < 100 && !s.calls.run.length; i++) await new Promise((res) => setTimeout(res, 10));
  assert.deepEqual(s.calls.run.map((r) => r.wt), ['wt:acme-api']);
  // the owner ends the sprint while acme-api runs: that run finishes, acme-web never starts
  s.sprints[0].sprint.status = 'ended';
  release();
  for (let i = 0; i < 100 && !(s.state() && s.state().demo && s.state().demo['acme-api'] && s.state().demo['acme-api'].result); i++) await new Promise((res) => setTimeout(res, 10));
  await new Promise((res) => setTimeout(res, 50));
  assert.equal(s.state().demo['acme-api'].result, 'pushed');
  assert.deepEqual(s.calls.run.map((r) => r.wt), ['wt:acme-api']);
  assert.equal(s.state().demo['acme-web'], undefined, 'no day and no result for the repo that did not start');
  assert.equal(existsSync(path.join(s.dir, 'wt', 'acme-web', 'sprint-demo.merge-lock')), false);
  assert.deepEqual(await s.m.mergeRepo('acme', 'demo', s.projOf('acme-web'), 'command'), { ended: true });
  assert.deepEqual(s.calls.events, []);
});

test('mergeTick: a due repo merges once a day; an ended or short sprint never merges', async () => {
  const s = setup();
  const day = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const today = day.getFullYear() + '-' + p(day.getMonth() + 1) + '-' + p(day.getDate());
  s.writeState({ demo: { 'acme-web': { day: today, result: 'pushed' } } });
  s.m.mergeTick('acme', new Map());
  for (let i = 0; i < 100 && !(s.state().demo['acme-api'] && s.state().demo['acme-api'].result); i++) await new Promise((res) => setTimeout(res, 10));
  assert.deepEqual(s.calls.run.map((r) => r.wt), ['wt:acme-api']);
  s.m.mergeTick('acme', new Map());
  await new Promise((res) => setTimeout(res, 30));
  assert.equal(s.calls.run.length, 1);
  const ended = setup({ status: 'ended' });
  ended.m.mergeTick('acme', new Map());
  await new Promise((res) => setTimeout(res, 30));
  assert.deepEqual(ended.calls.run, []);
  const short = setup();
  short.sprints[0].sprint.kind = 'short';
  short.m.mergeTick('acme', new Map());
  await new Promise((res) => setTimeout(res, 30));
  assert.deepEqual(short.calls.run, []);
  // the daily merge runs for an active sprint only: a paused sprint gets no daily merge
  const paused = setup({ status: 'paused' });
  paused.m.mergeTick('acme', new Map());
  await new Promise((res) => setTimeout(res, 30));
  assert.deepEqual(paused.calls.run, []);
});

test('mergeRepo: a base tip that moved after the merge (not in the sprint HEAD) is not saved as baseTip', async () => {
  // a dash push in the main checkout moved origin/main to BASE_TIP after the script merged an older tip
  const t = setup({ git: (kind, w, args) => (w.startsWith('wt:') && args[0] === 'merge-base' && args[2] === BASE_TIP ? { ok: false, code: 1, out: '', err: '' } : null) });
  t.writeState({ demo: { 'acme-api': { result: 'pushed', baseTip: 'old' } } });
  assert.equal((await t.m.mergeRepo('acme', 'demo', t.projOf('acme-api'), 'daily')).result, 'pushed');
  const e = t.state().demo['acme-api'];
  assert.equal(e.result, 'pushed');
  assert.equal(e.baseTip, undefined);
});

test('mergeTick: two long sprints merge the same repo one after the other, never at once', async () => {
  // the two worktrees answer their own branch, in the order of the merges
  const branches = ['sprint/demo', 'sprint/other'];
  const s = setup({ projects: ['acme-api'], git: (kind, w, args) => (args[0] === 'branch' && args[1] === '--show-current'
    ? { ok: true, code: 0, out: branches.shift() + '\n', err: '' } : null) });
  s.sprints.push({ ...s.sprints[0], name: 'other' });
  mkdirSync(path.join(s.dir, 'wt', 'acme-api', 'sprint-other'), { recursive: true });
  let live = 0, most = 0;
  s.setRun(async () => { live++; most = Math.max(most, live); await new Promise((res) => setTimeout(res, 20)); live--; return { stdout: 'RESULT: up-to-date\n', timedOut: false }; });
  s.m.mergeTick('acme', new Map());
  for (let i = 0; i < 100 && s.calls.run.length < 2; i++) await new Promise((res) => setTimeout(res, 10));
  await new Promise((res) => setTimeout(res, 50));
  assert.deepEqual(s.calls.run.map((r) => r.wt), ['wt:acme-api', 'wt:acme-api']);
  assert.equal(most, 1);
});

// ---------- fileWait (D9) ----------

const PLAN = (base, sprint = 'demo') => '# Plan\n\n- **Sprint**: ' + sprint + '\n- **Base**: ' + base + '\n\n## Goal\n';
const WAIT = 'waits for the merge of origin/main into sprint/demo';
const DIFFERS = 'the plan file on origin/sprint/demo differs from origin/main: make them the same';
/** git answers of fileWait: the blob of the plan on main, on the sprint branch, in done; `fail` makes ls-tree fail. */
const trees = ({ base = 'aaa1', sprint = null, done = null, fail = false } = {}) => (kind, w, args) => {
  if (args[0] !== 'ls-tree') return null;
  if (fail) return { ok: false, code: 128, out: '', err: 'x' };
  const ref = args[1], file = args[3];
  const blob = file.startsWith('.plans/done/') ? done : ref.endsWith('/main') ? base : sprint;
  return { ok: true, code: 0, out: blob ? '100644 blob ' + blob + '\t' + file + '\n' : '', err: '' };
};
const waitSetup = (over) => {
  const s = setup({ git: trees(over) });
  s.wt = s.projOf('acme-api');
  return s;
};
const settled = () => new Promise((res) => setTimeout(res, 30));

test('fileWait: Base main gives null and no git call', async () => {
  const s = waitSetup();
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('main'), new Map()), null);
  assert.deepEqual(s.calls.git, []);
});

test('fileWait: a missing sprint entry gives the wait reason and one merge start; a second call within 10 minutes starts none', async () => {
  const s = waitSetup();
  let release;
  s.setRun(() => new Promise((res) => { release = () => res({ stdout: 'RESULT: stopped\n', timedOut: false }); }));
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  assert.equal(s.m.mergeWait('acme-api', 'p1'), WAIT);
  await settled();
  assert.equal(s.calls.run.length, 1);
  // while it runs: the reason, no second start
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  release();
  await settled();
  assert.ok(s.state().demo['acme-api'].planTry > 0);
  // after it ended (stopped): within 10 minutes, no new start
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  await settled();
  assert.equal(s.calls.run.length, 1);
});

test('fileWait: a plan try older than 10 minutes starts a new merge', async () => {
  const s = waitSetup();
  s.writeState({ demo: { 'acme-api': { planTry: Date.now() - 11 * 60000, result: 'stopped' } } });
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  await settled();
  assert.equal(s.calls.run.length, 1);
});

test('fileWait: a sprint with errors or a short sprint gives null and no git call; a paused sprint still waits', async () => {
  const bad = waitSetup();
  bad.sprints[0].sprint.errors = ['Deadline is missing'];
  assert.equal(await bad.m.fileWait(bad.wt, 'p1', PLAN('sprint/demo'), new Map()), null);
  const short = waitSetup();
  short.sprints[0].sprint.kind = 'short';
  assert.equal(await short.m.fileWait(short.wt, 'p1', PLAN('sprint/demo'), new Map()), null);
  for (const x of [bad, short]) assert.deepEqual(x.calls.git, []);
  const paused = waitSetup();
  paused.sprints[0].sprint.status = 'paused';
  assert.equal(await paused.m.fileWait(paused.wt, 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  await settled();
});

test('fileWait: the same blob, a done entry, or no plan on origin/<base> gives null', async () => {
  for (const over of [{ sprint: 'aaa1' }, { done: 'ddd1' }, { base: null }]) {
    const s = waitSetup(over);
    assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), null, JSON.stringify(over));
    await settled();
    assert.deepEqual(s.calls.run, []);
  }
});

test('fileWait: a failed ls-tree or fetch keeps the wait reason and starts nothing', async () => {
  const s = waitSetup({ fail: true });
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  const f = setup({ git: (k, w, args) => (args[0] === 'fetch' ? { ok: false, code: 1, out: '', err: '' } : null) });
  assert.equal(await f.m.fileWait(f.projOf('acme-api'), 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  await settled();
  assert.deepEqual(s.calls.run.concat(f.calls.run), []);
});

test('fileWait: a pushed run of the current base tip with a different blob gives the differs reason and no start', async () => {
  const s = waitSetup({ sprint: 'eee1' });
  s.writeState({ demo: { 'acme-api': { result: 'pushed', baseTip: BASE_TIP, day: '2026-12-14' } } });
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), DIFFERS);
  await settled();
  assert.deepEqual(s.calls.run, []);
});

test('fileWait: the Goal example: an older pushed baseTip and a new plan give the wait reason and one start', async () => {
  const s = waitSetup();
  s.writeState({ demo: { 'acme-api': { result: 'pushed', baseTip: 'a'.repeat(40), day: '2026-12-14' } } });
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  await settled();
  assert.equal(s.calls.run.length, 1);
});

test('fileWait: the fetch runs once per tick per repo', async () => {
  const s = waitSetup();
  const cache = new Map();
  await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), cache);
  await s.m.fileWait(s.wt, 'p2', PLAN('sprint/demo'), cache);
  assert.equal(s.calls.git.filter((c) => c.args[0] === 'fetch').length, 1);
  const f = s.calls.git.find((c) => c.args[0] === 'fetch');
  assert.deepEqual(f.args, ['fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main', '+refs/heads/sprint/demo:refs/remotes/origin/sprint/demo']);
});

test('fileWait: a plan text changed to Base main gives null, and the saved reason is gone', async () => {
  const s = waitSetup();
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), new Map()), WAIT);
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('main', 'other'), new Map()), null);
  assert.equal(s.m.mergeWait('acme-api', 'p1'), null);
});

test('mergeTick: deletes only the reasons of its own group that this tick did not write', async () => {
  const s = waitSetup();
  const beta = { name: 'beta-api', group: 'beta', hasPipeline: true, root: path.join(s.dir, 'repos', 'beta-api') };
  const cache = new Map();
  assert.equal(await s.m.fileWait(s.wt, 'p1', PLAN('sprint/demo'), cache), WAIT);
  assert.equal(await s.m.fileWait(beta, 'p2', PLAN('sprint/demo'), cache), WAIT);
  s.m.mergeTick('acme', cache);
  s.m.mergeTick('beta', cache);
  assert.equal(s.m.mergeWait('acme-api', 'p1'), WAIT);
  assert.equal(s.m.mergeWait('beta-api', 'p2'), WAIT);
  s.m.mergeTick('acme', new Map());
  assert.equal(s.m.mergeWait('acme-api', 'p1'), null);
  assert.equal(s.m.mergeWait('beta-api', 'p2'), WAIT);
  await settled();
});

// ---------- the real runner ----------

test('childRunner: a timeout kills the whole process group and resolves only after close', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sprint-merge-run-'));
  DIRS.push(dir);
  const script = path.join(dir, 'hang.mjs'), pidFile = path.join(dir, 'sleep.pid');
  writeFileSync(script, [
    "import { spawn } from 'node:child_process';",
    "import { writeFileSync } from 'node:fs';",
    "const c = spawn('sleep', ['30'], { stdio: 'ignore' });",
    'writeFileSync(' + JSON.stringify(pidFile) + ', String(c.pid));',
    "console.log('started');",
    'setInterval(() => {}, 1000);',
  ].join('\n'));
  const t0 = Date.now();
  // 3 s: a busy machine (the full suite) can need more than 0.5 s to start node and the script
  const r = await childRunner(process.env)(script, 'main', dir, 3000);
  assert.equal(r.timedOut, true);
  assert.match(r.stdout, /started/);
  assert.ok(Date.now() - t0 < 10000);
  const pid = +readFileSync(pidFile, 'utf8');
  let alive = true;
  for (let i = 0; i < 50 && alive; i++) {
    try { process.kill(pid, 0); await new Promise((res) => setTimeout(res, 20)); } catch { alive = false; }
  }
  assert.equal(alive, false);
});

test('childRunner: a script that ends gives its stdout and timedOut false', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sprint-merge-run-'));
  DIRS.push(dir);
  const script = path.join(dir, 'ok.mjs');
  writeFileSync(script, "console.log('RESULT: ' + process.argv[2]);\n");
  assert.deepEqual(await childRunner(process.env)(script, 'up-to-date', dir, 5000), { stdout: 'RESULT: up-to-date\n', timedOut: false });
});

test('syncOf: the watcher tick fetches and counts the base commits that the sprint branch lacks, at most once per 5 minutes', async () => {
  const t = setup({ git: (kind, w, args) => (args[0] === 'rev-list' && args[2] === 'refs/remotes/origin/sprint/demo..refs/remotes/origin/main'
    ? { ok: true, code: 0, out: (w === 'acme-web' ? '3' : '0') + '\n', err: '' } : null) });
  // the daily merge is done for today: only the count runs
  const day = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const today = day.getFullYear() + '-' + p2(day.getMonth() + 1) + '-' + p2(day.getDate());
  t.writeState({ demo: { 'acme-api': { day: today, result: 'up-to-date' }, 'acme-web': { day: today, result: 'stopped', reason: 'x' } } });
  assert.deepEqual(t.m.syncOf('acme', 'demo').map((r) => r.behind), [null, null]);
  t.m.mergeTick('acme', new Map());
  await new Promise((r) => setTimeout(r, 20));
  const sync = t.m.syncOf('acme', 'demo');
  assert.deepEqual(sync.map((r) => [r.project, r.base, r.behind, r.running, r.result]), [['acme-api', 'main', 0, false, 'up-to-date'], ['acme-web', 'main', 3, false, 'stopped']]);
  assert.equal(sync[1].reason, 'x');
  assert.ok(sync[1].checkedAt);
  assert.equal(t.calls.run.length, 0);
  const fetches = () => t.calls.git.filter((c) => c.args[0] === 'fetch').length;
  assert.equal(fetches(), 2);
  // a second tick within 5 minutes fetches nothing
  t.m.mergeTick('acme', new Map());
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fetches(), 2);
});

test('syncOf: a merge counts again after its run, and a failed fetch keeps the last count', async () => {
  let behind = '2', fetchOk = true;
  const t = setup({ git: (kind, w, args) => {
    if (args[0] === 'rev-list' && args[2] === 'refs/remotes/origin/sprint/demo..refs/remotes/origin/main') return { ok: true, code: 0, out: behind + '\n', err: '' };
    if (args[0] === 'fetch' && !fetchOk) return { ok: false, code: 1, out: '', err: '' };
    return null;
  } });
  await t.m.mergeRepo('acme', 'demo', t.projOf('acme-api'), 'command');
  assert.equal(t.m.syncOf('acme', 'demo')[0].behind, 2);
  behind = '0';
  await t.m.mergeRepo('acme', 'demo', t.projOf('acme-api'), 'command');
  assert.equal(t.m.syncOf('acme', 'demo')[0].behind, 0);
  // the web repo: a failed fetch gives no count
  fetchOk = false;
  // the daily merge is done for today: only the count runs
  const day = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const today = day.getFullYear() + '-' + p2(day.getMonth() + 1) + '-' + p2(day.getDate());
  t.writeState({ demo: { 'acme-api': { day: today }, 'acme-web': { day: today } } });
  behind = '5';
  t.m.mergeTick('acme', new Map());
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(t.calls.run.length, 2);
  assert.equal(t.m.syncOf('acme', 'demo')[1].behind, null);
  // the api repo kept its count from the last merge (it was counted less than 5 minutes ago)
  assert.equal(t.m.syncOf('acme', 'demo')[0].behind, 0);
});
