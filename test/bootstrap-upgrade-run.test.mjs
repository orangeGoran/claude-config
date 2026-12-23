// Tests for skills/bootstrap-project/scripts/upgrade-run.mjs: the unattended upgrade of one
// repo. Each test makes a throwaway repo with a bare origin in a temp folder, and puts a fake
// claude and a fake gh first in PATH, so no test talks to Claude or GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync, unlinkSync, appendFileSync, symlinkSync, readdirSync, chmodSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testTmpDir } from './test-tmp.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/bootstrap-project');
const SCRIPT = path.join(SKILL, 'scripts/upgrade-run.mjs');
const EXAMPLE = path.join(SKILL, 'references/bootstrap.example.json');
const SKILL_FILE = '.claude/skills/skill-3-test/SKILL.md';
const PROJECT_LINE = 'Acme project line: keep the acme fixtures small.';
const { remoteBranchSha, prBody, symlinkedPath, resumeCommand, question, projectNames, parsePages, repoChecks, checkTail, compareChecks, retiredPresent, splitLeftOut, readLeftOut, LEFT_OUT_FILE } = await import(SCRIPT);

// the fake claude: reads task.json, writes merged/<n> and decisions.json. FAKE_MODE picks a
// bad output for one test. It logs its argv, its cwd and the files of its folder.
const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const dir = process.env.FAKE_DIR, mode = process.env.FAKE_MODE || 'default';
const walk = (d) => fs.readdirSync(d).flatMap((n) => { const p = path.join(d, n); return fs.lstatSync(p).isDirectory() ? walk(p) : [path.relative('.', p)]; });
if (process.env.FAKE_WAIT) while (!fs.existsSync(process.env.FAKE_WAIT)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
const task = JSON.parse(fs.readFileSync('task.json', 'utf8'));
const target = process.env.FAKE_TARGET || ${JSON.stringify(SKILL_FILE)};
fs.mkdirSync('merged', { recursive: true });
const files = task.changed.map((c) => {
  let decision = c.path === target ? (process.env.FAKE_TARGET_DECISION || 'merge') : 'replace';
  if (mode === 'keep-all') decision = 'keep';
  if (decision === 'merge') {
    let text = fs.readFileSync(c.current, 'utf8') + '\\nFake merge line.\\n';
    if (mode === 'placeholder') text += '@@LINT_CMD@@\\n';
    if (mode === 'hunk') text += '@@ -1,3 +1,4 @@\\n';
    if (mode === 'no-bare') text = text.replace(/bare/gi, 'plain');
    if (mode === 'merge-same') text = fs.readFileSync(c.current, 'utf8');
    fs.writeFileSync(c.merged, text);
    if (mode === 'symlink-file') { fs.unlinkSync(c.merged); fs.symlinkSync(path.resolve(c.current), c.merged); }
  }
  return { path: c.path, decision, added: ['fake feature'], kept: ['project line'], dropped: [] };
});
if (mode === 'omit') files.pop();
if (mode === 'extra') files.push({ path: 'not/a/rendered/file.md', decision: 'keep' });
if (mode === 'dup') files.push(files[0]);
if (mode === 'extra-merged') fs.writeFileSync('merged/999', 'stray');
if (mode === 'symlink-dir') { fs.renameSync('merged', 'merged-real'); fs.symlinkSync(path.resolve('merged-real'), 'merged'); }
if (mode === 'bad-decision') files[0].decision = 'rewrite';
if (process.env.FAKE_TOUCH) fs.writeFileSync(process.env.FAKE_TOUCH, 'touched');
if (mode === 'not-json') fs.writeFileSync('decisions.json', '{ not json');
// FAKE_UPDATE: JSON fields over the one template update ("none": no template update)
const update = { path: 'templates/x', feature: 'a run lock', why: 'every project needs it', ...(process.env.FAKE_UPDATE && process.env.FAKE_UPDATE !== 'none' ? JSON.parse(process.env.FAKE_UPDATE) : {}) };
// FAKE_LEFT_OUT: the impact.leftOut list as JSON
const impact = process.env.FAKE_LEFT_OUT ? { leftOut: JSON.parse(process.env.FAKE_LEFT_OUT) } : undefined;
if (mode !== 'not-json' && mode !== 'no-decisions') fs.writeFileSync('decisions.json', JSON.stringify({ files, impact, templateUpdates: process.env.FAKE_UPDATE === 'none' ? [] : [update],
  // FAKE_QUESTION: a plain question, or a grouped one as JSON
  questions: [process.env.FAKE_QUESTION ? (process.env.FAKE_QUESTION.startsWith('{') ? JSON.parse(process.env.FAKE_QUESTION) : process.env.FAKE_QUESTION) : 'Keep the acme lint rule?'] }));
fs.appendFileSync(path.join(dir, 'claude.log'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), names: walk('.'), task,
  decided: files.map((f) => [f.path, f.decision]) }) + '\\n');
console.log('DONE ' + files.length + ' files');
// a session that ends with an error, after it wrote good decisions
if (mode === 'exit-1') process.exit(1);
`;

// the fake gh: logs each call; a file fail-<what> in FAKE_DIR makes one call fail
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const dir = process.env.FAKE_DIR, a = process.argv.slice(2);
fs.appendFileSync(path.join(dir, 'gh.log'), a.join(' ') + '\\n');
const has = (f) => fs.existsSync(path.join(dir, f));
if (a[0] === 'repo' && a[1] === 'view') { process.stdout.write('acme-co\\n'); process.exit(0); }
// the open PR list of the repo (old upgrade PRs): open.json, or none
if (a[0] === 'api' && a[1] === '--paginate') {
  if (has('fail-open-list')) { process.stderr.write('open list failed'); process.exit(1); }
  process.stdout.write(has('open.json') ? fs.readFileSync(path.join(dir, 'open.json')) : '[]'); process.exit(0);
}
if (a[0] === 'pr' && a[1] === 'close') { process.exit(has('fail-close') ? 1 : 0); }
if (a[0] === 'api' && /\\/pulls\\?/.test(a[1])) {
  if (has('fail-list')) { process.stderr.write(process.env.FAKE_GH_STDERR || 'list failed'); process.exit(1); }
  process.stdout.write(has('list.json') ? fs.readFileSync(path.join(dir, 'list.json')) : '[]'); process.exit(0);
}
if (a[0] === 'pr' && a[1] === 'create') {
  if (has('fail-create-once')) { fs.unlinkSync(path.join(dir, 'fail-create-once')); process.stderr.write('create failed'); process.exit(1); }
  fs.copyFileSync(a[a.indexOf('--body-file') + 1], path.join(dir, 'created-body.md'));
  process.stdout.write('https://github.com/acme-co/acme-api/pull/41\\n'); process.exit(0);
}
if (a[0] === 'pr' && a[1] === 'edit') {
  if (a.includes('--add-label') && has('fail-label')) { process.stderr.write('no such label'); process.exit(1); }
  if (a.includes('--body-file') && has('fail-body')) { process.stderr.write('edit failed'); process.exit(1); }
  if (a.includes('--body-file')) fs.copyFileSync(a[a.indexOf('--body-file') + 1], path.join(dir, 'edited-body.md'));
  process.exit(0);
}
// the body on GitHub: pr-body.md (an owner edit), else the body the PR was created with
if (a[0] === 'pr' && a[1] === 'view') {
  const f = ['pr-body.md', 'created-body.md'].find(has);
  process.stdout.write(f ? fs.readFileSync(path.join(dir, f)) : ''); process.exit(0);
}
process.exit(0);
`;

// the fake pnpm (the example answers install with pnpm and check with pnpm lint:check and pnpm typecheck):
// logs its argv and cwd. install makes .husky/_/h.sh like a husky prepare script; a file fail-install
// in FAKE_DIR makes it fail. lint:check passes, or does what the file lint-mode in FAKE_DIR says:
// after (fails only after the apply: the merged skill file has the fake merge line), always (fails
// with the same output each time), more (fails, with more output after the apply), head (fails; after
// the apply one more error comes before the same last 45 lines), sleep-after
// (after the apply it starts a child process and waits; the child writes its pid to sleeper.pid).
const FAKE_PNPM = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), cp = require('child_process');
const dir = process.env.FAKE_DIR, a = process.argv.slice(2);
fs.appendFileSync(path.join(dir, 'pnpm.log'), JSON.stringify({ argv: a, cwd: process.cwd() }) + '\\n');
if (a[0] === 'install') {
  if (fs.existsSync(path.join(dir, 'fail-install'))) { process.stderr.write('ERR_PNPM_FAKE install failed'); process.exit(1); }
  fs.mkdirSync('.husky/_', { recursive: true });
  fs.writeFileSync('.husky/_/h.sh', 'true\\n');
  process.exit(0);
}
// FAKE_STATUS: the run status file; each check writes the step that the status names while it runs
if (process.env.FAKE_STATUS) fs.appendFileSync(path.join(dir, 'steps.log'), JSON.parse(fs.readFileSync(process.env.FAKE_STATUS, 'utf8')).step + '\\n');
if (a[0] !== 'lint:check') process.exit(0);
const mode = fs.existsSync(path.join(dir, 'lint-mode')) ? fs.readFileSync(path.join(dir, 'lint-mode'), 'utf8').trim() : 'pass';
const applied = fs.readFileSync(${JSON.stringify(SKILL_FILE)}, 'utf8').includes('Fake merge line.');
const fail = (lines) => { console.error(lines.join('\\n')); process.exit(1); };
const err = (n) => process.cwd() + '/src/acme-' + n + '.mjs: 3:1 error  "process" is not defined  no-undef (home ' + require('os').homedir() + ')';
if (mode === 'after' && applied) fail([err(1), err(2), '2 problems (2 errors)']);
if (mode === 'always') fail([err(1), '1 problem (1 error)']);
if (mode === 'head') fail([...(applied ? [err('head')] : []), ...Array.from({ length: 45 }, (_, i) => 'same line ' + i)]);
if (mode === 'more') fail(applied ? [err(1), err(2), err(3), '3 problems (3 errors)'] : [err(1), '1 problem (1 error)']);
if (mode === 'sleep-after' && applied) {
  const c = cp.spawn(process.execPath, ['-e', "require('fs').writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 1000)", path.join(dir, 'sleeper.pid')], { stdio: 'inherit' });
  setInterval(() => {}, 1000);
} else process.exit(0);
`;

/**
 * Makes a rendered repo with a bare origin. With `change`, one answer changes and one rendered
 * skill file gets a project line after the apply, so the run has work to do.
 */
function setup({ edit = (p) => { p.git.base = 'main'; return p; }, branch = 'main', change = true } = {}) {
  const dir = testTmpDir('bootstrap-upgrade-test-');
  const home = path.join(dir, 'home'), bin = path.join(dir, 'bin');
  mkdirSync(home); mkdirSync(bin);
  writeFileSync(path.join(bin, 'claude'), FAKE_CLAUDE, { mode: 0o755 });
  writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  writeFileSync(path.join(bin, 'pnpm'), FAKE_PNPM, { mode: 0o755 });
  const env = { ...process.env, HOME: home, PATH: bin + ':' + process.env.PATH, FAKE_DIR: dir,
    GIT_AUTHOR_NAME: 'Ana Example', GIT_COMMITTER_NAME: 'Ana Example',
    GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_EMAIL: 'ana@example.test', GIT_CONFIG_NOSYSTEM: '1' };
  for (const k of ['FAKE_MODE', 'FAKE_WAIT', 'FAKE_TOUCH', 'FAKE_TARGET', 'FAKE_TARGET_DECISION', 'FAKE_QUESTION', 'FAKE_GH_STDERR', 'FAKE_UPDATE', 'FAKE_LEFT_OUT']) delete env[k];
  const g = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const origin = path.join(dir, 'origin.git');
  g(dir, 'init', '-q', '--bare', '-b', branch, origin);
  // counts the pushes that reach origin
  writeFileSync(path.join(origin, 'hooks', 'pre-receive'), `#!/bin/sh\ncat >> "${path.join(dir, 'pushes.log')}"\n`, { mode: 0o755 });
  const repo = path.join(dir, 'acme-api');
  mkdirSync(path.join(repo, '.claude'), { recursive: true });
  g(repo, 'init', '-q', '-b', branch);
  writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'acme-api', private: true, scripts: { test: 'node --test' } }));
  writeFileSync(path.join(repo, '.claude/bootstrap.json'), JSON.stringify(edit(JSON.parse(readFileSync(EXAMPLE, 'utf8'))), null, 2));
  const r = spawnSync(process.execPath, [path.join(SKILL, 'scripts/render.mjs'), '.', '--stage', path.join(dir, 'stage'), '--apply', 'new'], { cwd: repo, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  g(repo, 'add', '-A');
  g(repo, 'commit', '-q', '-m', 'init');
  g(repo, 'remote', 'add', 'origin', origin);
  g(repo, 'push', '-q', '-u', 'origin', branch);
  const t = { dir, repo, origin, env, g, branch, wtDir: path.join(dir, 'worktrees', 'acme-api') };
  if (change) {
    changeAnswer(t, 'node --check index.mjs');
    appendFileSync(path.join(repo, SKILL_FILE), '\n' + PROJECT_LINE + '\n');
    commitPush(t, 'acme: a project line');
  }
  return t;
}
const changeAnswer = (t, lint) => {
  const f = path.join(t.repo, '.claude/bootstrap.json');
  const p = JSON.parse(readFileSync(f, 'utf8'));
  p.stack.commands.lint = lint;
  writeFileSync(f, JSON.stringify(p, null, 2) + '\n');
};
const commitPush = (t, msg) => { t.g(t.repo, 'add', '-A'); t.g(t.repo, 'commit', '-q', '-m', msg); t.g(t.repo, 'push', '-q', 'origin', t.branch); };
const up = (t, args = [], env = {}) => spawnSync(process.execPath, [SCRIPT, t.repo, ...args], { env: { ...t.env, ...env }, encoding: 'utf8' });
const runs = (t) => path.join(t.repo, '.plans/auto-runs');
const status = (t) => JSON.parse(readFileSync(path.join(runs(t), 'bootstrap-upgrade.json'), 'utf8'));
const hashOf = (t) => JSON.parse(execFileSync(process.execPath, [path.join(SKILL, 'scripts/render.mjs'), t.repo, '--status'], { env: t.env, encoding: 'utf8' })).hash;
const names = (t) => { const h = hashOf(t); return { hash: h, branch: `auto/bootstrap-upgrade-${h}`, wt: path.join(t.wtDir, `bootstrap-upgrade-${h}`), body: path.join(runs(t), `bootstrap-upgrade-pr-body-${h}.md`) }; };
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
const claudeLog = (t) => read(path.join(t.dir, 'claude.log')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const ghLog = (t) => read(path.join(t.dir, 'gh.log'));
const pushes = (t) => read(path.join(t.dir, 'pushes.log')).split('\n').filter(Boolean).length;
const hasBranch = (t, b) => t.g(t.repo, 'branch', '--list', b) !== '';
const onOrigin = (t, b) => t.g(t.repo, 'ls-remote', '--heads', 'origin', 'refs/heads/' + b) !== '';
const touch = (t, f, text = '') => writeFileSync(path.join(t.dir, f), text);
// a failed run keeps its run folder in the temp dir for a look: remove it with the test folder.
// maxRetries: a git process of the run can still write a file while the folder is removed (ENOTEMPTY).
const RM = { recursive: true, force: true, maxRetries: 10, retryDelay: 100 };
const done = (t) => {
  try { const d = status(t).runDir; if (d) rmSync(d, RM); } catch {}
  rmSync(t.dir, RM);
};
const noLeftover = (t, n) => {
  assert.ok(!existsSync(n.wt), 'no worktree folder is left');
  assert.ok(!hasBranch(t, n.branch), 'no local branch is left');
};

test('the happy path with --no-push commits the upgrade on its own branch and leaves the main checkout clean', () => {
  const t = setup();
  try {
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(t.g(t.repo, 'rev-list', '--count', `origin/main..${n.branch}`), '1');
    const merged = t.g(t.repo, 'show', `${n.branch}:${SKILL_FILE}`);
    assert.match(merged, /Fake merge line\./);
    assert.ok(merged.includes(PROJECT_LINE));
    const replaced = claudeLog(t)[0].decided.filter(([, d]) => d === 'replace').map(([p]) => p);
    assert.ok(replaced.length > 0, 'the answer change makes more files changed');
    const after = JSON.parse(execFileSync(process.execPath, [path.join(SKILL, 'scripts/render.mjs'), n.wt, '--upgrade', '--json', '--stage', path.join(t.dir, 'check')], { env: t.env, encoding: 'utf8' })).files;
    for (const p of replaced) assert.equal(after.find((f) => f.path === p).status, 'same', `${p} equals the rendered file`);
    assert.equal(JSON.parse(t.g(t.repo, 'show', `${n.branch}:.claude/bootstrap.json`)).renderHash, n.hash);
    assert.equal(status(t).state, 'committed');
    assert.equal(read(n.body).split('\n')[0], `<!-- bootstrap-upgrade ${n.hash} -->`);
    assert.equal(t.g(t.repo, 'status', '--porcelain'), '');
    assert.equal(ghLog(t), '', 'gh is not called with --no-push');
    assert.ok(!existsSync(path.join(runs(t), 'bootstrap-upgrade.lock')), 'the own lock is removed');
    // the pending worktree that gave the hash is removed: from git and from the disk
    assert.ok(!t.g(t.repo, 'worktree', 'list', '--porcelain').includes('bootstrap-upgrade-pending-'));
    assert.ok(!readdirSync(t.wtDir).some((d) => d.startsWith('bootstrap-upgrade-pending-')), readdirSync(t.wtDir).join(', '));
  } finally { done(t); }
});

test('the Claude session sees only the run folder, with numbered files and no instruction files', () => {
  const t = setup();
  try {
    assert.equal(up(t, ['--no-push']).status, 0);
    const [c] = claudeLog(t);
    assert.match(path.basename(c.cwd), /^bootstrap-upgrade-run-/);
    assert.equal(c.argv[0], '-p');
    assert.match(c.argv[1], /^\/bootstrap-project --upgrade --unattended .*\/task\.json$/);
    const i = c.argv.indexOf('--disallowedTools');
    assert.ok(i > 0);
    assert.deepEqual(c.argv.slice(i + 1, i + 4), ['Bash', 'WebFetch', 'WebSearch']);
    assert.ok(!c.argv.includes('--add-dir') && !c.argv.includes('--allowedTools'));
    assert.ok(c.argv.includes('--strict-mcp-config'));
    assert.equal(c.argv[c.argv.indexOf('--permission-mode') + 1], 'acceptEdits');
    for (const f of c.names) assert.ok(!['CLAUDE.md', 'AGENTS.md', 'bootstrap.json'].includes(path.basename(f)), f);
    assert.ok(c.names.includes('refs/unattended.md') && c.names.includes('refs/lessons.md'));
    for (const e of c.task.changed) for (const k of ['current', 'stage', 'merged']) assert.ok(!path.isAbsolute(e[k]) && e[k] === `${k}/${e.n}`);
    assert.equal(c.task.repo, t.repo, "a continued session finds the repo");
    assert.equal(c.task.status, path.join(t.repo, ".plans", "auto-runs", "bootstrap-upgrade.json"));
  } finally { done(t); }
});

test('without --no-push the run pushes the branch, opens a draft PR and adds the no-changelog label', () => {
  const t = setup();
  try {
    const n = names(t);
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    const s = status(t);
    assert.equal(s.state, 'pr');
    assert.equal(s.pr.number, 41);
    assert.ok(onOrigin(t, n.branch));
    assert.ok(ghLog(t).includes(`pr create --draft --base main --head ${n.branch}`));
    const body = read(path.join(t.dir, 'created-body.md'));
    assert.match(body, /\| File \| Decision \|/);
    assert.match(body, /- \[ \] Keep the acme lint rule\?/);
    assert.match(body, new RegExp(`auto-pipeline\\.sh --cleanup bootstrap-upgrade-${n.hash}`));
    assert.ok(ghLog(t).includes('pr edit 41 --add-label no-changelog'));
    assert.ok(existsSync(s.runDir), 'the run folder stays for a continued session');
    // the session id: Claude gets it, the status and the report name it
    assert.match(s.session.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.deepEqual(s.session, { id: s.session.id, runDir: s.runDir, hash: n.hash });
    const argv = claudeLog(t)[0].argv;
    assert.equal(argv[argv.indexOf('--session-id') + 1], s.session.id);
    const report = read(path.join(runs(t), `bootstrap-upgrade-${n.hash}.md`));
    assert.match(report, /- \*\*Result\*\*: draft PR \[#41\]\(https:\/\/github\.com\/acme-co\/acme-api\/pull\/41\)/);
    assert.ok(report.includes(`\n${resumeCommand(s.runDir, s.session.id)}\n`), 'the report has the command that continues the session');
    assert.equal(resumeCommand('/tmp/run-x', 'abc'), "mkdir -p '/tmp/run-x' && cd '/tmp/run-x' && claude --resume abc");
    assert.match(report, /## PR body\n[\s\S]*### Questions for the owner\n\n- \[ \] Keep the acme lint rule\?/);
    assert.ok(!report.includes('<!-- bootstrap-upgrade'), 'no body marker in the report');
  } finally { done(t); }
});

test('a failed label call adds an owner checkbox to the PR body', () => {
  const t = setup();
  try {
    touch(t, 'fail-label');
    assert.equal(up(t).status, 0);
    assert.equal(status(t).state, 'pr');
    assert.match(read(names(t).body), /- \[ \] add the label `no-changelog`/);
    assert.match(read(path.join(t.dir, 'edited-body.md')), /add the label `no-changelog`/);
  } finally { done(t); }
});

test('a failed label call with no other question puts the checkbox in place of "None."', () => {
  const t = setup({ change: false });
  try {
    t.g(t.repo, 'rm', '-q', '.claude/agents/plan-validator.md');
    t.g(t.repo, 'commit', '-q', '-m', 'drop a file');
    t.g(t.repo, 'push', '-q', 'origin', 'main');
    touch(t, 'fail-label');
    assert.equal(up(t).status, 0);
    const body = read(names(t).body);
    assert.match(body, /## Questions for the owner\n\n- \[ \] add the label `no-changelog`\n\n## Verify/);
  } finally { done(t); }
});

test('a failed label call with a grouped question keeps the checkbox apart from the sentence under the heading', () => {
  const t = setup();
  try {
    touch(t, 'fail-label');
    const q = JSON.stringify({ title: 'Changelog form', facts: 'The repo uses a PR body line.', options: [{ text: 'take the check', recommended: true }, { text: 'keep the line' }] });
    assert.equal(up(t, [], { FAKE_QUESTION: q }).status, 0);
    const body = read(path.join(t.dir, 'edited-body.md'));
    assert.match(body, /## Questions for the owner\n\n- \[ \] add the label `no-changelog`\n\nTick one box per question\./);
    assert.match(body, /- \[x\] \*\*A \(recommended\):\*\* take the check/);
  } finally { done(t); }
});

test('a failed label call on a body with no question says so in the TLDR', () => {
  const t = setup({ change: false });
  try {
    t.g(t.repo, 'rm', '-q', '.claude/agents/plan-validator.md');
    t.g(t.repo, 'commit', '-q', '-m', 'drop a file');
    t.g(t.repo, 'push', '-q', 'origin', 'main');
    touch(t, 'fail-label');
    assert.equal(up(t).status, 0);
    const body = read(names(t).body);
    assert.ok(!body.includes('No question for you.'), body);
    assert.match(body, /1 question for you below\./);
  } finally { done(t); }
});

test('an open PR with no saved body: a failed label call adds the checkbox to the body that GitHub has', () => {
  const t = setup();
  try {
    touch(t, 'list.json', JSON.stringify([{ number: 41, html_url: 'https://github.com/acme-co/acme-api/pull/41', state: 'open', merged_at: null }]));
    touch(t, 'pr-body.md', '<!-- bootstrap-upgrade x -->\n\nThe body on GitHub.\n');
    touch(t, 'fail-label');
    assert.equal(up(t).status, 0);
    assert.ok(ghLog(t).includes('pr view 41 --json body'));
    const edited = read(path.join(t.dir, 'edited-body.md'));
    assert.match(edited, /The body on GitHub\./);
    assert.match(edited, /## Questions for the owner\n\n- \[ \] add the label `no-changelog`/);
    assert.equal(status(t).error, null);
  } finally { done(t); }
});

test('a retry after a failed label call keeps the edits the owner made to the PR body on GitHub', () => {
  const t = setup();
  try {
    assert.equal(up(t).status, 0);
    touch(t, 'pr-body.md', read(path.join(t.dir, 'created-body.md')) + '\nOwner note: keep this.\n');
    touch(t, 'list.json', JSON.stringify([{ number: 41, html_url: 'https://github.com/acme-co/acme-api/pull/41', state: 'open', merged_at: null }]));
    touch(t, 'fail-label');
    assert.equal(up(t).status, 0);
    const edited = read(path.join(t.dir, 'edited-body.md'));
    assert.match(edited, /Owner note: keep this\./);
    assert.match(edited, /- \[ \] add the label `no-changelog`/);
  } finally { done(t); }
});

test('a failed label call whose body edit fails too names the label in the status', () => {
  const t = setup();
  try {
    touch(t, 'fail-label');
    touch(t, 'fail-body');
    const r = up(t);
    assert.equal(r.status, 0, 'the PR is open, so the run is done');
    assert.equal(status(t).state, 'pr');
    assert.match(status(t).error, /add the label no-changelog to PR #41 by hand/);
    assert.match(r.stderr, /by hand/);
  } finally { done(t); }
});

test('the PR body redacts secrets in the CONFIG lines that differ', () => {
  const files = [{ path: '.claude/scripts/auto-pipeline.sh', status: 'config', diff: ['- token: sk-test-0000', '+ BASE_BRANCH="main"'] }];
  const body = prBody({ hash: 'abc', slug: 'bootstrap-upgrade-abc', files, changed: [], decisions: { files: [], templateUpdates: [], questions: [] }, alreadyFailing: [] });
  assert.ok(!body.includes('sk-test-0000'), body);
  assert.match(body, /token: <redacted>/);
  assert.match(body, /BASE_BRANCH="main"/);
  assert.match(body, /<details><summary>CONFIG lines that differ from the answers<\/summary>/);
  assert.match(body, /- \*\*Your project settings\*\*: `\.claude\/scripts\/auto-pipeline\.sh` keep their own CONFIG values/);
  const none = prBody({ hash: 'abc', slug: 'bootstrap-upgrade-abc', files: [], changed: [], decisions: { files: [], templateUpdates: [], questions: [] }, alreadyFailing: [] });
  assert.ok(!none.includes('CONFIG lines that differ'), 'no CONFIG block when no line differs');
  assert.match(none, /no CONFIG value differs from the answers/);
});

test('a CONFIG line that differs is never a question for the owner', () => {
  const files = [{ path: '.claude/scripts/post-edit-lint.sh', status: 'config', diff: ['- LINT_FIX_FILE_CMD="eslint --fix"', '+ LINT_FIX_FILE_CMD="pnpm exec eslint --fix"'] }];
  const body = prBody({ hash: 'abc', slug: 'bootstrap-upgrade-abc', files, changed: [], decisions: { files: [], templateUpdates: [], questions: [] }, alreadyFailing: [] });
  const questions = body.split('## Questions for the owner\n\n')[1].split('\n## ')[0];
  assert.equal(questions.trim(), 'None.', body);
  assert.match(body, /No question for you\./);
});

test('the PR body shows the impact lists and the grouped questions with the recommended box ticked', () => {
  const decisions = {
    files: [{ path: 'AGENTS.md', decision: 'merge', added: ['Git rules'], kept: ['Ana Example test data'], dropped: [] }],
    impact: { changes: ['Follow-ups on an open PR are now pushed without asking.'], added: ['A changelog check runs on each PR.'], leftOut: [], fixed: ['AGENTS.md was over 30,000 bytes: a duplicate paragraph went.'] },
    templateUpdates: [],
    questions: [{ title: 'Changelog form', facts: 'The repo uses a PR body line today.', options: [{ text: 'take the Changelog Gate check', recommended: true }, { text: 'keep the PR body line', recommended: false }] }, 'Keep the acme lint rule?'],
  };
  const body = prBody({ hash: 'abc', slug: 'bootstrap-upgrade-abc', files: [], changed: [{ path: 'AGENTS.md', n: 1 }], decisions, alreadyFailing: [] });
  assert.match(body, /## ⚠️ What changes in your current setup\n\n- Follow-ups on an open PR are now pushed without asking\./);
  assert.match(body, /## ✨ New behaviour\n\n- A changelog check runs on each PR\./);
  assert.match(body, /## 🛠️ Fixed without asking\n\n- AGENTS\.md was over 30,000 bytes/);
  assert.ok(!body.includes('Left out on purpose'), 'an empty list is left out');
  assert.match(body, /\*\*1\. Changelog form\*\*\nThe repo uses a PR body line today\.\n- \[x\] \*\*A \(recommended\):\*\* take the Changelog Gate check\n- \[ \] B: keep the PR body line\n\n\*\*Other checks\*\*\n\n- \[ \] Keep the acme lint rule\?\n\n## Verify/);
  assert.match(body, /2 questions for you below\./);
  // the TLDR: verdict, what the owner notices (impact without a tldr), the question titles, the counts in small print
  const tldr = body.split('## TLDR\n\n')[1].split('\n## ')[0];
  assert.match(tldr, /^\*\*Safe to merge:\*\* no check of this repo fails because of the upgrade\.\n/);
  assert.match(tldr, /\*\*What changes for you:\*\*\n\n- Follow-ups on an open PR are now pushed without asking\.\n- A changelog check runs on each PR\.\n/);
  assert.match(tldr, /\*\*You decide:\*\* 2 questions for you below\.\n\n- Changelog form\n- Keep the acme lint rule\?\n/);
  assert.match(tldr, /<sub>Template `abc`: 0 replaced, 1 merged, 0 kept, 0 new\. Details below\.<\/sub>/);
  // a tldr list wins over the impact lists; an already failing check is named in the verdict; max 3 titles
  const own = prBody({ hash: 'abc', slug: 'bootstrap-upgrade-abc', files: [], changed: [], alreadyFailing: ['lanes'],
    decisions: { ...decisions, tldr: ['You now answer follow-ups in the plan chat.'], questions: ['q1?', 'q2?', 'q3?', 'q4?'] } });
  assert.match(own, /\*\*Safe to merge:\*\* no check of this repo fails because of the upgrade\. Already failing before it: `lanes`\./);
  assert.match(own, /\*\*What changes for you:\*\*\n\n- You now answer follow-ups in the plan chat\.\n\n\*\*You decide/);
  assert.match(own, /- q3\?\n- and 2 more\n/, 'the 4th question and the lanes check are counted, not listed');
  // a missing owner value: not ready
  const val = prBody({ hash: 'abc', slug: 'bootstrap-upgrade-abc', files: [], changed: [], alreadyFailing: [], decisions, pending: [{ key: 'k', part: 'p', question: 'q', example: 'e' }] });
  assert.match(val, /\*\*Not ready to merge:\*\* the upgrade needs a value from you \(below\)\./);
  assert.match(body, /<details><summary>Per-file decisions<\/summary>[\s\S]*\| `AGENTS\.md` \| merge \|/);
  assert.ok(body.indexOf('## Questions for the owner') < body.indexOf('Per-file decisions'), 'the file table comes after the questions');
});

// one repo check result, as repoChecks() gives it
const chk = (id, over = {}) => ({ id, cmd: `pnpm ${id}`, ran: true, started: true, ok: true, timedOut: false, tail: '', digest: 'd0', note: null, ...over });

test('splitLeftOut: new, still left out (with its first hash), and no longer left out; readLeftOut is tolerant', () => {
  const before = [{ text: 'Browser-test text: this repo has no browser test.', since: 'h1' }, { text: 'Squash sentence: the repo merges with a merge commit.', since: 'h1' }];
  const r = splitLeftOut(['Browser-test text:  this repo has no browser test.\n', 'Live data step: no screens.', 'Live data step: no screens.'], before, 'h2');
  assert.deepEqual(r.fresh, ['Live data step: no screens.'], 'spaces do not make an item new, and a twice-named item counts once');
  assert.deepEqual(r.known, [before[0]]);
  assert.deepEqual(r.gone, [before[1]]);
  assert.deepEqual(r.next, [before[0], { text: 'Live data step: no screens.', since: 'h2' }]);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'left-out-'));
  try {
    assert.deepEqual(readLeftOut(dir), [], 'no file');
    mkdirSync(path.join(dir, '.claude'));
    writeFileSync(path.join(dir, LEFT_OUT_FILE), '{ not json');
    assert.deepEqual(readLeftOut(dir), [], 'a broken file');
    writeFileSync(path.join(dir, LEFT_OUT_FILE), JSON.stringify({ leftOut: ['plain text', { text: 'an object', since: 'h1' }, { text: ' ' }, null] }));
    assert.deepEqual(readLeftOut(dir), [{ text: 'plain text', since: '' }, { text: 'an object', since: 'h1' }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('prBody: Left out on purpose shows the new items first, the earlier ones folded, and the ones no longer left out', () => {
  const decisions = { files: [], templateUpdates: [], questions: [], impact: { changes: [], added: [], fixed: [], leftOut: ['Old item: reason.', 'New item: reason.'] } };
  const leftOutBefore = [{ text: 'Old item: reason.', since: 'h1' }, { text: 'Gone item: reason.', since: 'h1' }];
  const body = prBody({ hash: 'h2', slug: 'bootstrap-upgrade-h2', files: [], changed: [], decisions, alreadyFailing: [], leftOutBefore });
  const sec = body.split('## ✋ Left out on purpose\n\n')[1].split('\n## ')[0];
  assert.match(sec, /^\*\*New in this upgrade:\*\*\n\n- New item: reason\.\n\n<details><summary>Left out before, still left out \(1\)<\/summary>\n\n- Old item: reason\. <sub>since `h1`<\/sub>\n\n<\/details>\n\n\*\*Left out before, not left out now\*\*[^\n]*\n\n- Gone item: reason\.\n$/, sec);
  // only earlier items: "None." under the new heading
  const old = prBody({ hash: 'h2', slug: 'bootstrap-upgrade-h2', files: [], changed: [], alreadyFailing: [], leftOutBefore: [leftOutBefore[0]],
    decisions: { ...decisions, impact: { ...decisions.impact, leftOut: ['Old item: reason.'] } } });
  assert.match(old, /\*\*New in this upgrade:\*\*\n\nNone\.\n\n<details>/);
  assert.ok(!old.includes('not left out now'));
});

test('compareChecks: a check that could not start before, or has no run before, and fails after is a new failure', () => {
  const failed = chk('lintCheck', { ok: false, tail: 'error', digest: 'd1' });
  assert.deepEqual(compareChecks([chk('lintCheck', { started: false, ok: false, note: 'pnpm is not on PATH' })], [failed]).newFailing.map((c) => c.id), ['lintCheck']);
  assert.deepEqual(compareChecks([], [failed]).newFailing.map((c) => c.id), ['lintCheck'], 'no run before the apply');
  const cmp = compareChecks([chk('lintCheck', { ok: false, tail: 'error', digest: 'd1' })], [failed]);
  assert.deepEqual([cmp.newFailing.length, cmp.alreadyFailing.length, cmp.alreadyFailing[0].changed], [0, 1, false]);
});

test('the PR body with two broken checks: the plural TLDR line, both ids in the checkbox, and a fence longer than the backticks in the output', () => {
  const before = [chk('lintCheck'), chk('typecheck')];
  const after = [chk('lintCheck', { ok: false, tail: 'a ``` fence in the output' }), chk('typecheck', { ok: false, tail: 'TS2304' })];
  const body = prBody({ hash: 'abc', slug: 'bootstrap-upgrade-abc', files: [], changed: [], decisions: { files: [], templateUpdates: [], questions: [] }, alreadyFailing: [],
    checks: { before, after } });
  assert.match(body, /\*\*2 checks of this repo fail after the upgrade\*\* and did not fail before it: do not merge until they pass\./);
  assert.match(body, /- \[ \] Fix the failing checks before the merge: `lintCheck`, `typecheck`/);
  assert.match(body, /1 question for you below\./);
  assert.match(body, /\n````\na ``` fence in the output\n````\n/, 'the fence is one backtick longer than the longest run in the output');
  const none = prBody({ hash: 'abc', slug: 'bootstrap-upgrade-abc', files: [], changed: [], decisions: { files: [], templateUpdates: [], questions: [] }, alreadyFailing: [] });
  assert.ok(!none.includes('The checks of this repo') && !none.includes('## ❌'), 'no checks given: no check lines');
});

// one owner value, as render.mjs --json gives it in `pending`
const VALUE = { key: 'changelog.validateCmd', part: 'the PR body line', question: 'The changelog check command.', example: 'pnpm changelog:validate' };

test('prBody: the 📝 section asks for each owner value, with the ways to answer that this run has', () => {
  const base = { hash: 'abc', slug: 'bootstrap-upgrade-abc', files: [], changed: [], decisions: { files: [], templateUpdates: [], questions: [] }, alreadyFailing: [] };
  const plain = prBody(base);
  assert.equal(prBody({ ...base, pending: [] }), plain, 'no pending value: the body is as before');
  assert.ok(!plain.includes('📝') && !plain.includes('to give below'));
  const one = prBody({ ...base, pending: [VALUE] });
  assert.match(one, /No question for you\. 1 value for you to give below\./);
  assert.ok(one.includes('- [ ] **the PR body line**: The changelog check command. Field `changelog.validateCmd`, for example `pnpm changelog:validate`. <!-- bootstrap-upgrade:value changelog.validateCmd -->'));
  assert.ok(one.indexOf('## 📝 Values the upgrade needs from you') < one.indexOf('## ⚠️ What changes in your current setup'));
  for (const want of ['💬', "render.mjs . --set '<key>=<value>'"]) assert.ok(one.includes(want), want);
  assert.ok(!one.includes('/pr-feedback'));
  // a retired orphan is a Deleted line, not a question; a plain orphan stays a question
  const retired = { path: '.claude/skills/pr-feedback/SKILL.md', status: 'orphan', kind: 'orphan', retired: true, note: 'the pr-feedback module was removed from the templates; the upgrade deletes this file' };
  const gone = prBody({ ...base, files: [retired] });
  assert.ok(gone.includes('- **Deleted** (module removed from the templates): `.claude/skills/pr-feedback/SKILL.md`'));
  assert.ok(gone.includes(' new, 1 deleted (module removed from the templates). '), 'the TLDR counts the deleted file');
  assert.ok(!plain.includes(' deleted (module removed'), 'no deleted count without a retired file');
  assert.ok(!gone.includes('Not deleted: `.claude/skills/pr-feedback/SKILL.md`'));
  assert.ok(gone.includes('- **Not deleted**: none.'));
  assert.ok(gone.includes('No question for you.'), 'the questions count stays 0');
  assert.ok(!plain.includes('**Deleted**'), 'no Deleted line without a retired file');
  const orphan = prBody({ ...base, files: [{ path: '.codex/skills/validate-plan/SKILL.md', status: 'orphan', kind: 'orphan', note: 'module "codex" is off; delete by hand if unused' }] });
  assert.ok(orphan.includes('Not deleted: `.codex/skills/validate-plan/SKILL.md`') && orphan.includes('Delete it by hand, or keep it?'));
  const noChat = prBody({ ...base, pending: [VALUE], chat: false });
  assert.ok(!noChat.includes('💬') && noChat.includes('render.mjs . --set'));
  const two = prBody({ ...base, pending: [VALUE, { ...VALUE, key: 'git.staging' }] });
  assert.match(two, / 2 values for you to give below\./);
  // a broken check: the ❌ section comes first, the 📝 section after it
  const broken = prBody({ ...base, pending: [VALUE], checks: { before: [chk('lintCheck')], after: [chk('lintCheck', { ok: false, tail: 'error' })] } });
  assert.ok(broken.indexOf('## ❌') < broken.indexOf('## 📝'));
  assert.match(broken, /1 question for you below\. 1 value for you to give below\./);
});

test('a missing owner value does not stop the run: its part stays off, and the PR asks for the value', () => {
  const t = setup({ edit: (p) => { p.git.base = 'main'; p.changelog.noEntry = 'body'; p.changelog.validateCmd = 'pnpm changelog:validate'; return p; } });
  try {
    assert.ok(read(path.join(t.repo, 'AGENTS.md')).includes('Changelog: none'), 'the first render wrote the body form');
    const f = path.join(t.repo, '.claude/bootstrap.json');
    const p = JSON.parse(readFileSync(f, 'utf8'));
    delete p.changelog.validateCmd;
    writeFileSync(f, JSON.stringify(p, null, 2) + '\n');
    commitPush(t, 'acme: no validateCmd');
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    const body = read(n.body);
    for (const want of ['## 📝 Values the upgrade needs from you', '<!-- bootstrap-upgrade:value changelog.validateCmd -->', '1 value for you to give below.', '💬', "render.mjs . --set '<key>=<value>'"])
      assert.ok(body.includes(want), want);
    assert.ok(!body.includes('/pr-feedback'));
    assert.ok(!body.includes('`bootstrap-json`'), 'verify does not count the missing value as a failed check');
    const committed = JSON.parse(t.g(t.repo, 'show', `${n.branch}:.claude/bootstrap.json`));
    assert.equal(committed.changelog.noEntry, 'body', 'the answers keep the part asked for');
    const agents = t.g(t.repo, 'show', `${n.branch}:AGENTS.md`);
    assert.ok(agents.includes('carries the `no-changelog` label'));
    assert.ok(!agents.includes('Changelog: none'));
    assert.deepEqual(claudeLog(t)[0].task.pending.map((v) => v.key), ['changelog.validateCmd']);
    assert.ok(claudeLog(t)[0].task.pending[0].part);
  } finally { done(t); }
});

const RETIRED_FILE = '.claude/skills/pr-feedback/SKILL.md';
/**
 * Puts the state of a project from before the pr-feedback module was removed back: setup()'s
 * --apply drops the retired key, so this writes it again. `key` is the value it writes (true,
 * false, or null for no key); `file` writes the old skill file. Then it commits and pushes.
 */
const retire = (t, { key = true, file = true } = {}) => {
  const f = path.join(t.repo, '.claude/bootstrap.json');
  const p = JSON.parse(readFileSync(f, 'utf8'));
  if (key === null) delete p.modules['pr-feedback'];
  else p.modules['pr-feedback'] = key;
  writeFileSync(f, JSON.stringify(p, null, 2) + '\n');
  if (file) {
    mkdirSync(path.join(t.repo, path.dirname(RETIRED_FILE)), { recursive: true });
    writeFileSync(path.join(t.repo, RETIRED_FILE), '# pr-feedback\nAn old skill of Ana Example.\n');
  }
  commitPush(t, 'acme: the old pr-feedback state');
  const pushed = JSON.parse(t.g(t.repo, 'show', `origin/${t.branch}:.claude/bootstrap.json`)).modules;
  if (key === null) assert.ok(!Object.hasOwn(pushed, 'pr-feedback'));
  else assert.equal(pushed['pr-feedback'], key);
};
// stores the current hash (a retired key does not change it, so often nothing changes) and pushes,
// so the old run would end with "nothing to upgrade"
const rehashPush = (t) => {
  execFileSync(process.execPath, [path.join(SKILL, 'scripts/render.mjs'), t.repo, '--rehash'], { env: t.env, encoding: 'utf8' });
  if (t.g(t.repo, 'status', '--porcelain') !== '') commitPush(t, 'acme: rehash');
  assert.equal(JSON.parse(t.g(t.repo, 'show', `origin/${t.branch}:.claude/bootstrap.json`)).renderHash, hashOf(t), 'the saved hash is current');
};

test('the run deletes the file of a retired module and drops its key, with a Deleted line and no question', () => {
  const t = setup();
  try {
    retire(t);
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.ok(!t.g(t.repo, 'ls-tree', '-r', '--name-only', n.branch).split('\n').includes(RETIRED_FILE), 'the file is gone on the branch');
    assert.ok(!Object.hasOwn(JSON.parse(t.g(t.repo, 'show', `${n.branch}:.claude/bootstrap.json`)).modules, 'pr-feedback'));
    const body = read(n.body);
    assert.ok(body.includes('- **Deleted** (module removed from the templates): `.claude/skills/pr-feedback/SKILL.md`'));
    assert.ok(!body.includes(`Not deleted: \`${RETIRED_FILE}\``));
    assert.ok(!claudeLog(t)[0].task.orphans.includes(RETIRED_FILE), 'task.json orphans leave it out');
  } finally { done(t); }
});

test('the run gives the session the earlier left-out list and commits the new one, each item with its first hash', () => {
  const t = setup();
  try {
    writeFileSync(path.join(t.repo, LEFT_OUT_FILE), JSON.stringify({ leftOut: [{ text: 'Old item: reason.', since: 'h0' }] }, null, 2) + '\n');
    commitPush(t, 'acme: the left-out list');
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_LEFT_OUT: JSON.stringify(['Old item: reason.', 'New item: reason.']) });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(claudeLog(t)[0].task.leftOutBefore, ['Old item: reason.']);
    assert.deepEqual(JSON.parse(t.g(t.repo, 'show', `${n.branch}:${LEFT_OUT_FILE}`)).leftOut,
      [{ text: 'Old item: reason.', since: 'h0' }, { text: 'New item: reason.', since: n.hash }]);
    assert.match(read(n.body), /\*\*New in this upgrade:\*\*\n\n- New item: reason\.\n\n<details><summary>Left out before, still left out \(1\)/);
  } finally { done(t); }
});

test('a run with no left-out item and no saved list writes no left-out file', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.throws(() => t.g(t.repo, 'show', `${n.branch}:${LEFT_OUT_FILE}`));
    assert.ok(!read(n.body).includes('Left out on purpose'));
  } finally { done(t); }
});

test('a retired file alone is upgrade work, not "nothing to upgrade"', () => {
  const t = setup({ change: false });
  try {
    retire(t, { key: null });
    rehashPush(t);
    // a check that fails before the upgrade too: the checks must run before the delete, so it is not new
    touch(t, 'lint-mode', 'always');
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.ok(!t.g(t.repo, 'ls-tree', '-r', '--name-only', n.branch).split('\n').includes(RETIRED_FILE));
    assert.deepEqual(checkCalls(t), ['lint:check', 'typecheck', 'lint:check', 'typecheck'], 'the checks run before and after the apply');
    const body = read(n.body);
    assert.ok(!body.includes('## ❌'), 'a check that failed before is not new');
    assert.match(body, /- `lintCheck` \(`pnpm lint:check`\): already failing before the upgrade/);
  } finally { done(t); }
});

test('a retired key alone is upgrade work: the branch drops it from bootstrap.json', () => {
  const t = setup({ change: false });
  try {
    retire(t, { file: false });
    rehashPush(t);
    // a check that fails before the upgrade too: the checks must run before the apply, so it is not new
    touch(t, 'lint-mode', 'always');
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.ok(!Object.hasOwn(JSON.parse(t.g(t.repo, 'show', `${n.branch}:.claude/bootstrap.json`)).modules, 'pr-feedback'));
    assert.deepEqual(checkCalls(t), ['lint:check', 'typecheck', 'lint:check', 'typecheck'], 'the checks run before and after the apply');
    const body = read(n.body);
    assert.ok(!body.includes('## ❌'), 'a check that failed before is not new');
    assert.match(body, /- `lintCheck` \(`pnpm lint:check`\): already failing before the upgrade/);
  } finally { done(t); }
});

test('a dangling symlink at the retired path stops the run before Claude', () => {
  const t = setup();
  try {
    retire(t, { key: false, file: false });
    mkdirSync(path.join(t.repo, path.dirname(RETIRED_FILE)), { recursive: true });
    symlinkSync('/nonexistent-target', path.join(t.repo, RETIRED_FILE));
    commitPush(t, 'acme: a dangling link');
    const n = names(t);
    assert.equal(up(t, ['--no-push']).status, 1);
    assert.match(status(t).error, /is a symlink or lies under one/);
    assert.deepEqual(claudeLog(t), []);
    noLeftover(t, n);
  } finally { done(t); }
});

test('retiredPresent() tells "not there" from "cannot read"', () => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-retired-')));
  const folder = path.join(dir, path.dirname(RETIRED_FILE));
  try {
    assert.deepEqual(retiredPresent(dir), []);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(dir, RETIRED_FILE), 'old\n');
    assert.deepEqual(retiredPresent(dir), [RETIRED_FILE]);
    if (process.getuid?.() !== 0) {
      chmodSync(folder, 0o000);
      try { assert.throws(() => retiredPresent(dir), { code: 'EACCES' }); } finally { chmodSync(folder, 0o755); }
    }
    // a symlinked parent folder with no retired file: nothing there, so the run does not stop
    const other = path.join(dir, 'other'), wt = path.join(dir, 'wt');
    mkdirSync(other); mkdirSync(path.join(wt, '.claude'), { recursive: true });
    symlinkSync(other, path.join(wt, '.claude', 'skills'));
    assert.deepEqual(retiredPresent(wt), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('question() keeps a string, shapes an object, and turns an object with one option into a string', () => {
  assert.equal(question('  Keep it?  '), 'Keep it?');
  assert.equal(question(''), null);
  assert.deepEqual(question({ title: 'Rounds', options: [{ text: 'two', recommended: true }, 'three'] }),
    { title: 'Rounds', facts: '', options: [{ text: 'two', recommended: true }, { text: 'three', recommended: false }] });
  assert.equal(question({ title: 'Rounds', facts: 'Verify runs 3 today.', options: [{ text: 'two' }] }), 'Rounds: Verify runs 3 today.');
});

test('a merged PR for this hash says merged, not closed', () => {
  const t = setup();
  try {
    assert.equal(up(t).status, 0);
    touch(t, 'list.json', JSON.stringify([{ number: 41, html_url: 'https://github.com/acme-co/acme-api/pull/41', state: 'closed', merged_at: '2026-01-01T00:00:00Z' }]));
    assert.equal(up(t).status, 1);
    assert.match(status(t).error, /PR #41 for this hash was merged/);
  } finally { done(t); }
});

test('only new files: Claude is not called and the commit has the new file', () => {
  const t = setup({ change: false });
  try {
    const gone = '.claude/agents/plan-validator.md';
    t.g(t.repo, 'rm', '-q', gone);
    t.g(t.repo, 'commit', '-q', '-m', 'drop a file');
    t.g(t.repo, 'push', '-q', 'origin', 'main');
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(claudeLog(t), []);
    assert.ok(t.g(t.repo, 'show', '--name-only', '--format=', n.branch).split('\n').includes(gone));
    assert.equal(status(t).session, null);
    assert.ok(!existsSync(status(t).runDir), 'a run folder that Claude never used is removed');
    const report = read(path.join(runs(t), `bootstrap-upgrade-${n.hash}.md`));
    assert.match(report, /- \*\*Result\*\*: committed on `auto\/bootstrap-upgrade-[0-9a-f]{16}`, not pushed/);
    assert.match(report, /No Claude session ran/);
    assert.ok(!/claude --resume/.test(report));
  } finally { done(t); }
});

test('nothing staged: a keep of the only changed file ends with "same" and no commit', () => {
  const t = setup({ change: false });
  try {
    appendFileSync(path.join(t.repo, SKILL_FILE), '\n' + PROJECT_LINE + '\n');
    commitPush(t, 'acme: a project line');
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_MODE: 'keep-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(claudeLog(t).length, 1, 'the changed file goes to Claude');
    assert.equal(status(t).state, 'same');
    assert.equal(status(t).error, null);
    assert.ok(!existsSync(n.body), 'no commit, so no body');
    assert.deepEqual(pnpmLog(t), [], 'an apply that writes nothing runs no install and no check');
    noLeftover(t, n);
  } finally { done(t); }
});

test('a keep of every file with bootstrap.json in another layout runs the checks before the apply too', () => {
  const t = setup({ change: false });
  try {
    appendFileSync(path.join(t.repo, SKILL_FILE), '\n' + PROJECT_LINE + '\n');
    // render.mjs --apply writes bootstrap.json with 2 spaces: 4 spaces make the apply write it
    const pf = path.join(t.repo, '.claude', 'bootstrap.json');
    writeFileSync(pf, JSON.stringify(JSON.parse(read(pf)), null, 4) + '\n');
    commitPush(t, 'acme: a project line, bootstrap.json with 4 spaces');
    touch(t, 'lint-mode', 'always');
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_MODE: 'keep-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.deepEqual(checkCalls(t), ['lint:check', 'typecheck', 'lint:check', 'typecheck'], 'the checks run before and after the apply');
    const body = read(n.body);
    assert.ok(!body.includes('## ❌'), 'a check that failed before is not new');
    assert.match(body, /- `lintCheck` \(`pnpm lint:check`\): already failing before the upgrade/);
  } finally { done(t); }
});

test('a keep of every file with an old renderHash and no MCP key in settings.json runs the checks before the apply too', () => {
  const t = setup({ change: false });
  try {
    appendFileSync(path.join(t.repo, SKILL_FILE), '\n' + PROJECT_LINE + '\n');
    // the layout stays (2 spaces) and no MCP field is missing from the answers: only the hash makes the apply write
    const pf = path.join(t.repo, '.claude', 'bootstrap.json');
    writeFileSync(pf, JSON.stringify({ ...JSON.parse(read(pf)), renderHash: '0000000000000000' }, null, 2) + '\n');
    const settings = JSON.parse(read(path.join(t.repo, '.claude', 'settings.json')));
    for (const key of ['enabledMcpjsonServers', 'disabledMcpjsonServers', 'enableAllProjectMcpServers']) assert.ok(!(key in settings), key);
    commitPush(t, 'acme: a project line, an old hash');
    touch(t, 'lint-mode', 'always');
    const r = up(t, ['--no-push'], { FAKE_MODE: 'keep-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.deepEqual(checkCalls(t), ['lint:check', 'typecheck', 'lint:check', 'typecheck'], 'the checks run before and after the apply');
  } finally { done(t); }
});

test('a keep of every file with no rules.enabledMcpServers but a list in settings.json runs the checks before the apply that saves the field', () => {
  const t = setup({ change: false, edit: (p) => { p.git.base = 'main'; p.rules.enabledMcpServers = ['playwright']; return p; } });
  try {
    appendFileSync(path.join(t.repo, SKILL_FILE), '\n' + PROJECT_LINE + '\n');
    // the field is gone, the saved hash stays: the render takes the list from settings.json, so the hash still matches
    const pf = path.join(t.repo, '.claude', 'bootstrap.json');
    const p = JSON.parse(read(pf));
    delete p.rules.enabledMcpServers;
    writeFileSync(pf, JSON.stringify(p, null, 2) + '\n');
    commitPush(t, 'acme: a project line, no MCP field');
    touch(t, 'lint-mode', 'always');
    const n = names(t);
    assert.equal(n.hash, p.renderHash, 'the hash matches the saved one: only the field save makes the apply write');
    const r = up(t, ['--no-push'], { FAKE_MODE: 'keep-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.deepEqual(checkCalls(t), ['lint:check', 'typecheck', 'lint:check', 'typecheck'], 'the checks run before and after the apply');
    assert.ok(!read(n.body).includes('## ❌'), 'a check that failed before is not new');
    const saved = JSON.parse(t.g(t.repo, 'show', `${n.branch}:.claude/bootstrap.json`));
    assert.deepEqual(saved.rules.enabledMcpServers, ['playwright']);
  } finally { done(t); }
});

test('a keep of every file with rules.enabledMcpServers saved but no rules.enableAllMcpServers runs the checks before the apply that saves the field', () => {
  const t = setup({ change: false, edit: (p) => { p.git.base = 'main'; p.rules.enabledMcpServers = ['playwright']; p.rules.enableAllMcpServers = true; return p; } });
  try {
    appendFileSync(path.join(t.repo, SKILL_FILE), '\n' + PROJECT_LINE + '\n');
    const pf = path.join(t.repo, '.claude', 'bootstrap.json');
    const p = JSON.parse(read(pf));
    delete p.rules.enableAllMcpServers;
    writeFileSync(pf, JSON.stringify(p, null, 2) + '\n');
    commitPush(t, 'acme: a project line, no enable-all field');
    touch(t, 'lint-mode', 'always');
    const n = names(t);
    assert.equal(n.hash, p.renderHash, 'the hash matches the saved one: only the field save makes the apply write');
    const r = up(t, ['--no-push'], { FAKE_MODE: 'keep-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(checkCalls(t), ['lint:check', 'typecheck', 'lint:check', 'typecheck'], 'the checks run before and after the apply');
    const saved = JSON.parse(t.g(t.repo, 'show', `${n.branch}:.claude/bootstrap.json`));
    assert.equal(saved.rules.enableAllMcpServers, true);
  } finally { done(t); }
});

test('nothing staged: a merge whose text equals the repo file runs no install and no check', () => {
  const t = setup({ change: false });
  try {
    appendFileSync(path.join(t.repo, SKILL_FILE), '\n' + PROJECT_LINE + '\n');
    commitPush(t, 'acme: a project line');
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_MODE: 'merge-same' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(claudeLog(t)[0].decided, [[SKILL_FILE, 'merge']]);
    assert.equal(status(t).state, 'same');
    assert.deepEqual(pnpmLog(t), [], 'a merge that changes nothing runs no install and no check');
    noLeftover(t, n);
  } finally { done(t); }
});

for (const [mode, why] of [['omit', /no decision for/], ['extra', /not a changed file/], ['dup', /twice/],
  ['extra-merged', /no merge entry names: 999/], ['symlink-file', /not a regular file/], ['symlink-dir', /not a real folder/],
  ['placeholder', /placeholder/], ['no-decisions', /decisions\.json is missing or not JSON/], ['not-json', /decisions\.json is missing or not JSON/],
  ['bad-decision', /has the decision "rewrite"/], ['exit-1', /the Claude session failed \(exit 1\)/]]) {
  test(`bad decisions (${mode}) fail the run with no commit and no worktree left`, () => {
    const t = setup();
    try {
      const n = names(t);
      const r = up(t, ['--no-push'], { FAKE_MODE: mode });
      assert.equal(r.status, 1);
      const s = status(t);
      assert.equal(s.state, 'failed');
      assert.match(s.error, why);
      assert.ok(s.error.startsWith(s.runDir + ': '), 'the error starts with the run folder');
      assert.ok(existsSync(s.runDir), 'the run folder stays for a look');
      assert.ok(!existsSync(n.body));
      noLeftover(t, n);
    } finally { done(t); }
  });
}

test('symlinkedPath finds a symlinked file and a file under a symlinked folder', () => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-upgrade-link-')));
  try {
    const wt = path.join(dir, 'wt'), outside = path.join(dir, 'outside');
    mkdirSync(path.join(wt, '.claude'), { recursive: true });
    mkdirSync(outside);
    writeFileSync(path.join(outside, 'x.md'), 'shared');
    writeFileSync(path.join(wt, 'AGENTS.md'), 'real');
    assert.equal(symlinkedPath(wt, ['AGENTS.md', '.claude/new.md']), null);
    symlinkSync(path.join(outside, 'x.md'), path.join(wt, 'CLAUDE.md'));
    assert.equal(symlinkedPath(wt, ['AGENTS.md', 'CLAUDE.md']), 'CLAUDE.md');
    symlinkSync(outside, path.join(wt, '.claude', 'skills'));
    assert.equal(symlinkedPath(wt, ['.claude/skills/x.md']), '.claude/skills/x.md');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a changed file that is a symlink fails the run before Claude, and nothing is written through it', () => {
  const t = setup();
  try {
    const n = names(t);
    const f = path.join(t.repo, SKILL_FILE), shared = path.join(t.dir, 'shared-skill.md');
    writeFileSync(shared, readFileSync(f, 'utf8'));
    unlinkSync(f);
    symlinkSync(shared, f);
    commitPush(t, 'acme: a shared skill file');
    const before = readFileSync(shared, 'utf8');
    assert.equal(up(t, ['--no-push']).status, 1);
    assert.match(status(t).error, /is a symlink or lies under one/);
    assert.deepEqual(claudeLog(t), []);
    assert.equal(readFileSync(shared, 'utf8'), before);
    noLeftover(t, n);
  } finally { done(t); }
});

test('a merged file with a diff hunk line (@@ -1,3 +1,4 @@) is not a placeholder', () => {
  const t = setup();
  try {
    const r = up(t, ['--no-push'], { FAKE_MODE: 'hunk' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
  } finally { done(t); }
});

test('a check that fails only after the apply fails the run and names the check', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t, ['--no-push'], { FAKE_MODE: 'no-bare' }).status, 1);
    assert.match(status(t).error, /bare-commands/);
    noLeftover(t, n);
  } finally { done(t); }
});

test('a check that already failed before the upgrade goes into the PR body and does not fail the run', () => {
  const t = setup();
  try {
    const f = path.join(t.repo, SKILL_FILE);
    writeFileSync(f, readFileSync(f, 'utf8').replace(/bare/gi, 'plain'));
    commitPush(t, 'acme: no bare word');
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_TARGET_DECISION: 'keep' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.match(read(n.body), /Already failing before the upgrade: .*`bare-commands`/);
    assert.match(read(n.body), /- \[ \] The verify check `bare-commands` already failed/);
  } finally { done(t); }
});

test('a lint check that fails only after the apply goes to the top of the PR body, and the PR still opens', () => {
  const t = setup();
  try {
    touch(t, 'lint-mode', 'after');
    const n = names(t);
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'pr');
    const body = read(path.join(t.dir, 'created-body.md'));
    const top = body.indexOf('## ❌ Checks that fail after the upgrade');
    assert.ok(top > body.indexOf('## TLDR') && top < body.indexOf('## ⚠️ What changes'), 'the section is right after the TLDR');
    assert.match(body, /\*\*A check of this repo fails after the upgrade\*\*/);
    assert.match(body, /`lintCheck` \(`pnpm lint:check`\) did not fail before the upgrade and fails after it\. The last lines/);
    assert.match(body, /<worktree>\/src\/acme-2\.mjs: 3:1 error {2}"process" is not defined {2}no-undef \(home <home>\)/);
    assert.match(body, /- \[ \] Fix the failing checks before the merge: `lintCheck`/);
    assert.match(body, /2 questions for you below\./, 'the TLDR counts the checkbox');
    assert.match(body, /- `lintCheck` \(`pnpm lint:check`\): fails after the upgrade \(see the top/);
    assert.match(body, /- `typecheck` \(`pnpm typecheck`\): passes after the upgrade\./);
    assert.ok(!body.includes(t.dir) && !body.includes(n.wt), 'no local path in the body');
  } finally { done(t); }
});

test('a lint check that fails before and after the apply is "already failing", with its new output when it differs', () => {
  for (const [mode, changedOut] of [['always', false], ['more', true], ['head', true]]) {
    const t = setup();
    try {
      touch(t, 'lint-mode', mode);
      const n = names(t);
      const r = up(t, ['--no-push']);
      assert.equal(r.status, 0, r.stderr);
      const body = read(n.body);
      assert.ok(!body.includes('## ❌'), `${mode}: no ❌ section`);
      assert.ok(!body.includes('Fix the failing checks'), `${mode}: no checkbox`);
      assert.match(body, /- `lintCheck` \(`pnpm lint:check`\): already failing before the upgrade/);
      if (changedOut) {
        // head: the tail is the same, the new error is above it; the compare still sees it
        assert.match(body, /its output after the upgrade differs \(below\)/, `${mode}: the output differs`);
        if (mode === 'more') assert.match(body, /<summary>Output of `lintCheck` after the upgrade[^]*acme-3\.mjs[^]*3 problems \(3 errors\)[^]*<\/details>/);
      } else {
        assert.match(body, /with the same output after it\./);
        assert.ok(!body.includes('<summary>Output of'), 'the same output is not shown again');
      }
    } finally { done(t); }
  }
});

test('a check command that is not on PATH "could not start", with no ❌ section', () => {
  const t = setup({ edit: (p) => { p.git.base = 'main'; p.stack.commands.lintCheck = 'acme-missing-lint check'; return p; } });
  try {
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    const body = read(n.body);
    assert.match(body, /- `lintCheck` \(`acme-missing-lint check`\): could not start \(acme-missing-lint is not on PATH\)\. This is not a failure of the upgrade\./);
    assert.ok(!body.includes('## ❌'));
  } finally { done(t); }
});

test('empty lintCheck and typecheck: no check runs, and Verify says so', () => {
  const t = setup({ edit: (p) => { p.git.base = 'main'; p.stack.commands.lintCheck = ''; p.stack.commands.typecheck = ''; return p; } });
  try {
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(checkCalls(t), []);
    assert.equal(installs(t).length, 1);
    const body = read(n.body);
    assert.match(body, /- lintCheck: skipped \(no command\)\.\n- typecheck: skipped \(no command\)\./);
  } finally { done(t); }
});

test('a check that times out is a failure with "timed out", and its child process stops too', () => {
  const t = setup();
  try {
    touch(t, 'lint-mode', 'sleep-after');
    const n = names(t);
    const r = up(t, ['--no-push'], { BOOTSTRAP_UPGRADE_CHECK_TIMEOUT_MS: '2000' });
    assert.equal(r.status, 0, r.stderr);
    const body = read(n.body);
    assert.match(body, /`lintCheck` \(`pnpm lint:check`\) did not fail before the upgrade and fails after it \(timed out\)/);
    assert.match(body, /- \[ \] Fix the failing checks before the merge: `lintCheck`/);
    const pid = Number(read(path.join(t.dir, 'sleeper.pid')));
    assert.ok(pid > 0, 'the child process started');
    assert.throws(() => process.kill(pid, 0), /ESRCH/, 'the timeout stopped the whole process group');
  } finally { done(t); }
});

test('repoChecks skips an empty command and a command with a <file> placeholder, with no process', async () => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-upgrade-checks-')));
  try {
    const res = await repoChecks(dir, { stack: { commands: { lintCheck: 'pnpm exec eslint <file>', typecheck: '  ' } } });
    assert.deepEqual(res.map((c) => [c.id, c.ran, c.note]), [['lintCheck', false, 'the command has a placeholder'], ['typecheck', false, 'no command']]);
    assert.equal(checkTail(`${dir}/a.mjs: bad\n${os.homedir()}/x token=sk-test-0000`, dir), '<worktree>/a.mjs: bad\n<home>/x token=<redacted>');
    assert.equal(checkTail(Array.from({ length: 50 }, (_, i) => `line ${i + 1}`).join('\n'), dir).split('\n')[0], 'line 11', 'the last 40 lines');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('checkTail redacts env secret names and token forms that redactText misses, and cuts one long line', () => {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-upgrade-checks-')));
  try {
    const fake = 'ghp_' + 'A'.repeat(36);
    assert.equal(checkTail(`GITHUB_TOKEN=abc123\nnpm_config_secret: s3cr3t\nauth ${fake} sk-test-${'0'.repeat(16)}`, dir),
      'GITHUB_TOKEN=<redacted>\nnpm_config_secret: <redacted>\nauth <redacted> <redacted>');
    // quoted field names, as a JSON or YAML reporter prints them
    assert.equal(checkTail(`{"password":"example-value","api_key": "k-0000","user":"ana"}\n'clientSecret': 'abc def'`, dir),
      `{"password":"<redacted>","api_key": "<redacted>","user":"ana"}\n'clientSecret': '<redacted>'`);
    const t0 = Date.now();
    const long = checkTail('x'.repeat(1024 * 1024), dir);
    assert.ok(Date.now() - t0 < 2000, 'one 1 MB line does not stall the redaction');
    assert.equal(long.length, 4001, 'at most 4000 characters, after a "…"');
    assert.ok(long.startsWith('…'));
    // the window cut halves a secret, and a long redacted value makes the rest short: the half secret does not stay
    const half = checkTail(`x${'y'.repeat(2000)}cret-value-0000\npassword=${'z'.repeat(7000)}\nend`, dir);
    assert.ok(!half.includes('cret-value'), 'the cut first line is dropped');
    assert.match(half, /^password=<redacted>\nend$/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('repoChecks does not wait for a process that left the group and holds the output pipe', async () => {
  // check.js uses require: testTmpDir() keeps it out of a "type": "module" project (issue #322)
  const dir = testTmpDir('bootstrap-upgrade-checks-');
  const pidFile = path.join(dir, 'daemon.pid');
  try {
    // the check starts a daemon in a new session (detached) that keeps stdout, then exits 0
    writeFileSync(path.join(dir, 'check.js'), `const cp = require('child_process');
cp.spawn(process.execPath, ['-e', "require('fs').writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 1000)", ${JSON.stringify(pidFile)}], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] }).unref();
console.log('checked');
`);
    const t0 = Date.now();
    const [c] = await repoChecks(dir, { stack: { commands: { lintCheck: `${process.execPath} check.js`, typecheck: '' } } });
    assert.ok(Date.now() - t0 < 30000, 'the run went on after the grace time');
    assert.equal(c.ok, true);
    assert.equal(c.timedOut, false);
    assert.match(c.tail, /checked/);
  } finally {
    try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL'); } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a session that writes into the worktree fails the run', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t, ['--no-push'], { FAKE_TOUCH: path.join(n.wt, 'touched.txt') }).status, 1);
    assert.match(status(t).error, /changed the worktree/);
    noLeftover(t, n);
  } finally { done(t); }
});

test('a held lock stops the run with no status write', () => {
  const t = setup();
  try {
    mkdirSync(runs(t), { recursive: true });
    writeFileSync(path.join(runs(t), 'bootstrap-upgrade.lock'), String(process.pid));
    writeFileSync(path.join(runs(t), 'bootstrap-upgrade.json'), '{"state":"pr"}\n');
    const r = up(t);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /already live/);
    assert.equal(read(path.join(runs(t), 'bootstrap-upgrade.json')), '{"state":"pr"}\n');
    assert.equal(read(path.join(runs(t), 'bootstrap-upgrade.lock')), String(process.pid));
  } finally { done(t); }
});

test('two runs at the same time: the second one stops at the lock', async () => {
  const t = setup();
  try {
    const go = path.join(t.dir, 'go');
    const a = spawn(process.execPath, [SCRIPT, t.repo, '--no-push'], { env: { ...t.env, FAKE_WAIT: go }, stdio: 'ignore' });
    const exited = new Promise((r) => a.on('exit', r));
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      try { if (status(t).step === 'claude' && status(t).pid === a.pid) break; } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(status(t).step, 'claude');
    const b = up(t, ['--no-push']);
    assert.equal(b.status, 1);
    assert.match(b.stderr, /already live/);
    assert.equal(status(t).pid, a.pid);
    writeFileSync(go, '');
    assert.equal(await exited, 0);
    assert.equal(status(t).state, 'committed');
  } finally { done(t); }
});

test('a lock that the script did not make is never removed', () => {
  const t = setup();
  try {
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    mkdirSync(runs(t), { recursive: true });
    writeFileSync(path.join(runs(t), 'bootstrap-upgrade.lock'), String(dead));
    assert.equal(up(t).status, 1);
    assert.equal(read(path.join(runs(t), 'bootstrap-upgrade.lock')), String(dead));
  } finally { done(t); }
});

test('answers that are not on origin stop the run before any worktree is made', () => {
  const t = setup();
  try {
    changeAnswer(t, 'node --check other.mjs');
    const r = up(t);
    assert.equal(r.status, 1);
    assert.match(status(t).error, /push or pull \.claude\/bootstrap\.json first/);
    assert.equal(status(t).state, 'failed');
    assert.ok(!existsSync(t.wtDir) || !execFileSync('ls', [t.wtDir], { encoding: 'utf8' }).includes('bootstrap-upgrade-pending-'));
  } finally { done(t); }
});

test('folders that the script did not make stay', () => {
  const t = setup();
  try {
    const other = path.join(t.wtDir, 'bootstrap-upgrade-pending-99999-1');
    mkdirSync(other, { recursive: true });
    writeFileSync(path.join(other, 'keep.txt'), 'mine');
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.equal(status(t).state, 'committed');
    assert.equal(read(path.join(other, 'keep.txt')), 'mine');
  } finally { done(t); }
  const u = setup();
  try {
    const n = names(u);
    mkdirSync(n.wt, { recursive: true });
    writeFileSync(path.join(n.wt, 'keep.txt'), 'mine');
    assert.equal(up(u, ['--no-push']).status, 1);
    assert.match(status(u).error, /is not a worktree of this repo/);
    assert.equal(read(path.join(n.wt, 'keep.txt')), 'mine');
  } finally { done(u); }
});

test('remoteBranchSha throws when ls-remote fails and gives "" when origin has no such branch', () => {
  const t = setup({ change: false });
  try {
    assert.equal(remoteBranchSha(t.repo, 'auto/none'), '');
    assert.match(remoteBranchSha(t.repo, 'main'), /^[0-9a-f]{40}$/);
    const lone = path.join(t.dir, 'lone');
    mkdirSync(lone);
    t.g(lone, 'init', '-q');
    t.g(lone, 'remote', 'add', 'origin', path.join(t.dir, 'missing'));
    assert.throws(() => remoteBranchSha(lone, 'auto/none'), /ls-remote.*failed/);
  } finally { done(t); }
});

test('two hashes wait side by side: each keeps its own PR body', () => {
  const t = setup();
  try {
    const a = names(t);
    assert.equal(up(t, ['--no-push']).status, 0);
    changeAnswer(t, 'node --check second.mjs');
    commitPush(t, 'acme: another lint');
    const b = names(t);
    assert.notEqual(a.hash, b.hash);
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.equal(status(t).state, 'committed');
    assert.ok(existsSync(a.body) && existsSync(b.body));
  } finally { done(t); }
});

test('nothing to upgrade: status "same" and no worktree or branch is left', () => {
  const t = setup({ change: false });
  try {
    const n = names(t);
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'same');
    noLeftover(t, n);
    assert.equal(t.g(t.repo, 'branch', '--list', 'auto/bootstrap-upgrade-*'), '');
  } finally { done(t); }
});

// a husky-style pre-commit hook: it needs .husky/_/h.sh, which only the install step makes
const addHuskyHook = (t) => {
  mkdirSync(path.join(t.repo, '.husky'));
  writeFileSync(path.join(t.repo, '.husky/pre-commit'), '#!/bin/sh\n. "$(dirname "$0")/_/h.sh"\n', { mode: 0o755 });
  appendFileSync(path.join(t.repo, '.gitignore'), '\n.husky/_/\n');
  commitPush(t, 'acme: husky hook');
  t.g(t.repo, 'config', 'core.hooksPath', '.husky');
};
const pnpmLog = (t) => read(path.join(t.dir, 'pnpm.log')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const installs = (t) => pnpmLog(t).filter((c) => c.argv[0] === 'install');
const checkCalls = (t) => pnpmLog(t).filter((c) => c.argv[0] !== 'install').map((c) => c.argv.join(' '));

test('the install step runs in the worktree before the checks and the commit, so a husky hook finds its files', () => {
  const t = setup();
  try {
    addHuskyHook(t);
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_STATUS: path.join(runs(t), 'bootstrap-upgrade.json') });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.deepEqual(read(path.join(t.dir, 'steps.log')).split('\n').filter(Boolean), ['checks', 'checks', 'checks', 'checks'],
      'the status names the step checks while each check runs');
    const calls = pnpmLog(t);
    assert.deepEqual(calls.map((c) => c.argv.join(' ')),
      ['install --prefer-offline', 'lint:check', 'typecheck', 'lint:check', 'typecheck'], 'one install, then the checks before and after the apply');
    for (const c of calls) assert.equal(realpathSync(c.cwd), realpathSync(n.wt));
    assert.ok(!existsSync(path.join(t.repo, '.husky/_')), 'the main checkout is not installed');
  } finally { done(t); }
});

test('a failed install step fails the run at step install with the tool output, and no commit is made', () => {
  const t = setup();
  try {
    addHuskyHook(t);
    touch(t, 'fail-install');
    const n = names(t);
    assert.equal(up(t, ['--no-push']).status, 1);
    const s = status(t);
    assert.equal(s.state, 'failed');
    assert.equal(s.step, 'install');
    assert.match(s.error, /pnpm install --prefer-offline` failed: ERR_PNPM_FAKE/);
    const report = read(path.join(runs(t), `bootstrap-upgrade-${n.hash}.md`));
    assert.match(report, /- \*\*Result\*\*: failed at step `install`: .*ERR_PNPM_FAKE/);
    assert.ok(report.includes(resumeCommand(s.session.runDir, s.session.id)), 'a failed run can be continued too');
    noLeftover(t, n);
    assert.deepEqual(checkCalls(t), [], 'the install fails before the first check');
    unlinkSync(path.join(t.dir, 'fail-install'));
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
  } finally { done(t); }
});

test('an install tool that is not on PATH fails the run with the answer to fix', () => {
  const t = setup({ edit: (p) => { p.git.base = 'main'; p.stack.installCmd = 'acme-missing-pm install'; return p; } });
  try {
    assert.equal(up(t, ['--no-push']).status, 1);
    assert.equal(status(t).step, 'install');
    assert.match(status(t).error, /acme-missing-pm is not on PATH \(stack\.installCmd/);
  } finally { done(t); }
});

test('no installCmd or no manifest: the install step is skipped', () => {
  for (const edit of [(p) => { p.git.base = 'main'; p.stack.installCmd = ''; return p; },
    (p) => { p.git.base = 'main'; p.stack.manifest = 'acme.lock.json'; return p; }]) {
    const t = setup({ edit });
    try {
      const r = up(t, ['--no-push']);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(status(t).state, 'committed');
      assert.equal(installs(t).length, 0);
      assert.equal(checkCalls(t).length, 4, 'the checks still run with no install');
    } finally { done(t); }
  }
});

test('a retry after a failure before the commit starts clean', () => {
  const t = setup();
  try {
    assert.equal(up(t, ['--no-push'], { FAKE_MODE: 'omit' }).status, 1);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
  } finally { done(t); }
});

test('a retry after a failed PR create does not push again and opens the PR with the saved body', () => {
  const t = setup();
  try {
    const n = names(t);
    touch(t, 'fail-create-once');
    assert.equal(up(t).status, 1);
    assert.equal(status(t).state, 'failed');
    assert.equal(status(t).step, 'pr');
    assert.ok(onOrigin(t, n.branch));
    assert.ok(existsSync(n.wt), 'a failure after the commit keeps the worktree');
    assert.ok(existsSync(status(t).runDir), 'the run folder stays for a continued session');
    const first = status(t).session;
    assert.ok(!status(t).error.startsWith(status(t).runDir), 'only a failure before the commit names the run folder');
    const before = pushes(t);
    const pnpmCalls = pnpmLog(t).length;
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(pushes(t), before, 'no second push');
    assert.equal(pnpmLog(t).length, pnpmCalls, 'a retry runs no install and no check again');
    assert.deepEqual(status(t).session, first, 'a retry with no Claude session keeps the earlier session');
    assert.ok(read(path.join(runs(t), `bootstrap-upgrade-${n.hash}.md`)).includes(resumeCommand(first.runDir, first.id)));
    assert.equal(ghLog(t).split('\n').filter((l) => l.startsWith('pr create')).length, 2, 'one failed and one good pr create');
    assert.equal(read(path.join(t.dir, 'created-body.md')), read(n.body));
    assert.equal(status(t).state, 'pr');
  } finally { done(t); }
});

test('a retry with the remote branch behind pushes the new commit and opens the PR', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t).status, 0);
    writeFileSync(path.join(n.wt, 'extra.txt'), 'one more\n');
    t.g(n.wt, 'add', 'extra.txt');
    t.g(n.wt, 'commit', '-q', '-m', 'one more');
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(t.g(t.repo, 'ls-remote', '--heads', 'origin', n.branch).split('\t')[0], t.g(t.repo, 'rev-parse', n.branch));
    assert.equal(status(t).state, 'pr');
  } finally { done(t); }
});

test('a run after --no-push pushes the saved commit and opens the PR with the saved body', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.equal(pushes(t), 2, 'only the setup pushes so far');
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(onOrigin(t, n.branch));
    assert.equal(read(path.join(t.dir, 'created-body.md')), read(n.body));
    assert.equal(status(t).state, 'pr');
  } finally { done(t); }
});

test('an open PR for this hash is never made twice, also after a crash with no PR in the status', () => {
  const t = setup();
  try {
    const n = names(t);
    touch(t, 'list.json', JSON.stringify([{ number: 41, html_url: 'https://github.com/acme-co/acme-api/pull/41', state: 'open', merged_at: null }]));
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'pr');
    assert.equal(status(t).pr.number, 41);
    assert.ok(!ghLog(t).includes('pr create'));
    assert.ok(ghLog(t).includes('pr edit 41 --add-label no-changelog'));
    noLeftover(t, n);
  } finally { done(t); }
});

test('a closed PR for this hash stops the run with the commands to start again; after them the run goes on', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t).status, 0);
    touch(t, 'list.json', JSON.stringify([{ number: 41, html_url: 'https://github.com/acme-co/acme-api/pull/41', state: 'closed', merged_at: null }]));
    assert.equal(up(t).status, 1);
    const err = status(t).error;
    assert.match(err, /PR #41 for this hash was closed/);
    assert.ok(err.includes(`git branch -D ${n.branch}`) && err.includes(`git push origin --delete ${n.branch}`));
    t.g(t.repo, 'worktree', 'remove', '--force', n.wt);
    t.g(t.repo, 'branch', '-D', n.branch);
    t.g(t.repo, 'push', '-q', 'origin', '--delete', n.branch);
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'pr');
  } finally { done(t); }
});

test('a leftover worktree with uncommitted work stops the run and stays', () => {
  const t = setup();
  try {
    const n = names(t);
    t.g(t.repo, 'worktree', 'add', '-q', '--no-track', '-b', n.branch, n.wt, 'origin/main');
    writeFileSync(path.join(n.wt, 'work.txt'), 'unsaved');
    assert.equal(up(t, ['--no-push']).status, 1);
    assert.ok(status(t).error.includes(n.wt));
    assert.match(status(t).error, /uncommitted changes/);
    assert.equal(read(path.join(n.wt, 'work.txt')), 'unsaved');
  } finally { done(t); }
});

test('a leftover worktree with no work is removed and the run goes on', () => {
  const t = setup();
  try {
    const n = names(t);
    t.g(t.repo, 'worktree', 'add', '-q', '--no-track', '-b', n.branch, n.wt, 'origin/main');
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
  } finally { done(t); }
});

test('a committed branch without its saved body stops the push', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t, ['--no-push']).status, 0);
    unlinkSync(n.body);
    const before = pushes(t);
    assert.equal(up(t).status, 1);
    assert.match(status(t).error, /no saved PR body/);
    assert.equal(pushes(t), before, 'nothing is pushed');
  } finally { done(t); }
});

test('no git.base in the answers: the run uses origin/develop', () => {
  const t = setup({ edit: (p) => { delete p.git.base; return p; }, branch: 'develop' });
  try {
    const n = names(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).base, 'develop');
    assert.equal(t.g(t.repo, 'merge-base', n.branch, 'origin/develop'), t.g(t.repo, 'rev-parse', 'origin/develop'));
    assert.equal(t.g(t.repo, 'rev-list', '--count', `origin/develop..${n.branch}`), '1');
  } finally { done(t); }
});

test('a repo with a submodule: a failed run removes its worktree, and a good run commits', () => {
  const t = setup();
  try {
    const lib = path.join(t.dir, 'lib');
    mkdirSync(lib);
    t.g(lib, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(lib, 'x.txt'), 'x');
    t.g(lib, 'add', 'x.txt');
    t.g(lib, 'commit', '-q', '-m', 'lib');
    t.g(t.repo, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'lib');
    t.g(t.repo, 'commit', '-q', '-m', 'add lib');
    t.g(t.repo, 'push', '-q', 'origin', 'main');
    const n = names(t);
    assert.equal(up(t, ['--no-push'], { FAKE_MODE: 'omit' }).status, 1);
    noLeftover(t, n);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
  } finally { done(t); }
});

test('secrets in a gh error and in a question from Claude are redacted', () => {
  const t = setup();
  try {
    touch(t, 'fail-list');
    assert.equal(up(t, [], { FAKE_GH_STDERR: 'token=sk-test-0000 https://ana:sk-test-0000@example.test' }).status, 1);
    assert.match(status(t).error, /gh cannot see this repo's PRs/);
    assert.ok(!status(t).error.includes('sk-test-0000'), status(t).error);
    unlinkSync(path.join(t.dir, 'fail-list'));
    assert.equal(up(t, ['--no-push'], { FAKE_QUESTION: 'Is password=sk-test-0000 still used?' }).status, 0);
    const body = read(names(t).body);
    assert.match(body, /Is password=<redacted> still used\?/);
    assert.ok(!body.includes('sk-test-0000'));
  } finally { done(t); }
});

test('with the changelog module off, the PR gets no label', () => {
  const t = setup({ edit: (p) => { p.git.base = 'main'; p.modules.changelog = false; return p; } });
  try {
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'pr');
    assert.ok(ghLog(t).includes('pr create'));
    assert.ok(!ghLog(t).includes('--add-label'), ghLog(t));
  } finally { done(t); }
});

test('a local branch that differs from the remote one stops the run, and nothing is pushed', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t).status, 0);
    // the local commit is rewritten: local and remote no longer share the tip
    t.g(n.wt, 'commit', '-q', '--amend', '-m', 'rewritten');
    const before = pushes(t);
    assert.equal(up(t).status, 1);
    assert.match(status(t).error, /the local and remote branch differ/);
    assert.equal(pushes(t), before);
  } finally { done(t); }
});

test('a merged script in .claude/scripts/ is executable in the commit', () => {
  const t = setup();
  try {
    const script = '.claude/scripts/auto-pipeline.sh';
    appendFileSync(path.join(t.repo, script), '# acme: a project comment\n');
    chmodSync(path.join(t.repo, script), 0o644);
    commitPush(t, 'acme: a script comment');
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_TARGET: script });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(claudeLog(t)[0].decided.find(([p]) => p === script), [script, 'merge']);
    assert.match(t.g(t.repo, 'ls-tree', n.branch, script), /^100755 /);
  } finally { done(t); }
});

test('a verify.mjs that cannot run (exit 3, no JSON) fails the run, with no commit', () => {
  const t = setup();
  try {
    // a preload module that stops only verify.mjs: render.mjs and the fake claude run as before
    const preload = path.join(t.dir, 'break-verify.mjs');
    writeFileSync(preload, "if (/verify\\.mjs$/.test(process.argv[1] || '')) { console.log('not json'); process.exit(3); }\n");
    const n = names(t);
    const r = up(t, ['--no-push'], { NODE_OPTIONS: `--import=${new URL('file://' + preload).href}` });
    assert.equal(r.status, 1, r.stderr);
    assert.match(status(t).error, /verify\.mjs could not run \(exit 3\)/);
    assert.equal(claudeLog(t).length, 1, 'the run got as far as verify');
    noLeftover(t, n);
  } finally { done(t); }
});

test('a PR for a newer hash names the older upgrade PR, also after a failed run in between', () => {
  const t = setup();
  try {
    mkdirSync(runs(t), { recursive: true });
    writeFileSync(path.join(runs(t), 'bootstrap-upgrade.json'), JSON.stringify({ state: 'pr', hash: '0123456789abcdef',
      pr: { number: 40, url: 'https://github.com/acme-co/acme-api/pull/40' } }));
    assert.equal(up(t, ['--no-push'], { FAKE_MODE: 'omit' }).status, 1);
    assert.deepEqual(status(t).replaces, { number: 40, hash: '0123456789abcdef' });
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.match(read(names(t).body), /- \[ \] This PR replaces upgrade PR #40 \(template hash `0123456789abcdef`\): close #40 without a merge\./);
  } finally { done(t); }
});

// an open PR of the fake repo: head branch, number; fork = the head branch lives in another repo
const openPr = (number, ref, fork = false) => ({ number, html_url: `https://github.com/acme-co/acme-api/pull/${number}`,
  head: { ref, repo: { full_name: fork ? 'someone/acme-api' : 'acme-co/acme-api' } }, base: { repo: { full_name: 'acme-co/acme-api' } } });

test('the run closes the older open upgrade PRs after the new PR opens, and names them in its body', () => {
  const t = setup();
  try {
    const n = names(t);
    touch(t, 'open.json', JSON.stringify([
      openPr(25, 'auto/bootstrap-upgrade-50500d60ffba8a40'),
      openPr(30, 'auto/bootstrap-upgrade-0123456789abcdef'),
      openPr(31, 'feature/bootstrap-upgrade-notes'),                // a person's PR
      openPr(32, 'auto/bootstrap-upgrade-fedcba9876543210', true),  // the same name from a fork
      openPr(33, n.branch),                                          // this hash: never closed
    ]));
    const r = up(t);
    assert.equal(r.status, 0, r.stderr);
    const log = ghLog(t).split('\n');
    const closed = log.filter((l) => l.startsWith('pr close')).map((l) => l.split(' ')[2]);
    assert.deepEqual(closed, ['25', '30']);
    assert.ok(log.find((l) => l.startsWith('pr close 25')).includes('--comment Replaced by #41'));
    assert.ok(log.findIndex((l) => l.startsWith('pr create')) < log.findIndex((l) => l.startsWith('pr close')), 'close only after the new PR exists');
    const body = read(path.join(t.dir, 'created-body.md'));
    assert.match(body, /It replaces the older upgrade PRs #25 \(`50500d60ffba8a40`\), #30 \(`0123456789abcdef`\): the run closes them/);
    assert.ok(!/close #\d+ without a merge\./.test(body), 'no owner checkbox when the run closes them itself');
    assert.equal(status(t).state, 'pr');
    assert.equal(status(t).error, null);
  } finally { done(t); }
});

test('an older upgrade PR is also closed when the PR for this hash is already open', () => {
  const t = setup();
  try {
    touch(t, 'list.json', JSON.stringify([{ number: 41, html_url: 'https://github.com/acme-co/acme-api/pull/41', state: 'open', merged_at: null }]));
    touch(t, 'open.json', JSON.stringify([openPr(25, 'auto/bootstrap-upgrade-50500d60ffba8a40')]));
    assert.equal(up(t).status, 0);
    assert.ok(ghLog(t).includes('pr close 25 --comment Replaced by #41'));
    assert.ok(!ghLog(t).includes('pr create'));
  } finally { done(t); }
});

test('an older upgrade PR that gh cannot close becomes a note, and the run still ends with its PR', () => {
  const t = setup();
  try {
    touch(t, 'open.json', JSON.stringify([openPr(25, 'auto/bootstrap-upgrade-50500d60ffba8a40')]));
    touch(t, 'fail-close', '');
    assert.equal(up(t).status, 0);
    assert.equal(status(t).state, 'pr');
    assert.match(status(t).error, /close the older upgrade PR #25 by hand/);
  } finally { done(t); }
});

test('a git.base that starts with "-" is refused before git runs', () => {
  const t = setup();
  try {
    const f = path.join(t.repo, '.claude/bootstrap.json');
    const p = JSON.parse(readFileSync(f, 'utf8'));
    p.git.base = '--upload-pack=touch-pwned';
    writeFileSync(f, JSON.stringify(p, null, 2) + '\n');
    assert.equal(up(t).status, 1);
    assert.match(status(t).error, /is not a branch name/);
    assert.ok(!existsSync(path.join(t.repo, 'touch-pwned')));
  } finally { done(t); }
});

test('parsePages reads one list, or one list per page of gh api --paginate (more than 100 PRs)', () => {
  assert.deepEqual(parsePages('[{"number":1}]'), [{ number: 1 }]);
  assert.deepEqual(parsePages('[{"number":1,"title":"a ][ b"}]\n[{"number":2}]'), [{ number: 1, title: 'a ][ b' }, { number: 2 }]);
  assert.deepEqual(parsePages('[{"number":1}][]'), [{ number: 1 }]);
  assert.deepEqual(parsePages(''), []);
  assert.throws(() => parsePages('[{"number":1}'), /not JSON/);
  assert.throws(() => parsePages('{"message":"Bad credentials"}'), /not a list/);
});

// --- the wave list: the template updates of each run go to <HOME>/.claude/pipeline-dashboard/bootstrap-waves/

const wavesDir = (t) => path.join(t.dir, 'home', '.claude', 'pipeline-dashboard', 'bootstrap-waves');
const waveOf = (t, hash) => read(path.join(wavesDir(t), `${hash}.jsonl`)).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const allWaveLines = (t) => (existsSync(wavesDir(t)) ? readdirSync(wavesDir(t)).flatMap((f) => waveOf(t, f.replace(/\.jsonl$/, ''))) : []);
const savedFile = (t, hash) => { mkdirSync(runs(t), { recursive: true }); return path.join(runs(t), `bootstrap-upgrade-updates-${hash}.json`); };
// a file in place of the wave folder: the append fails
const blockWaves = (t) => { mkdirSync(path.dirname(wavesDir(t)), { recursive: true }); writeFileSync(wavesDir(t), 'not a folder'); };
const unblockWaves = (t) => unlinkSync(wavesDir(t));

test('a committed run writes one run line and one update line per template update to the wave of its templatesHash', () => {
  const t = setup();
  try {
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_UPDATE: JSON.stringify({ repoPath: SKILL_FILE, excerpt: 'lock() {}' }) });
    assert.equal(r.status, 0, r.stderr);
    const s = status(t);
    assert.match(s.templatesHash, /^[0-9a-f]{16}$/);
    assert.match(s.runId, /^[0-9a-f-]{36}$/);
    const lines = waveOf(t, s.templatesHash);
    assert.equal(lines.length, 2);
    const [runLine, u] = lines;
    assert.deepEqual([runLine.kind, runLine.of, runLine.id], ['run', 1, `${s.runId}#0`]);
    assert.equal(u.kind, 'update');
    assert.equal(u.id, `${s.runId}#1`);
    assert.equal(u.repo, t.repo);
    assert.equal(u.project, 'acme-api');
    assert.equal(u.branch, n.branch);
    assert.equal(u.renderHash, s.hash);
    assert.equal(u.feature, 'a run lock');
    assert.equal(u.repoPath, SKILL_FILE, 'a changed path stays');
    assert.equal(u.excerpt, 'lock() {}');
    assert.equal(u.runAt, runLine.runAt);
    assert.deepEqual(u.names, ['acme-api', 'Acme API', 'Acme', 'acme-co']);
    assert.ok(!existsSync(savedFile(t, n.hash)), 'the saved file goes after a good append');
    // a second run appends no line twice
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.equal(waveOf(t, s.templatesHash).length, 2);
  } finally { done(t); }
});

test('projectNames gives the folder name, name, title, client, short tag and remote parts, with no empty value and no repeat', () => {
  const names = projectNames('/tmp/acme-api', { project: { name: 'acme-api', title: 'Acme API', client: 'Acme', short: 'ACX', remote: 'acme-co/acme-api', visibility: 'private' } });
  assert.deepEqual(names, ['acme-api', 'Acme API', 'Acme', 'ACX', 'acme-co']);
  assert.deepEqual(projectNames('/tmp/x-repo', {}), ['x-repo']);
});

test('a run that fails at verify writes no wave line and leaves no saved file', () => {
  const t = setup();
  try {
    const n = names(t);
    assert.equal(up(t, ['--no-push'], { FAKE_MODE: 'no-bare' }).status, 1);
    assert.deepEqual(allWaveLines(t), []);
    assert.ok(!existsSync(savedFile(t, n.hash)));
  } finally { done(t); }
});

test('a repoPath that is not a changed path becomes "", an excerpt is cut to 8000 characters, and a token is redacted', () => {
  const t = setup();
  try {
    const r = up(t, ['--no-push'], { FAKE_UPDATE: JSON.stringify({ repoPath: 'not/changed.md', excerpt: 'x'.repeat(9000), feature: 'set token=sk-test-0000 in the env' }) });
    assert.equal(r.status, 0, r.stderr);
    const u = waveOf(t, status(t).templatesHash).find((l) => l.kind === 'update');
    assert.equal(u.repoPath, '');
    assert.equal(u.excerpt.length, 8000);
    assert.equal(u.feature, 'set token=<redacted> in the env');
    // the PR body keeps its "Template updates" line shape
    assert.match(read(names(t).body), /  - `templates\/x`: set token=<redacted> in the env \(every project needs it\)/);
  } finally { done(t); }
});

test('a wave folder that cannot be written leaves the run committed; the next --no-push run appends the saved lines', () => {
  const t = setup();
  try {
    const n = names(t);
    blockWaves(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'committed');
    assert.match(r.stderr, /the wave list could not be written/);
    const saved = JSON.parse(read(savedFile(t, n.hash)));
    assert.equal(saved.lines.length, 2);
    assert.equal(saved.commit, t.g(t.repo, 'rev-parse', n.branch), 'the saved file names the commit');
    unblockWaves(t);
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.deepEqual(waveOf(t, saved.templatesHash).map((l) => l.id), saved.lines.map((l) => l.id));
    assert.ok(!existsSync(savedFile(t, n.hash)), 'the saved file goes after a good append');
  } finally { done(t); }
});

test('the saved lines are appended also when the retry finds the upgrade PR open', () => {
  const t = setup();
  try {
    const n = names(t);
    blockWaves(t);
    assert.equal(up(t, ['--no-push']).status, 0);
    const saved = JSON.parse(read(savedFile(t, n.hash)));
    unblockWaves(t);
    touch(t, 'list.json', JSON.stringify([{ number: 41, html_url: 'https://github.com/acme-co/acme-api/pull/41', state: 'open', merged_at: null }]));
    assert.equal(up(t).status, 0);
    assert.equal(status(t).state, 'pr');
    assert.equal(waveOf(t, saved.templatesHash).length, 2);
  } finally { done(t); }
});

test('a retry appends into the saved templatesHash, not the one it computes', () => {
  const t = setup();
  try {
    const n = names(t);
    blockWaves(t);
    assert.equal(up(t, ['--no-push']).status, 0);
    unblockWaves(t);
    const saved = JSON.parse(read(savedFile(t, n.hash)));
    const other = 'abcdefabcdefabcd';
    writeFileSync(savedFile(t, n.hash), JSON.stringify({ ...saved, templatesHash: other }));
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.equal(waveOf(t, other).length, 2);
    assert.deepEqual(waveOf(t, saved.templatesHash), []);
  } finally { done(t); }
});

test('"nothing to upgrade" appends no wave line; a saved file with no commit is deleted and not appended', () => {
  const t = setup({ change: false });
  try {
    const ghost = '0123456789abcdef';
    writeFileSync(savedFile(t, ghost), JSON.stringify({ runId: 'killed', runAt: new Date().toISOString(), templatesHash: 'abcdefabcdefabcd',
      branch: `auto/bootstrap-upgrade-${ghost}`, lines: [{ v: 1, kind: 'run', id: 'killed#0', run: 'killed', of: 0 }] }));
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'same');
    assert.ok(!existsSync(savedFile(t, ghost)), 'the saved file of a killed run is deleted');
    assert.deepEqual(allWaveLines(t), []);
  } finally { done(t); }
});

test('the updates of an earlier run stay when a later run of the same wave has nothing to upgrade', () => {
  const t = setup({ change: false });
  try {
    // the first run of an up-to-date repo gives the wave key
    assert.equal(up(t, ['--no-push']).status, 0);
    const tHash = status(t).templatesHash;
    // an earlier run of this wave found one update (its upgrade PR was merged since)
    mkdirSync(wavesDir(t), { recursive: true });
    const at = new Date(Date.now() - 3600e3).toISOString();
    const base = { v: 1, run: 'earlier', runAt: at, at, templatesHash: tHash, repo: t.repo, project: 'acme-api', renderHash: '1111222233334444', branch: 'auto/bootstrap-upgrade-1111222233334444' };
    appendFileSync(path.join(wavesDir(t), `${tHash}.jsonl`), [{ ...base, kind: 'run', id: 'earlier#0', of: 1 },
      { ...base, kind: 'update', id: 'earlier#1', names: ['acme-api'], path: 'templates/x', repoPath: '', feature: 'a run lock', why: 'w', excerpt: '' }]
      .map((l) => JSON.stringify(l) + '\n').join(''));
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'same');
    assert.deepEqual(waveOf(t, tHash).map((l) => l.id), ['earlier#0', 'earlier#1'], 'no run line of: 0 hides the update');
  } finally { done(t); }
});

test('a "nothing to commit" run appends its run line and its update lines with no commit and no saved file', () => {
  const t = setup({ change: false });
  try {
    appendFileSync(path.join(t.repo, SKILL_FILE), '\n' + PROJECT_LINE + '\n');
    commitPush(t, 'acme: a project line');
    const n = names(t);
    const r = up(t, ['--no-push'], { FAKE_MODE: 'keep-all' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(status(t).state, 'same');
    const lines = waveOf(t, status(t).templatesHash);
    assert.deepEqual(lines.map((l) => [l.kind, l.of ?? l.feature]), [['run', 1], ['update', 'a run lock']]);
    assert.ok(!existsSync(savedFile(t, n.hash)));
  } finally { done(t); }
});

test('a saved file whose commit is not in the repo appends nothing', () => {
  const t = setup({ change: false });
  try {
    const ghost = '0123456789abcdef';
    writeFileSync(savedFile(t, ghost), JSON.stringify({ runId: 'lost', runAt: new Date().toISOString(), templatesHash: 'abcdefabcdefabcd',
      branch: `auto/bootstrap-upgrade-${ghost}`, commit: 'deadbeef'.repeat(5), lines: [{ v: 1, kind: 'run', id: 'lost#0', run: 'lost', of: 0 }] }));
    assert.equal(up(t, ['--no-push']).status, 0);
    assert.ok(!allWaveLines(t).some((l) => l.run === 'lost'));
    assert.ok(!existsSync(savedFile(t, ghost)));
  } finally { done(t); }
});

test('a branch deleted after a merge does not fail the next run; a commit merged into the base still counts as proof', () => {
  const t = setup();
  try {
    const n = names(t);
    blockWaves(t);
    assert.equal(up(t, ['--no-push']).status, 0);
    const saved = JSON.parse(read(savedFile(t, n.hash)));
    // the owner merges the upgrade with a merge commit and deletes the branch
    t.g(t.repo, 'merge', '-q', '--no-ff', '-m', 'merge the upgrade', n.branch);
    t.g(t.repo, 'push', '-q', 'origin', 'main');
    t.g(t.repo, 'worktree', 'remove', '--force', n.wt);
    t.g(t.repo, 'branch', '-D', n.branch);
    unblockWaves(t);
    const r = up(t, ['--no-push']);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(waveOf(t, saved.templatesHash).filter((l) => l.run === saved.runId).map((l) => l.id), saved.lines.map((l) => l.id));
  } finally { done(t); }
});

test('a run whose commit hook fails leaves no saved file, and the next run with no template update appends no update line', () => {
  const t = setup();
  try {
    const n = names(t);
    const hooks = path.join(t.dir, 'hooks');
    mkdirSync(hooks);
    writeFileSync(path.join(hooks, 'pre-commit'), '#!/bin/sh\necho "hook says no" >&2\nexit 1\n', { mode: 0o755 });
    t.g(t.repo, 'config', 'core.hooksPath', hooks);
    assert.equal(up(t, ['--no-push']).status, 1);
    assert.equal(status(t).step, 'commit');
    assert.ok(!existsSync(savedFile(t, n.hash)));
    assert.deepEqual(allWaveLines(t), []);
    t.g(t.repo, 'config', '--unset', 'core.hooksPath');
    const r = up(t, ['--no-push'], { FAKE_UPDATE: 'none' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!allWaveLines(t).some((l) => l.kind === 'update'));
    assert.deepEqual(allWaveLines(t).map((l) => [l.kind, l.of]), [['run', 0]]);
  } finally { done(t); }
});

test('redactText keeps plain words after "key" and "token" (a PR body stays readable) and still removes values', async () => {
  const { redactText } = await import(SCRIPT);
  assert.equal(redactText('Key Concepts, Testing; the GitHub App token to check out'), 'Key Concepts, Testing; the GitHub App token to check out');
  assert.equal(redactText('token=abc password: hunter token ghp_0000000000000000000000'), 'token=<redacted> password: <redacted> token <redacted>');
});
