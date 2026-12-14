#!/usr/bin/env node
// run-report.selftest.mjs — tests of run-report.mjs, against temp git repos with made-up files.
//
//   node --test .claude/scripts/run-report.selftest.mjs
//
// Every fixture is made up (project acme-web, author Ana Example <ana@example.test>, PR #42). Each
// test makes a new temp git repo with a main branch, a work branch and the report
// .plans/auto-runs/20261208-090000-login-version.md.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, chmodSync, symlinkSync, unlinkSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import { addTimeline, setFinishLines, setMapLines, boxKey, splitSheet, mergeTicks, rebuildBody, defectLines, hashOf, writeAtomic } from './run-report.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'run-report.mjs');
const SLUG = '20261208-090000-login-version';
const REPORT = `.plans/auto-runs/${SLUG}.md`;
const OUT = `.plans/auto-runs/${SLUG}-pr-body.md`;
const SHEET = `.plans/auto-runs/${SLUG}-decision-sheet.md`;
const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const NOW = new Date(2026, 11, 8, 10, 40, 12);

const REPORT_TEXT = [
  '# Auto-pipeline run: login-version',
  '',
  '## Status: RUNNING',
  '',
  '## Timeline',
  '',
  '- 10:00:00 — pipeline started',
  '- 10:20:00 — PR open',
  '',
  '## Defects in other repos',
  '',
  '## Open items',
  '',
  '- none',
  '',
].join('\n');

const git = (cwd, ...args) => execFileSync('git', [...GIT_ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Makes a temp repo: main with two files, then the branch work with one commit, and the report. */
function repo(reportText = REPORT_TEXT) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'run-report-test-'));
  const put = (f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
  git(dir, 'init', '-q', '-b', 'main');
  put('src/login.ts', 'export const login = 1;\n');
  put('src/login.test.ts', 'test("login", () => {});\n');
  put('.gitignore', '.plans/auto-runs/\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'work');
  put('src/login.ts', 'export const login = 2;\n');
  git(dir, 'commit', '-q', '-am', 'feat(login): check the version');
  put(REPORT, reportText);
  return { dir, put, file: (f) => path.join(dir, f), read: (f) => readFileSync(path.join(dir, f), 'utf8') };
}

const run = (r, args, env = process.env) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: r.dir, encoding: 'utf8', env });
const cleanup = (r) => rmSync(r.dir, { recursive: true, force: true });
function expect(res, code, re) {
  assert.equal(res.status, code, `exit ${res.status}\n${res.stdout}${res.stderr}`);
  if (re) assert.match(res.stdout + res.stderr, re);
}
const timelineOf = (text) => text.split('\n').filter((l) => /^- \d\d:\d\d:\d\d — /.test(l));

// ---- the sheet and the live body ----

const F4_TEXT = 'Deferred finding F4 (src/login.ts:12): the login check reads a literal text.';
const PATH_NEW = '1. Merge. After merge: see "After merge" below.';

/** A new decision sheet (the --out file of /decision-sheet). */
function sheet({ status = 'Status: 🟢 nothing to answer, ready to merge', path: steps = [PATH_NEW], needs = ['Needs you: none.'], policy = [`- [x] 4. ${F4_TEXT} Rule: fix it in one more round. action: done (a1b2c3d)`], machines = ['✅ Local gates: Test (full) 12 passed', '⏭ Browser test: none — no screen'] } = {}) {
  return ['<!-- decision-sheet:start v1 -->', '## Needs you', status, '', 'Your path to merge:', ...steps, '', ...needs, '',
    '## Decided by policy', ...policy, '', 'Untick a line that you do not agree with, and say why in the plan chat (💬).', '',
    '## Checked by machines', ...machines, '<!-- decision-sheet:end -->', ''].join('\n');
}

/** A live PR body in the shape of skill-5-ship Step 5. */
function liveBody({ status = 'Status: 🟢 nothing to answer, ready to merge', path: steps = ['1. Merge. After merge: restart the service.'], needs = ['Needs you: none.'], policy = [`- [x] 3. ${F4_TEXT} Rule: fix it in one more round. action: open (fix in one more round) fixed in 9f8e7d6`], machines = ['✅ Local gates: Test (full) 12 passed'], checks = 'Checks: all passed', rows = ['| Test (full) | pass: 12 passed |', '| Lint | pass |'], afterMerge = ['None'], findings = ['- F4 open: the login check reads a literal text. Why: deferred'], extra = [], part2Start = '<!-- decision-sheet:start v1 part=2 -->' } = {}) {
  return ['## Summary', 'Login checks the version.', '', 'Tickets: #7', '',
    '<!-- decision-sheet:start v1 -->', '## Needs you', status, '', 'Your path to merge:', ...steps, '', ...needs, '<!-- decision-sheet:end -->', '',
    '## Findings', ...findings, '', '## Architecture', 'src/login.ts (changed)', '', '## After merge', ...afterMerge, '',
    '## Notes from Ana', 'Keep the blue button.', '', ...extra, checks, '', '<details>', '<summary>Checks and details</summary>', '',
    '### Plan', '.plans/done/20261208-090000-login-version.md', '', '### Changes', 'abc1234 old commit', '',
    '### Verification', '| Check | Result |', '| --- | --- |', ...rows, '',
    part2Start, '## Decided by policy', ...policy, '', 'Untick a line that you do not agree with, and say why in the plan chat (💬).', '',
    '## Checked by machines', ...machines, '<!-- decision-sheet:end -->', '', '</details>', ''].join('\n');
}

const COMMITS = ['a1b2c3d fix(login): fix the deferred review findings', 'b2c3d4e feat(login): check the version'];
const FINISH_REPORT = REPORT_TEXT.replace('## Defects in other repos', '## Finish\n\n- F4: fixed (a1b2c3d)\n\n## Defects in other repos');

// ---- timeline ----

test('addTimeline puts the lines at the end of the Timeline section, and nothing else changes', () => {
  const out = addTimeline(REPORT_TEXT, ['finish part 1: started', 'finish part 1: edit F4 src/login.ts 3f2a'], NOW);
  const want = REPORT_TEXT.replace('- 10:20:00 — PR open\n', '- 10:20:00 — PR open\n- 10:40:12 — finish part 1: started\n- 10:40:12 — finish part 1: edit F4 src/login.ts 3f2a\n');
  assert.equal(out, want);
  assert.ok(out.indexOf('10:40:12') < out.indexOf('## Defects in other repos'));
  // a line end becomes a space
  assert.ok(addTimeline(REPORT_TEXT, ['a\nb'], NOW).includes('- 10:40:12 — a b\n'));
});

test('timeline CLI: two lines with the real clock; a report with no Timeline is refused and not changed', () => {
  const r = repo();
  try {
    expect(run(r, ['timeline', '--report', REPORT, '--line', 'finish part 1: started', '--line', '-x']), 0, /^timeline: 2 lines$/m);
    const lines = timelineOf(r.read(REPORT));
    assert.match(lines[2], /^- \d\d:\d\d:\d\d — finish part 1: started$/);
    assert.match(lines[3], /^- \d\d:\d\d:\d\d — -x$/);
    const bare = '# Auto-pipeline run\n\n## Status: RUNNING\n';
    r.put(REPORT, bare);
    expect(run(r, ['timeline', '--report', REPORT, '--line', 'x']), 2, /no ## Timeline heading/);
    assert.equal(r.read(REPORT), bare);
  } finally { cleanup(r); }
});

// ---- edit ----

test('edit --path: the working hash, "new" for a missing file, and --hash head after a working edit', () => {
  const r = repo();
  try {
    const work = git(r.dir, 'hash-object', 'src/login.ts').trim();
    expect(run(r, ['edit', '--report', REPORT, '--prefix', 'finish part 1: edit F4', '--path', 'src/login.ts', '--path', 'src/new.ts']), 0, /^edit: 2 lines$/m);
    let lines = timelineOf(r.read(REPORT));
    assert.ok(lines.some((l) => l.endsWith(` — finish part 1: edit F4 src/login.ts ${work}`)), lines.join('\n'));
    assert.ok(lines.some((l) => l.endsWith(' — finish part 1: edit F4 src/new.ts new')), lines.join('\n'));
    r.put('src/login.ts', 'export const login = 3;\n');
    const head = git(r.dir, 'rev-parse', 'HEAD:src/login.ts').trim();
    expect(run(r, ['edit', '--report', REPORT, '--prefix', 'finish part 4: edit', '--hash', 'head', '--path', 'src/login.ts']), 0);
    lines = timelineOf(r.read(REPORT));
    assert.ok(lines[lines.length - 1].endsWith(` — finish part 4: edit src/login.ts ${head}`));
    assert.notEqual(head, git(r.dir, 'hash-object', 'src/login.ts').trim());
  } finally { cleanup(r); }
});

test('edit: a hash error on an existing file is exit 2, not "new", and the report is unchanged', () => {
  const r = repo();
  try {
    const before = r.read(REPORT);
    chmodSync(r.file('src/login.ts'), 0o000);
    expect(run(r, ['edit', '--report', REPORT, '--prefix', 'finish part 1: edit F4', '--path', 'src/login.ts']), 2);
    assert.equal(r.read(REPORT), before);
    chmodSync(r.file('src/login.ts'), 0o644);
    // --hash head in a folder that is not a git repo: git fails, so hashOf throws and does not say "new"
    const plain = mkdtempSync(path.join(os.tmpdir(), 'run-report-plain-'));
    try {
      writeFileSync(path.join(plain, 'a.ts'), 'x\n');
      assert.throws(() => hashOf(plain, 'a.ts', 'head'));
      assert.equal(hashOf(r.dir, 'src/none.ts', 'head'), 'new');
      assert.equal(hashOf(r.dir, 'src/none.ts', 'work'), 'new');
    } finally { rmSync(plain, { recursive: true, force: true }); }
  } finally { chmodSync(r.file('src/login.ts'), 0o644); cleanup(r); }
});

test('writeAtomic: an existing temp-file symlink is an error, and its target is unchanged', () => {
  const r = repo();
  const realNow = Date.now;
  try {
    const target = r.file('protected.json');
    writeFileSync(target, '{"keep":true}\n');
    const file = r.file(REPORT);
    Date.now = () => 1234;
    symlinkSync(target, `${file}.tmp-${process.pid}-1234`);
    const before = r.read(REPORT);
    assert.throws(() => writeAtomic(file, 'changed\n'), /temp file exists/);
    assert.equal(readFileSync(target, 'utf8'), '{"keep":true}\n');
    assert.equal(r.read(REPORT), before);
  } finally { Date.now = realNow; cleanup(r); }
});

test('edit --changed: leaves out the known paths and the files that never ship; a path with a space is one line', () => {
  const r = repo();
  try {
    r.put(REPORT, REPORT_TEXT.replace('- 10:20:00 — PR open\n', '- 10:20:00 — PR open\n- 10:30:00 — finish part 1: edit F4 src/login.ts abc123\n- 10:31:00 — finish part 1: edit open test-review\n'));
    r.put('src/login.ts', 'export const login = 4;\n');
    r.put('src/login.test.ts', 'test("login 2", () => {});\n');
    r.put('src/extra.test.ts', 'test("extra", () => {});\n');
    r.put('src/a b.ts', 'export const ab = 1;\n');
    r.put('.env.local', 'KEY=sk-test-0000\n');
    r.put('config/.env.production', 'KEY=sk-test-0000\n');
    r.put('.claude/settings.local.json', '{}\n');
    r.put('.plans/x.md', '# x\n');
    expect(run(r, ['edit', '--report', REPORT, '--prefix', 'finish part 1: edit test-review', '--hash', 'head', '--changed', '--known', 'finish part 1: edit']), 0, /^edit: 3 lines$/m);
    const lines = timelineOf(r.read(REPORT)).slice(4).map((l) => l.replace(/^- \d\d:\d\d:\d\d — /, ''));
    const head = git(r.dir, 'rev-parse', 'HEAD:src/login.test.ts').trim();
    assert.deepEqual(lines.sort(), ['finish part 1: edit test-review src/a b.ts new', 'finish part 1: edit test-review src/extra.test.ts new', `finish part 1: edit test-review src/login.test.ts ${head}`].sort());
  } finally { cleanup(r); }
});

test('edit --changed --hash head: a deleted file gets its HEAD hash, a rename gives both names', () => {
  const r = repo();
  try {
    const testHash = git(r.dir, 'rev-parse', 'HEAD:src/login.test.ts').trim();
    const loginHash = git(r.dir, 'rev-parse', 'HEAD:src/login.ts').trim();
    unlinkSync(r.file('src/login.test.ts'));
    git(r.dir, 'mv', 'src/login.ts', 'src/auth.ts');
    expect(run(r, ['edit', '--report', REPORT, '--prefix', 'finish part 1: edit checks', '--hash', 'head', '--changed', '--known', 'finish part 1: edit']), 0, /^edit: 3 lines$/m);
    const text = r.read(REPORT);
    assert.ok(text.includes(`finish part 1: edit checks src/login.test.ts ${testHash}`), text);
    assert.ok(text.includes(`finish part 1: edit checks src/login.ts ${loginHash}`), text);
    assert.ok(text.includes('finish part 1: edit checks src/auth.ts new'), text);
  } finally { cleanup(r); }
});

// ---- finish ----

test('finish: makes the section after the Timeline, replaces a line by its key, and adds the fixed hash once', () => {
  let { text } = setFinishLines(REPORT_TEXT, { lines: ['- F4: fixed', '- base: up to date'] });
  assert.ok(text.includes('- 10:20:00 — PR open\n\n## Finish\n\n- F4: fixed\n- base: up to date\n\n## Defects in other repos'), text);
  ({ text } = setFinishLines(text, { lines: ['- base: merged 3 commits (abc1234)', '- F5: needs you (x)'] }));
  assert.equal(text.match(/^- base:/gm).length, 1);
  assert.ok(text.includes('- base: merged 3 commits (abc1234)'));
  ({ text } = setFinishLines(text, { fixedHash: 'a1b2c3d' }));
  ({ text } = setFinishLines(text, { fixedHash: 'a1b2c3d' }));
  assert.ok(text.includes('- F4: fixed (a1b2c3d)\n'));
  assert.equal(text.match(/\(a1b2c3d\)/g).length, 1);
  assert.ok(text.includes('- F5: needs you (x)\n'));
  // a resume writes the same line again: the hash stays
  ({ text } = setFinishLines(text, { lines: ['- F4: fixed'] }));
  assert.ok(text.includes('- F4: fixed (a1b2c3d)\n'));
});

test('finish: two older defects of one file keep their own lines, and both get the fixed hash', () => {
  let { text } = setFinishLines(REPORT_TEXT, { lines: ['- older-src/login.ts:12: fixed', '- older-src/login.ts:40: fixed', '- older-src/login.ts:120: needs you (x)'] });
  ({ text } = setFinishLines(text, { fixedHash: 'a1b2c3d' }));
  assert.ok(text.includes('- older-src/login.ts:12: fixed (a1b2c3d)\n- older-src/login.ts:40: fixed (a1b2c3d)\n- older-src/login.ts:120: needs you (x)\n'), text);
});

test('finish: questions, bars and their resume rules', () => {
  let { text } = setFinishLines(REPORT_TEXT, { questions: [{ q: 'q10', text: 'Keep the red label?' }] });
  ({ text } = setFinishLines(text, { questions: [{ q: 'q1', text: 'Keep the blue button?' }] }));
  assert.ok(text.includes('- q10: Keep the red label? | open\n- q1: Keep the blue button? | open'), text);
  ({ text } = setFinishLines(text, { bars: [{ key: 'q1', value: 'https://github.com/acme/acme-web/issues/7#issuecomment-1' }] }));
  assert.ok(text.includes('- q1: Keep the blue button? | https://github.com/acme/acme-web/issues/7#issuecomment-1'));
  assert.ok(text.includes('- q10: Keep the red label? | open'));
  // a resume never resets a URL to open, and a --line never replaces a q line
  ({ text } = setFinishLines(text, { questions: [{ q: 'q1', text: 'x' }], lines: ['- q1: z'] }));
  assert.ok(text.includes('- q1: Keep the blue button? | https://github.com/acme/acme-web/issues/7#issuecomment-1'));
  assert.ok(!text.includes('- q1: z'));
  assert.throws(() => setFinishLines(text, { bars: [{ key: 'q9', value: 'x' }] }), /q9/);
});

test('finish CLI: one write for the lines and the Timeline; a bad --bar is exit 2 and the file is unchanged', () => {
  const r = repo();
  try {
    expect(run(r, ['finish', '--report', REPORT, '--line', '- F4: fixed', '--timeline', 'finish part 1: fixed F4']), 0, /^finish: 1 lines set, 1 timeline lines$/m);
    let text = r.read(REPORT);
    assert.ok(text.includes('## Finish\n\n- F4: fixed\n'));
    assert.match(text, /^- \d\d:\d\d:\d\d — finish part 1: fixed F4$/m);
    expect(run(r, ['finish', '--report', REPORT, '--fixed-hash', 'a1b2c3d', '--timeline', 'finish part 1: committed a1b2c3d', '--timeline', 'finish part 1: done (1 fixed, 0 needs you)']), 0);
    text = r.read(REPORT);
    assert.ok(text.includes('- F4: fixed (a1b2c3d)'));
    expect(run(r, ['finish', '--report', REPORT, '--question', 'q1', '--text', 'Keep the blue button?']), 0);
    assert.ok(r.read(REPORT).includes('- q1: Keep the blue button? | open'));
    const before = r.read(REPORT);
    expect(run(r, ['finish', '--report', REPORT, '--bar', 'q9=x']), 2, /q9/);
    assert.equal(r.read(REPORT), before);
  } finally { cleanup(r); }
});

// ---- map ----

const MAP_A = '- src/big.ts (900 lines): a 1-100, b 101-300';

test('map: makes the section after the Timeline (before ## Finish), replaces a line by its path, appends a new path', () => {
  const withFinish = setFinishLines(REPORT_TEXT, { lines: ['- F4: fixed'] }).text;
  let { text, set } = setMapLines(withFinish, [MAP_A]);
  assert.equal(set, 1);
  assert.ok(text.includes(`- 10:20:00 — PR open\n\n## File map\n\n${MAP_A}\n\n## Finish\n`), text);
  ({ text, set } = setMapLines(text, ['- src/big.ts (910 lines): a 1-110']));
  assert.equal(set, 1);
  assert.equal(text.match(/^- src\/big\.ts \(/gm).length, 1);
  assert.ok(text.includes('- src/big.ts (910 lines): a 1-110\n'));
  ({ text } = setMapLines(text, ['- src/other.ts (1200 lines): c 1-50']));
  assert.ok(text.includes('- src/big.ts (910 lines): a 1-110\n- src/other.ts (1200 lines): c 1-50\n'), text);
  // the same line again changes nothing
  assert.equal(setMapLines(text, ['- src/other.ts (1200 lines): c 1-50']).set, 0);
});

test('map: a path with a space is one key, a ./ path is stored without ./, a long line is cut to 1,000 characters', () => {
  let { text } = setMapLines(REPORT_TEXT, ['- src/big file.ts (900 lines): a 1-100']);
  ({ text } = setMapLines(text, ['- src/big file.ts (900 lines): a 1-120']));
  assert.equal(text.match(/^- src\/big file\.ts \(/gm).length, 1);
  assert.ok(text.includes('- src/big file.ts (900 lines): a 1-120\n'));
  ({ text } = setMapLines(text, ['- ./src/big.ts (900 lines): x 1-10']));
  assert.ok(text.includes('\n- src/big.ts (900 lines): x 1-10\n'), text);
  ({ text } = setMapLines(text, ['- src/big.ts (900 lines): x 1-20']));
  assert.equal(text.match(/src\/big\.ts \(/g).length, 1);
  ({ text } = setMapLines(text, [`- src/long.ts (900 lines): ${'f 1-2, '.repeat(300)}`]));
  assert.equal(text.split('\n').find((l) => l.startsWith('- src/long.ts')).length, 1000);
  // a cut inside a surrogate pair drops the half character
  const pad = 'x'.repeat(1000 - '- src/emoji.ts (900 lines): '.length - 1);
  ({ text } = setMapLines(text, [`- src/emoji.ts (900 lines): ${pad}😀 1-2`]));
  const emoji = text.split('\n').find((l) => l.startsWith('- src/emoji.ts'));
  assert.equal(emoji.length, 999);
  assert.ok(!/[\uD800-\uDBFF]$/.test(emoji));
  assert.throws(() => setMapLines(text, ['- src/big.ts: a 1-10']), /is not a/);
  // an absolute path and a path that leaves no room for the ranges are refused: the hook could not find them
  assert.throws(() => setMapLines(text, ['- /home/ana/src/big.ts (900 lines): a 1-10']), /not from the repo root/);
  assert.throws(() => setMapLines(text, ['- ~/src/big.ts (900 lines): a 1-10']), /not from the repo root/);
  assert.throws(() => setMapLines(text, [`- src/${'d/'.repeat(500)}big.ts (900 lines): a 1-10`]), /too long/);
  const longPath = `src/${'d/'.repeat(480)}big.ts`;
  const kept = setMapLines(text, [`- ${longPath} (900 lines): ${'a 1-10, '.repeat(50)}`]).text.split('\n').find((l) => l.startsWith(`- ${longPath} (`));
  assert.equal(kept.length, 1000);
  assert.ok(kept.startsWith(`- ${longPath} (900 lines): a`), kept);
});

test('map CLI: a launcher line after ## File map stays and is read; a bad line is exit 2; timeline still goes into ## Timeline', async () => {
  const { readReport } = await import('./compact-hooks.mjs');
  const r = repo();
  try {
    expect(run(r, ['map', '--report', REPORT, '--line', MAP_A]), 0, /^map: 1 lines set$/m);
    r.put(REPORT, `${r.read(REPORT).replace(/\n*$/, '\n')}- 2026-12-10 09:40:00 — fresh session for verify started\n`);
    expect(run(r, ['map', '--report', REPORT, '--line', '- src/big.ts (900 lines): a 1-90']), 0, /^map: 1 lines set$/m);
    let text = r.read(REPORT);
    assert.ok(text.endsWith('- 2026-12-10 09:40:00 — fresh session for verify started\n'), text);
    assert.ok(readReport(text).after.includes('fresh session for verify started'));
    // a new path goes after the last map line, so the launcher line stays the last line
    expect(run(r, ['map', '--report', REPORT, '--line', '- src/other.ts (1200 lines): c 1-50']), 0, /^map: 1 lines set$/m);
    text = r.read(REPORT);
    assert.ok(text.includes('- src/big.ts (900 lines): a 1-90\n- src/other.ts (1200 lines): c 1-50\n'), text);
    assert.ok(text.endsWith('- 2026-12-10 09:40:00 — fresh session for verify started\n'), text);
    // a report whose File map is the last section: the launcher line below the map lines stays last
    const tail = '\n## File map\n\n- src/a.ts (900 lines): a 1-9\n- 2026-12-10 09:41:00 — fresh session for test started\n';
    const last = setMapLines(`## Timeline\n\n- 10:00:00 — x\n${tail}`, ['- src/b.ts (900 lines): b 1-9']).text;
    assert.ok(last.endsWith('- src/a.ts (900 lines): a 1-9\n- src/b.ts (900 lines): b 1-9\n- 2026-12-10 09:41:00 — fresh session for test started\n'), last);
    const before = text;
    expect(run(r, ['map', '--report', REPORT, '--line', '- no count here']), 2, /is not a/);
    assert.equal(r.read(REPORT), before);
    expect(run(r, ['map', '--report', REPORT]), 2, /usage:/);
    expect(run(r, ['timeline', '--report', REPORT, '--line', 'after the map']), 0);
    text = r.read(REPORT);
    assert.ok(text.indexOf('after the map') < text.indexOf('## File map'), text);
  } finally { cleanup(r); }
});

// ---- pr-body: pure rules ----

test('boxKey cuts before Rule, action, fixed in and answered', () => {
  assert.equal(boxKey(`- [x] 3. ${F4_TEXT} Rule: fix it. action: open (x) fixed in 9f8e7d6`), F4_TEXT);
  assert.equal(boxKey('- [ ] 1. No rule: the run added X. Keep it? answered: keep'), 'No rule: the run added X. Keep it?');
  assert.equal(boxKey('  ✔ Tick = keep option A.'), null);
});

test('splitSheet: part 1 up to Decided by policy, part 2 up to the end marker', () => {
  const s = splitSheet(sheet());
  assert.equal(s.part1[0], '## Needs you');
  assert.equal(s.part1[s.part1.length - 1], 'Needs you: none.');
  assert.equal(s.part2[0], '## Decided by policy');
  assert.equal(s.part2[s.part2.length - 1], '⏭ Browser test: none — no screen');
  assert.match(splitSheet('## Needs you\n').fallback, /Decided by policy/);
});

test('pr-body: ticks and notes by key, the owner section stays, Changes and fixed findings', () => {
  const r = rebuildBody(liveBody(), sheet(), FINISH_REPORT, COMMITS);
  assert.ok(!r.fallback, r.fallback);
  const b = r.body;
  assert.ok(b.includes(`- [x] 4. ${F4_TEXT} Rule: fix it in one more round. action: done (a1b2c3d) fixed in 9f8e7d6`), b);
  assert.ok(!b.includes('- [x] 3.'));
  assert.ok(b.includes('## Notes from Ana\nKeep the blue button.\n'));
  assert.ok(b.includes('Tickets: #7\n'));
  assert.ok(b.includes(`### Changes\n${COMMITS.join('\n')}\n\n### Verification`), b);
  assert.ok(b.includes('- F4 fixed in a1b2c3d: the login check reads a literal text\n'), b);
  assert.equal(r.stats.kept, 1);
  assert.equal(r.stats.fixed, 1);
  // the live last path step stays, with the new number
  assert.ok(b.includes('Your path to merge:\n1. Merge. After merge: restart the service.\n'), b);
});

test('pr-body: the live last path step replaces the last new step, with the new number', () => {
  const live = liveBody({ status: 'Status: 🔴 1 question, then merge', path: ['1. Answer the 1 question below. A tick keeps option A (the recommended one).', '2. The "Decision Sheet" check turns green by itself after your last tick.', '3. Merge. After merge: restart the service.'], needs: ['- [ ] 1. No rule: the run added X. Keep it?'] });
  const r = rebuildBody(live, sheet({ needs: ['- [ ] 1. No rule: the run added X. Keep it?'], status: 'Status: 🔴 1 question, then merge', path: ['1. Answer the 1 question below. A tick keeps option A (the recommended one).', '2. The "Decision Sheet" check turns green by itself after your last tick.', '3. Merge. After merge: see "After merge" below.'] }), FINISH_REPORT, COMMITS);
  assert.ok(r.body.includes('3. Merge. After merge: restart the service.'), r.body);
  assert.ok(!r.body.includes('see "After merge" below'));
  // a new sheet with one step: that step gets the live text and keeps its number 1
  const one = rebuildBody(liveBody({ path: ['1. Answer.', '2. Wait.', '3. Merge. After merge: restart the service.'] }), sheet(), FINISH_REPORT, COMMITS);
  assert.ok(one.body.includes('Your path to merge:\n1. Merge. After merge: restart the service.\n\n'), one.body);
});

test('pr-body: a policy box the owner unticked stays unticked; Status, Unticked line and path are written again', () => {
  const live = liveBody({ policy: [`- [ ] 3. ${F4_TEXT} Rule: fix it in one more round. action: open (fix in one more round)`] });
  const r = rebuildBody(live, sheet(), FINISH_REPORT, COMMITS);
  assert.ok(!r.fallback, r.fallback);
  const b = r.body;
  assert.ok(b.includes(`- [ ] 4. ${F4_TEXT} Rule:`), b);
  assert.ok(b.includes(`Status: 🔴 1 line(s) that you unticked, then merge\nUnticked by you: 4. ${F4_TEXT} (in Checks and details)\n`), b);
  assert.ok(b.includes('Your path to merge:\n1. Say why in the plan chat (💬) for each line that you unticked (in Checks and details).\n2. The "Decision Sheet" check turns green by itself after your last tick.\n3. Merge. After merge: restart the service.\n'), b);
});

test('pr-body: a Needs you box the owner ticked stays ticked, and the Status becomes green', () => {
  const q = '- [ ] 1. No rule: the run added X. Keep it?';
  const live = liveBody({ status: 'Status: 🔴 1 question, then merge', needs: ['- [x] 1. No rule: the run added X. Keep it?'], path: ['1. Answer the 1 question below. A tick keeps option A (the recommended one).', '2. The "Decision Sheet" check turns green by itself after your last tick.', '3. Merge. After merge: restart the service.'] });
  const s = sheet({ status: 'Status: 🔴 1 question, then merge', needs: [q], path: ['1. Answer the 1 question below. A tick keeps option A (the recommended one).', '2. The "Decision Sheet" check turns green by itself after your last tick.', '3. Merge. After merge: see "After merge" below.'] });
  const r = rebuildBody(live, s, FINISH_REPORT, COMMITS);
  assert.ok(!r.fallback, r.fallback);
  assert.ok(r.body.includes('- [x] 1. No rule: the run added X. Keep it?'), r.body);
  assert.ok(r.body.includes('Status: 🟢 nothing to answer, ready to merge\n\nYour path to merge:\n1. Merge. After merge: restart the service.\n'), r.body);
});

test('pr-body: a changed question count writes "N questions" (split suggested above 5), and a green sheet keeps its Optional step', () => {
  const qs = [1, 2, 3, 4, 5, 6, 7].map((n) => `- [ ] ${n}. No rule: the run added X${n}. Keep it?`);
  const qPath = ['1. Answer the 7 questions below. A tick keeps option A (the recommended one).', '2. The "Decision Sheet" check turns green by itself after your last tick.', '3. Merge. After merge: see "After merge" below.'];
  const live = liveBody({ status: 'Status: 🔴 7 questions, then merge (split suggested)', needs: [qs[0].replace('[ ]', '[x]'), ...qs.slice(1)], path: qPath });
  let r = rebuildBody(live, sheet({ status: 'Status: 🔴 7 questions, then merge (split suggested)', needs: qs, path: qPath }), FINISH_REPORT, COMMITS);
  assert.ok(!r.fallback, r.fallback);
  assert.ok(r.body.includes('Status: 🔴 6 questions, then merge (split suggested)\n\nYour path to merge:\n1. Answer the 6 questions below. A tick keeps option A (the recommended one).\n2. The "Decision Sheet" check turns green by itself after your last tick.\n3. Merge. After merge: see "After merge" below.\n'), r.body);
  // the owner ticked the one question: nothing is left, so the new sheet's Optional step stays before the last step
  const one = '- [ ] 1. No rule: the run added X. Keep it?';
  const onePath = ['1. Answer the 1 question below. A tick keeps option A (the recommended one).', '2. The "Decision Sheet" check turns green by itself after your last tick.', '3. Optional: open the report page.', '4. Merge. After merge: see "After merge" below.'];
  r = rebuildBody(liveBody({ needs: [one.replace('[ ]', '[x]')], path: onePath }), sheet({ status: 'Status: 🔴 1 question, then merge', needs: [one], path: onePath }), FINISH_REPORT, COMMITS);
  assert.ok(r.body.includes('Your path to merge:\n1. Optional: open the report page.\n2. Merge. After merge: see "After merge" below.\n'), r.body);
});

test('pr-body: defects block from the D<n> lines, added once at the end when the live body has none', () => {
  const report = FINISH_REPORT.replace('## Defects in other repos\n', '## Defects in other repos\n\n- D1 [backend] acme/acme-api — the list has no total — source: browser test — evidence: GET /v1/orders — ticket: https://github.com/acme/acme-api/issues/9 (item: Backend gap: the list has no total.)\n- D2. unclear (acme/acme-api, acme/acme-db) — a slow query — source: verify F6 — evidence: x — ticket: failed (rate limit)\n');
  assert.deepEqual(defectLines(report), [
    '- D1 [backend] acme/acme-api — the list has no total — ticket: https://github.com/acme/acme-api/issues/9',
    '- D2 unclear (acme/acme-api, acme/acme-db) — a slow query — ticket: failed (rate limit)']);
  const r = rebuildBody(liveBody(), sheet(), report, COMMITS);
  assert.ok(r.body.endsWith('</details>\n\n<!-- defects-other-repos:start -->\n## Defects in other repos\n- D1 [backend] acme/acme-api — the list has no total — ticket: https://github.com/acme/acme-api/issues/9\n- D2 unclear (acme/acme-api, acme/acme-db) — a slow query — ticket: failed (rate limit)\n<!-- defects-other-repos:end -->\n'), r.body);
  const again = rebuildBody(r.body, sheet(), report, COMMITS);
  assert.equal(again.body.match(/defects-other-repos:start/g).length, 1);
  assert.equal(r.stats.defects, 2);
  // no D<n> line in the report: a live block stays as it is
  const kept = rebuildBody(r.body, sheet(), FINISH_REPORT, COMMITS);
  assert.ok(kept.body.includes('<!-- defects-other-repos:start -->\n## Defects in other repos\n- D1 [backend] acme/acme-api — the list has no total — ticket: https://github.com/acme/acme-api/issues/9\n- D2 unclear'), kept.body);
});

test('pr-body: --row changes a cell or adds a row; a backtick first cell matches; two matching rows throw', () => {
  const live = liveBody({ rows: ['| `node .claude/scripts/check-slot.mjs full` | pass: 12 passed |', '| Lint | pass |'] });
  const r = rebuildBody(live, sheet(), FINISH_REPORT, COMMITS, [{ check: 'node .claude/scripts/check-slot.mjs full', result: 'pass' }, { check: 'Type check', result: 'not available yet' }]);
  assert.ok(r.body.includes('| `node .claude/scripts/check-slot.mjs full` | pass |\n| Lint | pass |\n| Type check | not available yet |\n'), r.body);
  const two = liveBody({ rows: ['| Test (full) run 1 | pass |', '| Test (full) run 2 | pass |'] });
  assert.throws(() => rebuildBody(two, sheet(), FINISH_REPORT, COMMITS, [{ check: 'Test (full)', result: 'pass' }]), /2 Verification rows/);
});

test('pr-body: the Checks line follows the rows and the Checked by machines lines', () => {
  let r = rebuildBody(liveBody(), sheet(), FINISH_REPORT, COMMITS, [{ check: 'Test (full)', result: 'fail: 2 failed' }]);
  assert.match(r.body, /^Checks: 1 failed: Test \(full\)$/m);
  assert.equal(r.stats.checks, 'Checks: 1 failed: Test (full)');
  r = rebuildBody(liveBody(), sheet({ machines: ['✅ Local gates: 12 passed', '⏭ Codex: skipped (quota).', '⏭ Browser test: none — no screen'] }), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: 3 passed, 1 skipped: Codex$/m);
  r = rebuildBody(liveBody({ rows: ['| Test (full) | pass |', '| Test (end to end) | skipped — not covered (suite-mark covers) |'] }), sheet(), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: 2 passed, 1 skipped: Test \(end to end\)$/m);
  // a row and a machine line with the same name count once; failed wins over skipped, skipped over passed
  r = rebuildBody(liveBody({ rows: ['| Codex | pass |'] }), sheet({ machines: ['⏭ Codex: skipped (quota).'] }), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: 0 passed, 1 skipped: Codex$/m);
  r = rebuildBody(liveBody({ rows: ['| Codex | fail: 1 finding |'] }), sheet({ machines: ['⏭ Codex: skipped (quota).'] }), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: 1 failed: Codex$/m);
  // a batched Test (full) row is no check of the PR: it is not counted (not passed, not skipped)
  const batched = '| Test (full) | batched — main (the dashboard runs the full suite on the tip of main after the merge) |';
  r = rebuildBody(liveBody({ rows: [batched] }), sheet({ machines: ['⏭ Codex: skipped (quota).'] }), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: 0 passed, 1 skipped: Codex$/m);
  // the Test (one file) row of a Scoped gate fallback counts as skipped, before the machine lines
  r = rebuildBody(liveBody({ rows: [batched, '| Test (one file) | skipped: unknown submodule: libs/ui (batched) |'] }), sheet({ machines: ['⏭ Codex: skipped (quota).'] }), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: 0 passed, 2 skipped: Test \(one file\), Codex$/m);
  // only a batched row and no machine line: no check is counted, so the line never says "all passed"
  r = rebuildBody(liveBody({ rows: [batched] }), sheet({ machines: [] }), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: none counted$/m);
  assert.doesNotMatch(r.body, /^Checks: all passed$/m);
});

test('pr-body: no backend route goes under Findings and a release coupling under After merge, once', () => {
  const policy = [`- [x] 4. ${F4_TEXT} Rule: fix it in one more round. action: done (a1b2c3d)`,
    '- [x] 5. Backend gap: the list has no total. Rule: open a backend issue. action: done (in the PR body, no backend route)',
    '- [x] 6. Release coupling: needs acme-api PR 12 first. Rule: write the release rule. action: done (After merge)'];
  const report = FINISH_REPORT.replace('- F4: fixed (a1b2c3d)', '- F4: fixed (a1b2c3d)\n- q1: Keep the blue button? | in the PR body (no ticket)');
  const r = rebuildBody(liveBody(), sheet({ policy }), report, COMMITS);
  const b = r.body;
  assert.ok(b.includes('- Open: Backend gap: the list has no total. Why: in the PR body, no backend route'), b);
  assert.ok(b.includes('- q1 open: Keep the blue button?. Why: PO question, no ticket'), b);
  assert.ok(b.includes('## After merge\n> [!IMPORTANT]\n> Do these steps by hand after you merge:\n> - Release coupling: needs acme-api PR 12 first\n\n'), b);
  assert.ok(!/## After merge\nNone/.test(b));
  const again = rebuildBody(b, sheet({ policy }), report, COMMITS);
  assert.equal(again.body, b);
});

test('pr-body: a release coupling goes into the After merge box', () => {
  const policy = [`- [x] 4. ${F4_TEXT} Rule: fix it in one more round. action: done (a1b2c3d)`,
    '- [x] 6. Release coupling: needs acme-api PR 12 first. Rule: write the release rule. action: done (After merge)'];
  const step = '> - Release coupling: needs acme-api PR 12 first';
  // a box with a step: the new step goes after the last step of the box
  const boxed = rebuildBody(liveBody({ afterMerge: ['> [!IMPORTANT]', '> Do these steps by hand after you merge:', '> - Restart the service.'] }), sheet({ policy }), FINISH_REPORT, COMMITS).body;
  assert.ok(boxed.includes(`> Do these steps by hand after you merge:\n> - Restart the service.\n${step}\n\n`), boxed);
  // None and a ticket line: the box comes first, with a blank line before the ticket line
  const ticket = rebuildBody(liveBody({ afterMerge: ['None', '', 'Refs #7'] }), sheet({ policy }), FINISH_REPORT, COMMITS).body;
  assert.ok(ticket.includes(`## After merge\n> [!IMPORTANT]\n> Do these steps by hand after you merge:\n${step}\n\nRefs #7\n`), ticket);
  // a body of the old shape (plain steps, no box) keeps plain steps
  const old = rebuildBody(liveBody({ afterMerge: ['- Restart the service.'] }), sheet({ policy }), FINISH_REPORT, COMMITS).body;
  assert.ok(old.includes('## After merge\n- Restart the service.\n- Release coupling: needs acme-api PR 12 first\n'), old);
  assert.ok(!old.includes('[!IMPORTANT]'), old);
});

test('pr-body fallbacks: each one gives a reason and no body', () => {
  const fb = (live, s = sheet()) => rebuildBody(live, s, FINISH_REPORT, COMMITS).fallback;
  assert.match(fb(liveBody().replace('<!-- decision-sheet:start v1 part=2 -->\n', '')), /no decision-sheet markers/);
  assert.match(fb(liveBody({ extra: ['<!-- decision-sheet:start v1 part=2 -->', ''] })), /more than once|out of order/);
  assert.match(fb(''), /no decision-sheet markers/);
  assert.match(fb(liveBody({ extra: ['## Screens', 'old pictures', ''] })), /Screens/);
  assert.match(fb(liveBody({ policy: [`- [x] 3. ${F4_TEXT} Rule: a.`, `- [x] 5. ${F4_TEXT} Rule: b.`] })), /two live boxes/);
  assert.match(fb(liveBody(), sheet({ policy: [`- [x] 4. ${F4_TEXT} Rule: a.`, `- [x] 5. ${F4_TEXT} Rule: b.`] })), /two new-sheet boxes/);
  assert.match(fb(liveBody(), sheet().replace('## Decided by policy', '## Other')), /Decided by policy/);
  assert.match(fb(liveBody({ needs: ['- [x] 1. No rule: the run added X. Keep it?'] })), /owner decision/);
  assert.match(fb(liveBody({ policy: [`- [x] 3. ${F4_TEXT} Rule: a.`, '- [ ] 7. Choice nobody planned: the old name. Rule: keep it.'] })), /owner decision/);
  assert.match(fb(liveBody({ needs: ['- [ ] 1. No rule: the run added X. Keep it? answered: keep'] })), /owner decision/);
  // an unticked Needs you box with no note and no match: dropped, no fallback
  const r = rebuildBody(liveBody({ needs: ['- [ ] 1. No rule: the run added X. Keep it?'] }), sheet(), FINISH_REPORT, COMMITS);
  assert.equal(r.fallback, undefined);
  assert.equal(r.stats.dropped, 1);
  assert.ok(!r.body.includes('the run added X'));
});

test('mergeTicks: a box that moved to the other part keeps its new state when the live box was in its default state', () => {
  const m = mergeTicks([['- [ ] 1. Product choice: blue. Keep it?'], []], [[], ['- [x] 2. Product choice: blue. Keep it? Rule: x.']]);
  assert.equal(m.part1[0], '- [ ] 1. Product choice: blue. Keep it?');
});

test('pr-body: a live body with CRLF line ends (edited on GitHub) keeps the ticks, the notes and the fixed findings', () => {
  const live = liveBody({ policy: [`- [ ] 3. ${F4_TEXT} Rule: fix it in one more round. action: open (fix in one more round) answered: keep`] }).replace(/\n/g, '\r\n');
  const r = rebuildBody(live, sheet(), FINISH_REPORT, COMMITS);
  assert.ok(!r.fallback, r.fallback);
  assert.ok(r.body.includes(`- [ ] 4. ${F4_TEXT} Rule: fix it in one more round. action: done (a1b2c3d) answered: keep`), r.body);
  assert.ok(r.body.includes('- F4 fixed in a1b2c3d: the login check reads a literal text\n'), r.body);
  assert.ok(!r.body.includes('\r'));
  assert.equal(r.stats.kept, 1);
});

test('boxKey: "fixed in" inside the item text is not a note; only "fixed in <commit hash>" is', () => {
  const text = 'Deferred finding F5 (src/a.ts:3): the cache fixed in v2 breaks.';
  assert.equal(boxKey(`- [x] 5. ${text} Rule: fix it. action: open (x)`), text);
  const live = liveBody({ policy: [`- [x] 3. ${F4_TEXT} Rule: a. action: open (x)`, `- [x] 5. ${text} Rule: fix it. action: open (x)`] });
  const r = rebuildBody(live, sheet({ policy: [`- [x] 4. ${F4_TEXT} Rule: a. action: done (a1b2c3d)`, `- [x] 6. ${text} Rule: fix it. action: done (b2c3d4e)`] }), FINISH_REPORT, COMMITS);
  assert.ok(!r.fallback, r.fallback);
  assert.ok(r.body.includes(`- [x] 6. ${text} Rule: fix it. action: done (b2c3d4e)\n`), r.body);
});

test('pr-body: a passed row with skipped tests is passed, and an exact --row name wins over a prefix', () => {
  let r = rebuildBody(liveBody({ rows: ['| Test (full) | pass: 312 passed, 2 skipped |', '| Lint | pass |'] }), sheet({ machines: ['✅ Local gates: 12 passed'] }), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: all passed$/m);
  // "not available yet" inside the result is skipped, also when the result starts with another word
  r = rebuildBody(liveBody({ rows: ['| Test (full) | pass: 12 passed |', '| Lint | not run: not available yet |'] }), sheet({ machines: ['✅ Local gates: 12 passed'] }), FINISH_REPORT, COMMITS);
  assert.match(r.body, /^Checks: \d+ passed, 1 skipped: Lint$/m);
  r = rebuildBody(liveBody({ rows: ['| `npm test` | pass |', '| `npm test -- src/a.test.ts` | pass |'] }), sheet(), FINISH_REPORT, COMMITS, [{ check: 'npm test', result: 'fail: 1 failed' }]);
  assert.ok(r.body.includes('| `npm test` | fail: 1 failed |\n| `npm test -- src/a.test.ts` | pass |\n'), r.body);
});

test('pr-body: broken defects block markers are a fallback', () => {
  const report = FINISH_REPORT.replace('## Defects in other repos\n', '## Defects in other repos\n\n- D1 acme/acme-api — the list has no total — source: x — evidence: y — ticket: open\n');
  const fb = (extra) => rebuildBody(liveBody({ extra }), sheet(), report, COMMITS).fallback;
  assert.match(fb(['<!-- defects-other-repos:start -->', '## Defects in other repos', '']), /defects block markers/);
  assert.match(fb(['<!-- defects-other-repos:end -->', '']), /defects block markers/);
});

test('finish: --fixed-hash or --timeline alone makes no empty ## Finish section', () => {
  const { text, set } = setFinishLines(REPORT_TEXT, { fixedHash: 'a1b2c3d' });
  assert.equal(text, REPORT_TEXT);
  assert.equal(set, 0);
  assert.throws(() => setFinishLines(REPORT_TEXT, { bars: [{ key: 'q1', value: 'x' }] }), /q1/);
});

// ---- pr-body: the CLI ----

test('pr-body CLI with --live: writes the out file; a fallback exits 1 and writes nothing', () => {
  const r = repo(FINISH_REPORT);
  try {
    r.put(SHEET, sheet());
    r.put('live.md', liveBody());
    const res = run(r, ['pr-body', '--report', REPORT, '--pr', '42', '--sheet', SHEET, '--base', 'main', '--out', OUT, '--live', 'live.md']);
    expect(res, 0, /^written: .*-pr-body\.md \(2 sheet parts, 1 ticks kept, 0 boxes dropped, 0 defects, 1 commits, 1 findings fixed, checks: Checks: all passed\)$/m);
    const out = r.read(OUT);
    assert.ok(out.includes('### Changes\n') && /### Changes\n[0-9a-f]+ feat\(login\): check the version\n/.test(out), out);
    rmSync(r.file(OUT));
    r.put('live.md', liveBody({ extra: ['## Screens', ''] }));
    expect(run(r, ['pr-body', '--report', REPORT, '--pr', '42', '--sheet', SHEET, '--base', 'main', '--out', OUT, '--live', 'live.md']), 1, /^fallback: /m);
    assert.ok(!existsSync(r.file(OUT)));
  } finally { cleanup(r); }
});

test('pr-body CLI without --live: a fake gh gives the body; a failed or empty gh read is exit 2', () => {
  const r = repo(FINISH_REPORT);
  try {
    r.put(SHEET, sheet());
    r.put('live.md', liveBody());
    const bin = r.file('bin');
    mkdirSync(bin);
    const gh = path.join(bin, 'gh');
    const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
    const args = ['pr-body', '--report', REPORT, '--pr', '42', '--sheet', SHEET, '--base', 'main', '--out', OUT];
    writeFileSync(gh, `#!/bin/sh\ncat "${r.file('live.md')}"\n`);
    chmodSync(gh, 0o755);
    expect(run(r, args, env), 0, /^written: /m);
    rmSync(r.file(OUT));
    writeFileSync(gh, '#!/bin/sh\necho "no auth" >&2\nexit 1\n');
    expect(run(r, args, env), 2, /gh pr view 42 failed/);
    assert.ok(!existsSync(r.file(OUT)));
    writeFileSync(gh, '#!/bin/sh\nexit 0\n');
    expect(run(r, args, env), 2, /empty body/);
    assert.ok(!existsSync(r.file(OUT)));
  } finally { cleanup(r); }
});

// ---- the path rule and bad calls ----

test('path rule: a report outside .plans/auto-runs and a wrong --out are exit 2, and nothing changes', () => {
  const r = repo(FINISH_REPORT);
  try {
    r.put('.claude/settings.json', '{"permissions":{}}\n');
    expect(run(r, ['timeline', '--report', '.claude/settings.json', '--line', 'x']), 2);
    assert.equal(r.read('.claude/settings.json'), '{"permissions":{}}\n');
    r.put('notes/r.md', REPORT_TEXT);
    expect(run(r, ['timeline', '--report', 'notes/r.md', '--line', 'x']), 2, /auto-runs/);
    assert.equal(r.read('notes/r.md'), REPORT_TEXT);
    r.put(SHEET, sheet());
    r.put('live.md', liveBody());
    for (const out of ['.claude/settings.json', '.plans/auto-runs/other.md']) {
      expect(run(r, ['pr-body', '--report', REPORT, '--pr', '42', '--sheet', SHEET, '--base', 'main', '--out', out, '--live', 'live.md']), 2, /--out/);
    }
    assert.equal(r.read('.claude/settings.json'), '{"permissions":{}}\n');
    assert.ok(!existsSync(r.file('.plans/auto-runs/other.md')));
  } finally { cleanup(r); }
});

test('path rule: the .plans/auto-runs folder of another repo is exit 2; a worktree reaches the main checkout folder', () => {
  const r = repo(FINISH_REPORT);
  const other = repo(FINISH_REPORT);
  const wt = path.join(r.dir, '..', `${path.basename(r.dir)}-wt`);
  try {
    expect(run(r, ['timeline', '--report', other.file(REPORT), '--line', 'x']), 2, /of this repo/);
    assert.equal(other.read(REPORT), FINISH_REPORT);
    // a linked worktree of r writes the report of r's main checkout
    git(r.dir, 'worktree', 'add', '-q', '-b', 'wt', wt);
    const res = spawnSync(process.execPath, [SCRIPT, 'timeline', '--report', r.file(REPORT), '--line', 'from the worktree'], { cwd: wt, encoding: 'utf8' });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.ok(r.read(REPORT).includes(' — from the worktree'));
  } finally { rmSync(wt, { recursive: true, force: true }); cleanup(other); cleanup(r); }
});

test('path rule with links: a linked auto-runs folder elsewhere, a linked report and a linked --out are exit 2', () => {
  const r = repo(FINISH_REPORT);
  try {
    // a linked report file
    r.put('real.md', FINISH_REPORT);
    symlinkSync(r.file('real.md'), r.file('.plans/auto-runs/link.md'));
    expect(run(r, ['timeline', '--report', '.plans/auto-runs/link.md', '--line', 'x']), 2, /not a regular file/);
    assert.equal(r.read('real.md'), FINISH_REPORT);
    // a linked --out
    r.put(SHEET, sheet());
    r.put('live.md', liveBody());
    r.put('target.md', 'keep\n');
    symlinkSync(r.file('target.md'), r.file(OUT));
    expect(run(r, ['pr-body', '--report', REPORT, '--pr', '42', '--sheet', SHEET, '--base', 'main', '--out', OUT, '--live', 'live.md']), 2, /symlink/);
    assert.equal(r.read('target.md'), 'keep\n');
    // .plans/auto-runs as a link to another folder
    const other = mkdtempSync(path.join(os.tmpdir(), 'run-report-elsewhere-'));
    try {
      writeFileSync(path.join(other, `${SLUG}.md`), REPORT_TEXT);
      mkdirSync(r.file('x/.plans'), { recursive: true });
      symlinkSync(other, r.file('x/.plans/auto-runs'));
      expect(run(r, ['timeline', '--report', `x/.plans/auto-runs/${SLUG}.md`, '--line', 'x']), 2, /auto-runs/);
      assert.equal(readFileSync(path.join(other, `${SLUG}.md`), 'utf8'), REPORT_TEXT);
    } finally { rmSync(other, { recursive: true, force: true }); }
  } finally { cleanup(r); }
});

test('bad calls: exit 2 with the usage', () => {
  const r = repo();
  try {
    expect(run(r, ['timeline', '--line', 'x']), 2, /usage:/);
    expect(run(r, ['nope', '--report', REPORT]), 2, /usage:/);
    expect(run(r, ['pr-body', '--report', REPORT, '--pr', '42', '--sheet', SHEET, '--base', 'main']), 2, /usage:/);
    for (const bad of ['a | b', "a'b", 'a`b', 'a$b']) expect(run(r, ['timeline', '--report', REPORT, '--line', bad]), 2, /usage:/);
    // --fixed-hash takes only a commit hash
    expect(run(r, ['finish', '--report', REPORT, '--fixed-hash', 'not-a-hash']), 2, /commit hash/);
    expect(run(r, ['finish', '--report', REPORT, '--question', 'q1']), 2, /usage:/);
    // a --base that git log would read as an option (--output writes a file) is refused
    expect(run(r, ['pr-body', '--report', REPORT, '--pr', '42', '--sheet', SHEET, '--base', '--output=x', '--out', OUT]), 2, /--base is a ref/);
    assert.ok(!existsSync(r.file('x..HEAD')));
    assert.equal(r.read(REPORT), REPORT_TEXT);
  } finally { cleanup(r); }
});

// ---- sheet: the decision sheet through a temp file ----

test('checkSheet: a whole sheet is null; a missing or doubled marker or a missing heading is a reason', async () => {
  const { checkSheet, parseArgs } = await import(SCRIPT);
  assert.equal(checkSheet(sheet()), null);
  assert.match(checkSheet(sheet().replace('<!-- decision-sheet:end -->', '')), /no end marker/);
  assert.match(checkSheet(`<!-- decision-sheet:start v1 -->\n${sheet()}`), /more than one start marker/);
  assert.match(checkSheet(sheet().replace('## Decided by policy', '## Other')), /## Decided by policy/);
  assert.match(checkSheet(''), /no start marker/);
  const swapped = sheet().replace('## Needs you', '## TMP').replace('## Decided by policy', '## Needs you').replace('## TMP', '## Decided by policy');
  assert.match(checkSheet(swapped), /comes before the ## Needs you heading/);
  assert.throws(() => parseArgs(['sheet', '--from', 'a.md', '--out', 'b.md']), /--from must be <--out>.tmp/);
  assert.equal(parseArgs(['sheet', '--from', 'b.md.tmp', '--out', 'b.md']).cmd, 'sheet');
});

test('sheet: renames the checked temp file to --out and adds one Timeline line; a half sheet changes nothing', () => {
  const r = repo();
  try {
    r.put(SHEET, sheet({ needs: ['Needs you: the old sheet.'] }));
    r.put(`${SHEET}.tmp`, sheet());
    expect(run(r, ['sheet', '--report', REPORT, '--from', `${SHEET}.tmp`, '--out', SHEET]), 0, /sheet: written/);
    assert.equal(r.read(SHEET), sheet());
    assert.ok(!existsSync(r.file(`${SHEET}.tmp`)));
    const added = timelineOf(r.read(REPORT)).slice(-1)[0];
    assert.match(added, new RegExp(`— decision sheet: written — ${SLUG}-decision-sheet.md$`));
    const before = r.read(REPORT);
    r.put(`${SHEET}.tmp`, sheet().replace('<!-- decision-sheet:end -->', ''));
    expect(run(r, ['sheet', '--report', REPORT, '--from', `${SHEET}.tmp`, '--out', SHEET]), 2, /the sheet is not complete/);
    assert.equal(r.read(SHEET), sheet());
    assert.ok(existsSync(r.file(`${SHEET}.tmp`)));
    assert.equal(r.read(REPORT), before);
    // no temp file
    rmSync(r.file(`${SHEET}.tmp`));
    expect(run(r, ['sheet', '--report', REPORT, '--from', `${SHEET}.tmp`, '--out', SHEET]), 2, /temp file does not exist/);
    // without --report, in any folder
    r.put('notes/sheet.md.tmp', sheet());
    expect(run(r, ['sheet', '--from', 'notes/sheet.md.tmp', '--out', 'notes/sheet.md']), 0, /sheet: written/);
    assert.equal(r.read('notes/sheet.md'), sheet());
    // refused: not .md, a symlink, the run report
    r.put('notes/a.txt.tmp', sheet());
    expect(run(r, ['sheet', '--from', 'notes/a.txt.tmp', '--out', 'notes/a.txt']), 2, /not a .md file/);
    r.put('notes/b.md.tmp', sheet());
    symlinkSync(r.file('notes/sheet.md'), r.file('notes/b.md'));
    expect(run(r, ['sheet', '--from', 'notes/b.md.tmp', '--out', 'notes/b.md']), 2, /--out is a symlink/);
    r.put(`${REPORT}.tmp`, sheet());
    expect(run(r, ['sheet', '--from', `${REPORT}.tmp`, '--out', REPORT]), 2, /--out is a run report/);
    expect(run(r, ['sheet', '--report', REPORT, '--from', `${REPORT}.tmp`, '--out', REPORT]), 2, /--out is a run report/);
    assert.equal(r.read(REPORT), before);
  } finally { cleanup(r); }
});
