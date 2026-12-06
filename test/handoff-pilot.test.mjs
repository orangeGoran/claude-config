// Tests for scripts/handoff-pilot.mjs.
//   node --test test/handoff-pilot.test.mjs
// Temp dirs and temp git repos only, no network. Fake gh, codex and launcher record what they get.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, symlinkSync, readlinkSync, copyFileSync, readdirSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as hp from '../scripts/handoff-pilot.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/handoff-pilot.mjs', import.meta.url));
const SUITE_MARK = fileURLToPath(new URL('../skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs', import.meta.url));
const SLUG = '20261210-090000-login-version';
const SESSION = 'aaaa1111-0000-4000-8000-000000000001';
const GIT_ENV = { GIT_AUTHOR_NAME: 'Ana Example', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'Ana Example', GIT_COMMITTER_EMAIL: 'ana@example.test' };
const g = (cwd, ...args) => execFileSync('git', ['-c', 'protocol.file.allow=always', ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ENV }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/**
 * A main checkout acme-web with an origin, a paused run worktree with its report and transcript,
 * fake gh and codex on PATH. changes: full (staged + unstaged on one file, a deletion, untracked,
 * ignored, links, node_modules), clean, staged or unstaged. submodule: a submodule at a
 * non-default commit with a dirty file.
 */
function fixture(t, { changes = 'full', submodule = false, mark = false } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'handoff-pilot-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, 'home'), bin = path.join(dir, 'bin'), repo = path.join(dir, 'acme-web');
  mkdirSync(home); mkdirSync(bin); mkdirSync(path.join(dir, 'outside'));
  writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nprintf \'%s\' "${FAKE_GH_PRS:-[]}"\n', { mode: 0o755 });
  writeFileSync(path.join(bin, 'codex'), '#!/bin/sh\necho "error: the request was refused: not allowed in this sandbox" >&2\nexit 1\n', { mode: 0o755 });
  let sub1 = null, sub2 = null;
  if (submodule) {
    const sub = path.join(dir, 'acme-lib');
    mkdirSync(sub);
    g(sub, 'init', '-q', '-b', 'main');
    writeFileSync(path.join(sub, 'a.txt'), '1\n'); g(sub, 'add', '.'); g(sub, 'commit', '-q', '-m', 'one'); sub1 = g(sub, 'rev-parse', 'HEAD');
    writeFileSync(path.join(sub, 'a.txt'), '2\n'); g(sub, 'commit', '-q', '-am', 'two'); sub2 = g(sub, 'rev-parse', 'HEAD');
  }
  mkdirSync(path.join(repo, 'src'), { recursive: true });
  mkdirSync(path.join(repo, '.claude/scripts'), { recursive: true });
  g(repo, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(repo, '.gitignore'), '.plans/auto-runs/\nnode_modules/\n.env\n');
  writeFileSync(path.join(repo, 'src/app.js'), 'export const a = 1;\n');
  writeFileSync(path.join(repo, 'src/old.js'), 'export const old = 1;\n');
  copyFileSync(SUITE_MARK, path.join(repo, '.claude/scripts/suite-mark.mjs'));
  g(repo, 'add', '.');
  if (submodule) { g(repo, 'submodule', 'add', '-q', path.join(dir, 'acme-lib'), 'lib'); g(path.join(repo, 'lib'), 'checkout', '-q', sub1); g(repo, 'add', 'lib'); }
  g(repo, 'commit', '-q', '-m', 'base');
  const origin = path.join(dir, 'origin.git');
  g(dir, 'init', '-q', '--bare', origin);
  g(repo, 'remote', 'add', 'origin', origin);
  g(repo, 'push', '-q', 'origin', 'main');
  g(repo, 'fetch', '-q', 'origin');
  const wt = path.join(dir, 'worktrees', 'acme-web', SLUG);
  g(repo, 'worktree', 'add', '-q', '-b', `auto/${SLUG}`, wt, 'origin/main');
  if (submodule) {
    g(wt, 'submodule', 'update', '--init', '-q');
    g(path.join(wt, 'lib'), 'checkout', '-q', sub2);
  }
  if (changes === 'full' || changes === 'staged') { writeFileSync(path.join(wt, 'src/app.js'), 'export const a = 2;\n'); g(wt, 'add', 'src/app.js'); }
  if (changes === 'full') {
    writeFileSync(path.join(wt, 'src/app.js'), 'export const a = 3;\n');
    g(wt, 'rm', '-q', 'src/old.js');
    writeFileSync(path.join(wt, 'notes.txt'), 'untracked\n');
    writeFileSync(path.join(wt, '.env'), 'API_KEY=sk-test-0000\n');
    mkdirSync(path.join(wt, 'node_modules/pkg'), { recursive: true });
    writeFileSync(path.join(wt, 'node_modules/pkg/index.js'), 'module.exports = 1;\n');
    mkdirSync(path.join(wt, 'node_modules/.bin'));
    symlinkSync('../pkg/index.js', path.join(wt, 'node_modules/.bin/pkg'));
    symlinkSync(path.join(wt, 'src/app.js'), path.join(wt, 'node_modules/abs-app'));
    mkdirSync(path.join(wt, 'links'));
    symlinkSync(path.join(wt, 'node_modules/pkg'), path.join(wt, 'links/to-skip'));
    symlinkSync('../src/app.js', path.join(wt, 'links/relative'));
    symlinkSync(path.join(dir, 'outside'), path.join(wt, 'links/outside'));
    symlinkSync(path.join(dir, 'nope'), path.join(wt, 'links/dangling'));
  }
  if (changes === 'unstaged') writeFileSync(path.join(wt, 'src/app.js'), 'export const a = 4;\n');
  const runs = path.join(repo, '.plans/auto-runs');
  mkdirSync(runs, { recursive: true });
  const report = path.join(runs, `${SLUG}.md`);
  writeFileSync(report, [`# Auto-pipeline run: ${SLUG}`, '', `- **Plan**: .plans/${SLUG}.md`, `- **Branch**: \`auto/${SLUG}\``, `- **Worktree**: \`${wt}\``,
    `- **Log**: \`.plans/auto-runs/${SLUG}.log\``, '- **Mode**: pr (to PR)', '- **Session**: ' + SESSION, '- **Outcome**: failed', '- **Pilot**: pause before verify', '',
    `## Status: ${hp.PAUSE_STATUS} — do not resume`, '', '## Timeline', '', '- 10:40:00 — tests passed', ''].join('\n'));
  writeFileSync(path.join(runs, `${SLUG}-handoff.md`), '# Handoff\n\n## Decisions\n\n- Keep the login page version text in the footer\n');
  if (mark) {
    const sm = (cmd, ...a) => spawnSync(process.execPath, [path.join(wt, '.claude/scripts/suite-mark.mjs'), cmd, 'full', '--report', report, ...a], { cwd: wt, encoding: 'utf8' });
    assert.equal(sm('start', '--base', 'origin/main').status, 0);
    assert.equal(sm('record').status, 0);
  }
  // the dirty file comes after the mark: record refuses a dirty submodule
  if (submodule) writeFileSync(path.join(wt, 'lib/a.txt'), 'dirty\n');
  const sdir = hp.sessionDir(home, wt);
  mkdirSync(sdir, { recursive: true });
  writeFileSync(path.join(sdir, `${SESSION}.jsonl`), [
    { type: 'user', uuid: 'u-1', timestamp: '2026-12-10T10:00:00.000Z', message: { content: '/skill-auto-pipeline x.md' } },
    { type: 'assistant', uuid: 'u-2', timestamp: '2026-12-10T10:39:00.000Z', message: { id: 'msg-paused-1', usage: { input_tokens: 5, cache_read_input_tokens: 300000 }, content: [{ type: 'tool_use', id: 't-1', name: 'Read', input: { file_path: path.join(wt, 'src/app.js') } }] } },
  ].map((o) => JSON.stringify(o)).join('\n') + '\n');
  const env = { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` };
  delete env.PILOT_GH_READONLY_TOKEN;
  const run = (args, extra = {}) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: 'utf8', env: { ...env, ...extra } });
  const p = hp.pathsOf(repo, SLUG);
  return { dir, home, bin, repo, wt, report, runs, p, run, env, sub1, sub2 };
}

const snap = (f, extra) => {
  const r = f.run(['snapshot', '--repo', f.repo, SLUG], extra);
  return r;
};

test('snapshot: the attempts have the same manifest, links point inside the attempt, the report is the expected copy; a changed byte is named', (t) => {
  const f = fixture(t, { submodule: true });
  const r = snap(f);
  assert.equal(r.status, 0, r.stderr);
  const state = hp.readState(f.p);
  assert.equal(state.attempts.length, 2);
  assert.match(readFileSync(f.report, 'utf8'), new RegExp(`^- \\*\\*Pilot base\\*\\*: ${state.baseCommit}$`, 'm'));
  const a = state.attempts.find((x) => x.arm === 'A');
  assert.equal(a.worktree, path.join(f.dir, 'worktrees', 'acme-web', `${SLUG}-pilot-a`));
  assert.equal(g(f.repo, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.equal(readFileSync(path.join(a.worktree, 'src/app.js'), 'utf8'), 'export const a = 3;\n');
  assert.equal(g(a.worktree, 'show', ':src/app.js'), 'export const a = 2;');
  assert.ok(!existsSync(path.join(a.worktree, 'src/old.js')));
  assert.equal(readFileSync(path.join(a.worktree, '.env'), 'utf8'), 'API_KEY=sk-test-0000\n');
  assert.equal(g(path.join(a.worktree, 'lib'), 'rev-parse', 'HEAD'), f.sub2);
  assert.equal(readFileSync(path.join(a.worktree, 'lib/a.txt'), 'utf8'), 'dirty\n');
  // links: absolute into the original → rewritten into the attempt; relative and outside kept
  assert.equal(readlinkSync(path.join(a.worktree, 'node_modules/abs-app')), path.join(a.worktree, 'src/app.js'));
  assert.equal(readlinkSync(path.join(a.worktree, 'links/to-skip')), path.join(a.worktree, 'node_modules/pkg'));
  assert.equal(readlinkSync(path.join(a.worktree, 'node_modules/.bin/pkg')), '../pkg/index.js');
  assert.equal(readlinkSync(path.join(a.worktree, 'links/outside')), path.join(f.dir, 'outside'));
  const m = state.original;
  assert.deepEqual([m.links['links/to-skip'].class, m.links['links/relative'].class, m.links['links/outside'].class, m.links['links/dangling'].class, m.links['node_modules/.bin/pkg'].class],
    ['rewritten', 'inside', 'outside', 'dangling', 'inside']);
  // index.js, .bin/pkg and abs-app; a link adds no bytes (a rewritten link has another length)
  assert.deepEqual(m.skip['node_modules'], { files: 3, bytes: 'module.exports = 1;\n'.length });
  // the attempt report is the expected copy, and no other file of the attempt differs
  const rep = readFileSync(a.report, 'utf8');
  assert.match(rep, new RegExp(`^- \\*\\*Branch\\*\\*: \`auto/${SLUG}-pilot-a\`$`, 'm'));
  assert.match(rep, /^- \*\*Pilot attempt\*\*: A-1$/m);
  assert.equal(rep, hp.attemptReport(readFileSync(path.join(f.p.snapshot, 'files/report.md'), 'utf8'), { branch: a.branch, worktree: a.worktree, log: path.join(a.reportDir, `${SLUG}.log`), attempt: 'A-1' }));
  assert.equal(g(a.worktree, 'config', '--worktree', 'remote.origin.pushurl'), hp.NO_PUSH_URL);
  assert.ok(state.created.some((c) => c.type === 'config' && c.value === 'extensions.worktreeConfig'));
  // a changed byte in the attempt → the check names the file
  writeFileSync(path.join(a.worktree, 'notes.txt'), 'untrackeD\n');
  const now = hp.buildManifest(a.worktree, { report: a.report, handoff: a.handoff, slug: SLUG });
  const want = { ...m, files: { ...m.files, report: hp.sha256(rep) } };
  assert.deepEqual(hp.diffManifest(want, now), ['extra › notes.txt']);
});

test('snapshot refuses: not the pilot pause, Mode not pr, a pilot branch exists, files over the limit', (t) => {
  const f = fixture(t);
  const orig = readFileSync(f.report, 'utf8');
  writeFileSync(f.report, orig.replace(/^## Status: .*$/m, '## Status: TESTED'));
  let r = snap(f);
  assert.equal(r.status, 1); assert.match(r.stderr, /not the pilot pause/);
  writeFileSync(f.report, orig.replace('- **Mode**: pr (to PR)', '- **Mode**: commit (full)'));
  r = snap(f);
  assert.equal(r.status, 1); assert.match(r.stderr, /Mode is not pr: commit/);
  writeFileSync(f.report, orig);
  r = snap(f, { HANDOFF_PILOT_MAX_BYTES: '10' });
  assert.equal(r.status, 1); assert.match(r.stderr, /over the limit 10 \(--allow-large overrides\)/);
  g(f.repo, 'branch', `auto/${SLUG}-pilot-b`, 'main');
  r = snap(f);
  assert.equal(r.status, 1); assert.match(r.stderr, /a pilot branch exists: auto\/.*-pilot-b/);
  assert.ok(!existsSync(f.p.state), 'a refusal writes no state');
});

test('snapshot: a failure after arm A was built removes only the created paths, branches and config keys', (t) => {
  const f = fixture(t);
  mkdirSync(path.join(f.p.dir, 'B-1'), { recursive: true });
  writeFileSync(path.join(f.p.dir, 'B-1', 'keep.txt'), 'owner file\n');
  const r = snap(f);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /attempt folder exists/);
  assert.ok(!existsSync(path.join(f.dir, 'worktrees', 'acme-web', `${SLUG}-pilot-a`)));
  assert.notEqual(spawnSync('git', ['show-ref', '--verify', `refs/heads/auto/${SLUG}-pilot-a`], { cwd: f.repo }).status, 0);
  assert.equal(spawnSync('git', ['config', '--get', 'extensions.worktreeConfig'], { cwd: f.repo }).status, 1);
  assert.ok(!existsSync(f.p.snapshot) && !existsSync(path.join(f.p.dir, 'A-1')));
  assert.ok(existsSync(path.join(f.p.dir, 'B-1', 'keep.txt')), 'a path the snapshot did not make stays');
  assert.ok(existsSync(f.wt) && g(f.repo, 'rev-parse', '--verify', `auto/${SLUG}`), 'the run branch and worktree stay');
  assert.match(hp.readState(f.p).failed, /attempt folder exists/);
  assert.doesNotMatch(readFileSync(f.report, 'utf8'), /Pilot base/, 'the report gets its text back');
});

test('marks: a valid mark is valid in the attempt; a dirty submodule gives changed in both', (t) => {
  const f = fixture(t, { mark: true, changes: 'staged' });
  const sr = snap(f);
  assert.equal(sr.status, 0, sr.stderr);
  const s = hp.readState(f.p);
  assert.deepEqual(s.original.suites, { full: 'valid' });
  const a = s.attempts[0];
  assert.ok(existsSync(path.join(a.reportDir, `${SLUG}-suite-full.json`)));
  assert.equal(spawnSync(process.execPath, [path.join(a.worktree, '.claude/scripts/suite-mark.mjs'), 'check', 'full', '--report', a.report], { cwd: a.worktree }).status, 0);
  const d = fixture(t, { mark: true, submodule: true, changes: 'staged' });
  assert.equal(snap(d).status, 0, 'the snapshot builds and checks the attempts');
  assert.deepEqual(hp.readState(d.p).original.suites, { full: 'changed' });
});

test('retry: after cleanup --arm A, attempt A-2 starts from the recorded head, also after the original moved or was removed', (t) => {
  const f = fixture(t);
  assert.equal(snap(f).status, 0);
  const st0 = hp.readState(f.p);
  const head = st0.original.repos['.'].head;
  let r = f.run(['cleanup', '--repo', f.repo, SLUG, '--arm', 'A']);
  assert.equal(r.status, 0, r.stderr);
  g(f.wt, 'add', '-A'); g(f.wt, 'commit', '-q', '-m', 'arm 0 committed');
  writeFileSync(path.join(f.wt, 'notes.txt'), 'changed later\n');
  let state = hp.readState(f.p);
  const a2 = hp.buildAttempt(f.p, state, 'A', 2);
  assert.equal(g(a2.worktree, 'rev-parse', 'HEAD'), head);
  assert.equal(readFileSync(path.join(a2.worktree, 'notes.txt'), 'utf8'), 'untracked\n');
  state.attempts.push(a2);
  writeFileSync(f.p.state, JSON.stringify(state));
  r = f.run(['cleanup', '--repo', f.repo, SLUG, '--arm', 'A']);
  assert.equal(r.status, 0, r.stderr);
  g(f.repo, 'worktree', 'remove', '--force', f.wt);
  state = hp.readState(f.p);
  const a3 = hp.buildAttempt(f.p, state, 'A', 3);
  assert.equal(g(a3.worktree, 'rev-parse', 'HEAD'), head);
});

test('empty patches: a clean, a staged-only and an unstaged-only tree build', (t) => {
  for (const changes of ['clean', 'staged', 'unstaged']) {
    const f = fixture(t, { changes, submodule: changes !== 'clean' });
    const r = snap(f);
    assert.equal(r.status, 0, `${changes}: ${r.stderr}`);
  }
});

test('preflight-codex: a refusal exits 1 with the refusal text', (t) => {
  const f = fixture(t, { changes: 'clean' });
  const r = f.run(['preflight-codex', f.wt]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /codex refused: .*refused: not allowed in this sandbox/);
});

test('run-arm: a refused Codex read on the arm worktree stops the arm before any session; a refused arm 0 leaves no arm 0 attempt', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const calls = fakeLauncher(f);
  let r = f.run(['run-arm', 'B', '--repo', f.repo, SLUG], { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /codex preflight on .*-pilot-b failed, arm B not started: .*not allowed in this sandbox/);
  assert.equal(hp.readState(f.p).attempts.find((a) => a.arm === 'B').status, 'ready');
  // arm 0 only after A and B ran: it changes the original
  r = f.run(['run-arm', '0', '--repo', f.repo, SLUG], { CALLS: calls });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /arm A has not run yet: run arms A and B before arm 0/);
  const s0 = hp.readState(f.p);
  for (const a of s0.attempts) a.status = 'complete';
  writeFileSync(f.p.state, JSON.stringify(s0));
  r = f.run(['run-arm', '0', '--repo', f.repo, SLUG], { CALLS: calls });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /codex preflight on .* failed, arm 0 not started/);
  assert.ok(!existsSync(calls), 'no session started');
  const s = hp.readState(f.p);
  assert.ok(!s.attempts.some((a) => a.arm === '0'), 'no arm 0 attempt is recorded');
});

test('measure inputs: the paused files are only those read before the cut; a later measure keeps the owner columns and adds new findings', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'handoff-pilot-f-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tr = path.join(dir, 's.jsonl'), wt = '/w/acme-web';
  const read = (uuid, id, f) => ({ type: 'assistant', uuid, message: { id, content: [{ type: 'tool_use', name: 'Read', input: { file_path: `${wt}/${f}` } }] } });
  writeFileSync(tr, [read('u1', 'm1', 'src/app.js'), read('u2', 'm2', 'src/arm0-later.js')].map((o) => JSON.stringify(o)).join('\n') + '\n');
  assert.deepEqual([...hp.pausedFilesOf(tr, new Set(['u:u1', 'm:m1']), wt)], ['src/app.js']);
  const old = hp.parseFindingRows('| row | finding | where | arms | ids | real | same as row | note |\n| --- |\n| 1 | F1 null check | src/a.ts:3 | 0 | 0:F1 | yes |  | checked by Ana |\n');
  const merged = hp.mergeFindingRows(old, [
    { row: 1, title: 'F1 null check', where: 'src/a.ts:4', arms: 'A', ids: 'A:F2, 0:F1' },
    { row: 2, title: 'F3 typo', where: 'src/b.ts:9', arms: 'B', ids: 'B:F3' },
  ]);
  assert.deepEqual(merged, [
    { row: 1, title: 'F1 null check', where: 'src/a.ts:3', arms: '0 A', ids: '0:F1, A:F2', real: 'yes', same: '', note: 'checked by Ana' },
    { row: 2, title: 'F3 typo', where: 'src/b.ts:9', arms: 'B', ids: 'B:F3', real: '', same: '', note: '' },
  ]);
});

test('snapshot: a tracked symlink into the original worktree stops the build', (t) => {
  const f = fixture(t, { changes: 'staged' });
  symlinkSync(path.join(f.wt, 'src/app.js'), path.join(f.wt, 'src/abs-link'));
  g(f.wt, 'add', 'src/abs-link');
  const r = snap(f);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /a tracked symlink points into the original worktree: src\/abs-link/);
  assert.ok(!existsSync(path.join(f.dir, 'worktrees', 'acme-web', `${SLUG}-pilot-a`)), 'the attempt is rolled back');
});

test('status prints each attempt; cleanup --all removes snapshot/ and unsets extensions.worktreeConfig', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  let r = f.run(['status', '--repo', f.repo, SLUG]);
  assert.match(r.stdout, /^A-1\tready\tsessions 0\t/m);
  assert.match(r.stdout, /^B-1\tready\t/m);
  r = f.run(['cleanup', '--repo', f.repo, SLUG, '--all']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(f.p.snapshot));
  const cfg = spawnSync('git', ['config', '--get', 'extensions.worktreeConfig'], { cwd: f.repo, encoding: 'utf8' });
  assert.equal(cfg.status, 1, cfg.stderr);
  assert.notEqual(spawnSync('git', ['show-ref', '--verify', `refs/heads/auto/${SLUG}-pilot-a`], { cwd: f.repo }).status, 0);
  assert.ok(g(f.repo, 'rev-parse', '--verify', `auto/${SLUG}`), 'the run branch stays');
  assert.ok(existsSync(f.p.state));
  // without snapshot/ the paused ids are gone: measure refuses
  r = f.run(['measure', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /snapshot\/ of .* is removed \(cleanup --all\)/);
});

test('check-original: an ignored file, the report or a mark changed → exit 1 with the path; a pilot PR on GitHub → exit 1', (t) => {
  const f = fixture(t, { mark: true, changes: 'staged' });
  writeFileSync(path.join(f.wt, '.env'), 'API_KEY=sk-test-0000\n');
  const sr = snap(f);
  assert.equal(sr.status, 0, sr.stderr);
  let r = f.run(['check-original', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 0, r.stderr);
  const mark = path.join(f.runs, `${SLUG}-suite-full.json`);
  for (const [file, key] of [[path.join(f.wt, '.env'), /changed: extra › \.env/], [f.report, /changed: files › report/], [mark, /changed: files › marks › -suite-full\.json/]]) {
    const old = readFileSync(file, 'utf8');
    writeFileSync(file, old.replace(/\n$/, ' \n'));
    r = f.run(['check-original', '--repo', f.repo, SLUG]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, key);
    writeFileSync(file, old);
  }
  assert.ok(hp.readState(f.p).attempts.every((a) => a.status === 'invalid'), 'the attempts are marked invalid');
  r = f.run(['check-original', '--repo', f.repo, SLUG], { FAKE_GH_PRS: '[{"number":7}]' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, new RegExp(`a PR has the head auto/${SLUG}-pilot-a: #7`));
});

// a fake launcher: records each call, writes the stop of each prompt into the attempt report, prints a session id
function fakeLauncher(f) {
  const calls = path.join(f.dir, 'calls.txt');
  writeFileSync(path.join(f.repo, '.claude/scripts/auto-pipeline.sh'), `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$CALLS"
report="$3/$2.md"; prompt="$5"
n="$(wc -l < "$CALLS" | tr -d ' ')"
st() { sed -i.bak "s|^## Status: .*|## Status: $1|" "$report"; rm -f "$report.bak"; }
case "$prompt" in
  *--start-at=verify*) [ -n "\${NO_VERIFY:-}" ] || st "BLOCKED: pilot cut before ship" ;;
  *--start-at=document*--pilot-stop=ship-checked*) [ -n "\${NO_SHIP:-}" ] || st "BLOCKED: pilot ship checked" ;;
  *--start-at=document*) [ -n "\${NO_SHIP:-}" ] || echo "- 12:00:00 — ship: checks done" >> "$report" ;;
esac
[ -n "\${NO_ID:-}" ] || echo "session-$n"
`, { mode: 0o755 });
  return calls;
}

test('drive: arm A forks, compacts and resumes in order; arm B starts new sessions; arm 0 resumes without compaction or ship-checked', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const calls = fakeLauncher(f);
  const env = { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000' };
  let r = f.run(['drive', 'A', '--repo', f.repo, SLUG, '--attempt', 'A-1'], env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  let lines = readFileSync(calls, 'utf8').trim().split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], new RegExp(`^--pilot-arm ${SLUG} .*/A-1 .*-pilot-a /compact Keep, .* --resume ${SESSION} --fork$`));
  assert.match(lines[1], /--start-at=verify --pilot-stop=before-ship --handoff=.*\/A-1\/.*-handoff\.md --resume session-1$/);
  assert.match(lines[2], /\/compact .* --resume session-2$/);
  assert.match(lines[3], /--start-at=document --pilot-stop=ship-checked --handoff=.* --resume session-3$/);
  assert.ok(existsSync(path.join(hp.sessionDir(f.home, hp.readState(f.p).attempts[0].worktree), `${SESSION}.jsonl`)), 'the paused transcript is copied for the fork');
  rmSync(calls);
  r = f.run(['drive', 'B', '--repo', f.repo, SLUG, '--attempt', 'B-1'], env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  lines = readFileSync(calls, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => !l.includes('--resume') && !l.includes('/compact')), lines.join('\n'));
  // arm 0: the original report, no compaction, no ship-checked
  rmSync(calls);
  const s = hp.readState(f.p);
  s.attempts.push({ arm: '0', n: 1, worktree: f.wt, branch: `auto/${SLUG}`, reportDir: f.runs, report: f.report, handoff: path.join(f.runs, `${SLUG}-handoff.md`), sessions: [], calls: [], status: 'ready' });
  writeFileSync(f.p.state, JSON.stringify(s));
  r = f.run(['drive', '0', '--repo', f.repo, SLUG, '--attempt', '0-1'], { CALLS: calls });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  lines = readFileSync(calls, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], new RegExp(`--start-at=verify .* --resume ${SESSION}$`));
  assert.match(lines[1], /--start-at=document --handoff=.* --resume session-1$/);
  assert.ok(lines.every((l) => !l.includes('ship-checked') && !l.includes('/compact') && !l.includes('--offline')));
  assert.equal(hp.readState(f.p).attempts.find((a) => a.arm === '0').status, 'complete');
  // arm 0 changed the original: a second arm 0 and the guard refuse, and A and B stay valid
  r = f.run(['run-arm', '0', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /arm 0 already ran \(attempt 0-1, complete\)/);
  r = f.run(['check-original', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /arm 0 already ran \(attempt 0-1\)/);
  assert.ok(hp.readState(f.p).attempts.filter((a) => a.arm !== '0').every((a) => a.status === 'complete'), 'A-1 and B-1 are not marked invalid');
});

test('drive: a missing stop or a leftover stop line gives incomplete; arms A and B without the token are refused', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const calls = fakeLauncher(f);
  let r = f.run(['drive', 'B', '--repo', f.repo, SLUG, '--attempt', 'B-1'], { CALLS: calls });
  assert.equal(r.status, 1); assert.match(r.stderr, /PILOT_GH_READONLY_TOKEN is not set/);
  r = f.run(['run-arm', 'A', '--repo', f.repo, SLUG], { CALLS: calls });
  assert.equal(r.status, 1); assert.match(r.stderr, /PILOT_GH_READONLY_TOKEN is not set/);
  assert.ok(!existsSync(calls), 'no session started');
  const env = { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000' };
  r = f.run(['drive', 'B', '--repo', f.repo, SLUG, '--attempt', 'B-1'], { ...env, NO_VERIFY: '1' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /B-1: incomplete \(verify: the report shows no BLOCKED: pilot cut before ship/);
  // a leftover cut status from an earlier session does not count
  const b = hp.readState(f.p).attempts.find((a) => a.arm === 'B');
  writeFileSync(b.report, readFileSync(b.report, 'utf8').replace(/^## Status: .*$/m, `## Status: ${hp.CUT_STATUS}`));
  r = f.run(['drive', 'B', '--repo', f.repo, SLUG, '--attempt', 'B-1'], { ...env, NO_VERIFY: '1' });
  assert.match(r.stdout, /B-1: incomplete/);
  // arm 0: a leftover "ship: checks done" line does not count
  const s = hp.readState(f.p);
  writeFileSync(f.report, readFileSync(f.report, 'utf8') + '- 09:00:00 — ship: checks done\n');
  s.attempts.push({ arm: '0', n: 1, worktree: f.wt, branch: `auto/${SLUG}`, reportDir: f.runs, report: f.report, handoff: path.join(f.runs, `${SLUG}-handoff.md`), sessions: [], calls: [], status: 'ready' });
  writeFileSync(f.p.state, JSON.stringify(s));
  r = f.run(['drive', '0', '--repo', f.repo, SLUG, '--attempt', '0-1'], { CALLS: calls, NO_SHIP: '1' });
  assert.match(r.stdout, /0-1: incomplete \(ship: the report shows no ship: checks done/);
  // arm A: a fork that gives no session id stops the pilot for this run
  r = f.run(['drive', 'A', '--repo', f.repo, SLUG, '--attempt', 'A-1'], { ...env, NO_ID: '1' });
  assert.match(r.stdout, /A-1: incomplete \(the copied transcript could not be resumed/);
  assert.match(hp.readState(f.p).stopped, /copied transcript/);
});

test('transcript path: an arm path maps to the folder that session_dir in auto-pipeline.sh gives', () => {
  const wt = '/Users/ana/code/worktrees/acme-web/20261210-090000-login-version-pilot-a';
  const bash = spawnSync('bash', ['-c', 'echo "$HOME/.claude/projects/$(printf \'%s\' "$1" | sed \'s/[^a-zA-Z0-9]/-/g\')"', '_', wt], { encoding: 'utf8', env: { ...process.env, HOME: '/h' } });
  assert.equal(hp.sessionDir('/h', wt), bash.stdout.trim());
});

// ---- measure --------------------------------------------------------------------------------

function measureFixture(t, { end = true, arm = 'A' } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'handoff-pilot-m-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, 'home'), wt = path.join(dir, 'wt-a'), adir = path.join(dir, 'A-1');
  mkdirSync(adir, { recursive: true });
  const sdir = hp.sessionDir(home, wt);
  mkdirSync(path.join(sdir, 's1', 'subagents'), { recursive: true });
  const T = (s) => new Date(Date.parse('2026-12-10T11:00:00.000Z') + s * 1000).toISOString();
  const u = (cr, cw, i, o) => ({ cache_read_input_tokens: cr, cache_creation_input_tokens: cw, input_tokens: i, output_tokens: o });
  const lines = [
    { type: 'assistant', uuid: 'u-2', timestamp: T(-3600), message: { id: 'msg-paused-1', usage: u(300000, 0, 5, 1), content: [] } },
    { type: 'system', subtype: 'compact_boundary', timestamp: T(5), compactMetadata: { preTokens: 300000, postTokens: 20000 } },
    { type: 'assistant', uuid: 'a1', timestamp: T(20), message: { id: 'm1', usage: u(100, 50, 5, 10), content: [{ type: 'text', text: 'start' }] } },
    { type: 'assistant', uuid: 'a1b', timestamp: T(20), message: { id: 'm1', usage: u(100, 50, 5, 10), content: [{ type: 'tool_use', id: 'tb', name: 'Bash', input: { command: 'git status' } }] } },
    { type: 'assistant', uuid: 'a2', timestamp: T(30), message: { id: 'm2', usage: u(200, 0, 1, 20), content: [{ type: 'tool_use', id: 'tr', name: 'Read', input: { file_path: path.join(wt, 'src/app.js') } }] } },
    { type: 'user', uuid: 'r2', timestamp: T(31), message: { content: [{ type: 'tool_result', tool_use_id: 'tr', content: 'x'.repeat(400) }] } },
    { type: 'assistant', uuid: 'a2c', timestamp: T(32), message: { id: 'm2c', usage: u(10, 0, 0, 1), content: [{ type: 'tool_use', id: 'tc', name: 'Read', input: { file_path: path.join(wt, 'src/changed.js') } }] } },
    { type: 'user', uuid: 'r3', timestamp: T(33), message: { content: [{ type: 'tool_result', tool_use_id: 'tc', content: 'y'.repeat(800) }, { type: 'tool_result', tool_use_id: 'tb', content: 'tokens used\n1,234' }] } },
  ];
  if (end) lines.push({ type: 'assistant', uuid: 'a3', timestamp: T(40), message: { id: 'm3', usage: u(300, 0, 2, 30), content: [{ type: 'tool_use', id: 'te', name: 'Edit', input: { file_path: path.join(adir, 'x.md'), new_string: `- 11:00:40 — ${hp.END_LINE}` } }] } });
  lines.push({ type: 'assistant', uuid: 'a4', timestamp: T(50), message: { id: 'm4', usage: u(9999, 0, 0, 0), content: [] } });
  writeFileSync(path.join(sdir, 's1.jsonl'), lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
  writeFileSync(path.join(sdir, 'copy-of-s1.jsonl'), lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
  writeFileSync(path.join(sdir, 's1', 'subagents', 'agent-1.jsonl'), JSON.stringify({ type: 'assistant', timestamp: T(25), message: { id: 'sub-1', usage: u(0, 0, 0, 7) } }) + '\n');
  const logPre = 'launcher text\n';
  const logCompact = JSON.stringify({ type: 'result', usage: u(1000, 0, 0, 0) }) + '\n';
  writeFileSync(path.join(adir, 'x.log'), logPre + logCompact + JSON.stringify({ type: 'result', usage: u(5, 5, 5, 5) }) + '\n');
  const calls = arm === 'A' ? [
    { kind: 'compact', startedAt: T(0), endedAt: T(10), logStart: logPre.length, logEnd: logPre.length + logCompact.length, load: 1.5 },
    { kind: 'verify', startedAt: T(10), endedAt: T(35), load: 1.2 },
    { kind: 'ship', startedAt: T(35), endedAt: T(60), load: 1.1 },
  ] : [{ kind: 'verify', startedAt: T(10), endedAt: T(35), load: 1 }, { kind: 'ship', startedAt: T(35), endedAt: T(60), load: 1 }];
  const att = { arm, n: 1, worktree: wt, reportDir: adir, report: path.join(adir, 'x.md'), sessions: ['s1'], calls, status: 'complete' };
  const state = { pausedAt: T(-3000), attempts: [att] };
  const p = { slug: 'x' };
  const opts = { home, pausedIds: new Set(['u:u-2', 'm:msg-paused-1']), pausedFiles: new Set(['src/app.js', 'src/changed.js']) };
  return { p, state, att, opts, adir, wt };
}

test('measure: paused messages excluded, a repeated id counted once, subagents and compaction split out, window ends at ship: checks done', (t) => {
  const m = measureFixture(t);
  const r = hp.measureAttempt(m.p, m.state, m.att, m.opts);
  assert.equal(r.status, 'complete', r.reason);
  assert.deepEqual(r.main, { cacheRead: 100 + 200 + 10 + 300, cacheWrite: 50, input: 5 + 1 + 0 + 2, output: 10 + 20 + 1 + 30 });
  assert.deepEqual(r.subagents, { cacheRead: 0, cacheWrite: 0, input: 0, output: 7 });
  assert.deepEqual(r.compaction, { cacheRead: 1000, cacheWrite: 0, input: 0, output: 0 });
  assert.equal(r.totals.cacheRead, 610 + 1000);
  assert.equal(r.turns, 4);
  assert.equal(r.coldStart, 50);
  assert.equal(r.codexTokens, 1234);
  assert.equal(r.pauseMs, 3000 * 1000);
  assert.deepEqual(r.loads, [1.5, 1.2, 1.1]);
  // extra lookups: both files were read before the cut; neither was edited after it in this arm
  assert.deepEqual(r.extraLookups, { count: 2, chars: 1200, tokens: 300 });
  assert.equal(r.totals.cacheRead + r.totals.cacheWrite, 1610 + 50, 'extra lookups are not added to any total');
  // a missing end line → incomplete
  const n = measureFixture(t, { end: false });
  assert.match(hp.measureAttempt(n.p, n.state, n.att, n.opts).reason, /no tool call wrote the Timeline line "ship: checks done"/);
  // arm 0: observed and adjusted totals
  const z = measureFixture(t, { arm: '0' });
  const r0 = hp.measureAttempt(z.p, z.state, z.att, z.opts);
  assert.equal(r0.totals.cacheWrite, 50);
  assert.deepEqual(r0.adjusted, { ...r0.totals, cacheWrite: 0, cacheRead: r0.totals.cacheRead + 50 });
  assert.equal(r0.extraLookups.count, 0, 'arm 0 has no extra lookups');
});

test('extra lookups: a file edited after the cut is not counted', (t) => {
  const m = measureFixture(t);
  const file = path.join(hp.sessionDir(m.opts.home, m.wt), 's1.jsonl');
  const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  lines.splice(2, 0, { type: 'assistant', uuid: 'e0', timestamp: '2026-12-10T11:00:15.000Z', message: { id: 'm0', usage: { output_tokens: 1 }, content: [{ type: 'tool_use', id: 'w0', name: 'Edit', input: { file_path: path.join(m.wt, 'src/changed.js'), new_string: 'z' } }] } });
  writeFileSync(file, lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
  const r = hp.measureAttempt(m.p, m.state, m.att, m.opts);
  assert.deepEqual(r.extraLookups, { count: 1, chars: 400, tokens: 100 });
});

test('measure: a message id that a later session holds again counts once in the attempt', (t) => {
  const m = measureFixture(t, { end: false, arm: 'B' });
  const sdir = hp.sessionDir(m.opts.home, m.wt);
  const copy = readFileSync(path.join(sdir, 's1.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).find((o) => o.message?.id === 'm1');
  const end = { type: 'assistant', uuid: 'b5', timestamp: '2026-12-10T11:01:10.000Z', message: { id: 'm5', usage: { cache_read_input_tokens: 300, output_tokens: 3 }, content: [{ type: 'tool_use', id: 'e5', name: 'Edit', input: { new_string: hp.END_LINE } }] } };
  writeFileSync(path.join(sdir, 's2.jsonl'), [copy, end].map((o) => JSON.stringify(o)).join('\n') + '\n');
  m.att.sessions = ['s1', 's2'];
  const r = hp.measureAttempt(m.p, m.state, m.att, m.opts);
  assert.equal(r.status, 'complete', r.reason);
  assert.equal(r.main.cacheRead, 100 + 200 + 10 + 9999 + 300);
  assert.equal(r.turns, 5);
});

test('measure: a subagent that the session started but whose transcript is missing gives incomplete', (t) => {
  const m = measureFixture(t);
  const file = path.join(hp.sessionDir(m.opts.home, m.wt), 's1.jsonl');
  const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const agent = (id) => ({ type: 'assistant', uuid: `ag-${id}`, timestamp: '2026-12-10T11:00:21.000Z', message: { id: `mag-${id}`, usage: { output_tokens: 1 }, content: [{ type: 'tool_use', id: `ta-${id}`, name: 'Agent', input: { prompt: 'review' } }] } });
  lines.splice(4, 0, agent(1));
  writeFileSync(file, lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
  assert.equal(hp.measureAttempt(m.p, m.state, m.att, m.opts).status, 'complete', 'one Agent call, one subagent transcript');
  lines.splice(4, 0, agent(2));
  writeFileSync(file, lines.map((o) => JSON.stringify(o)).join('\n') + '\n');
  const r = hp.measureAttempt(m.p, m.state, m.att, m.opts);
  assert.equal(r.status, 'incomplete');
  assert.match(r.reason, /s1 started 2 subagents, 1 subagent transcripts have usage in the window/);
});

test('end result: two plan commits that differ in one file list that file; equal commits list none', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'handoff-pilot-e-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  g(dir, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(dir, 'a.txt'), '0\n'); g(dir, 'add', '.'); g(dir, 'commit', '-q', '-m', 'base');
  const head = g(dir, 'rev-parse', 'HEAD');
  const branch = (name, b) => { g(dir, 'checkout', '-q', '-b', name, head); writeFileSync(path.join(dir, 'a.txt'), '1\n'); writeFileSync(path.join(dir, 'b.txt'), b); g(dir, 'add', '.'); g(dir, 'commit', '-q', '-m', 'feat: x'); };
  branch('auto/x', 'same\n'); branch('auto/x-pilot-a', 'other\n'); branch('auto/x-pilot-b', 'same\n');
  assert.deepEqual(hp.endResultDiff(dir, head, 'auto/x-pilot-a', 'auto/x'), ['b.txt']);
  assert.deepEqual(hp.endResultDiff(dir, head, 'auto/x-pilot-b', 'auto/x'), []);
  // the ship merged a newer base (an older commit date) into each branch: the plan commits still compare
  g(dir, 'checkout', '-q', 'main');
  writeFileSync(path.join(dir, 'c.txt'), 'upstream\n'); g(dir, 'add', '.');
  execFileSync('git', ['commit', '-q', '-m', 'upstream'], { cwd: dir, env: { ...process.env, ...GIT_ENV, GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z' } });
  for (const b of ['auto/x', 'auto/x-pilot-a']) { g(dir, 'checkout', '-q', b); g(dir, 'merge', '-q', '--no-edit', 'main'); }
  assert.deepEqual(hp.endResultDiff(dir, head, 'auto/x-pilot-a', 'auto/x'), ['b.txt']);
});

test('compare: raw and weighted savings match a hand calculation; a repo with no sessions gets weight 0; a zero baseline gives n/a', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'handoff-pilot-c-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = (name, n) => {
    const r = path.join(dir, name, '.plans/auto-runs');
    mkdirSync(r, { recursive: true });
    for (let i = 0; i < n; i++) writeFileSync(path.join(r, `run-${i}.md`), `- **Launched**: 2026-12-0${i + 1} 10:00:00\n`);
    writeFileSync(path.join(r, 'old.md'), '- **Launched**: 2026-01-01 10:00:00\n');
    return path.join(dir, name);
  };
  const api = repo('acme-api', 3), web = repo('acme-web', 1), docs = repo('acme-docs', 0);
  const tok = (cr) => ({ cacheRead: cr, cacheWrite: 0, input: 0, output: 0 });
  const arm = (a, cr) => ({ attempt: `${a}-1`, arm: a, status: 'complete', totals: tok(cr), ...(a === '0' ? { adjusted: tok(cr) } : {}) });
  const run = (slug, r, z, a, b, extra = {}) => ({ slug, repo: r, pausedAt: '2026-12-10T10:00:00.000Z', arms: [arm('0', z), arm('A', a), arm('B', b)], endResult: { A: [], B: ['src/app.js'] }, handoffMisses: { A: [], B: ['an owner question was asked again'] }, findingsText: '', ...extra });
  const findings = '| row | finding | where | arms | ids | real | same as row | note |\n| --- |\n| 1 | F1 null check | src/a.ts:3 | 0 A | 0:F1, A:F1 | yes |  |  |\n| 2 | F2 typo | src/b.ts:9 | 0 | 0:F2 | yes |  |  |\n';
  const runs = [run('r1', api, 1000, 600, 800, { findingsText: findings }), run('r2', web, 1000, 900, 1000, { findingsText: findings.replace('| 2 | F2 typo | src/b.ts:9 | 0 | 0:F2 | yes |', '| 2 | F2 typo | src/b.ts:9 | 0 | 0:F2 |  |') })];
  const { text, data } = hp.compareRuns(runs, [api, web, docs]);
  assert.equal(data.savings.A.raw, 0.25);
  assert.ok(Math.abs(data.savings.A.weighted - (0.75 * 0.4 + 0.25 * 0.1)) < 1e-9);
  assert.match(text, /- Arm A: raw 25%, raw against the adjusted arm 0 25%, repo-weighted 32\.5%\./);
  assert.match(text, /Weight 0 \(no sessions\): acme-docs\./);
  assert.deepEqual(data.quality.A, { found: 1, missed: 1 });
  assert.match(text, /Left out of the quality verdict \(a row is not judged\): r2/);
  assert.match(text, /r1 arm B: end result src\/app\.js; handoff misses an owner question was asked again/);
  const zero = hp.compareRuns([run('r3', api, 0, 10, 10)], [api]);
  assert.equal(zero.data.savings.A.raw, null);
  assert.match(zero.text, /\| r3 \| A \| 10 \| n\/a \|/);
});

test('cleanup removes only the pilot worktrees and auto/<slug>-pilot-* branches; the run branch stays', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  g(f.repo, 'branch', `auto/${SLUG}-other`, 'main');
  const r = f.run(['cleanup', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 0, r.stderr);
  const branches = g(f.repo, 'branch', '--format=%(refname:short)').split('\n').sort();
  assert.deepEqual(branches, [`auto/${SLUG}`, `auto/${SLUG}-other`, 'main']);
  assert.ok(existsSync(f.wt));
  assert.ok(!readdirSync(path.join(f.dir, 'worktrees', 'acme-web')).some((n) => n.includes('-pilot-')));
  assert.ok(existsSync(f.p.snapshot), 'cleanup without --all keeps snapshot/');
});

test('the files of the pilot are private (mode 600) and the script uses only Node built-ins', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  for (const file of [f.p.state, path.join(f.p.snapshot, 'manifest.json')]) {
    assert.equal(execFileSync('stat', process.platform === 'darwin' ? ['-f', '%Lp', file] : ['-c', '%a', file], { encoding: 'utf8' }).trim(), '600', file);
  }
  const src = readFileSync(SCRIPT, 'utf8');
  for (const m of src.matchAll(/^import [\s\S]*? from '([^']+)';$/gm)) assert.match(m[1], /^node:/, m[1]);
  // hard rule: never stop processes by name; the script stops no process (kill only probes with signal 0)
  assert.doesNotMatch(src, /pkill|killall/);
  assert.deepEqual([...src.matchAll(/process\.kill\(([^)]*)\)/g)].map((m) => m[1]), ['pid, 0']);
});

// a codex that reads like the real one: progress with words of a refusal on stderr, OK as its final message
const okCodex = (f) => writeFileSync(path.join(f.bin, 'codex'), `#!/bin/sh
out=""; while [ $# -gt 0 ]; do [ "$1" = "-o" ] && out="$2"; shift; done
echo "exec cat AGENTS.md: the billing module; access denied pages" >&2
echo "OK" > "$out"
`, { mode: 0o755 });

test('preflight-codex: refusal words in the progress output are no refusal; a final message other than OK is', (t) => {
  const f = fixture(t, { changes: 'clean' });
  okCodex(f);
  let r = f.run(['preflight-codex', f.wt]);
  assert.equal(r.status, 0, r.stderr);
  writeFileSync(path.join(f.bin, 'codex'), '#!/bin/sh\nout=""; while [ $# -gt 0 ]; do [ "$1" = "-o" ] && out="$2"; shift; done\necho "I cannot read files here" > "$out"\n', { mode: 0o755 });
  r = f.run(['preflight-codex', f.wt]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /codex refused: .*I cannot read files here/);
});

test('run-arm: after cleanup --arm A of the ready A-1, run-arm A builds A-2 and does not pick the removed A-1', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  okCodex(f);
  const calls = fakeLauncher(f);
  assert.equal(f.run(['cleanup', '--repo', f.repo, SLUG, '--arm', 'A']).status, 0);
  const r = f.run(['run-arm', 'A', '--repo', f.repo, SLUG], { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /started arm A attempt A-2/);
  const s = hp.readState(f.p);
  assert.ok(existsSync(s.attempts.find((a) => a.arm === 'A' && a.n === 2).worktree));
});

test('cleanup --all --arm A keeps extensions.worktreeConfig while the B worktree with its no-push URL stays', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const r = f.run(['cleanup', '--repo', f.repo, SLUG, '--arm', 'A', '--all']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(g(f.repo, 'config', '--get', 'extensions.worktreeConfig'), 'true');
  const b = hp.readState(f.p).attempts.find((a) => a.arm === 'B');
  assert.equal(g(b.worktree, 'config', '--get', 'remote.origin.pushurl'), hp.NO_PUSH_URL);
  assert.ok(hp.readState(f.p).created.some((c) => c.type === 'config' && c.value === 'extensions.worktreeConfig'), 'the key stays listed for the last cleanup');
});

test('snapshot: a submodule that the original has not initialized stays empty in the attempts', (t) => {
  const f = fixture(t, { changes: 'clean', submodule: true });
  g(f.wt, 'submodule', 'deinit', '-q', '-f', 'lib');
  const r = snap(f);
  assert.equal(r.status, 0, r.stderr);
  const a = hp.readState(f.p).attempts.find((x) => x.arm === 'A');
  assert.deepEqual(readdirSync(path.join(a.worktree, 'lib')), []);
});

test('handoff misses: a new questions section is no miss; a question of the snapshot written again is', () => {
  const snapR = '## Status: TESTED\n';
  assert.deepEqual(hp.handoffMisses(snapR, `${snapR}\n## Questions\n\n## Question 1: Keep the footer text?\n`, {}, [], null), []);
  const withQ = `${snapR}\n## Questions\n\n## Question 1: Keep the footer text?\n`;
  assert.deepEqual(hp.handoffMisses(withQ, `${withQ}\n## Question 2: Keep the footer text?\n`, {}, [], null), ['an owner question was asked again']);
});

test('handoff misses: a suite run again while its mark was valid, and a decision missing in the sheet', () => {
  const snapR = '## Timeline\n\n- 10:40:00 — suite mark: full recorded (12 files)\n';
  const att = `${snapR}- 11:10:00 — suite mark: full recorded (12 files)\n`;
  const decision = 'Keep the login page version text in the footer';
  assert.deepEqual(hp.handoffMisses(snapR, att, { full: 'valid' }, [decision], 'sheet without the decision'),
    ['suite full ran again although its mark was valid', `decision missing in the decision sheet: ${decision.slice(0, 40)}`]);
  assert.deepEqual(hp.handoffMisses(snapR, att, { full: 'changed' }, [decision], `- ${decision}`), [], 'a changed mark may run again; the sheet has the decision');
});

test('findings: report lines become findings with file:line; groups join the same file within 10 lines', () => {
  const rep = '## Code review\n\n- F1. src/app.js:12 — null check missing — fixed\n- F2 open: typo in the footer (src/footer.js:3)\n| F3 | no file | deferred |\n';
  assert.deepEqual(hp.findingsOf(rep).map(({ id, file, line }) => ({ id, file, line })),
    [{ id: 'F1', file: 'src/app.js', line: 12 }, { id: 'F2', file: 'src/footer.js', line: 3 }, { id: 'F3', file: null, line: null }]);
  const groups = hp.groupFindings({ '0': [{ id: 'F1', title: 'null check', file: 'src/app.js', line: 12 }], A: [{ id: 'F4', title: 'null check', file: 'src/app.js', line: 20 }, { id: 'F5', title: 'far away', file: 'src/app.js', line: 40 }] });
  assert.deepEqual(groups.map((g) => [g.row, g.where, g.arms, g.ids]), [[1, 'src/app.js:12', '0 A', '0:F1, A:F4'], [2, 'src/app.js:40', 'A', 'A:F5']]);
});

test('run-arm 0: a changed original marks A and B invalid and refuses; while an attempt is invalid, arm 0 refuses', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const s = hp.readState(f.p);
  for (const a of s.attempts) a.status = 'complete';
  writeFileSync(f.p.state, JSON.stringify(s));
  writeFileSync(path.join(f.wt, 'notes.txt'), 'written after the snapshot\n');
  let r = f.run(['run-arm', '0', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /check-original failed: .*changed: extra › notes\.txt/);
  assert.ok(hp.readState(f.p).attempts.every((a) => a.status === 'invalid'));
  rmSync(path.join(f.wt, 'notes.txt'));
  r = f.run(['run-arm', '0', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /an attempt is invalid: the owner looks first/);
});

test('check-original: a remote pilot branch on origin → exit 1', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  g(f.repo, 'push', '-q', 'origin', `main:refs/heads/auto/${SLUG}-pilot-a`);
  const r = f.run(['check-original', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, new RegExp(`a remote pilot branch exists: refs/heads/auto/${SLUG}-pilot-a`));
});

test('drive 0 --offline: the dry run gives arm 0 the ship-checked stop and --offline on each call', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const calls = fakeLauncher(f);
  const s = hp.readState(f.p);
  s.attempts.push({ arm: '0', n: 1, worktree: f.wt, branch: `auto/${SLUG}`, reportDir: f.runs, report: f.report, handoff: path.join(f.runs, `${SLUG}-handoff.md`), sessions: [], calls: [], status: 'ready' });
  writeFileSync(f.p.state, JSON.stringify(s));
  const r = f.run(['drive', '0', '--repo', f.repo, SLUG, '--attempt', '0-1', '--offline'], { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const lines = readFileSync(calls, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.endsWith('--offline')), lines.join('\n'));
  assert.match(lines[1], /--start-at=document --pilot-stop=ship-checked --handoff=/);
  assert.match(readFileSync(f.report, 'utf8'), /^## Status: BLOCKED: pilot ship checked$/m);
});

test('drive refuses a state.json that a session changed: a session id with ../, another transcript, another attempt folder; nothing is copied', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const calls = fakeLauncher(f);
  const env = { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000' };
  const good = readFileSync(f.p.state, 'utf8');
  const tamper = (edit) => { const s = JSON.parse(good); edit(s); writeFileSync(f.p.state, JSON.stringify(s)); return f.run(['drive', 'A', '--repo', f.repo, SLUG, '--attempt', 'A-1'], env); };
  const secret = path.join(f.dir, 'secret.txt');
  writeFileSync(secret, 'not for the session\n');
  for (const [edit, why] of [
    [(s) => { s.session.id = '../../x'; }, /session\.id is not a session id/],
    [(s) => { s.session.transcript = secret; }, /session\.transcript is not the transcript of the paused session/],
    [(s) => { s.attempts[0].reportDir = f.runs; }, /reportDir of A-1/],
    [(s) => { s.originalWorktree = path.join(f.dir, 'outside'); }, /originalWorktree is not the worktree of auto\//],
  ]) {
    const r = tamper(edit);
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, /refused: state\.json does not match the pilot paths/);
    assert.match(r.stderr, why);
  }
  assert.ok(!existsSync(calls), 'no session started');
  const a = JSON.parse(good).attempts[0];
  assert.ok(!existsSync(path.join(hp.sessionDir(f.home, a.worktree), `${SESSION}.jsonl`)), 'no transcript copied');
  assert.ok(!readdirSync(f.runs).some((n) => n.endsWith('.jsonl')));
});

test('snapshot refuses a report whose Worktree line is not the worktree of auto/<slug>, or whose Session line is no session id', (t) => {
  const f = fixture(t, { changes: 'clean' });
  const orig = readFileSync(f.report, 'utf8');
  writeFileSync(f.report, orig.replace(/^- \*\*Worktree\*\*:.*$/m, `- **Worktree**: \`${path.join(f.dir, 'outside')}\``));
  let r = snap(f);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the report Worktree is not the worktree of auto\//);
  writeFileSync(f.report, orig.replace(`- **Session**: ${SESSION}`, '- **Session**: ../../x'));
  r = snap(f);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the Session line is not a session id/);
});

test('night: from the pause it runs snapshot, arms A, B and 0 (offline) one after the other, then measure; a second call skips the complete arms', (t) => {
  const f = fixture(t, { changes: 'clean' });
  const calls = fakeLauncher(f);
  // a Codex that accepts the preflight read
  writeFileSync(path.join(f.bin, 'codex'), '#!/bin/sh\nwhile [ "$1" != "-o" ]; do shift; done\necho OK > "$2"\n', { mode: 0o755 });
  const env = { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000', HANDOFF_PILOT_POLL_MS: '50' };
  let r = f.run(['night', '--repo', f.repo, `${SLUG}.md`, '--offline'], env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const lines = readFileSync(calls, 'utf8').trim().split('\n');
  assert.ok(lines.every((l) => l.startsWith('--pilot-arm ')), 'no launch: the run was at the pause already');
  assert.equal(lines.length, 8, lines.join('\n'));
  assert.ok(lines.slice(6).every((l) => l.endsWith('--offline')), 'arm 0 runs offline');
  assert.ok(lines.slice(0, 6).every((l) => !l.endsWith('--offline')), 'arms A and B get no --offline');
  assert.deepEqual(hp.readState(f.p).attempts.map((a) => `${a.arm}-${a.n} ${a.status}`), ['A-1 complete', 'B-1 complete', '0-1 complete']);
  assert.ok(existsSync(path.join(f.p.dir, 'measure.json')), 'measure ran');
  assert.match(r.stdout, /arm A: complete[\s\S]*arm B: complete[\s\S]*arm 0: complete[\s\S]*measure/);
  rmSync(calls);
  r = f.run(['night', '--repo', f.repo, `${SLUG}.md`, '--offline'], env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(!existsSync(calls), 'no session started again');
});

test('night: launches a new run and stops when it ends without the pilot pause; refuses without the token or with an existing run', (t) => {
  const f = fixture(t, { changes: 'clean' });
  rmSync(f.report);
  const calls = path.join(f.dir, 'calls.txt');
  writeFileSync(path.join(f.repo, '.claude/scripts/auto-pipeline.sh'), `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$CALLS"
printf '# run\\n\\n- **Mode**: pr (to PR)\\n\\n## Status: FAILED: install\\n' > "${f.report}"
`, { mode: 0o755 });
  let r = f.run(['night', '--repo', f.repo, `${SLUG}.md`], { CALLS: calls });
  assert.equal(r.status, 1); assert.match(r.stderr, /PILOT_GH_READONLY_TOKEN is not set/);
  assert.ok(!existsSync(calls));
  const env = { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000', HANDOFF_PILOT_POLL_MS: '50' };
  r = f.run(['night', '--repo', f.repo, `${SLUG}.md`], env);
  assert.equal(r.status, 1);
  assert.equal(readFileSync(calls, 'utf8').trim(), `--to-pr --pilot ${SLUG}.md`);
  assert.match(r.stderr, /the run did not reach the pilot pause: FAILED: install/);
  assert.ok(!existsSync(f.p.state), 'no snapshot');
  // the run exists now: night does not launch it a second time
  r = f.run(['night', '--repo', f.repo, `${SLUG}.md`], env);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the run exists and is not at the pilot pause \(FAILED: install\)/);
  assert.equal(readFileSync(calls, 'utf8').trim().split('\n').length, 1);
});

test('night: a pause status without the Session line is no pause yet', () => {
  assert.equal(hp.pauseState(`- **Mode**: pr\n\n## Status: ${hp.PAUSE_STATUS} — do not resume\n`), null);
  assert.equal(hp.pauseState(`- **Session**: abc-123\n\n## Status: ${hp.PAUSE_STATUS} — do not resume\n`), 'pause');
  assert.equal(hp.pauseState('## Status: RUNNING\n'), null);
  assert.equal(hp.pauseState('## Status: ENDED — session exited\n'), 'ENDED — session exited');
});

test('arm C (arm 0 on a copy): run-arm builds the pilot-c worktree, forks the paused session for verify, resumes it for ship with the ship-checked stop; cleanup --arm C removes it', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const calls = fakeLauncher(f);
  writeFileSync(path.join(f.bin, 'codex'), '#!/bin/sh\nwhile [ "$1" != "-o" ]; do shift; done\necho OK > "$2"\n', { mode: 0o755 });
  const env = { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000' };
  let r = f.run(['run-arm', 'C', '--repo', f.repo, SLUG]);
  assert.equal(r.status, 1); assert.match(r.stderr, /PILOT_GH_READONLY_TOKEN is not set/);
  r = f.run(['run-arm', 'C', '--repo', f.repo, SLUG], env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const deadline = Date.now() + 20000;
  while (hp.readState(f.p).attempts.find((a) => a.arm === 'C').status !== 'complete' && Date.now() < deadline) execFileSync('sleep', ['0.1']);
  const c = hp.readState(f.p).attempts.find((a) => a.arm === 'C');
  assert.equal(c.status, 'complete', JSON.stringify(c));
  assert.match(c.worktree, /-pilot-c$/);
  const lines = readFileSync(calls, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2, lines.join('\n'));
  assert.match(lines[0], new RegExp(`--start-at=verify --pilot-stop=before-ship .* --resume ${SESSION} --fork$`));
  assert.match(lines[1], /--start-at=document --pilot-stop=ship-checked --handoff=.* --resume session-1$/);
  assert.ok(lines.every((l) => !l.includes('/compact')), 'no compaction');
  assert.ok(existsSync(path.join(hp.sessionDir(f.home, c.worktree), `${SESSION}.jsonl`)), 'the paused transcript is copied for the fork');
  r = f.run(['cleanup', '--repo', f.repo, SLUG, '--arm', 'C']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(c.worktree));
  assert.ok(!g(f.repo, 'branch', '--format=%(refname:short)').split('\n').includes(`auto/${SLUG}-pilot-c`));
});

test('findings keys: the first complete attempt of an arm keeps the arm name, a later one is <arm>-<n>; incomplete attempts have no key', () => {
  const rows = [
    { arm: 'A', attempt: 'A-1', status: 'complete' }, { arm: 'B', attempt: 'B-1', status: 'complete' },
    { arm: '0', attempt: '0-1', status: 'complete' }, { arm: 'B', attempt: 'B-2', status: 'complete' },
    { arm: 'C', attempt: 'C-1', status: 'incomplete' }, { arm: 'C', attempt: 'C-2', status: 'complete' },
  ];
  assert.deepEqual(hp.findingKeys(rows).map(([k, r]) => `${k}=${r.attempt}`), ['A=A-1', 'B=B-1', 'B-2=B-2', 'C=C-2', '0=0-1']);
});

test('repeat comparison: rows judged not real are left out, "same as row" joins two rows, and each pair gets its agreement', () => {
  const rows = [
    { row: 1, arms: '0 C', real: 'yes', same: '' },
    { row: 2, arms: '0', real: 'yes', same: '' },
    { row: 3, arms: 'B', real: 'yes', same: '' },
    { row: 4, arms: 'C', real: '', same: '2' },
    { row: 5, arms: '0 B B-2', real: 'no', same: '' },
    { row: 6, arms: 'B-2', real: 'yes', same: '3' },
    { row: 7, arms: 'C', real: 'yes', same: '', title: 'docs/RUNBOOK.md:10 (codex) — apply and undo in one block' },
  ];
  assert.deepEqual(hp.pairCounts(rows, '0', 'C'), { both: 2, onlyX: 0, onlyY: 1 });
  assert.deepEqual(hp.pairCounts(rows, 'B', 'B-2'), { both: 1, onlyX: 0, onlyY: 0 });
  assert.deepEqual(hp.pairCounts(rows, '0', 'B'), { both: 0, onlyX: 2, onlyY: 1 });
  const lines = hp.repeatLines(rows);
  assert.ok(lines.includes('- 0 vs C: both 2, only 0 0, only C 1 (agreement 67%)'), lines.join('\n'));
  // the Codex row is noise: it shows apart from the Claude review
  assert.ok(lines.includes('  - Claude review: both 2, only 0 0, only C 0 (agreement 100%)'), lines.join('\n'));
  assert.ok(lines.includes('  - Codex review: both 0, only 0 0, only C 1 (agreement 0%)'), lines.join('\n'));
  assert.ok(lines.includes('- B vs B-2: both 1, only B 0, only B-2 0 (agreement 100%)'), lines.join('\n'));
  assert.ok(lines.includes('- 0 vs B: both 0, only 0 2, only B 1 (agreement 0%)'), lines.join('\n'));
  assert.deepEqual(hp.repeatLines([{ row: 1, arms: 'B', real: '', same: '' }]), ['Not measured (arm 0 has no findings yet).']);
});

test('arm C after arm 0: the copied transcript holds only the paused part; a failed C fork does not stop the pilot of the run', (t) => {
  const f = fixture(t, { changes: 'clean' });
  assert.equal(snap(f).status, 0);
  const calls = fakeLauncher(f);
  writeFileSync(path.join(f.bin, 'codex'), '#!/bin/sh\nwhile [ "$1" != "-o" ]; do shift; done\necho OK > "$2"\n', { mode: 0o755 });
  // arm 0 ran: the original transcript has a later line
  const orig = path.join(hp.sessionDir(f.home, f.wt), `${SESSION}.jsonl`);
  writeFileSync(orig, readFileSync(orig, 'utf8') + JSON.stringify({ type: 'assistant', uuid: 'u-arm0', message: { id: 'msg-arm0' } }) + '\n');
  const env = { CALLS: calls, PILOT_GH_READONLY_TOKEN: 'ghp-test-0000' };
  // a failed fork (no session id): C is incomplete, the run is not stopped
  let r = f.run(['run-arm', 'C', '--repo', f.repo, SLUG], { ...env, NO_ID: '1' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const deadline = Date.now() + 20000;
  const cOf = () => hp.readState(f.p).attempts.find((a) => a.arm === 'C');
  while (cOf().status === 'running' && Date.now() < deadline) execFileSync('sleep', ['0.1']);
  assert.equal(cOf().status, 'incomplete');
  assert.match(cOf().reason, /the copied transcript could not be resumed/);
  assert.equal(hp.readState(f.p).stopped, undefined, 'the pilot of the run goes on');
  const copy = readFileSync(path.join(hp.sessionDir(f.home, cOf().worktree), `${SESSION}.jsonl`), 'utf8');
  assert.ok(copy.includes('"u-2"'), 'the paused lines are copied');
  assert.ok(!copy.includes('u-arm0'), 'the line that arm 0 added later is not copied');
});

test('pausedPart keeps the lines up to the last recorded uuid; with no recorded uuid it keeps the whole text', () => {
  const text = ['{"uuid":"a"}', '{"uuid":"b"}', '{"uuid":"c"}', ''].join('\n');
  assert.equal(hp.pausedPart(text, new Set(['u:a', 'u:b'])), '{"uuid":"a"}\n{"uuid":"b"}\n');
  assert.equal(hp.pausedPart(text, new Set()), text);
});
