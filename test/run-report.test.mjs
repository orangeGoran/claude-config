// Tests for the run-report.mjs core script of skills/bootstrap-project: it renders into a new
// repo, its self-test passes there, and the finish and ship skill texts call it.
// Everything runs in a temp folder; nothing touches ~/.claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, symlinkSync, chmodSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/bootstrap-project');
const EXAMPLE = path.join(SKILL, 'references/bootstrap.example.json');
const RUN_REPORT_RULE = 'Bash(node .claude/scripts/run-report.mjs *)';
const ROWS = [
  '| Run report: lines and finish PR body (pipeline runs) | `node .claude/scripts/run-report.mjs <timeline or edit or finish or map or pr-body or sheet> --report <report .md>` |',
  '| Test run-report.mjs | `node --test .claude/scripts/run-report.selftest.mjs` |',
];

// a new repo with a package.json and the example answers, rendered with --apply new
// (a copy of the helper of test/bootstrap-project-helpers.mjs; kept: see pipeline-diet-3 parent item 14g)
function bootstrapRepo(edit = (p) => p) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'run-report-render-'));
  const repo = path.join(dir, 'acme-web');
  mkdirSync(path.join(repo, '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'acme-web', private: true, scripts: { test: 'node --test', lint: 'node --check package.json' } }));
  writeFileSync(path.join(repo, '.claude/bootstrap.json'), JSON.stringify(edit(JSON.parse(readFileSync(EXAMPLE, 'utf8'))), null, 2));
  const r = spawnSync(process.execPath, [path.join(SKILL, 'scripts/render.mjs'), '.', '--stage', path.join(dir, 'stage'), '--apply', 'new'], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { dir, repo };
}

const readF = (repo, f) => readFileSync(path.join(repo, f), 'utf8');
const skillOf = (repo, name) => readF(repo, `.claude/skills/${name}/SKILL.md`);

/** Returns every file below dir (relative paths). */
function walk(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '.git' || e.name === 'node_modules' ? [] : walk(p, base);
    return [path.relative(base, p)];
  });
}

test('run-report.mjs ships as a core script: its self-test passes, Commands rows and allow rules', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['run-report.mjs', 'run-report.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/run-report.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) {
      for (const row of ROWS) {
        assert.ok(readF(repo, f).includes(row), `${f}: ${row}`);
        // exactly two cells: no "|" inside a cell
        assert.equal(row.split('|').length, 4, row);
      }
    }
    const allow = JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow;
    assert.ok(allow.includes(RUN_REPORT_RULE));
    assert.ok(allow.includes('Bash(node --test .claude/scripts/run-report.selftest.mjs)'));
    // the run overlay of auto-pipeline.sh holds the rule (source text of the CONFIG line)
    const line = readF(repo, '.claude/scripts/auto-pipeline.sh').split('\n').find((l) => l.startsWith('RUN_EXTRA_ALLOW=('));
    assert.ok(line && (line.includes(`'${RUN_REPORT_RULE}'`) || line.includes(`"${RUN_REPORT_RULE}"`)), line);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('map on the rendered repo: writes ## File map after the Timeline, replaces a line by its path, a bad line is exit 2', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const report = '.plans/auto-runs/20261210-090000-order-notes.md';
    mkdirSync(path.join(repo, '.plans/auto-runs'), { recursive: true });
    writeFileSync(path.join(repo, report), '# Auto-pipeline run: order-notes\n\n## Status: RUNNING\n\n## Timeline\n\n- 09:00:00 — preflight passed\n');
    const map = (...lines) => spawnSync(process.execPath, ['.claude/scripts/run-report.mjs', 'map', '--report', report, ...lines.flatMap((l) => ['--line', l])], { cwd: repo, encoding: 'utf8' });
    let r = map('- src/orders.service.ts (1240 lines): createOrder 40-180', '- src/notes.ts (900 lines): addNote 10-90');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^map: 2 lines set$/m);
    r = map('- ./src/orders.service.ts (1240 lines): createOrder 40-180, addNote 600-720');
    assert.equal(r.status, 0, r.stderr);
    const text = readF(repo, report);
    assert.ok(text.endsWith('- 09:00:00 — preflight passed\n\n## File map\n\n- src/orders.service.ts (1240 lines): createOrder 40-180, addNote 600-720\n- src/notes.ts (900 lines): addNote 10-90\n'), text);
    r = map('src/notes.ts has 900 lines');
    assert.equal(r.status, 2);
    assert.equal(readF(repo, report), text);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('run-report.mjs and its self-test import process (and console) explicitly', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const [f, names] of [['run-report.mjs', ['process', 'console']], ['run-report.selftest.mjs', ['process']]]) {
      const text = readF(repo, `.claude/scripts/${f}`);
      for (const n of names) assert.match(text, new RegExp(`^import ${n} from 'node:${n}';$`, 'm'), `${f}: ${n}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the finish and ship skills call run-report.mjs, with and without the tickets answers', () => {
  // a render directive is @@NAME@@, @@IF NAME@@, @@IFNOT NAME@@ or @@END@@: the same pattern as the leftover checks of
  // skills/bootstrap-project/scripts/render.mjs (end of renderText()), verify.mjs and upgrade-run.mjs (a change there changes this one);
  // a plain @@ (a diff hunk in test data) is no directive
  const LEFTOVER = /@@[A-Z][A-Z0-9_ ]*@@/;
  assert.ok(LEFTOVER.test('@@END@@') && LEFTOVER.test('@@IF HAS_TICKETS@@') && !LEFTOVER.test('@@ -0,0 +1 @@') && LEFTOVER.test('@@ -0,0 +1 @@\n@@END@@'));
  const on = bootstrapRepo();
  const noTickets = bootstrapRepo((p) => { delete p.git.tickets; delete p.policy.backend.status; return p; });
  try {
    for (const { repo } of [on, noTickets]) {
      const text = skillOf(repo, 'skill-6-finish');
      for (const want of ['run-report.mjs timeline', 'run-report.mjs edit', "--changed --known 'finish part 1: edit'", 'run-report.mjs finish', '--fixed-hash',
        '--question q<n> --text', 'run-report.mjs pr-body', 'pr body: by hand', "finish --report <report> --line '- <id>: needs you (the review loop oscillates)'"]) {
        assert.ok(text.includes(want), want);
      }
      assert.doesNotMatch(text, /—/);
      // Part 1: the result goes under ## Finish before the commit, the hash after it
      const part1 = text.slice(text.indexOf('## Part 1'), text.indexOf('## Part 2'));
      const line = part1.indexOf("finish --report <report> --line '- <id>: fixed'");
      const commit = part1.indexOf('git commit -m "fix(<scope>): fix the deferred review findings"');
      const hash = part1.indexOf("--fixed-hash <short hash> --timeline 'finish part 1: committed");
      assert.ok(line > 0 && line < commit && commit < hash, `${line} ${commit} ${hash}`);
      assert.match(skillOf(repo, 'skill-5-ship'), /\*\*Report lines by script\.\*\*[^\n]*run-report\.mjs timeline/);
      assert.ok(readF(repo, 'AGENTS.md').includes('the run-report rows'));
      for (const f of walk(repo)) assert.ok(!LEFTOVER.test(readF(repo, f)), `leftover @@ in ${f}`);
    }
  } finally {
    rmSync(on.dir, { recursive: true, force: true });
    rmSync(noTickets.dir, { recursive: true, force: true });
  }
});

const SHEET_SLUG = '20261210-090000-order-notes';
const WHOLE_SHEET = ['<!-- decision-sheet:start v1 -->', '## Needs you', 'Needs you: none.', '', '## Decided by policy', '- [x] 1. Notes are plain text.', '<!-- decision-sheet:end -->', ''].join('\n');
const REPORT_TEXT = [`# Auto-pipeline run: ${SHEET_SLUG}`, '', '## Status: RUNNING', '', '## Timeline', '', '- 2026-12-10 09:00:00 — worktree created',
  '- 09:10:00 — decision sheet: start', '', '## Implementation', '', '- files: 2 changed', ''].join('\n');

/** A rendered repo with a run report; returns paths and a runner of run-report.mjs sheet. */
function sheetRepo() {
  const r = bootstrapRepo();
  const runs = path.join(r.repo, '.plans/auto-runs');
  mkdirSync(runs, { recursive: true });
  const report = path.join(runs, `${SHEET_SLUG}.md`);
  writeFileSync(report, REPORT_TEXT);
  const out = path.join(runs, `${SHEET_SLUG}-decision-sheet.md`);
  const sheet = (...args) => spawnSync(process.execPath, ['.claude/scripts/run-report.mjs', 'sheet', ...args], { cwd: r.repo, encoding: 'utf8' });
  return { ...r, runs, report, out, sheet };
}

test('run-report sheet: a whole sheet is renamed into place and the report gets the written line inside ## Timeline', () => {
  const s = sheetRepo();
  try {
    writeFileSync(`${s.out}.tmp`, WHOLE_SHEET);
    const r = s.sheet('--from', `${s.out}.tmp`, '--out', s.out, '--report', s.report);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(s.out, 'utf8'), WHOLE_SHEET);
    assert.ok(!existsSync(`${s.out}.tmp`));
    const report = readFileSync(s.report, 'utf8');
    const timeline = report.slice(report.indexOf('## Timeline'), report.indexOf('## Implementation'));
    assert.match(timeline, new RegExp(`\\n- \\d\\d:\\d\\d:\\d\\d — decision sheet: written — ${SHEET_SLUG}-decision-sheet\\.md\\n`));
    assert.equal(report.split('decision sheet: written').length, 2, 'one line');
    // without --report, any .md path in an existing folder
    for (const rel of ['.plans/.decision-sheets/feature-x.md', 'notes/sheet.md']) {
      const out = path.join(s.repo, rel);
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(`${out}.tmp`, WHOLE_SHEET);
      const n = s.sheet('--from', `${rel}.tmp`, '--out', rel);
      assert.equal(n.status, 0, `${rel}: ${n.stderr}`);
      assert.equal(readFileSync(out, 'utf8'), WHOLE_SHEET);
    }
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

test('run-report sheet: a half sheet or no temp file exits 2 and changes nothing', () => {
  const s = sheetRepo();
  try {
    const OLD_SHEET = WHOLE_SHEET.replace('Needs you: none.', 'Needs you: the old sheet.');
    writeFileSync(s.out, OLD_SHEET);
    const half = WHOLE_SHEET.replace('<!-- decision-sheet:end -->\n', '');
    writeFileSync(`${s.out}.tmp`, half);
    let r = s.sheet('--from', `${s.out}.tmp`, '--out', s.out, '--report', s.report);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /the sheet is not complete/);
    assert.equal(readFileSync(s.out, 'utf8'), OLD_SHEET);
    assert.equal(readFileSync(`${s.out}.tmp`, 'utf8'), half);
    assert.equal(readFileSync(s.report, 'utf8'), REPORT_TEXT);
    rmSync(`${s.out}.tmp`);
    r = s.sheet('--from', `${s.out}.tmp`, '--out', s.out, '--report', s.report);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /the temp file does not exist/);
    assert.equal(readFileSync(s.out, 'utf8'), OLD_SHEET);
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

test('run-report sheet: refused calls exit 2 with the reason and write nothing', () => {
  const s = sheetRepo();
  try {
    const rel = (p) => path.relative(s.repo, p);
    const tmpOf = (out, text = WHOLE_SHEET) => { writeFileSync(`${out}.tmp`, text); return `${out}.tmp`; };
    const refuse = (args, reason, files = []) => {
      const before = files.map((f) => [f, existsSync(f) ? readFileSync(f, 'utf8') : null]);
      const r = s.sheet(...args);
      assert.equal(r.status, 2, `${args.join(' ')}: ${r.stdout}`);
      assert.match(r.stderr, reason, args.join(' '));
      for (const [f, t] of before) assert.equal(existsSync(f) ? readFileSync(f, 'utf8') : null, t, f);
    };
    // --from is not <out>.tmp
    tmpOf(s.out);
    refuse(['--from', path.join(s.runs, 'other.md.tmp'), '--out', s.out], /--from must be <--out>\.tmp/, [s.out]);
    // --out is not .md
    const txt = path.join(s.runs, 'sheet.txt');
    refuse(['--from', tmpOf(txt), '--out', txt], /\.md/, [txt]);
    // <out> is a symlink; <out>.tmp is a symlink
    const target = path.join(s.dir, 'target.md');
    writeFileSync(target, 'target\n');
    const link = path.join(s.runs, 'link.md');
    symlinkSync(target, link);
    refuse(['--from', tmpOf(link), '--out', link], /--out is a symlink/, [target]);
    const linkTmpOut = path.join(s.runs, 'linktmp.md');
    symlinkSync(path.join(s.dir, 'sheet-source.md'), `${linkTmpOut}.tmp`);
    writeFileSync(path.join(s.dir, 'sheet-source.md'), WHOLE_SHEET);
    refuse(['--from', `${linkTmpOut}.tmp`, '--out', linkTmpOut], /--from is a symlink/, [linkTmpOut]);
    // --out is the run report: directly, by a relative path with .., and through a symlinked parent folder
    const reportTmp = tmpOf(s.report);
    refuse(['--from', reportTmp, '--out', s.report], /--out is a run report/, [s.report, reportTmp]);
    const dotted = path.join('.plans/auto-runs/../auto-runs', path.basename(s.report));
    refuse(['--from', `${dotted}.tmp`, '--out', dotted], /--out is a run report/, [s.report, reportTmp]);
    const viaLink = path.join(s.repo, 'runs-link');
    symlinkSync(s.runs, viaLink);
    const linked = path.join(rel(viaLink), path.basename(s.report));
    refuse(['--from', `${linked}.tmp`, '--out', linked], /--out is a run report/, [s.report, reportTmp]);
    // a $ in the name: the parseArgs reason
    const dollar = path.join(s.runs, 'sheet$x.md');
    refuse(['--from', tmpOf(dollar), '--out', dollar], /holds a \| character, a quote, a backtick or \$/, [dollar]);
    // an existing file that is not a decision sheet (for example AGENTS.md) is never replaced
    const agents = path.join(s.repo, 'AGENTS.md');
    writeFileSync(agents, '# acme-web\n\nThe rules of the repo.\n');
    const agentsTmp = tmpOf(agents);
    refuse(['--from', 'AGENTS.md.tmp', '--out', 'AGENTS.md'], /--out exists and is not a decision sheet/, [agents, agentsTmp]);
    // an empty file and an earlier sheet are replaced
    for (const [name, old] of [['empty.md', ''], ['earlier.md', WHOLE_SHEET.replace('Needs you: none.', 'Needs you: old.')]]) {
      const out = path.join(s.runs, name);
      writeFileSync(out, old);
      const r = s.sheet('--from', tmpOf(out), '--out', out);
      assert.equal(r.status, 0, `${name}: ${r.stderr}`);
      assert.equal(readFileSync(out, 'utf8'), WHOLE_SHEET, name);
    }
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

test('run-report sheet: the rename is done but the Timeline write fails: exit 2 with "renamed", the sheet is in place', (t) => {
  if (typeof process.getuid === 'function' && process.getuid() === 0) { t.skip('runs as root: a folder that is not writable is still writable'); return; }
  const s = sheetRepo();
  try {
    const out = path.join(s.repo, '.plans/.decision-sheets', `${SHEET_SLUG}.md`);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(`${out}.tmp`, WHOLE_SHEET);
    chmodSync(s.runs, 0o555);
    let r;
    try { r = s.sheet('--from', `${out}.tmp`, '--out', out, '--report', s.report); } finally { chmodSync(s.runs, 0o755); }
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, /renamed .*, but the Timeline line failed/);
    assert.equal(readFileSync(out, 'utf8'), WHOLE_SHEET);
    assert.ok(!existsSync(`${out}.tmp`));
    assert.equal(readFileSync(s.report, 'utf8'), REPORT_TEXT);
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

test('the rendered decision-sheet Step 5 writes <out>.tmp and runs run-report.mjs sheet, with the fallback for a bad path', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const text = skillOf(repo, 'decision-sheet');
    for (const want of ['`<out>.tmp`', 'run-report.mjs sheet --from <out>.tmp --out <out>', 'When the `--out` path holds `|`, `\'`, a backtick or `$`', 'write `--out` itself with the Write tool',
      'with each `|`, `\'`, backtick and `$` of the file name written as `_`']) {
      assert.ok(text.includes(want), want);
    }
    assert.ok(!text.includes('Write `--out` with the Write tool'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('run-report sheet fallback: a file name with $ is refused in a Timeline line, and the name with _ is written', () => {
  const s = sheetRepo();
  try {
    const timeline = (line) => spawnSync(process.execPath, ['.claude/scripts/run-report.mjs', 'timeline', '--report', s.report, '--line', line], { cwd: s.repo, encoding: 'utf8' });
    const before = readFileSync(s.report, 'utf8');
    const bad = timeline('decision sheet: written — sheet$draft.md');
    assert.equal(bad.status, 2, bad.stderr);
    assert.equal(readFileSync(s.report, 'utf8'), before, 'a refused line changes nothing');
    const good = timeline('decision sheet: written — sheet_draft.md');
    assert.equal(good.status, 0, good.stderr);
    const report = readFileSync(s.report, 'utf8');
    const part = report.slice(report.indexOf('## Timeline'), report.indexOf('## Implementation'));
    const start = part.indexOf('decision sheet: start');
    const written = part.indexOf('decision sheet: written — sheet_draft.md');
    assert.ok(start > 0 && written > start, 'the written line comes after the start line inside ## Timeline');
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

test('decision-sheet module off: no rendered skill names run-report.mjs pr-body, and the script is still a core file', () => {
  const { dir, repo } = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const skills = walk(path.join(repo, '.claude/skills')).filter((f) => f.endsWith('SKILL.md'));
    assert.ok(skills.length > 0);
    for (const f of skills) assert.ok(!readF(repo, path.join('.claude/skills', f)).includes('run-report.mjs pr-body'), f);
    assert.ok(existsSync(path.join(repo, '.claude/scripts/run-report.mjs')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
