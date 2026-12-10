// Tests for the run-report.mjs core script of skills/bootstrap-project: it renders into a new
// repo, its self-test passes there, and the finish and ship skill texts call it.
// Everything runs in a temp folder; nothing touches ~/.claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/bootstrap-project');
const EXAMPLE = path.join(SKILL, 'references/bootstrap.example.json');
const RUN_REPORT_RULE = 'Bash(node .claude/scripts/run-report.mjs *)';
const ROWS = [
  '| Run report: lines and finish PR body (pipeline runs) | `node .claude/scripts/run-report.mjs <timeline or edit or finish or map or pr-body> --report <report .md>` |',
  '| Test run-report.mjs | `node --test .claude/scripts/run-report.selftest.mjs` |',
];

// a new repo with a package.json and the example answers, rendered with --apply new
// (a copy of the helper of test/bootstrap-project.test.mjs, which does not export it)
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
      for (const f of walk(repo)) assert.ok(!readF(repo, f).includes('@@'), `leftover @@ in ${f}`);
    }
  } finally {
    rmSync(on.dir, { recursive: true, force: true });
    rmSync(noTickets.dir, { recursive: true, force: true });
  }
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
