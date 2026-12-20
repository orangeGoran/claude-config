// Tests of the Stop action: the process tree, the report mark and the stop of real processes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parsePs, stopTargets, stoppedReport, stopProcesses, psRows } from './stop-run.mjs';
import { stopRunRoutes } from './routes.mjs';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 50)); }
  return false;
};

test('parsePs reads pid, ppid and the command line', () => {
  assert.deepEqual(parsePs('  12   1 bash run.sh --x\n  13 12 sleep 5\nbad line\n'),
    [{ pid: 12, ppid: 1, cmd: 'bash run.sh --x' }, { pid: 13, ppid: 12, cmd: 'sleep 5' }]);
});

test('stopTargets takes the roots, the marked processes and all their children, never the server', () => {
  const rows = [
    { pid: 1, ppid: 0, cmd: 'launchd' },
    { pid: 50, ppid: 1, cmd: 'node server.mjs' },
    { pid: 10, ppid: 1, cmd: 'bash auto-pipeline.sh' },
    { pid: 11, ppid: 10, cmd: 'claude -p /skill-auto-pipeline a.md' },
    { pid: 12, ppid: 11, cmd: 'node --test x' },
    { pid: 20, ppid: 1, cmd: 'auto-pipeline codex: /skill-auto-pipeline a.md' },
    { pid: 21, ppid: 20, cmd: 'codex exec' },
    { pid: 30, ppid: 1, cmd: 'claude -p /skill-auto-pipeline xa.md' },
    { pid: 40, ppid: 1, cmd: 'claude -p /skill-auto-pipeline b.md' },
  ];
  assert.deepEqual([...stopTargets(rows, { roots: [10], mark: 'skill-auto-pipeline a.md', self: 50 })].sort((a, b) => a - b),
    [10, 11, 12, 20, 21]);
  // a dead root and no mark: nothing
  assert.equal(stopTargets(rows, { roots: [99] }).size, 0);
  // the server and its parents are never stopped, also when a root names them
  assert.equal(stopTargets(rows, { roots: [50], self: 50 }).size, 0);
});

test('stoppedReport ends an unfinished run and keeps a final status', () => {
  const head = '# Auto-pipeline run: a\n\n- **Mode**: pr (to PR)\n- **Outcome**: running\n\n## Status: VERIFYING\n\n## Timeline\n- 2026-12-20 10:00:00 — started\n';
  const out = stoppedReport(head, '2026-12-20 10:05:00');
  assert.match(out, /^## Status: ENDED — stopped by the owner; Resume$/m);
  assert.match(out, /^- \*\*Outcome\*\*: failed$/m);
  assert.ok(out.endsWith('- 2026-12-20 10:05:00 — stopped by the owner from the dashboard; resume to continue\n'));
  const pr = head.replace('VERIFYING', 'PR OPEN — https://example.test/pr/1').replace('running', 'needs-you');
  const kept = stoppedReport(pr, '2026-12-20 10:05:00');
  assert.match(kept, /^## Status: PR OPEN/m);
  assert.match(kept, /^- \*\*Outcome\*\*: needs-you$/m);
  assert.match(kept, /stopped by the owner from the dashboard/);
  // VERIFIED is final only in the verify mode
  assert.match(stoppedReport(head.replace('VERIFYING', 'VERIFIED'), 'x'), /^## Status: ENDED/m);
  assert.match(stoppedReport(head.replace('VERIFYING', 'VERIFIED').replace('pr (to PR)', 'verify (stop)'), 'x'), /^## Status: VERIFIED$/m);
});

test('stopProcesses stops a chain with its child and a marked process, and nothing else', async () => {
  const mark = 'skill-auto-pipeline stop-test-' + process.pid + '.md';
  // the chain: a bash with a sleeping child; the marked process: a sleep whose argv[0] holds the mark
  const chain = spawn('bash', ['-c', 'sleep 600 & wait'], { detached: true, stdio: 'ignore' });
  const marked = spawn('bash', ['-c', `exec -a "claude -p /${mark}" sleep 600`], { detached: true, stdio: 'ignore' });
  const other = spawn('sleep', ['600'], { detached: true, stdio: 'ignore' });
  try {
    let child = null;
    assert.ok(await until(async () => {
      const rows = await psRows();
      child = rows.find((r) => r.ppid === chain.pid)?.pid;
      return child && rows.some((r) => r.cmd.includes(mark));
    }), 'the test processes started');
    const stopped = await stopProcesses({ roots: [chain.pid], mark, graceMs: 2000 });
    assert.ok(stopped.includes(chain.pid) && stopped.includes(child) && stopped.includes(marked.pid));
    assert.ok(!stopped.includes(other.pid));
    assert.ok(await until(() => !alive(child) && !alive(marked.pid)), 'the run processes are gone');
    assert.ok(alive(other.pid), 'another process lives on');
    // a second stop finds nothing
    assert.deepEqual(await stopProcesses({ roots: [chain.pid], mark, graceMs: 100 }), []);
  } finally {
    for (const c of [chain, marked, other]) { try { process.kill(c.pid, 'SIGKILL'); } catch {} }
  }
});

test('stopRun of a pipeline plan marks the report and removes the chain pid file; 409 when nothing runs', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'stop-run-'));
  try {
    const slug = 'stop-route-' + process.pid;
    const chain = spawn('bash', ['-c', 'sleep 600 & wait'], { detached: true, stdio: 'ignore' });
    writeFileSync(path.join(dir, slug + '-chain.pid'), chain.pid + '\n');
    writeFileSync(path.join(dir, slug + '.md'), '# Auto-pipeline run\n\n- **Mode**: pr (to PR)\n- **Outcome**: running\n\n## Status: IMPLEMENTING\n');
    let gen = 0;
    const { stopRun } = stopRunRoutes({ json: () => {}, planPost: (f) => f, loadRuns: () => ({}), invalidateState: () => { gen++; } });
    const proj = { hasPipeline: true, autoRunsDir: dir };
    const [code, body] = await stopRun(proj, slug, { graceMs: 2000 });
    assert.equal(code, 200);
    assert.ok(body.ok && body.stopped >= 1);
    assert.ok(await until(() => !alive(chain.pid)));
    assert.match(readFileSync(path.join(dir, slug + '.md'), 'utf8'), /^## Status: ENDED — stopped by the owner; Resume$/m);
    assert.ok(!existsSync(path.join(dir, slug + '-chain.pid')));
    assert.equal(gen, 1);
    const [again] = await stopRun(proj, slug, { graceMs: 100 });
    assert.equal(again, 409);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
