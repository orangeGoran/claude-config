// Tests for the big-file-guard.mjs core script of skills/bootstrap-project and its wiring: it renders
// into a new repo, its self-test passes there, the Read hook refuses a whole read of a big file and
// logs each read of such a file, and auto-pipeline.sh puts the hook in the run settings of a run.
// Everything runs in a temp folder; the log goes to a temp BIG_FILE_LOG, never to ~/.claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/bootstrap-project');
const EXAMPLE = path.join(SKILL, 'references/bootstrap.example.json');
const ROW = '| Test big-file-guard.mjs | `node --test .claude/scripts/big-file-guard.selftest.mjs` |';
const SLUG = '20261210-090000-order-notes';
const REPORT = `.plans/auto-runs/${SLUG}.md`;
const BIG = 'src/orders.service.ts';
const KEYS = ['v', 'ts', 'project', 'slug', 'session', 'file', 'lines', 'decision', 'reason', 'offset', 'limit'];
const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const HAS_JQ = spawnSync('jq', ['--version']).status === 0;
const NO_JQ = HAS_JQ ? false : 'jq is not installed';

// a new repo with a package.json and the example answers, rendered with --apply new
// (a copy of the helper of test/compact-hooks.test.mjs, which does not export it)
function bootstrapRepo(edit = (p) => p) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'big-file-guard-render-'));
  const repo = path.join(dir, 'acme-api');
  mkdirSync(path.join(repo, '.claude'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'acme-api', private: true, scripts: { test: 'node --test', lint: 'node --check package.json' } }));
  writeFileSync(path.join(repo, '.claude/bootstrap.json'), JSON.stringify(edit(JSON.parse(readFileSync(EXAMPLE, 'utf8'))), null, 2));
  const r = spawnSync(process.execPath, [path.join(SKILL, 'scripts/render.mjs'), '.', '--stage', path.join(dir, 'stage'), '--apply', 'new'], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { dir, repo };
}

// runs bash with the CONFIG block and the named functions of the rendered auto-pipeline.sh
// (a copy of the helper of test/compact-hooks.test.mjs)
function pipelineBash(repo, fns, body, env = {}) {
  const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const config = src.slice(src.indexOf('# ============================ CONFIG'), src.indexOf('usage() {'));
  const defs = fns.map((f) => src.match(new RegExp(`^${f}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0]).join('\n');
  return spawnSync('bash', ['-c', `set -euo pipefail\n${config}\n${defs}\n${body}`], { encoding: 'utf8', env: { ...process.env, ...env } });
}

const readF = (repo, f) => readFileSync(path.join(repo, f), 'utf8');
const lines = (n) => Array.from({ length: n }, (_, i) => `export const line${i + 1} = ${i + 1};`).join('\n') + '\n';

/** The rendered repo with a git work tree: the big file, an 800-line and an 801-line file, a report and a temp log. */
function work() {
  const { dir, repo } = bootstrapRepo();
  const put = (f, t) => { mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); writeFileSync(path.join(repo, f), t); };
  put(BIG, lines(1240));
  put('src/eight-hundred.ts', lines(800));
  put('src/eight-hundred-one.ts', lines(801));
  put(REPORT, `# Auto-pipeline run: ${SLUG}\n\n## Status: RUNNING\n\n## Timeline\n\n- 2026-12-10 09:00:00 — worktree created\n`);
  const log = path.join(dir, 'logs', 'big-file-reads.jsonl');
  const script = path.join(repo, '.claude/scripts/big-file-guard.mjs');
  const args = ['--report', path.join(repo, REPORT), '--slug', SLUG, '--project', 'acme-api'];
  /** Runs the hook on one Read call; input: the tool_input object. */
  const hook = (input, { argv = args, session = 's-1' } = {}) => spawnSync(process.execPath, [script, ...argv], {
    cwd: repo, encoding: 'utf8', env: { ...process.env, BIG_FILE_LOG: log },
    input: JSON.stringify({ session_id: session, cwd: repo, tool_name: 'Read', tool_input: input }),
  });
  const logLines = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);
  return { dir, repo, put, log, script, args, hook, logLines, file: (f) => path.join(repo, f) };
}

test('big-file-guard.mjs ships as a core script: its self-test passes, the Commands row, the allow rule, explicit imports and the pipeline-row sentence', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['big-file-guard.mjs', 'big-file-guard.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/big-file-guard.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(readF(repo, f).includes(ROW), f);
    assert.ok(JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow.includes('Bash(node --test .claude/scripts/big-file-guard.selftest.mjs)'));
    for (const [f, names] of [['big-file-guard.mjs', ['process', 'console']], ['big-file-guard.selftest.mjs', ['process']]]) {
      const text = readF(repo, `.claude/scripts/${f}`);
      for (const n of names) assert.match(text, new RegExp(`^import ${n} from 'node:${n}';$`, 'm'), `${f}: ${n}`);
    }
    assert.match(readF(repo, 'AGENTS.md'), /A pipeline run may use a project row of this table \([^)]*the big-file-guard row[^)]*\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the hook on the rendered script: a whole read is refused, a ranged read runs, one contract line per read of a big file; 800 lines is not big, 801 is', () => {
  const w = work();
  try {
    const deny = w.hook({ file_path: w.file(BIG) });
    assert.equal(deny.status, 2, deny.stderr);
    assert.match(deny.stderr, /^Big-file rule: src\/orders\.service\.ts has 1240 lines\. Do not read it whole\./);
    assert.ok(deny.stderr.includes('grep -n') && deny.stderr.includes('at most 150 lines per call'), deny.stderr);
    assert.equal(w.logLines().length, 1);
    const allow = w.hook({ file_path: w.file(BIG), offset: 400, limit: 150 });
    assert.equal(allow.status, 0, allow.stderr);
    assert.equal(allow.stderr, '');
    const log = w.logLines().map((l) => JSON.parse(l));
    assert.equal(log.length, 2);
    for (const e of log) {
      assert.deepEqual(Object.keys(e), KEYS);
      assert.equal(e.v, 1);
      assert.equal(e.file, BIG);
      assert.equal(e.lines, 1240);
      assert.equal(e.slug, SLUG);
      assert.equal(e.project, 'acme-api');
      assert.equal(e.session, 's-1');
      assert.equal(new Date(e.ts).toISOString(), e.ts);
    }
    assert.deepEqual([log[0].decision, log[0].reason, log[0].offset, log[0].limit], ['deny', 'no-range', null, null]);
    assert.deepEqual([log[1].decision, log[1].reason, log[1].offset, log[1].limit], ['allow', 'range', 400, 150]);
    // the boundary: 800 lines is not big (no log line), 801 lines is
    assert.equal(w.hook({ file_path: w.file('src/eight-hundred.ts') }).status, 0);
    assert.equal(w.logLines().length, 2);
    const over = w.hook({ file_path: w.file('src/eight-hundred-one.ts') });
    assert.equal(over.status, 2, over.stderr);
    assert.match(over.stderr, /has 801 lines/);
    assert.equal(w.logLines().length, 3);
    // the hook acts only on Read
    const grep = spawnSync(process.execPath, [w.script, ...w.args], { encoding: 'utf8', env: { ...process.env, BIG_FILE_LOG: w.log },
      input: JSON.stringify({ session_id: 's-1', cwd: w.repo, tool_name: 'Grep', tool_input: { file_path: w.file(BIG) } }) });
    assert.equal(grep.status, 0);
    assert.equal(w.logLines().length, 3);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('the map round trip: run-report.mjs map writes the line, the next refusal gives it; a report outside .plans/auto-runs gives no map line', () => {
  const w = work();
  try {
    const m = spawnSync(process.execPath, ['.claude/scripts/run-report.mjs', 'map', '--report', REPORT, '--line', `- ${BIG} (1240 lines): createOrder 40-180, addNote 600-720`],
      { cwd: w.repo, encoding: 'utf8' });
    assert.equal(m.status, 0, m.stderr);
    assert.match(m.stdout, /^map: 1 lines set$/m);
    assert.match(readF(w.repo, REPORT), /\n## File map\n\n- src\/orders\.service\.ts \(1240 lines\): createOrder 40-180, addNote 600-720\n/);
    const deny = w.hook({ file_path: w.file(BIG) });
    assert.equal(deny.status, 2, deny.stderr);
    assert.ok(deny.stderr.trimEnd().endsWith(`\nFile map (run report): - ${BIG} (1240 lines): createOrder 40-180, addNote 600-720`), deny.stderr);
    // the same report text outside .plans/auto-runs: checkReport refuses it, so no map line
    w.put('notes/r.md', readF(w.repo, REPORT));
    const outside = w.hook({ file_path: w.file(BIG) }, { argv: ['--report', w.file('notes/r.md'), '--slug', SLUG, '--project', 'acme-api'] });
    assert.equal(outside.status, 2, outside.stderr);
    assert.ok(!outside.stderr.includes('File map'), outside.stderr);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('parallel writers: 40 hooks at the same time give 40 whole JSON lines', async () => {
  const w = work();
  try {
    const input = JSON.stringify({ session_id: 's-1', cwd: w.repo, tool_name: 'Read', tool_input: { file_path: w.file(BIG) } });
    const codes = await Promise.all(Array.from({ length: 40 }, (_, i) => new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [w.script, ...w.args], { cwd: w.repo, env: { ...process.env, BIG_FILE_LOG: w.log }, stdio: ['pipe', 'ignore', 'ignore'] });
      p.on('error', reject);
      p.on('close', resolve);
      p.stdin.end(input.replace('"s-1"', `"s-${i}"`));
    })));
    assert.deepEqual(codes, Array(40).fill(2));
    const log = w.logLines();
    assert.equal(log.length, 40);
    const sessions = new Set(log.map((l) => JSON.parse(l).session));
    assert.equal(sessions.size, 40);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('write_run_settings: the Read hook with a slug, also with the window off; off with AUTO_PIPELINE_BIG_FILE_RULE=0; none without a slug', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const main = path.join(dir, "Ana's repo");
    const bin = path.join(dir, 'bin');
    mkdirSync(main); mkdirSync(bin);
    // a fake node that prints its arguments, one per line
    writeFileSync(path.join(bin, 'node'), '#!/bin/sh\nfor a in "$@"; do printf \'%s\\n\' "$a"; done\n', { mode: 0o755 });
    const fns = ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'compact_window', 'write_run_settings'];
    const settings = (name, args, env = {}) => {
      const out = path.join(dir, name);
      const r = pipelineBash(repo, fns, `REPO="$T_MAIN"; write_run_settings "${out}" ${args}`,
        { T_MAIN: main, DASH_LOCAL_REPOS: '', AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '', AUTO_PIPELINE_BIG_FILE_RULE: '', ...env });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(readFileSync(out, 'utf8'));
    };
    const on = settings('on.json', `pr "" ${SLUG}`);
    // PreToolUse holds the report guard of compact-hooks.mjs first, then the Read hook
    assert.deepEqual(on.hooks.PreToolUse.map((e) => e.matcher), ['Edit|MultiEdit|Write', 'Read']);
    const h = on.hooks.PreToolUse[1].hooks[0];
    assert.equal(h.type, 'command');
    const r = spawnSync('bash', ['-c', h.command], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.split('\n').filter(Boolean), [path.join(main, '.claude/scripts/big-file-guard.mjs'),
      '--report', path.join(main, '.plans/auto-runs', `${SLUG}.md`), '--slug', SLUG, '--project', "Ana's repo"]);
    assert.ok('PreCompact' in on.hooks);
    const offWindow = settings('off-window.json', `pr "" ${SLUG}`, { AUTO_PIPELINE_COMPACT_WINDOW: '0' });
    assert.deepEqual(offWindow.hooks.PreToolUse, on.hooks.PreToolUse);
    assert.ok(!('PreCompact' in offWindow.hooks) && !('env' in offWindow));
    const offRule = settings('off-rule.json', `pr "" ${SLUG}`, { AUTO_PIPELINE_BIG_FILE_RULE: '0' });
    // the rule off: no Read hook; the report guard stays
    assert.deepEqual(offRule.hooks.PreToolUse, [on.hooks.PreToolUse[0]]);
    assert.ok('PreCompact' in offRule.hooks && 'SessionStart' in offRule.hooks, JSON.stringify(offRule.hooks));
    // only the exact value 0 turns the rule off: any other value keeps it on
    for (const v of ['false', 'off', '1']) {
      const kept = settings(`kept-${v}.json`, `pr "" ${SLUG}`, { AUTO_PIPELINE_BIG_FILE_RULE: v });
      assert.deepEqual(kept.hooks.PreToolUse, on.hooks.PreToolUse, v);
    }
    const bothOff = settings('both-off.json', `pr "" ${SLUG}`, { AUTO_PIPELINE_BIG_FILE_RULE: '0', AUTO_PIPELINE_COMPACT_WINDOW: '0' });
    assert.deepEqual(bothOff.hooks, { PreToolUse: [on.hooks.PreToolUse[0]] }, JSON.stringify(bothOff).slice(0, 200));
    // the two-argument preflight call under set -euo pipefail
    const noSlug = settings('no-slug.json', 'pr');
    assert.ok(!('hooks' in noSlug), JSON.stringify(noSlug).slice(0, 200));
    // the switch changes only the hooks (the no-slug call has no push rules of a slug, so it is not compared)
    for (const s of [offWindow, offRule, bothOff]) assert.deepEqual(s.permissions, on.permissions);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the usage of auto-pipeline.sh prints the AUTO_PIPELINE_BIG_FILE_RULE lines and ends at the last header line', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const r = spawnSync('bash', [f, '--help'], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /AUTO_PIPELINE_BIG_FILE_RULE: unset or any value but 0 = a Read hook \(big-file-guard\.mjs\)/);
    assert.match(r.stdout, /big-file-reads\.jsonl; 0 = off\./);
    const src = readFileSync(f, 'utf8').split('\n');
    const last = src[src.indexOf('set -euo pipefail') - 1].replace(/^# ?/, '');
    assert.equal(r.stdout.trimEnd().split('\n').pop(), last);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the rendered skill-2-implement names the map command and the 800-line rule', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const text = readF(repo, '.claude/skills/skill-2-implement/SKILL.md');
    assert.ok(text.includes('run-report.mjs map'), 'map');
    assert.ok(text.includes('800 lines'), '800 lines');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('references: checklist.md names big-file-guard.mjs and its row; contracts.md has the Big-file read log with each field', () => {
  const checklist = readFileSync(path.join(SKILL, 'references/checklist.md'), 'utf8');
  assert.ok(checklist.includes('`.claude/scripts/big-file-guard.mjs`, `big-file-guard.selftest.mjs`'));
  assert.ok(checklist.includes('the `big-file-guard` row'));
  const contracts = readFileSync(path.join(SKILL, 'references/contracts.md'), 'utf8');
  const at = contracts.indexOf('\n## Big-file read log\n');
  assert.ok(at > 0);
  const section = contracts.slice(at, contracts.indexOf('\n## ', at + 5));
  for (const k of KEYS) assert.ok(section.includes(`\`${k}\``), k);
  assert.ok(section.includes('BIG_FILE_LOG') && section.includes('800 lines'));
});
