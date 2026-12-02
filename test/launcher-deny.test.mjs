// The generic launchers (scripts/launcher-template.sh, scripts/worktree-run.sh) pass the repo's
// deny rules to claude as --disallowedTools, before --allowedTools. A fake claude logs its arguments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, chmodSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// a temp folder with a git repo (settings with allow and deny rules, one committed plan),
// a fake claude that writes one line of arguments per call, and a home folder for ~/.claude.json
function setup({ deny }) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'launcher-deny-')));
  const repo = path.join(dir, 'repo');
  const bin = path.join(dir, 'bin');
  const home = path.join(dir, 'home');
  for (const d of [path.join(repo, '.claude', 'scripts'), path.join(repo, '.plans'), bin, home]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(repo, '.claude', 'settings.json'), JSON.stringify({ permissions: { allow: ['Bash(git diff*)'], ...(deny ? { deny } : {}) } }));
  writeFileSync(path.join(repo, '.plans', 'p1.md'), '# p1\n');
  const log = path.join(dir, 'claude.log');
  writeFileSync(path.join(bin, 'claude'), `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> "${log}"\n`);
  chmodSync(path.join(bin, 'claude'), 0o755);
  const git = (...a) => spawnSync('git', ['-C', repo, ...a], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', 'commit', '-q', '-m', 'init');
  const env = { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` };
  const calls = () => readFileSync(log, 'utf8').trim().split('\n');
  return { dir, repo, env, calls };
}

for (const [name, run] of [
  ['launcher-template.sh', (s) => {
    const script = path.join(s.repo, '.claude', 'scripts', 'run-skill.sh');
    copyFileSync(path.join(ROOT, 'scripts', 'launcher-template.sh'), script);
    return spawnSync('bash', [script, 'implement'], { cwd: s.repo, env: s.env, encoding: 'utf8' });
  }],
  ['worktree-run.sh', (s) => spawnSync('bash', [path.join(ROOT, 'scripts', 'worktree-run.sh'), '--repo', s.repo, '--plan', '.plans/p1.md',
    '--prompt', '/implement %PLAN%', '--review', 'none', '--no-submodules'], { env: s.env, encoding: 'utf8' })],
]) {
  test(`${name} passes the deny rules as --disallowedTools, and none when there are none`, () => {
    const s = setup({ deny: ['Bash(git *--ext*)', 'Bash(git *diff*--ou*)'] });
    const n = setup({ deny: null });
    try {
      const r = run(s);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const [line] = s.calls();
      assert.ok(line.includes('--disallowedTools Bash(git *--ext*) Bash(git *diff*--ou*) --allowedTools Bash(git diff*)'), line);
      const r2 = run(n);
      assert.equal(r2.status, 0, r2.stdout + r2.stderr);
      assert.ok(!n.calls()[0].includes('--disallowedTools'), n.calls()[0]);
    } finally {
      rmSync(s.dir, { recursive: true, force: true });
      rmSync(n.dir, { recursive: true, force: true });
    }
  });
}
