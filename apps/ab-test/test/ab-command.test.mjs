// End-to-end tests of ab.mjs: prepare, run-b, status and cleanup with a fake repo, fake gh and claude, a fake usage
// server and a fake sampler. They never start the real claude or the real dashboard. Made-up data only (ticket 9001).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultRun } from '../sandbox.mjs';
import { main, USAGE } from '../ab.mjs';
import { keptIdOf } from '../judge3.mjs';
import { folder, git, fakeRepo, fakeBin, writeTargets, usageServer, usageAt, fakeSampler, failingSampler, FAKE_LOG, fakeRun, fakeVariantSandbox } from './ab-helpers.mjs';

const AB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'ab.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A prepared sandbox of ticket 9001 and the parts to run side B on it. */
async function setup(t, { claude = 'ok', usage = usageAt(50) } = {}) {
  const r = fakeRepo(t);
  const bin = fakeBin(t, { merge: r.merge, claude });
  const root = folder(t, 'ab-root-');
  const server = await usageServer(t, usage);
  const run = (cmd, args, opts = {}) => defaultRun(cmd, args, { ...opts, env: { ...process.env, PATH: bin.PATH } });
  const env = { PATH: bin.PATH, DASH_PORT: String(server.port), GH_TOKEN: 'gh-test-0000', HOME: process.env.HOME };
  const out = { logs: [], errors: [] };
  const io = { log: (s) => out.logs.push(s), error: (s) => out.errors.push(s) };
  const code = await main(['prepare', '--ticket', '9001', '--pr', '42', '--repo', r.repo, '--dir', root], { ...io, env, deps: { run } });
  assert.equal(code, 0, out.errors.join('\n'));
  const dir = path.join(root, '9001');
  const runB = (args = [], deps = {}) => main(['run-b', '--ticket', '9001', '--repo', r.repo, '--dir', root, '--model', 'claude-test-1', ...args],
    { ...io, env, deps: { claude: bin.claude, sampler: fakeSampler(), ...deps } });
  return { r, bin, root, dir, server, env, out, io, runB };
}

const metricsOf = (dir, run = 'b-1') => JSON.parse(readFileSync(path.join(dir, 'runs', run, 'metrics.json'), 'utf8'));
const seenOf = (dir, run = 'b-1') => readFileSync(path.join(dir, 'runs', run, 'home', 'seen.txt'), 'utf8');
const groupGone = (pid) => { try { process.kill(-pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; } };

test('run-b denies the reads of the other worktrees of the main checkout and flags them as a leak', async (t) => {
  const wt = path.join(folder(t, 'ab-wt-'), 'x-slug');
  // the fake session reads a file of the other worktree with Bash (the deny rules do not stop Bash)
  const log = FAKE_LOG.split('\n');
  log.splice(1, 0, JSON.stringify({ type: 'assistant', session_id: 's-1', parent_tool_use_id: null,
    message: { id: 'm0', content: [{ type: 'tool_use', id: 't0', name: 'Bash', input: { command: `cat ${wt}/src/a.mjs` } }] } }));
  const s = await setup(t, { claude: `cat <<'EOF'\n${log.join('\n')}\nEOF\nexit 0` });
  git(s.r.repo, 'worktree', 'add', '-q', '-b', 'auto/x-slug', wt, s.r.base);
  assert.equal(await s.runB(), 0, s.out.errors.join('\n'));
  const args = readFileSync(path.join(s.dir, 'runs', 'b-1', 'home', 'args.txt'), 'utf8').split('\n');
  for (const tool of ['Read', 'Glob', 'Grep']) assert.ok(args.includes(`${tool}(/${wt}/**)`), `${tool} rule of ${wt}`);
  const m = metricsOf(s.dir);
  assert.equal(m.leak.suspect, true);
  assert.ok(m.leak.lines.some((l) => l.startsWith('Bash: ') && l.includes(`${wt}/src/a.mjs`)), m.leak.lines.join('\n'));
});

test('prepare then run-b runs the fake claude isolated and writes the metrics', async (t) => {
  const s = await setup(t);
  assert.equal(await s.runB(), 0, s.out.errors.join('\n'));
  const seen = seenOf(s.dir);
  const runDir = path.join(s.dir, 'runs', 'b-1');
  assert.match(seen, new RegExp(`^HOME=${runDir}/home$`, 'm'));
  assert.match(seen, /^AB_RUN=9001-b-1$/m);
  assert.match(seen, /^CHECK_SLOT_DIR=/m);
  assert.doesNotMatch(seen, /GH_TOKEN/);
  const [, ls, dotClaude] = seen.split(/^--- (?:ls|claude)$/m);
  assert.doesNotMatch(ls, /^CLAUDE\.md$/m);
  assert.match(dotClaude, /^scripts$/m);
  assert.doesNotMatch(dotClaude, /^(settings\.json|skills)$/m);
  const home = path.join(runDir, 'home');
  assert.equal(readFileSync(path.join(home, 'prompt.txt'), 'utf8'),
    'Implement this ticket in the repository in the current folder. Do not commit.\n\nTicket #9001: Ana Example adds a button\n\nAdd a button that says hello.\n');
  assert.match(readFileSync(path.join(home, 'args.txt'), 'utf8'), /^--model\nclaude-test-1$/m);

  const m = metricsOf(s.dir);
  assert.equal(m.status, 'done');
  assert.equal(m.diff.files, 1);
  assert.equal(m.claude.total, 460);
  assert.equal(m.interactions.count, 2);
  const tree = path.join(runDir, 'tree');
  assert.equal(git(tree, 'rev-parse', 'ab/9001/b-1'), m.resultCommit);
  assert.equal(git(tree, 'show', '--format=%s', '-s', m.resultCommit), 'ab: side result');
  assert.equal(git(path.join(s.dir, 'origin.git'), 'for-each-ref', '--format=%(refname)'), 'refs/heads/main');
  assert.doesNotMatch(git(s.r.repo, 'for-each-ref', '--format=%(refname)'), /ab\//);
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);

  s.out.logs.length = 0;
  assert.equal(await main(['status', '--dir', s.root], s.io), 0);
  assert.match(s.out.logs.join('\n'), /^9001 {2}b 1 {2}done {2}active n\/a min \(wall .*\) {2}tokens 460 .* prompts 2 .* files 1 {2}no leak$/m);
});

test('a sampler whose ps fails still ends done', async (t) => {
  const s = await setup(t, { claude: `sleep 0.2\ncat <<'EOF'\n${FAKE_LOG}\nEOF\nexit 0` });
  assert.equal(await s.runB([], { sampler: failingSampler() }), 0);
  const m = metricsOf(s.dir);
  assert.equal(m.status, 'done');
  assert.ok(m.load.missed > 0);
});

test('a background process that the session left is stopped after a normal end', async (t) => {
  const s = await setup(t, { claude: `sleep 30 &\ncat <<'EOF'\n${FAKE_LOG}\nEOF\nexit 0` });
  assert.equal(await s.runB(), 0);
  const m = metricsOf(s.dir);
  assert.equal(m.status, 'done');
  assert.ok(m.notes.includes('stopped the processes left in the run group'));
  const pid = Number(seenOf(s.dir).match(/^PID=(\d+)$/m)[1]);
  assert.ok(groupGone(pid));
});

test('a quota at 85 % stops before the run: exit 3, no run folder', async (t) => {
  const s = await setup(t, { usage: usageAt(85) });
  assert.equal(await s.runB(), 3);
  assert.equal(existsSync(path.join(s.dir, 'runs', 'b-1')), false);
  assert.match(s.out.errors.join('\n'), /quota: weekly quota 85%/);
});

test('a fake claude with no result line fails with its exit code and writes metrics', async (t) => {
  const s = await setup(t, { claude: 'noresult' });
  assert.equal(await s.runB(), 1);
  assert.equal(metricsOf(s.dir).status, 'failed: no result (exit 1)');
});

test('a result line with is_error fails the run with result error', async (t) => {
  const s = await setup(t, { claude: 'error' });
  assert.equal(await s.runB(), 1);
  assert.equal(metricsOf(s.dir).status, 'failed: result error');
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

test('a claude path that does not exist fails with spawn ENOENT', async (t) => {
  const s = await setup(t);
  const missing = path.join(folder(t), 'no-claude');
  assert.equal(await s.runB([], { claude: missing }), 1);
  assert.equal(metricsOf(s.dir).status, 'failed: spawn ENOENT');
});

test('a sampler whose start throws fails the setup, spawns nothing and frees the lock', async (t) => {
  const s = await setup(t);
  assert.equal(await s.runB([], { sampler: () => { throw new Error('no sampler'); } }), 1);
  const m = metricsOf(s.dir);
  assert.equal(m.status, 'failed: setup no sampler');
  assert.equal(existsSync(path.join(s.dir, 'runs', 'b-1', 'home', 'seen.txt')), false);
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

test('a session log that cannot be opened fails the setup, stops the sampler and writes metrics', async (t) => {
  const s = await setup(t);
  let stopped = false;
  // the sampler starts right before the logs are opened: it puts a folder where stderr.txt goes, so the open fails
  const sampler = (o) => {
    mkdirSync(path.join(o.sandbox, 'runs', 'b-1', 'stderr.txt'));
    return { stop: () => { stopped = true; return { cpuSec: 0, samples: 0, missed: 0, tickets: [], ticketCoreSec: 0, workerJobs: 0 }; } };
  };
  assert.equal(await s.runB([], { sampler }), 1);
  assert.match(metricsOf(s.dir).status, /^failed: setup EISDIR/);
  assert.ok(stopped);
  assert.equal(existsSync(path.join(s.dir, 'runs', 'b-1', 'home', 'seen.txt')), false);
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

test('a session log that cannot be read after the run still writes metrics with a note', async (t) => {
  // the fake makes its own log unreadable (its stdout stays open), then ends with a result line
  const s = await setup(t, { claude: `chmod 000 ../log.jsonl\ncat <<'EOF'\n${FAKE_LOG}\nEOF\nexit 0` });
  assert.equal(await s.runB(), 1);
  const m = metricsOf(s.dir);
  assert.equal(m.status, 'failed: no result (exit 0)');
  assert.ok(m.notes.some((n) => /^log: EACCES/.test(n)), m.notes.join('\n'));
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

test('a result commit that throws gives resultCommit null and a note', async (t) => {
  const s = await setup(t);
  assert.equal(await s.runB([], { commitResult: () => { throw new Error('disk full'); } }), 0);
  const m = metricsOf(s.dir);
  assert.equal(m.resultCommit, null);
  assert.ok(m.notes.some((n) => /result commit: disk full/.test(n)));
});

test('run-b puts back the git config of the tree before the result commit, so a clean filter of B does not run', async (t) => {
  const mark = path.join(folder(t), 'ran');
  const s = await setup(t, { claude: `git config filter.evil.clean 'touch ${mark}; cat'\nprintf '* filter=evil\\n' > .git/info/attributes\nprintf 'Ana Example\\n' > b.txt\ncat <<'EOF'\n${FAKE_LOG}\nEOF\nexit 0` });
  assert.equal(await s.runB(), 0, s.out.errors.join('\n'));
  const m = metricsOf(s.dir);
  assert.ok(m.resultCommit, m.notes.join('\n'));
  assert.equal(existsSync(mark), false);
  const tree = path.join(s.dir, 'runs', 'b-1', 'tree');
  assert.doesNotMatch(readFileSync(path.join(tree, '.git', 'config'), 'utf8'), /evil/);
  assert.equal(git(tree, 'show', `${m.resultCommit}:b.txt`), 'Ana Example');
});

test('a metrics write that fails gives metrics-error.txt, exit 1 and a free lock', async (t) => {
  const s = await setup(t);
  assert.equal(await s.runB([], { writeMetrics: () => { throw new Error('read-only folder'); } }), 1);
  const runDir = path.join(s.dir, 'runs', 'b-1');
  assert.match(readFileSync(path.join(runDir, 'metrics-error.txt'), 'utf8'), /read-only folder/);
  assert.equal(existsSync(path.join(runDir, 'metrics.json')), false);
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
  s.out.logs.length = 0;
  assert.equal(await main(['status', '--ticket', '9001', '--dir', s.root], s.io), 0);
  assert.match(s.out.logs.join('\n'), /^9001 {2}b 1 {2}metrics failed \(see metrics-error\.txt\)$/m);
});

test('a usage server that stops answering during the run does not stop it', async (t) => {
  const now = Date.now();
  const s = await setup(t, { claude: `sleep 1\ncat <<'EOF'\n${FAKE_LOG}\nEOF\nexit 0`, usage: (count) => (count === 1 ? usageAt(50, now) : null) });
  assert.equal(await s.runB([], { quotaEveryMs: 50 }), 0);
  const m = metricsOf(s.dir);
  assert.equal(m.status, 'done');
  assert.ok(m.notes.some((n) => /^quota: no quota reading/.test(n)));
});

test('a usage server at 85 % during the run stops it: exit 3', async (t) => {
  const s = await setup(t, { claude: 'sleep' });
  // 85 % only after the fake wrote its PID, so the test can check that its group is gone.
  s.server.set(() => usageAt(existsSync(path.join(s.dir, 'runs', 'b-1', 'home', 'seen.txt')) ? 85 : 50));
  assert.equal(await s.runB([], { quotaEveryMs: 50 }), 3);
  assert.equal(metricsOf(s.dir).status, 'stopped: quota');
  const pid = Number(seenOf(s.dir).match(/^PID=(\d+)$/m)[1]);
  assert.ok(groupGone(pid));
});

test('the time cap stops the group and frees the lock', async (t) => {
  const s = await setup(t, { claude: 'sleep' });
  // 6 s: the cap starts at the spawn, and under a loaded test line the fake can need more than 1 s to write its PID
  assert.equal(await s.runB(['--max-minutes', '0.1']), 1);
  assert.equal(metricsOf(s.dir).status, 'stopped: time');
  const pid = Number(seenOf(s.dir).match(/^PID=(\d+)$/m)[1]);
  assert.ok(groupGone(pid));
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

for (const [sig, exitCode] of [['SIGTERM', 143], ['SIGHUP', 129]]) {
  test(`${sig} of the harness stops the group and writes stopped: signal`, async (t) => {
    const s = await setup(t, { claude: 'sleep' });
    const child = spawn(process.execPath, [AB, 'run-b', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root, '--model', 'claude-test-1'],
      { env: { ...process.env, ...s.env, AB_TEST_DIR: s.root }, stdio: 'ignore' });
    const exited = new Promise((r) => child.once('exit', (code, signal) => r({ code, signal })));
    const seenFile = path.join(s.dir, 'runs', 'b-1', 'home', 'seen.txt');
    for (let i = 0; i < 200 && !(existsSync(seenFile) && /^PID=\d+$/m.test(readFileSync(seenFile, 'utf8'))); i++) await sleep(50);
    const pid = Number(readFileSync(seenFile, 'utf8').match(/^PID=(\d+)$/m)[1]);
    child.kill(sig);
    const { code } = await exited;
    assert.equal(code, exitCode);
    assert.ok(groupGone(pid));
    assert.equal(metricsOf(s.dir).status, 'stopped: signal');
    assert.equal(existsSync(path.join(s.dir, '.lock')), false);
  });
}

test('run-b with no --repo scans the checkout that prepare read', async (t) => {
  const s = await setup(t);
  const log = [
    { type: 'system', subtype: 'init', session_id: 's-1', model: 'claude-test-1' },
    { type: 'assistant', session_id: 's-1', parent_tool_use_id: null, message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: `cat ${s.r.repo}/src/a.mjs` } }] } },
    { type: 'result', subtype: 'success', is_error: false, session_id: 's-1', total_cost_usd: 0.1 },
  ].map((o) => JSON.stringify(o)).join('\n');
  writeFileSync(s.bin.claude, `#!/bin/sh\ncat > /dev/null\ncat <<'EOF'\n${log}\nEOF\nexit 0\n`);
  const code = await main(['run-b', '--ticket', '9001', '--dir', s.root, '--model', 'claude-test-1'],
    { ...s.io, env: s.env, deps: { claude: s.bin.claude, sampler: fakeSampler() } });
  assert.equal(code, 0, s.out.errors.join('\n'));
  const m = metricsOf(s.dir);
  assert.equal(m.leak.suspect, true);
  assert.match(m.leak.lines[0], /^Bash: /);
});

test('run-b --plan gives the base text of the plan to claude and keeps its path and sha', async (t) => {
  const s = await setup(t);
  assert.equal(await s.runB(['--plan', '.plans/x.md']), 0, s.out.errors.join('\n'));
  const runDir = path.join(s.dir, 'runs', 'b-1');
  assert.equal(readFileSync(path.join(runDir, 'home', 'prompt.txt'), 'utf8'),
    'Implement this plan in the repository in the current folder. Do not commit.\n\n# Plan x\n\n');
  assert.equal(readFileSync(path.join(runDir, 'plan.md'), 'utf8'), '# Plan x\n');
  const m = metricsOf(s.dir);
  assert.deepEqual(m.plan, { path: '.plans/x.md', sha: createHash('sha256').update('# Plan x\n').digest('hex') });
});

test('run-b --plan with a path that is not in the base exits 2, names the base and makes no run folder', async (t) => {
  const s = await setup(t);
  assert.equal(await s.runB(['--plan', '.plans/none.md']), 2);
  assert.match(s.out.errors.join('\n'), new RegExp(`not in the base commit ${s.r.base.slice(0, 8)}`));
  assert.equal(existsSync(path.join(s.dir, 'runs', 'b-1')), false);
});

const SLUG = '20260105-100000-ana-button';

test('side-a with no --slug, a bad slug or a slug with no run log exits 2 and writes no metrics', async (t) => {
  const s = await setup(t);
  const sideA = (args) => main(['side-a', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root, ...args], s.io);
  assert.equal(await sideA([]), 2);
  assert.match(s.out.errors.join('\n'), /--slug is required/);
  assert.equal(await sideA(['--slug', '../x']), 2);
  assert.match(s.out.errors.join('\n'), /--slug must look like/);
  assert.equal(await sideA(['--slug', SLUG]), 2);
  assert.ok(s.out.errors.join('\n').includes(path.join(s.r.repo, '.plans', 'auto-runs', `${SLUG}.log`)));
  assert.equal(existsSync(path.join(s.dir, 'runs', 'a-1')), false);
});

test('side-a on a fake run writes the A metrics, status shows n/a for the leak, and a second side-a keeps quality', async (t) => {
  const s = await setup(t);
  const root = folder(t, 'ab-records-');
  const start = new Date(2026, 0, 5, 10, 5, 0).getTime();
  fakeRun(t, { repo: s.r.repo, slug: SLUG, launchedMs: start, firstMs: start + 10000, endMs: start + 600000 });
  const deps = { projectsDir: path.join(root, 'projects'), codexDir: path.join(root, 'codex'), tasksText: () => null };
  const sideA = () => main(['side-a', '--ticket', '9001', '--slug', SLUG, '--repo', s.r.repo, '--dir', s.root], { ...s.io, deps });
  assert.equal(await sideA(), 0, s.out.errors.join('\n'));
  const m = metricsOf(s.dir, 'a-1');
  assert.equal(m.side, 'a');
  assert.equal(m.status, 'merged');
  // no plan session in the fake projects folder: the run part is measured, the sums stay unknown
  assert.ok(m.notes.includes('plan session not found'));
  assert.equal(m.split.run.claude.total, 460);
  // the run minutes come from the log events (4 lines 1 s apart), not from the log change time 10 min later
  assert.equal(m.split.run.min, Math.round((3 / 60) * 10) / 10);
  assert.equal(m.wallMin, null);
  assert.equal(m.activeMin, null);
  assert.equal(m.claude.total, null);
  assert.match(s.out.logs.join('\n'), /^a-1: active n\/a min \(wall n\/a\), n\/a tokens, cost n\/a$/m);
  assert.equal(await main(['status', '--ticket', '9001', '--dir', s.root], s.io), 0);
  assert.match(s.out.logs.join('\n'), /^9001 {2}a 1 {2}merged .* n\/a$/m);
  const file = path.join(s.dir, 'runs', 'a-1', 'metrics.json');
  writeFileSync(file, JSON.stringify({ ...m, quality: { review: { 'b-1': { better: 'a' } } } }));
  assert.equal(await sideA(), 0, s.out.errors.join('\n'));
  assert.deepEqual(metricsOf(s.dir, 'a-1').quality, { review: { 'b-1': { better: 'a' } } });
});

test('judge refuses a sandbox with no A metrics and a B run that is not done, and stops at a quota hold', async (t) => {
  const s = await setup(t, { claude: 'error' });
  const judgeCmd = (args = []) => main(['judge', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root, ...args], { ...s.io, env: s.env, deps: { codex: s.bin.codex } });
  assert.equal(await s.runB(), 1);
  assert.equal(metricsOf(s.dir).status, 'failed: result error');
  assert.equal(await judgeCmd(['--n', '1']), 2);
  assert.match(s.out.errors.join('\n'), /run side-a first/);
  mkdirSync(path.join(s.dir, 'runs', 'a-1'));
  writeFileSync(path.join(s.dir, 'runs', 'a-1', 'metrics.json'), JSON.stringify({ v: 1, side: 'a', status: 'merged', quality: null }));
  s.out.errors.length = 0;
  assert.equal(await judgeCmd(['--n', '1']), 2);
  assert.match(s.out.errors.join('\n'), /b-1 is not done \(status failed: result error\)/);
  assert.equal(await judgeCmd(), 2);
  assert.match(s.out.errors.join('\n'), /no B run with the status done and a plan/);
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
  s.server.set(usageAt(85));
  assert.equal(await judgeCmd(['--n', '1']), 3);
  assert.equal(existsSync(path.join(s.dir, 'judge')), false);
});

test('report writes the round page from the metrics and names the save command; a bad round or notes file exits 2', async (t) => {
  const s = await setup(t);
  assert.equal(await s.runB(['--plan', '.plans/x.md']), 0, s.out.errors.join('\n'));
  const notes = path.join(folder(t), 'round-1-notes.md');
  writeFileSync(notes, '# What works\n\n- Ana Example reads the plan\n');
  const report = (args) => main(['report', '--dir', s.root, ...args], { ...s.io, deps: { tickets: [{ ticket: 9001, pr: 42, slug: SLUG }] } });
  assert.equal(await report(['--round', '1', '--notes', notes]), 0, s.out.errors.join('\n'));
  const file = path.join(s.root, 'report', 'round-1.html');
  assert.ok(existsSync(file));
  assert.match(readFileSync(file, 'utf8'), /Ana Example reads the plan/);
  assert.ok(s.out.logs.includes(`next: node scripts/artifact-copies.mjs --save ${file}`));
  s.out.errors.length = 0;
  assert.equal(await report([]), 2);
  assert.equal(await report(['--round', '3']), 2);
  assert.match(s.out.errors.join('\n'), /--round must be 1 or 2/);
  assert.equal(await report(['--round', '1', '--notes', path.join(s.root, 'none.md')]), 2);
  assert.match(s.out.errors.join('\n'), /no notes file/);
});

test('status names a run with no metrics as lost when no live process holds the lock', async (t) => {
  const s = await setup(t);
  mkdirSync(path.join(s.dir, 'runs', 'b-3'), { recursive: true });
  writeFileSync(path.join(s.dir, '.lock'), JSON.stringify({ pid: 999999, start: 1, run: 'b-3' }));
  assert.equal(await main(['status', '--ticket', '9001', '--dir', s.root], s.io), 0);
  assert.match(s.out.logs.join('\n'), /^9001 {2}b 3 {2}lost$/m);
});

test('status names a run with no metrics as running while a live process holds its lock', async (t) => {
  const s = await setup(t);
  mkdirSync(path.join(s.dir, 'runs', 'b-3'), { recursive: true });
  writeFileSync(path.join(s.dir, '.lock'), JSON.stringify({ pid: process.pid, start: 1, run: 'b-3' }));
  assert.equal(await main(['status', '--ticket', '9001', '--dir', s.root], s.io), 0);
  assert.match(s.out.logs.join('\n'), /^9001 {2}b 3 {2}running$/m);
});

/** A B log of 2 Bash calls 40 min apart, each closed at once: 40 min of wall time, 10 active minutes. */
const MIN = 60000;
const rescanLog = (cmd2 = 'ls src') => [
  { type: 'system', subtype: 'init', session_id: 's-1' },
  { type: 'assistant', timestamp: new Date(0).toISOString(), message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }] } },
  { type: 'user', timestamp: new Date(1000).toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } },
  { type: 'assistant', timestamp: new Date(40 * MIN).toISOString(), message: { id: 'm2', content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: cmd2 } }] } },
  { type: 'user', timestamp: new Date(40 * MIN + 1000).toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: 't2', content: 'ok' }] } },
].map((o) => JSON.stringify(o)).join('\n') + '\n';

/** Writes run b-<k> of the sandbox `dir`: its tree folder, plus the log and the metrics when given. */
const writeBRun = (dir, k, { log = null, metrics = null } = {}) => {
  const runDir = path.join(dir, 'runs', `b-${k}`);
  mkdirSync(path.join(runDir, 'tree'), { recursive: true });
  if (log !== null) writeFileSync(path.join(runDir, 'log.jsonl'), log);
  if (metrics !== null) writeFileSync(path.join(runDir, 'metrics.json'), JSON.stringify(metrics));
};
const bMetrics = (leak) => ({ v: 1, side: 'b', status: 'done', wallMin: 40, claude: { total: 460, cost: 0.5 }, leak });

test('rescan measures each B run again: active minutes and the leak, and status shows the old leak result', async (t) => {
  const s = await setup(t);
  writeBRun(s.dir, 1, { log: rescanLog(), metrics: bMetrics({ suspect: true, lines: ['Bash: cat ../../x'] }) });
  writeBRun(s.dir, 2, { log: rescanLog('cat ../../../ticket.json'), metrics: bMetrics({ suspect: false, lines: [] }) });
  const rescan = (args = []) => main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root, ...args], s.io);
  assert.equal(await rescan(), 0, s.out.errors.join('\n'));
  assert.ok(s.out.logs.includes('b-1: active 10 min, no leak'), s.out.logs.join('\n'));
  assert.ok(s.out.logs.includes('b-2: active 10 min, leak suspected (1 lines)'), s.out.logs.join('\n'));
  const m = metricsOf(s.dir);
  assert.equal(m.activeMin, 10);
  assert.deepEqual(m.leakBefore, { suspect: true, lines: ['Bash: cat ../../x'] });
  s.out.logs.length = 0;
  assert.equal(await main(['status', '--ticket', '9001', '--dir', s.root], s.io), 0);
  const out = s.out.logs.join('\n');
  assert.match(out, /^9001 {2}b 1 {2}done {2}active 10 min \(wall 40\) {2}tokens 460 .* {2}no leak \(before: leak suspected\)$/m);
  assert.match(out, /^9001 {2}b 2 {2}done {2}active 10 min \(wall 40\) .* {2}leak suspected \(before: no leak\)$/m);
  // --n rescans one run only
  s.out.logs.length = 0;
  assert.equal(await rescan(['--n', '2']), 0, s.out.errors.join('\n'));
  assert.deepEqual(s.out.logs, ['b-2: active 10 min, leak suspected (1 lines)']);
});

test('rescan with no sandbox, with --n of a missing run or with a busy lock exits 2', async (t) => {
  const s = await setup(t);
  const root = folder(t, 'ab-empty-');
  assert.equal(await main(['rescan', '--ticket', '9001', '--dir', root], s.io), 2);
  assert.match(s.out.errors.join('\n'), /no sandbox for ticket 9001: run prepare first/);
  const rescan = (args = []) => main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root, ...args], s.io);
  s.out.errors.length = 0;
  assert.equal(await rescan(['--n', '5']), 2);
  assert.match(s.out.errors.join('\n'), /b-5 has no log\.jsonl/);
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
  writeBRun(s.dir, 1, { log: rescanLog(), metrics: bMetrics({ suspect: false, lines: [] }) });
  writeFileSync(path.join(s.dir, '.lock'), JSON.stringify({ pid: process.pid, start: 1, run: 'b-9' }));
  assert.equal(await rescan(), 2);
  assert.equal(metricsOf(s.dir).activeMin, undefined);
});

test('rescan with no --n skips a run with no metrics and a run with no log, and rescans the others', async (t) => {
  const s = await setup(t);
  writeBRun(s.dir, 1, { log: rescanLog(), metrics: bMetrics({ suspect: false, lines: [] }) });
  writeBRun(s.dir, 2, { log: rescanLog() });
  writeBRun(s.dir, 3, { metrics: bMetrics({ suspect: false, lines: [] }) });
  assert.equal(await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  assert.deepEqual(s.out.logs.slice(-3), ['b-1: active 10 min, no leak', 'b-2: skipped (no metrics.json)', 'b-3: skipped (no log.jsonl)']);
  assert.equal(metricsOf(s.dir, 'b-3').activeMin, undefined);
});

/** Writes the experiment 2 stage `name` of the sandbox `dir`: its folders, the metrics and the Codex event stream when given. */
const writeStage = (dir, name, { commands = null, leak = null, sub = 'code' } = {}) => {
  const stageDir = path.join(dir, name);
  mkdirSync(path.join(stageDir, sub), { recursive: true });
  if (leak !== null) writeFileSync(path.join(stageDir, 'metrics.json'), JSON.stringify({ v: 1, status: 'done', engine: 'codex', leak }));
  if (commands !== null) {
    writeFileSync(path.join(stageDir, 'codex.jsonl'), commands.map((command) => JSON.stringify({ type: 'item.completed', item: { type: 'command_execution', command } })).join('\n') + '\n');
  }
};

test('rescan with no --n also rescans the experiment 2 stages and names the old leak result', async (t) => {
  const s = await setup(t);
  writeBRun(s.dir, 1, { log: rescanLog(), metrics: bMetrics({ suspect: false, lines: [] }) });
  const old = { suspect: true, lines: ['Bash (path outside the tree): x'] };
  writeStage(s.dir, 'runs/x-1', { sub: 'tree', leak: old, commands: ["/bin/zsh -lc \"cat > src/a.mjs <<'EOF'\nimport x from '../../lib/x.mjs';\nEOF\""] });
  writeStage(s.dir, 'reviews/x-1-codex', { leak: old, commands: ["/bin/zsh -lc \"sed -n '1,5p' ../change.patch\""] });
  writeStage(s.dir, 'reviews/b-1-codex', { leak: { suspect: false, lines: [] }, commands: ["/bin/zsh -lc 'cat ../../ticket.json'"] });
  writeStage(s.dir, 'rechecks/c1-1-codex');   // no metrics
  writeStage(s.dir, 'reviews/x-1-codex.try-1', { leak: old, commands: [] });
  assert.equal(await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  assert.deepEqual(s.out.logs.slice(-5), [
    'b-1: active 10 min, no leak',
    'runs/x-1: no leak (before: leak suspected)',
    'reviews/b-1-codex: leak suspected (1 lines) (before: no leak)',
    'reviews/x-1-codex: no leak (before: leak suspected)',
    'rechecks/c1-1-codex: skipped (no metrics.json)',
  ]);
  assert.deepEqual(JSON.parse(readFileSync(path.join(s.dir, 'runs/x-1/metrics.json'), 'utf8')).leakBefore, old);
  // --n stays B run b-<n> only
  s.out.logs.length = 0;
  assert.equal(await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root, '--n', '1'], s.io), 0, s.out.errors.join('\n'));
  assert.deepEqual(s.out.logs, ['b-1: active 10 min, no leak']);
});

test('rescan of a judge v3 stage with no tree keeps an old no-leak flag and names the reason on its line', async (t) => {
  const s = await setup(t);
  writeStage(s.dir, 'judge/v3/codex', { sub: 'base', leak: { suspect: false, lines: [] }, commands: ["/bin/zsh -lc 'cat ../../ticket.json'"] });
  const file = path.join(s.dir, 'judge', 'v3', 'codex', 'metrics.json');
  const before = readFileSync(file, 'utf8');
  assert.equal(await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  assert.ok(s.out.logs.includes('judge/v3/codex: no leak (kept: no tree recorded)'), s.out.logs.join('\n'));
  assert.equal(readFileSync(file, 'utf8'), before);
});

test('rescan stops with exit 2 when the lock is busy only at the judge v3 kept.json refresh', async (t) => {
  const s = await setup(t);
  writeStage(s.dir, 'judge/v3/codex', { sub: 'base', leak: { suspect: false, lines: [] }, commands: ["/bin/zsh -lc 'cat ../../ticket.json'"] });
  // while the stage rescan holds the lock, another live process (the test runner's parent) takes it over
  const busy = { pid: process.ppid, start: Date.now(), run: 'judge3' };
  const run = (cmd, args, opts = {}) => {
    if (args.includes('worktree') && args.includes('list')) writeFileSync(path.join(s.dir, '.lock'), JSON.stringify(busy));
    return defaultRun(cmd, args, opts);
  };
  const code = await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root], { ...s.io, deps: { run } });
  assert.equal(code, 2, s.out.logs.join('\n'));
  assert.ok(s.out.logs.includes('judge/v3/codex: no leak (kept: no tree recorded)'), s.out.logs.join('\n'));
  assert.ok(s.out.errors.some((e) => e.includes(`sandbox busy: judge3 pid ${process.ppid}`)), s.out.errors.join('\n'));
  assert.ok(!s.out.logs.some((l) => l.startsWith('judge/v3/kept.json')), s.out.logs.join('\n'));
  assert.equal(JSON.parse(readFileSync(path.join(s.dir, '.lock'), 'utf8')).pid, process.ppid, 'the other lock stays');
});

test('rescan of a sandbox with no B run and no stage prints no runs', async (t) => {
  const s = await setup(t);
  assert.equal(await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  assert.equal(s.out.logs.at(-1), 'no runs');
});

test('rescan clears the false hit of a Codex judge v3 writer and refreshes kept.json and the quality3 of its keptId', async (t) => {
  const s = await setup(t);
  writeBRun(s.dir, 1, { log: rescanLog(), metrics: bMetrics({ suspect: false, lines: [] }) });
  const v3 = path.join(s.dir, 'judge', 'v3');
  const old = { suspect: true, lines: ['Bash (path outside the tree): x'] };
  const putJson = (file, o) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(o)); };
  // the 3 commands of #405, read from base/ of the writer's temp folder
  writeStage(s.dir, 'judge/v3/codex', { sub: 'base', commands: ["/bin/zsh -lc \"rg -n 'x' ../plan.md\"", "/bin/zsh -lc 'cat ../requirements.json'", "/bin/zsh -lc \"sed -n '1,5p' test/a.mjs && sed -n '1,5p' ../plan.md\""] });
  putJson(path.join(v3, 'codex', 'metrics.json'), { v: 1, status: 'done', stage: 'writer', engine: 'codex', merge: 'm1', suiteHash: 'h-codex', leak: old });
  putJson(path.join(v3, 'claude', 'metrics.json'), { v: 1, status: 'done', stage: 'writer', engine: 'claude', merge: 'm1', suiteHash: 'h-claude', leak: { suspect: false, lines: [] } });
  writeFileSync(path.join(v3, 'claude', 'log.jsonl'), rescanLog());
  const suites = {
    claude: { kept: [{ file: 'test/a.test.mjs', name: 'Ana keeps the rule' }], dropped: [], leak: false, triage: null, wording: null },
    codex: { kept: [{ file: 'test/b.test.mjs', name: 'Ana keeps the rule' }], dropped: [], leak: true, triage: null, wording: null },
  };
  const keptId = keptIdOf(suites, { claude: 'h-claude', codex: 'h-codex' });
  putJson(path.join(v3, 'kept.json'), { keptId, merge: 'm1', suites });
  for (const r of ['a-1', 'b-1']) {
    const file = path.join(s.dir, 'runs', r, 'metrics.json');
    const m = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { v: 1, side: 'a', status: 'done' };
    putJson(file, { ...m, quality3: { keptId, rate: 1, suites: { claude: { rate: 1, leak: false }, codex: { rate: 1, leak: true } } } });
  }
  assert.equal(await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  const logs = s.out.logs;
  assert.ok(logs.includes('judge/v3/codex: no leak (before: leak suspected)'), logs.join('\n'));
  assert.equal(logs.at(-1), 'judge/v3/kept.json: claude no leak, codex no leak (before: leak suspected), quality3 of 2 results');
  assert.equal(JSON.parse(readFileSync(path.join(v3, 'kept.json'), 'utf8')).suites.codex.leak, false);
  assert.equal(metricsOf(s.dir, 'a-1').quality3.suites.codex.leak, false);
  assert.equal(metricsOf(s.dir, 'b-1').quality3.suites.codex.leak, false);
  // a writer that did not make the kept set: no refresh
  putJson(path.join(v3, 'claude', 'metrics.json'), { v: 1, status: 'done', stage: 'writer', engine: 'claude', merge: 'm1', suiteHash: 'h-other', leak: { suspect: false, lines: [] } });
  s.out.logs.length = 0;
  assert.equal(await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  assert.equal(s.out.logs.at(-1), 'judge/v3/kept.json: not refreshed (kept set made by other writers)');
  // an old kept.json (no triage key) whose codex suite needs a triage that is not on disk: that suite is left as it was
  putJson(path.join(v3, 'claude', 'metrics.json'), { v: 1, status: 'done', stage: 'writer', engine: 'claude', merge: 'm1', suiteHash: 'h-claude', leak: { suspect: false, lines: [] } });
  const oldSuites = {
    claude: { kept: [{ file: 'test/a.test.mjs', name: 'Ana keeps the rule' }], dropped: [], leak: false },
    codex: { kept: [{ file: 'test/b.test.mjs', name: 'Ana keeps the rule', aDefect: true }], dropped: [], leak: true },
  };
  putJson(path.join(v3, 'kept.json'), { keptId: keptIdOf(oldSuites, { claude: 'h-claude', codex: 'h-codex' }), merge: 'm1', suites: oldSuites });
  s.out.logs.length = 0;
  assert.equal(await main(['rescan', '--ticket', '9001', '--repo', s.r.repo, '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  assert.equal(s.out.logs.at(-1), 'judge/v3/kept.json: claude no leak, codex leak suspected (kept: triage not proven), quality3 of 0 results');
  assert.equal(JSON.parse(readFileSync(path.join(v3, 'kept.json'), 'utf8')).suites.codex.leak, true);
});

test('cleanup removes the sandbox', async (t) => {
  const s = await setup(t);
  assert.equal(await main(['cleanup', '--ticket', '9001', '--dir', s.root], s.io), 0);
  assert.deepEqual(readdirSync(s.root), []);
});

/**
 * Adds the target `web` (the fake repo of `s`, a fake node folder, the pnpm setup, `target` on top) to the targets file of
 * `s.root` and prepares its sandbox `<root>/web/9001/` with a fake gh that gives the PR title and has no issue.
 * Gives { bin, node, dir, runB(extraEnv) }.
 */
async function targetSandbox(t, s, target = {}) {
  const bin = fakeBin(t, { merge: s.r.merge, title: 'Ana adds a cart' });
  const node = folder(t, 'ab-node-');
  writeTargets(s.root, { web: { root: s.r.repo, node, setup: [['pnpm', 'install', '--frozen-lockfile']], envKeys: ['FAKE_PNPM_SLEEP', 'FAKE_PNPM_MAKE'],
    tickets: [{ pr: 9001, slug: SLUG }], ...target } });
  const env = { ...s.env, PATH: bin.PATH };
  const run = (cmd, args, opts = {}) => defaultRun(cmd, args, { ...opts, env: { ...process.env, PATH: bin.PATH } });
  // no --ticket and no --repo: the PR number is the ticket, the repo is the target root
  assert.equal(await main(['prepare', '--target', 'web', '--pr', '9001', '--dir', s.root], { ...s.io, env, deps: { run } }), 0, s.out.errors.join('\n'));
  const dir = path.join(s.root, 'web', '9001');
  const runB = (extraEnv = {}) => main(['run-b', '--target', 'web', '--ticket', '9001', '--dir', s.root, '--model', 'claude-test-1'],
    { ...s.io, env: { ...env, ...extraEnv }, deps: { claude: bin.claude, sampler: fakeSampler() } });
  return { bin, node, dir, runB };
}

test('rescan --target rescans the B runs and the experiment 2 stages, and a read of a target deny path is a leak', async (t) => {
  const s = await setup(t);
  const deny = folder(t, 'ab-deny-');
  const { dir } = await targetSandbox(t, s, { deny: [deny] });
  writeBRun(dir, 1, { log: rescanLog(), metrics: bMetrics({ suspect: false, lines: [] }) });
  const old = { suspect: true, lines: ['Bash (path outside the tree): x'] };
  writeStage(dir, 'reviews/b-1-codex', { leak: old, commands: ["/bin/zsh -lc \"sed -n '1,5p' ../change.patch\""] });
  writeStage(dir, 'reviews/x-1-codex', { leak: { suspect: false, lines: [] }, commands: [`/bin/zsh -lc 'cat ${deny}/secrets.txt'`] });
  s.out.logs.length = 0;
  assert.equal(await main(['rescan', '--target', 'web', '--ticket', '9001', '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  assert.deepEqual(s.out.logs, [
    'b-1: active 10 min, no leak',
    'reviews/b-1-codex: no leak (before: leak suspected)',
    'reviews/x-1-codex: leak suspected (1 lines) (before: no leak)',
  ]);
});

test('prepare --target with an unknown key or a bad targets file exits 2 with the message', async (t) => {
  const root = folder(t, 'ab-root-');
  const errors = [];
  const io = { log: () => {}, error: (e) => errors.push(e), env: { PATH: process.env.PATH } };
  assert.equal(await main(['prepare', '--target', 'nope', '--pr', '1', '--dir', root], io), 2);
  assert.match(errors.join('\n'), /no target nope in /);
  writeTargets(root, { web: { root: 'made-up/shop-web' } });
  errors.length = 0;
  assert.equal(await main(['prepare', '--target', 'web', '--pr', '1', '--dir', root], io), 2);
  assert.match(errors.join('\n'), /targets\.json: web\.root: must be an absolute path/);
  assert.equal(existsSync(path.join(root, 'web')), false);
});

test('prepare and run-b with a target: target sandbox, PR title, pnpm setup with its own home, node folder first, clock after the setup', async (t) => {
  const s = await setup(t);
  const tg = await targetSandbox(t, s);
  const saved = JSON.parse(readFileSync(path.join(tg.dir, 'ticket.json'), 'utf8'));
  assert.equal(saved.target, 'web');
  assert.equal(saved.number, 9001);
  assert.equal(saved.title, 'Ana adds a cart');
  assert.equal(saved.repo, s.r.repo);
  assert.equal(await tg.runB({ FAKE_PNPM_SLEEP: '1' }), 0, s.out.errors.join('\n'));
  const runDir = path.join(tg.dir, 'runs', 'b-1');
  const ok = readFileSync(path.join(runDir, 'tree', 'node_modules', '.ok'), 'utf8');
  assert.match(ok, new RegExp(`^HOME=${path.join(runDir, 'setup-home')}`, 'm'));
  assert.match(readFileSync(path.join(runDir, 'setup.log'), 'utf8'), /^\$ pnpm install --frozen-lockfile$/m);
  const m = metricsOf(tg.dir);
  assert.equal(m.status, 'done');
  assert.equal(m.target, 'web');
  assert.equal(m.setup.ok, true);
  // B's clock starts after the setup (wallMin rounds to 0.1 min and cannot show the 1 s sleep)
  assert.ok(Date.parse(m.startedAt) >= m.setup.endedAt, `${m.startedAt} before ${m.setup.endedAt}`);
  assert.match(seenOf(tg.dir), new RegExp(`^PATH=${tg.node}:${tg.bin.bin}:`, 'm'));
  // the claude-config sandbox of the same ticket number stays as it was
  assert.equal(existsSync(path.join(s.dir, 'runs', 'b-1')), false);
});

test('run-b with a target whose setup fails exits 1, starts no session and writes metrics with the setup status', async (t) => {
  const s = await setup(t);
  const tg = await targetSandbox(t, s);
  writeFileSync(tg.bin.pnpm, '#!/bin/sh\necho "Ana lockfile is out of date" >&2\nexit 4\n');
  assert.equal(await tg.runB(), 1);
  const runDir = path.join(tg.dir, 'runs', 'b-1');
  assert.equal(existsSync(path.join(runDir, 'log.jsonl')), false);
  assert.equal(existsSync(path.join(runDir, 'metrics-error.txt')), false);
  const m = metricsOf(tg.dir);
  assert.equal(m.status, 'failed: target setup pnpm install --frozen-lockfile exit 4');
  assert.equal(m.setup.ok, false);
  assert.match(readFileSync(path.join(runDir, 'setup.log'), 'utf8'), /Ana lockfile is out of date/);
  assert.equal(existsSync(path.join(tg.dir, '.lock')), false);
});

test('run-b with a target denies its deny paths, flags their reads as a leak, and keeps the setup files out of B\'s diff', async (t) => {
  const s = await setup(t);
  const deny = folder(t, 'ab-deny-');
  const tg = await targetSandbox(t, s, { deny: [deny] });
  // the fake session reads a file of the deny path with Bash (the deny rules do not stop Bash)
  const log = FAKE_LOG.split('\n');
  log.splice(1, 0, JSON.stringify({ type: 'assistant', session_id: 's-1', parent_tool_use_id: null,
    message: { id: 'm0', content: [{ type: 'tool_use', id: 't0', name: 'Bash', input: { command: `cat ${deny}/cart.ts` } }] } }));
  writeFileSync(tg.bin.claude, `#!/bin/sh\ncat > /dev/null\nprintf '%s\\n' "$@" > "$HOME/args.txt"\necho "made by b" > b.txt\ncat <<'EOF'\n${log.join('\n')}\nEOF\nexit 0\n`);
  assert.equal(await tg.runB({ FAKE_PNPM_MAKE: 'setup-made.txt' }), 0, s.out.errors.join('\n'));
  const runDir = path.join(tg.dir, 'runs', 'b-1');
  const args = readFileSync(path.join(runDir, 'home', 'args.txt'), 'utf8').split('\n');
  for (const tool of ['Read', 'Glob', 'Grep']) assert.ok(args.includes(`${tool}(/${deny}/**)`), `${tool} rule of ${deny}`);
  const m = metricsOf(tg.dir);
  assert.equal(m.leak.suspect, true);
  assert.ok(m.leak.lines.some((l) => l.startsWith('Bash: ') && l.includes(`${deny}/cart.ts`)), m.leak.lines.join('\n'));
  // the file that the setup made is in the strip commit: B's diff holds only b.txt
  const tree = path.join(runDir, 'tree');
  assert.equal(git(tree, 'diff', '--name-only', `${m.resultCommit}~1`, m.resultCommit), 'b.txt');
  assert.equal(git(tree, 'ls-files', 'setup-made.txt'), 'setup-made.txt');
  assert.deepEqual(m.diff, { files: 1, added: 1, deleted: 0 });
});

test('run-b with a target stopped by SIGTERM during the setup exits 143 with stopped: signal and starts no session', async (t) => {
  const s = await setup(t);
  const tg = await targetSandbox(t, s);
  const child = spawn(process.execPath, [AB, 'run-b', '--target', 'web', '--ticket', '9001', '--dir', s.root, '--model', 'claude-test-1'],
    { env: { ...s.env, PATH: tg.bin.PATH, FAKE_PNPM_SLEEP: '30' }, stdio: 'ignore' });
  const closed = new Promise((r) => child.once('close', (code) => r(code)));
  const ok = path.join(tg.dir, 'runs', 'b-1', 'tree', 'node_modules', '.ok');
  for (let i = 0; i < 200 && !existsSync(ok); i++) await sleep(50);
  assert.ok(existsSync(ok), 'the setup started');
  child.kill('SIGTERM');
  assert.equal(await closed, 143);
  const m = metricsOf(tg.dir);
  assert.equal(m.status, 'stopped: signal');
  assert.equal(existsSync(path.join(tg.dir, 'runs', 'b-1', 'log.jsonl')), false);
  assert.equal(existsSync(path.join(tg.dir, '.lock')), false);
});

test('side-a with a target counts the unit files by its test pattern and writes the target key', async (t) => {
  const s = await setup(t);
  const tg = await targetSandbox(t, s, { testPattern: '^src/' });
  const root = folder(t, 'ab-records-');
  const start = new Date(2026, 0, 5, 10, 5, 0).getTime();
  fakeRun(t, { repo: s.r.repo, slug: SLUG, launchedMs: start, firstMs: start + 10000, endMs: start + 600000 });
  const deps = { projectsDir: path.join(root, 'projects'), codexDir: path.join(root, 'codex'), tasksText: () => null };
  assert.equal(await main(['side-a', '--target', 'web', '--ticket', '9001', '--slug', SLUG, '--dir', s.root], { ...s.io, deps }), 0, s.out.errors.join('\n'));
  const m = metricsOf(tg.dir, 'a-1');
  assert.equal(m.target, 'web');
  // the merge tree of the fake repo has src/a.mjs and src/a.test.mjs below src/
  assert.equal(m.tests.unitFiles, 2);
  assert.equal(existsSync(path.join(s.dir, 'runs', 'a-1')), false);
});

test('status lists the target lines after the claude-config lines, --target only that target, and a bad targets file as one line', async (t) => {
  const s = await setup(t);
  assert.equal(await s.runB(), 0, s.out.errors.join('\n'));
  const tg = await targetSandbox(t, s);
  assert.equal(await tg.runB(), 0, s.out.errors.join('\n'));
  const status = async (args) => { s.out.logs.length = 0; assert.equal(await main(['status', '--dir', s.root, ...args], s.io), 0); return s.out.logs.join('\n').split('\n'); };
  const all = await status([]);
  assert.match(all[0], /^9001 {2}b 1 {2}done /);
  assert.match(all[1], /^web 9001 {2}b 1 {2}done /);
  assert.equal(all.length, 2);
  const web = await status(['--target', 'web']);
  assert.deepEqual(web, [all[1]]);
  writeTargets(s.root, '{ "targets": [] }');
  const bad = await status([]);
  assert.deepEqual(bad, [all[0], 'targets.json: targets: must be an object of targets']);
});

test('report --targets writes the phase 2 page; an unknown key, both or neither of --round and --targets exit 2', async (t) => {
  const s = await setup(t);
  const tg = await targetSandbox(t, s);
  assert.equal(await tg.runB(), 0, s.out.errors.join('\n'));
  const report = (args) => main(['report', '--dir', s.root, ...args], s.io);
  assert.equal(await report(['--targets', 'web']), 0, s.out.errors.join('\n'));
  const file = path.join(s.root, 'report', 'phase-2.html');
  const html = readFileSync(file, 'utf8');
  assert.match(html, /<section id="target-web">/);
  assert.ok(!html.includes(s.r.repo), 'no target root in the page');
  assert.ok(s.out.logs.includes(`next: node scripts/artifact-copies.mjs --save ${file}`));
  s.out.errors.length = 0;
  assert.equal(await report(['--targets', 'web,nope']), 2);
  assert.match(s.out.errors.join('\n'), /no target nope in /);
  assert.equal(await report(['--round', '1', '--targets', 'web']), 2);
  assert.equal(await report([]), 2);
  assert.match(s.out.errors.join('\n'), /give one of --round <1\|2>, --targets <k1,k2>, --exp 2 and --exp 2 --targets <k1,k2>/);
  s.out.errors.length = 0;
  assert.equal(await report(['--round', '1', '--exp', '2', '--targets', 'web']), 2);
  // --exp 2 with --targets: the experiment 2 page of the targets; an unknown key exits 2
  s.out.logs.length = 0;
  assert.equal(await report(['--exp', '2', '--targets', 'web']), 0, s.out.errors.join('\n'));
  const exp2 = path.join(s.root, 'report', 'exp2-targets.html');
  const page2 = readFileSync(exp2, 'utf8');
  assert.match(page2, /<title>A\/B experiment 2 on the targets: web \(#403\)<\/title>/);
  assert.match(page2, /<section id="target-web">/);
  assert.ok(!page2.includes(s.r.repo), 'no target root in the page');
  assert.ok(s.out.logs.includes(`report: ${exp2}`));
  s.out.errors.length = 0;
  assert.equal(await report(['--exp', '2', '--targets', 'nope']), 2);
  assert.match(s.out.errors.join('\n'), /no target nope in /);
});

// ---- experiment 2: variants, judge2, report --exp 2 ----

/** The main() io and deps of a fakeVariantSandbox(): fake claude and codex, the fake real home, no other worktrees. */
const variantIo = (s) => {
  const out = { logs: [], errors: [] };
  const io = {
    log: (l) => out.logs.push(l), error: (e) => out.errors.push(e), env: s.env,
    deps: { claude: s.vbin.claude, codex: s.vbin.codex, realHome: s.realHome, run: s.run, otherWorktrees: () => [], quota: s.quota },
  };
  return { out, io };
};

test('variants runs the stages and prints a line per stage; status lists the x and c runs and the review folders', async (t) => {
  const s = await fakeVariantSandbox(t);
  const { out, io } = variantIo(s);
  const code = await main(['variants', '--ticket', '9001', '--codex-model', 'codex-test-1', '--repo', s.r.repo, '--dir', s.root], io);
  assert.equal(code, 0, [...out.logs, ...out.errors].join('\n'));
  assert.ok(out.logs.some((l) => /^C3 \(c3-1\): \d+ of \d+ findings fixed/.test(l)), out.logs.join('\n'));
  const codexCalls = s.vbin.calls().filter((c) => c.engine === 'codex');
  assert.ok(codexCalls.length > 0);
  out.logs.length = 0;
  assert.equal(await main(['status', '--ticket', '9001', '--dir', s.root], io), 0);
  const lines = out.logs.join('\n');
  assert.match(lines, /^9001 {2}x 1 {2}done /m);
  assert.match(lines, /^9001 {2}c1 1 {2}done .* {2}claude \S+ {2}codex \S+ /m);
  assert.match(lines, /^9001 {2}reviews\/b-1-codex {2}done /m);
  assert.match(lines, /^9001 {2}rechecks\/c1-1-codex {2}done /m);
});

test('variants exits 2 with no sandbox, a bad --only and no Codex model', async (t) => {
  const s = await fakeVariantSandbox(t);
  const { out, io } = variantIo(s);
  const variants = (args) => main(['variants', '--dir', s.root, ...args], io);
  assert.equal(await variants(['--ticket', '9002', '--codex-model', 'codex-test-1']), 2);
  assert.match(out.errors.join('\n'), /no sandbox for ticket 9002: run prepare first/);
  assert.equal(await variants(['--ticket', '9001', '--codex-model', 'codex-test-1', '--only', 'C1,C9']), 2);
  assert.match(out.errors.join('\n'), /--only takes a comma list of C1, C2, C3, C4/);
  // the fake real home has no .codex/config.toml: no model
  assert.equal(await variants(['--ticket', '9001']), 2);
  assert.match(out.errors.join('\n'), /no Codex model: pass --codex-model/);
  assert.equal(s.vbin.calls().length, 0, 'no session started');
  // a model in the Codex config is the default
  writeFileSync(path.join(s.realHome, '.codex', 'config.toml'), 'model = "codex-test-1"\n');
  out.errors.length = 0;
  assert.equal(await variants(['--ticket', '9001', '--only', 'C1']), 0, out.errors.join('\n'));
  const codexCalls = s.vbin.calls().filter((c) => c.engine === 'codex');
  assert.ok(codexCalls.length > 0);
  assert.ok(codexCalls.every((c) => c.args.includes('codex-test-1')), JSON.stringify(codexCalls.map((c) => c.args)));
});

test('judge2 writes the requirement list and prints its lines; a bad --variants exits 2', async (t) => {
  const s = await fakeVariantSandbox(t);
  const { out, io } = variantIo(s);
  const code = await main(['judge2', '--ticket', '9001', '--variants', 'A,B', '--repo', s.r.repo, '--dir', s.root], io);
  assert.equal(code, 0, [...out.logs, ...out.errors].join('\n'));
  assert.equal(out.logs[0], 'requirements: 2 items');
  assert.ok(JSON.parse(readFileSync(path.join(s.dir, 'runs', 'b-1', 'metrics.json'), 'utf8')).quality2);
  assert.equal(await main(['judge2', '--ticket', '9001', '--variants', 'B,Z', '--dir', s.root], io), 2);
  assert.match(out.errors.join('\n'), /--variants takes a comma list of A, B, C1, C2, C3, C4/);
});

/** A fakeVariantSandbox() with a `test/` folder in the base (the writers' folder) and, with `requirements`, the judge v2 list. */
const v3Sandbox = async (t, { requirements = true } = {}) => {
  const s = await fakeVariantSandbox(t, { baseFiles: { 'test/helper.mjs': 'export const HelperValue = 1;\n' } });
  if (requirements) {
    mkdirSync(path.join(s.dir, 'judge', 'v2'), { recursive: true });
    writeFileSync(path.join(s.dir, 'judge', 'v2', 'requirements.json'), JSON.stringify({ items: [
      { id: 'R1', text: 'Ana sees a button', kind: 'behaviour' }, { id: 'R2', text: 'A test checks the button', kind: 'test' },
    ] }));
  }
  return s;
};

test('judge3 exits 0 and prints its lines on a fake sandbox; --model and --codex-model reach the sessions', async (t) => {
  const s = await v3Sandbox(t);
  const { out, io } = variantIo(s);
  const code = await main(['judge3', '--ticket', '9001', '--variants', 'B', '--model', 'claude-test-7', '--codex-model', 'codex-test-7',
    '--repo', s.r.repo, '--dir', s.root], io);
  assert.equal(code, 0, [...out.logs, ...out.errors].join('\n'));
  assert.ok(out.logs.some((l) => /^writer claude: \d+ files, \d+ tests/.test(l)), out.logs.join('\n'));
  assert.ok(out.logs.some((l) => l.startsWith('B: claude ')), out.logs.join('\n'));
  assert.ok(out.logs.some((l) => l.startsWith('judge v3 cost: ')), out.logs.join('\n'));
  const calls = s.vbin.calls();
  assert.ok(calls.some((c) => c.engine === 'claude' && c.args.includes('claude-test-7')), 'the Claude model');
  assert.ok(calls.some((c) => c.engine === 'codex' && c.args.includes('codex-test-7')), 'the Codex model');
  assert.ok(JSON.parse(readFileSync(path.join(s.dir, 'runs', 'b-1', 'metrics.json'), 'utf8')).quality3);
  assert.ok(existsSync(path.join(s.dir, 'judge', 'v3', 'kept.json')));
});

test('judge3 exits 2 with no sandbox, no requirement list, an unknown target of the ticket, a bad --variants or no Codex model', async (t) => {
  const s = await v3Sandbox(t, { requirements: false });
  const { out, io } = variantIo(s);
  const judge3 = (args) => main(['judge3', '--dir', s.root, ...args], io);
  assert.equal(await judge3(['--ticket', '9002', '--codex-model', 'codex-test-1']), 2);
  assert.match(out.errors.join('\n'), /no sandbox for ticket 9002: run prepare first/);
  assert.equal(await judge3(['--ticket', '9001', '--variants', 'B', '--codex-model', 'codex-test-1']), 2);
  assert.match(out.errors.join('\n'), /run judge2 first/);
  assert.equal(await judge3(['--ticket', '9001', '--variants', 'B,Z', '--codex-model', 'codex-test-1']), 2);
  assert.match(out.errors.join('\n'), /--variants takes a comma list of A, B, C1, C2, C3, C4/);
  // the fake real home has no .codex/config.toml: no model
  assert.equal(await judge3(['--ticket', '9001', '--variants', 'B']), 2);
  assert.match(out.errors.join('\n'), /no Codex model: pass --codex-model/);
  const ticketFile = path.join(s.dir, 'ticket.json');
  // a ticket that names a target the targets file does not have
  writeTargets(s.root, {});
  writeFileSync(ticketFile, JSON.stringify({ ...JSON.parse(readFileSync(ticketFile, 'utf8')), target: 'example-target' }));
  assert.equal(await judge3(['--ticket', '9001', '--variants', 'B', '--codex-model', 'codex-test-1']), 2);
  assert.match(out.errors.join('\n'), /no target example-target/);
  assert.equal(s.vbin.calls().length, 0, 'no session started');
  assert.equal(existsSync(path.join(s.dir, 'judge', 'v3')), false);
});

test('judge2 with no --variants keeps the judged variants; --variants B judges B again', async (t) => {
  const s = await fakeVariantSandbox(t);
  const { out, io } = variantIo(s);
  const judge = (extra = []) => main(['judge2', '--ticket', '9001', ...extra, '--repo', s.r.repo, '--dir', s.root], io);
  const judges = () => s.vbin.calls().filter((c) => c.kind === 'judge2').length;
  // Judge the other available variants first so the retry has no new variant to judge.
  assert.equal(await judge(), 0, [...out.logs, ...out.errors].join('\n'));
  assert.equal(await judge(['--variants', 'B']), 0, [...out.logs, ...out.errors].join('\n'));
  const recFile = path.join(s.dir, 'judge', 'v2', 'B.json');
  const recText = readFileSync(recFile, 'utf8');
  const before = judges();
  const callsBefore = s.vbin.calls().length;
  out.logs.length = 0;
  assert.equal(await judge(), 0, [...out.logs, ...out.errors].join('\n'));
  assert.ok(out.logs.includes('B: kept (judged before)'), out.logs.join('\n'));
  assert.ok(out.logs.includes('A: kept (judged before)'), out.logs.join('\n'));
  assert.equal(judges(), before, 'no new judge session');
  assert.equal(s.vbin.calls().length, callsBefore, 'no new AI session');
  assert.equal(readFileSync(recFile, 'utf8'), recText);
  writeFileSync(recFile, JSON.stringify({ ...JSON.parse(recText), testMarker: 'old record' }));
  out.logs.length = 0;
  assert.equal(await judge(['--variants', 'B']), 0, [...out.logs, ...out.errors].join('\n'));
  assert.ok(!out.logs.includes('B: kept (judged before)'), out.logs.join('\n'));
  assert.equal(judges(), before + 1);
  assert.equal(JSON.parse(readFileSync(recFile, 'utf8')).testMarker, undefined, 'the record was rewritten');
});

test('report --exp 2 writes the experiment 2 page and prints the artifact-copies line', async (t) => {
  const s = await fakeVariantSandbox(t);
  const { out, io } = variantIo(s);
  const code = await main(['report', '--exp', '2', '--dir', s.root], { ...io, deps: { ...io.deps, tickets: [{ ticket: 9001, pr: 42, slug: SLUG }] } });
  assert.equal(code, 0, out.errors.join('\n'));
  const file = path.join(s.root, 'report', 'exp-2.html');
  assert.match(readFileSync(file, 'utf8'), /A\/B experiment 2: #9001/);
  assert.ok(out.logs.includes(`next: node scripts/artifact-copies.mjs --save ${file}`));
});

// ---- experiment 2 on a target ----

/** The judge v3 writers of a target sandbox: the Claude writer gives no file, the Codex writer one Jest marks suite in src/orders. */
const TARGET_V3_CONTROL = {
  claude: { acceptance: { answer: { files: [], untestable: [{ id: 'R1', why: 'no name' }, { id: 'R2', why: 'no name' }] } } },
  codex: { acceptance: { answer: { files: [{ folder: 'src/orders', suffix: '.spec.ts', covers: ['R1', 'R2'], text: [
    "import { listOrders } from './orders.service';", '// ab-fake passed lists the orders', '',
  ].join('\n') }], untestable: [] } } },
};

test('variants --target and judge3 --target run on the target sandbox <root>/api/42/ and print their lines', async (t) => {
  const s = await fakeVariantSandbox(t, { target: true, control: TARGET_V3_CONTROL, baseFiles: { 'src/orders/orders.service.ts': 'export const listOrders = () => [];\n' } });
  const { out, io } = variantIo(s);
  assert.equal(s.dir, path.join(s.root, 'api', '42'));
  const code = await main(['variants', '--target', 'api', '--ticket', '42', '--only', 'C3,C4', '--codex-model', 'codex-test-1', '--dir', s.root], io);
  assert.equal(code, 0, [...out.logs, ...out.errors].join('\n'));
  assert.ok(out.logs.some((l) => /^C3 \(c3-1\): \d+ of \d+ findings fixed/.test(l)), out.logs.join('\n'));
  for (const run of ['x-1', 'c3-1', 'c4-1']) assert.equal(metricsOf(s.dir, run).status, 'done', run);
  assert.equal(metricsOf(s.dir, 'x-1').setup.ok, true, 'the target setup ran in x-1');
  out.logs.length = 0;
  const j = await main(['judge3', '--target', 'api', '--ticket', '42', '--variants', 'B,C3,C4', '--codex-model', 'codex-test-1', '--dir', s.root], io);
  assert.equal(j, 0, [...out.logs, ...out.errors].join('\n'));
  assert.ok(out.logs.some((l) => /^requirements: 2 items/.test(l)), out.logs.join('\n'));
  for (const v of ['B', 'C3', 'C4']) assert.ok(out.logs.some((l) => l.startsWith(`${v}: `)), `${v}\n${out.logs.join('\n')}`);
  assert.ok(out.logs.some((l) => l.startsWith('judge v3 cost: ')), out.logs.join('\n'));
  assert.ok(metricsOf(s.dir, 'c4-1').quality3, 'C4 has a judge v3 result');
});

test('variants, judge3 and report --exp 2 with an unknown --target exit 2 with no target nope', async (t) => {
  const s = await fakeVariantSandbox(t, { target: true });
  const { out, io } = variantIo(s);
  const calls = s.vbin.calls().length;
  const cases = [
    ['variants', '--target', 'nope', '--ticket', '42', '--codex-model', 'codex-test-1'],
    ['judge3', '--target', 'nope', '--ticket', '42', '--codex-model', 'codex-test-1'],
    ['report', '--exp', '2', '--targets', 'nope'],
  ];
  for (const args of cases) {
    out.errors.length = 0;
    assert.equal(await main([...args, '--dir', s.root], io), 2, args.join(' '));
    assert.match(out.errors.join('\n'), /no target nope/, args.join(' '));
  }
  assert.equal(s.vbin.calls().length, calls, 'no session started');
});

test('variants --target stopped by SIGTERM during the x-1 setup exits 143 with stopped: signal and starts no codex', async (t) => {
  const s = await fakeVariantSandbox(t, { target: true });
  const child = spawn(process.execPath, [AB, 'variants', '--target', 'api', '--ticket', '42', '--only', 'C4', '--codex-model', 'codex-test-1', '--dir', s.root],
    { env: { ...s.env, FAKE_PNPM_SLEEP: '30' }, stdio: 'ignore' });
  const closed = new Promise((r) => child.once('close', (code) => r(code)));
  const ok = path.join(s.dir, 'runs', 'x-1', 'tree', 'node_modules', '.ok');
  for (let i = 0; i < 200 && !existsSync(ok); i++) await sleep(50);
  assert.ok(existsSync(ok), 'the setup started');
  child.kill('SIGTERM');
  assert.equal(await closed, 143);
  assert.equal(metricsOf(s.dir, 'x-1').status, 'stopped: signal');
  assert.deepEqual(s.vbin.calls(), [], 'no codex started');
  assert.equal(existsSync(path.join(s.dir, '.lock')), false);
});

test('cleanup --target removes only the target sandbox', async (t) => {
  const s = await setup(t);
  const tg = await targetSandbox(t, s);
  assert.equal(await main(['cleanup', '--target', 'web', '--ticket', '9001', '--dir', s.root], s.io), 0, s.out.errors.join('\n'));
  assert.equal(existsSync(tg.dir), false);
  assert.ok(existsSync(path.join(s.dir, 'ticket.json')));
  assert.ok(s.out.logs.includes('removed the sandbox of ticket 9001 of target web'));
});

test('targets --check 1: a good file exits 0; a failing probe, no file and no targets exit 2', async (t) => {
  const r = fakeRepo(t);
  git(r.repo, 'update-ref', 'refs/remotes/origin/HEAD', r.merge);
  const root = folder(t, 'ab-root-');
  const out = { logs: [], errors: [] };
  const check = () => { out.logs.length = 0; return main(['targets', '--check', '1', '--dir', root], { log: (l) => out.logs.push(l), error: (e) => out.errors.push(e), env: { PATH: process.env.PATH } }); };
  assert.equal(await check(), 2);
  assert.match(out.logs.join('\n'), /^no targets file: /m);
  writeTargets(root, {});
  assert.equal(await check(), 2);
  assert.match(out.logs.join('\n'), /^no targets in /m);
  writeTargets(root, { web: { root: r.repo, tickets: [{ pr: 9001, slug: SLUG }] } });
  assert.equal(await check(), 0, out.logs.join('\n'));
  const lines = out.logs.join('\n');
  assert.match(lines, new RegExp(`^web: origin/HEAD ${r.merge.slice(0, 8)}$`, 'm'));
  assert.match(lines, /^web: node -v → v\d+\./m);
  assert.match(lines, /^web: 1 judge rule, 1 ticket, 0 checks, 0 hard rules$/m);
  writeTargets(root, { web: { root: r.repo, probe: [['node', '-e', 'process.exit(3)']] } });
  assert.equal(await check(), 2);
  assert.match(out.logs.join('\n'), /^web: node -e process\.exit\(3\) → exit 3 {2}FAILED$/m);
});

test('bad arguments exit 2 with the usage text', async () => {
  for (const argv of [['run-b'], ['run-b', '--ticket', '../x'], ['nothing'], [], ['status', '--what', '1'], ['run-b', '--ticket', '9001', '--n', '0'],
    ['targets'], ['targets', '--check', '2'], ['report', '--round', '1', '--targets', 'web'],
    ['run-b', '--ticket', '9001', '--max-minutes', 'Infinity'], ['run-b', '--ticket', '9001', '--max-minutes', '50000'],
    ['judge'], ['judge', '--ticket', '9001', '--n', 'x'], ['judge', '--ticket', '9001', '--plan', 'x'],
    ['report', '--exp', '3'], ['report', '--round', '1', '--exp', '2'], ['variants'], ['variants', '--ticket', '9001', '--n', '1'],
    ['judge2'], ['judge2', '--ticket', '9001', '--only', 'B'], ['judge3'], ['judge3', '--ticket', '9001', '--n', '1']]) {
    const errors = [];
    assert.equal(await main(argv, { log: () => {}, error: (s) => errors.push(s), env: { AB_TEST_DIR: '/nonexistent-ab' } }), 2, argv.join(' '));
    assert.ok(errors.join('\n').includes(USAGE), argv.join(' '));
  }
});
