import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { worktreesRoutes } from '../routes/worktrees.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'worktrees-unit-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const root = path.join(dir, 'repo'), wt = path.join(dir, 'trees', 'feature');
mkdirSync(root); mkdirSync(wt, { recursive: true });
const proj = { root, worktrees: path.dirname(wt), legacyWorktrees: path.join(dir, 'legacy'),
  plansDir: path.join(dir, 'plans'), doneDir: path.join(dir, 'done') };
let busy = { push: false, pulls: 0 };
const api = worktreesRoutes({ ENV: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  transcriptDirFor: () => path.join(dir, 'absent'), PR_UPDATE_DIR: () => path.join(dir, 'updates'), tilde: (s) => s,
  prLists: {}, ownBranch: () => 'feature', dashPushNow: () => ({ busyOf: () => busy, busySet: (_root, v) => { busy = v; } }),
  gitRaw: async (_root, args) => args[0] === 'worktree'
    ? { ok: true, out: `worktree ${root}\nHEAD abc\nbranch refs/heads/main\n\nworktree ${wt}\nHEAD def\nbranch refs/heads/feature\n\n` }
    : { ok: true, out: '' } });

test('porcelain worktrees are parsed, mapped and exclude plan run paths', async () => {
  assert.deepEqual(api.routes, []);
  assert.deepEqual(api.worktreesFor(proj), []);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(api.extWorktree(proj, 'wt.feature').branch, 'feature');
  assert.equal(api.extWorktree(proj, 'plan').path, wt);
  assert.equal(api.extWorktree(proj, 'wt.missing'), null);
  mkdirSync(proj.plansDir); writeFileSync(path.join(proj.plansDir, 'feature.md'), '# Ana Example');
  const other = worktreesRoutes({ ENV: {}, transcriptDirFor: () => '', PR_UPDATE_DIR: () => path.join(dir, 'updates'), tilde: (s) => s,
    prLists: {}, ownBranch: () => null, gitRaw: async () => ({ ok: true, out: `worktree ${root}\n\nworktree ${wt}\nbranch refs/heads/feature\n\n` }) });
  other.worktreesFor(proj);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(other.worktreesFor(proj), []);
});
test('pull in a local repository without a remote fails and releases its lock', async () => {
  execFileSync('git', ['init', '-b', 'main', root], { stdio: 'ignore' });
  execFileSync('git', ['-C', root, '-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '--allow-empty', '-m', 'Initial'], { stdio: 'ignore' });
  const result = await api.pullRoot(proj, 'main');
  assert.match(result, /Not pulled: git pull --ff-only failed/);
  assert.equal(busy.pulls, 0);
  busy = { push: true, pulls: 0 };
  assert.match(await api.pullRoot(proj, 'main'), /plan push runs/);
});
