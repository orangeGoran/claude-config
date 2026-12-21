// Tests for the compact-hooks.mjs core script of skills/bootstrap-project and its wiring: it renders
// into a new repo, its self-test passes there, the hooks print what a compacted session needs, and
// auto-pipeline.sh puts them in the run settings only when the compaction window is on.
// Everything runs in a temp folder; nothing touches ~/.claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/bootstrap-project');
const EXAMPLE = path.join(SKILL, 'references/bootstrap.example.json');
const SCRIPT = path.join(SKILL, 'templates/core/dot-claude/scripts/compact-hooks.mjs');
const ROW = '| Test compact-hooks.mjs | `node --test .claude/scripts/compact-hooks.selftest.mjs` |';
const SLUG = '20261210-090000-order-notes';
const REPORT = `.plans/auto-runs/${SLUG}.md`;
const HANDOFF = `.plans/auto-runs/${SLUG}-handoff.md`;
const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const HAS_JQ = spawnSync('jq', ['--version']).status === 0;
const NO_JQ = HAS_JQ ? false : 'jq is not installed';

// a new repo with a package.json and the example answers, rendered with --apply new
// (a copy of the helper of test/bootstrap-project-helpers.mjs; kept: see pipeline-diet-3 parent item 14g)
function bootstrapRepo(edit = (p) => p) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'compact-hooks-render-'));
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
// (a copy of the helper of test/bootstrap-project-helpers.mjs; kept: see pipeline-diet-3 parent item 14g)
function pipelineBash(repo, fns, body, env = {}) {
  const src = readFileSync(path.join(repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const config = src.slice(src.indexOf('# ============================ CONFIG'), src.indexOf('usage() {'));
  const defs = fns.map((f) => src.match(new RegExp(`^${f}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0]).join('\n');
  return spawnSync('bash', ['-c', `set -euo pipefail\n${config}\n${defs}\n${body}`], { encoding: 'utf8', env: { ...process.env, ...env } });
}

const readF = (repo, f) => readFileSync(path.join(repo, f), 'utf8');
const git = (cwd, ...args) => execFileSync('git', [...GIT_ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** A report in the shape of a real run: header, status, ## Timeline with the given lines, then the extra text. */
const reportText = (timeline, extra = '') => [`# Auto-pipeline run: ${SLUG}`, '', `- **Plan**: .plans/${SLUG}.md`, '- **Mode**: pr (made-up label)', '',
  '## Status: RUNNING', '', '## Timeline', '', '- 2026-12-10 09:00:00 — worktree created', ...timeline, ''].join('\n') + extra;

const THREE_STEPS = ['- 09:10:00 — Step 1: done — a', '- 09:20:00 — Step 2: skipped — needs the owner', '- 09:30:00 — Step 3: done — c'];

/** A temp git repo with two changed files and the report; handoff: the text of the handoff file, or null. */
function work(text = reportText(THREE_STEPS), handoff = null) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'compact-hooks-'));
  const put = (f, t) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), t); };
  git(dir, 'init', '-q', '-b', 'main');
  put('src/notes.ts', 'export const notes = 1;\n');
  put('.gitignore', '.plans/auto-runs/\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  put('src/notes.ts', 'export const notes = 2;\n');
  put('src/order-notes.test.ts', 'test("order notes", () => {});\n');
  put(REPORT, text);
  if (handoff !== null) put(HANDOFF, handoff);
  return { dir, put, file: (f) => path.join(dir, f), read: (f) => readFileSync(path.join(dir, f), 'utf8') };
}

/** Runs one hook. args: the arguments after the script; input: the stdin text. */
function hook(w, args, { input, env = {}, cwd = w.dir } = {}) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd, encoding: 'utf8', input: input ?? JSON.stringify({ session_id: 's-1', trigger: 'auto', cwd: w.dir }),
    env: { ...process.env, AUTO_PIPELINE_RUN_ENDED: '', ...env },
  });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  return res;
}
const context = (res) => {
  const out = JSON.parse(res.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  return out.hookSpecificOutput.additionalContext;
};

test('compact-hooks.mjs ships as a core script: its self-test passes, the Commands row, the allow rule and explicit imports', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    for (const f of ['compact-hooks.mjs', 'compact-hooks.selftest.mjs']) assert.ok(existsSync(path.join(repo, '.claude/scripts', f)), f);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t = spawnSync(process.execPath, ['--test', '--test-reporter=tap', path.join(repo, '.claude/scripts/compact-hooks.selftest.mjs')], { encoding: 'utf8', env });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.match(t.stdout, /^# fail 0$/m);
    assert.ok(Number(t.stdout.match(/^# pass (\d+)$/m)?.[1]) > 0, t.stdout);
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(readF(repo, f).includes(ROW), f);
    assert.ok(JSON.parse(readF(repo, '.claude/settings.json')).permissions.allow.includes('Bash(node --test .claude/scripts/compact-hooks.selftest.mjs)'));
    for (const [f, names] of [['compact-hooks.mjs', ['process', 'console']], ['compact-hooks.selftest.mjs', ['process']]]) {
      const text = readF(repo, `.claude/scripts/${f}`);
      for (const n of names) assert.match(text, new RegExp(`^import ${n} from 'node:${n}';$`, 'm'), `${f}: ${n}`);
    }
    // the pipeline-row sentence names the row, so a pipeline run may not use it as a project row
    assert.match(readF(repo, 'AGENTS.md'), /A pipeline run may use a project row of this table \([^)]*the compact-hooks row\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('pre: the marker first, all Step lines, the changed files, the facts to keep; one line appended at the end', () => {
  const w = work();
  try {
    const before = w.read(REPORT);
    const out = hook(w, ['pre', '--report', REPORT]).stdout;
    assert.ok(out.startsWith('Keep this marker line in the summary: [pipeline-compact-v1]\n'), out);
    for (const want of ['Step 1: done — a', 'Step 2: skipped — needs the owner', 'Step 3: done — c', 'src/notes.ts', 'src/order-notes.test.ts',
      'decision', 'test failure', '/skill-auto-pipeline', `.plans/${SLUG}.md`]) assert.ok(out.includes(want), want);
    assert.ok(out.length <= 10000);
    const after = w.read(REPORT);
    assert.ok(after.startsWith(before), 'the old report is a byte-for-byte prefix');
    assert.match(after.slice(before.length), /^- \d\d:\d\d:\d\d — compaction inside a step: session s-1 \(last step: Step 3: done — c\)\n$/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('the real report shape: launcher lines after the later sections count, a model "Step 3 checks" line does not', () => {
  const extra = '\n## Finish\n\n- F1: fixed (a1b2c3d)\n\n## Next — your part\n\n1. Review the PR.\n'
    + '- 2026-12-10 09:40:00 — fresh session for verify started\n';
  const w = work(reportText(['- 09:30:00 — Step 3: done — c', '- 09:35:00 — Step 3 checks on the merged tree: npm test passed'], extra));
  try {
    const t = context(hook(w, ['post', '--report', REPORT]));
    assert.ok(t.includes('fresh session for verify started'), t);
    assert.ok(t.includes('Step 3: done — c'));
    const steps = t.slice(t.indexOf('Step lines (the newest line per step number):'), t.indexOf('Handoff file:'));
    assert.ok(!steps.includes('Step 3 checks on the merged tree'), steps);
    // the after-section group holds the launcher line, the inside group the model lines
    const inside = t.slice(t.indexOf('inside ## Timeline (Step lines are below):'),t.indexOf('after the ## Timeline section:'));
    assert.ok(inside.includes('Step 3 checks on the merged tree') && !inside.includes('fresh session for verify'), inside);
    const before = w.read(REPORT);
    hook(w, ['pre', '--report', REPORT]);
    const after = w.read(REPORT);
    assert.ok(after.startsWith(before));
    assert.match(after.slice(before.length), /^- \d\d:\d\d:\d\d — compaction inside a step: session s-1 \(last step: Step 3: done — c\)\n$/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('Step precedence: a later done line replaces a skipped one; more than 60 Step lines are cut with a note', () => {
  let w = work(reportText(['- 09:10:00 — Step 2: skipped — needs the owner', '- 09:50:00 — policy: decided in the plan: notes', '- 09:55:00 — Step 2: done — b']));
  try {
    const t = context(hook(w, ['post', '--report', REPORT]));
    // the Timeline groups show no Step line; the Step part only the newest
    const steps = t.slice(t.indexOf('Step lines (the newest line per step number):'), t.indexOf('Handoff file:'));
    assert.ok(steps.includes('Step 2: done — b'), steps);
    assert.ok(!steps.includes('Step 2: skipped'), steps);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
  w = work(reportText(Array.from({ length: 70 }, (_, i) => `- 09:00:00 — Step ${i + 1}: done — s${i + 1}`)));
  try {
    const t = context(hook(w, ['post', '--report', REPORT]));
    assert.ok(t.includes('Step 60: done — s60'));
    assert.ok(!t.includes('Step 61: done'));
    assert.ok(t.includes('10 Step lines left out: read the Timeline of the report'));
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('post: JSON with the plan, report, status, Timeline, Step lines and the handoff text; at most 10,000 characters', () => {
  const handoff = `# Handoff of session 2\n${'x'.repeat(12000)}`;
  const w = work(reportText([...THREE_STEPS, '- 09:40:00 — fresh session for verify started']), handoff);
  try {
    const t = context(hook(w, ['post', '--report', REPORT]));
    for (const want of [`.plans/${SLUG}.md`, path.join('.plans/auto-runs', `${SLUG}.md`), '\nStatus: RUNNING\n', 'fresh session for verify started',
      'Step 2: skipped — needs the owner', `${SLUG}-handoff.md`, '# Handoff of session 2\nxxx', 'Step lines apply only to the Implement phase']) {
      assert.ok(t.includes(want), want);
    }
    assert.ok(t.length <= 10000, String(t.length));
    assert.match(w.read(REPORT), /— compaction inside a step: context restored\n$/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
  const none = work(reportText([]));
  try {
    assert.ok(context(hook(none, ['post', '--report', REPORT])).includes('Step lines: none'));
  } finally { rmSync(none.dir, { recursive: true, force: true }); }
});

test('long report lines: both hooks keep the fixed instructions, the paths and the Step lines; the whole post JSON is at most 10,000 characters', () => {
  const long = (s) => s + 'y'.repeat(5000);
  const timeline = [
    ...Array.from({ length: 10 }, (_, i) => `- 09:0${i % 10}:00 — Step ${i + 1}: done — ${long('step')}`),
    ...Array.from({ length: 5 }, () => `- 09:30:00 — ${long('a long model line')}`),
  ];
  const extra = `\n## Finish\n\n- 2026-12-10 09:40:00 — ${long('a long launcher line')}\n`;
  // quotes, backslashes and line ends: JSON escapes make the JSON longer than the text
  const handoff = `# Handoff\n${'"\\\n'.repeat(4000)}`;
  const w = work(reportText(timeline, extra), handoff);
  try {
    const pre = hook(w, ['pre', '--report', REPORT]).stdout.trimEnd();
    assert.ok(pre.length <= 10000, String(pre.length));
    for (const want of ['[pipeline-compact-v1]', '5. Every decision', '6. Every open test failure', `7. The paths of the report`, `${SLUG}-handoff.md`, 'Step 1: done — stepyyy', 'src/notes.ts']) {
      assert.ok(pre.includes(want), want);
    }
    const res = hook(w, ['post', '--report', REPORT]);
    const json = res.stdout.trimEnd();
    assert.ok(json.length <= 10000, String(json.length));
    const t = context(res);
    for (const want of ['Step lines apply only to the Implement phase', `Plan: .plans/${SLUG}.md`, `${SLUG}.md`, '\nStatus: RUNNING\n',
      'Step lines (the newest line per step number):', 'Step 10: done — stepyyy', `Handoff file: `, '# Handoff\n"\\']) {
      assert.ok(t.includes(want), want);
    }
    // the handoff text is cut to the JSON budget by itself: its own cut note stays, postJson cuts nothing more
    assert.ok(t.endsWith('\n… (cut: read the handoff file for the rest)'), t.slice(-80));
    // the same with a plain handoff text (1 JSON character each), which fills the room exactly
    w.put(HANDOFF, `# Handoff\n${'h'.repeat(12000)}`);
    const plain = hook(w, ['post', '--report', REPORT]);
    assert.ok(plain.stdout.trimEnd().length <= 10000, String(plain.stdout.trimEnd().length));
    assert.ok(context(plain).endsWith('\n… (cut: read the handoff file for the rest)'), context(plain).slice(-80));
    // a long line is cut to 240 characters, and older Timeline lines that do not fit are named
    assert.ok(!t.includes('y'.repeat(300)));
    assert.match(t, /older Timeline lines left out: read the report/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('post after the Document phase: the plan path is the .plans/done/ path when the plan moved there', () => {
  const w = work();
  try {
    w.put(`.plans/done/${SLUG}.md`, '# Plan: order notes\n');
    const t = context(hook(w, ['post', '--report', REPORT]));
    assert.ok(t.includes(`Plan: .plans/done/${SLUG}.md`), t);
    // the session stands in a subfolder: the plan path is still found from the top of the checkout
    const sub = { input: JSON.stringify({ session_id: 's-1', cwd: path.join(w.dir, 'src') }) };
    assert.ok(context(hook(w, ['post', '--report', w.file(REPORT)], sub)).includes(`Plan: .plans/done/${SLUG}.md`));
    // the plan still in .plans/: the Plan line stays
    w.put(`.plans/${SLUG}.md`, '# Plan: order notes\n');
    assert.ok(context(hook(w, ['post', '--report', REPORT])).includes(`Plan: .plans/${SLUG}.md\n`));
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('post with AUTO_PIPELINE_RUN_ENDED=1: "This run has ended", no "Continue the phase", and no new line', () => {
  const w = work();
  try {
    const before = w.read(REPORT);
    const t = context(hook(w, ['post', '--report', REPORT], { env: { AUTO_PIPELINE_RUN_ENDED: '1' } }));
    assert.ok(t.includes('This run has ended'));
    assert.ok(!t.includes('Continue the phase'));
    assert.equal(w.read(REPORT), before);
    // a report that cannot be read: still "This run has ended", never the fallback that says to continue
    const missing = context(hook(w, ['post', '--report', '.plans/auto-runs/none.md'], { env: { AUTO_PIPELINE_RUN_ENDED: '1' } }));
    assert.ok(missing.includes('This run has ended'), missing);
    assert.ok(!missing.includes('before you continue'), missing);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('both hooks: the status without "## Status:", each Step line once, and each new file of a new folder by its path', () => {
  const w = work(reportText([...THREE_STEPS, '- 09:35:00 — decision: notes are plain text']));
  try {
    w.put('db/migrations/0042_order_notes.sql', 'ALTER TABLE orders ADD notes text;\n');
    const pre = hook(w, ['pre', '--report', REPORT]).stdout;
    const post = context(hook(w, ['post', '--report', REPORT]));
    for (const [name, t] of [['pre', pre], ['post', post]]) {
      assert.ok(!t.includes('## Status'), `${name}: ${t}`);
      assert.match(t, /^ *Status: RUNNING$/m, name);
      // each Step line is printed as its own line once (the "(last step: …)" Timeline line of pre is another line)
      for (const s of THREE_STEPS.map((l) => l.slice('- 09:10:00 — '.length))) {
        assert.equal(t.split('\n').filter((l) => l.trim() === s).length, 1, `${name}: "${s}" once`);
      }
      assert.ok(t.includes('decision: notes are plain text'), name);
    }
    // pre: the status is its own line under item 1, not stuck to the end of the sentence
    assert.match(pre, /the last Timeline lines\):\n {3}Status: RUNNING\n/);
    // the new file in a new folder has its own line, not only "?? db/"
    assert.match(pre, /^ {3}\?\? db\/migrations\/0042_order_notes\.sql$/m);
    assert.doesNotMatch(pre, /^ {3}\?\? db\/$/m);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('pre: "last step" is the last Step line in file order, not the highest step number; post without a handoff file says so', () => {
  const w = work(reportText(['- 09:10:00 — Step 3: done — c', '- 09:20:00 — Step 2: done — b']));
  try {
    hook(w, ['pre', '--report', REPORT]);
    assert.match(w.read(REPORT), /— compaction inside a step: session s-1 \(last step: Step 2: done — b\)\n$/);
    const t = context(hook(w, ['post', '--report', REPORT]));
    assert.ok(t.includes(`${SLUG}-handoff.md (does not exist)`), t);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('bad calls: bad stdin, a report outside .plans/auto-runs, a missing report, no --report: exit 0, a fallback, the report unchanged', () => {
  const w = work();
  const outside = mkdtempSync(path.join(os.tmpdir(), 'compact-hooks-outside-'));
  try {
    const before = w.read(REPORT);
    // bad stdin: no cwd, and the process runs outside the repo, so the report is not of this repo
    for (const cmd of ['pre', 'post']) {
      const res = hook(w, [cmd, '--report', w.file(REPORT)], { input: 'not json{', cwd: outside });
      const text = cmd === 'post' ? context(res) : res.stdout;
      assert.match(text, /The report could not be read/, cmd);
    }
    w.put('notes/r.md', reportText(THREE_STEPS));
    assert.match(hook(w, ['pre', '--report', 'notes/r.md']).stdout, /The report could not be read: .*auto-runs/);
    assert.equal(w.read('notes/r.md'), reportText(THREE_STEPS));
    assert.match(context(hook(w, ['post', '--report', '.plans/auto-runs/none.md'])), /The report could not be read/);
    const noReport = hook(w, ['pre']);
    assert.equal(noReport.stdout, '');
    assert.match(noReport.stderr, /--report is missing[\s\S]*usage:/);
    assert.match(hook(w, ['nope', '--report', REPORT]).stderr, /unknown command: nope/);
    assert.equal(w.read(REPORT), before);
  } finally {
    rmSync(w.dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('a subagent compaction (agent_id in the input): pre and post print nothing and write no line; agent_type alone works as today', () => {
  const w = work();
  try {
    const before = w.read(REPORT);
    const sub = { input: JSON.stringify({ session_id: 'sess-1', agent_id: 'a1b2c3', agent_type: 'general-purpose', cwd: w.dir }) };
    for (const cmd of ['pre', 'post']) {
      const r = hook(w, [cmd, '--report', REPORT], sub);
      assert.equal(r.stdout, '', cmd);
      assert.equal(w.read(REPORT), before, `${cmd}: the report is unchanged`);
    }
    // positive control: the same input without agent_id
    const main = { input: JSON.stringify({ session_id: 'sess-1', agent_type: 'general-purpose', cwd: w.dir }) };
    assert.ok(hook(w, ['pre', '--report', REPORT], main).stdout.startsWith('Keep this marker line in the summary: [pipeline-compact-v1]\n'));
    const afterPre = w.read(REPORT);
    assert.equal(afterPre.split('\n').length, before.split('\n').length + 1, 'pre adds one line');
    assert.match(afterPre.slice(before.length), /— compaction inside a step: session sess-1 /);
    context(hook(w, ['post', '--report', REPORT], main));
    assert.match(w.read(REPORT).slice(afterPre.length), /^- \d\d:\d\d:\d\d — compaction inside a step: context restored\n$/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

/** The stdin of a PreToolUse hook: tool and tool input, the cwd of the work repo. */
const toolInput = (w, tool, input) => ({ input: JSON.stringify({ session_id: 's-1', hook_event_name: 'PreToolUse', cwd: w.dir, tool_name: tool, tool_input: input }) });

test('guard: an Edit of the report that removes two Timeline lines is refused; the report is unchanged', () => {
  const lines = ['- 18:21:09 — compaction inside a step: session sess-2 (last step: none)', '- 18:22:02 — compaction inside a step: context restored'];
  const w = work(reportText([...THREE_STEPS, ...lines]));
  try {
    const before = w.read(REPORT);
    const r = hook(w, ['guard', '--report', REPORT], toolInput(w, 'Edit', { file_path: w.file(REPORT), old_string: lines.join('\n'), new_string: '- 18:22:02 — compaction: summary' }));
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(out.hookEventName, 'PreToolUse');
    assert.equal(out.permissionDecision, 'deny');
    assert.match(out.permissionDecisionReason, /This edit removes 2 Timeline lines of the run report \(for example "- 18:21:09 — compaction inside a step/);
    assert.match(out.permissionDecisionReason, /run-report\.mjs timeline/);
    assert.equal(r.stderr, '');
    assert.equal(w.read(REPORT), before);
    // a subagent edit (agent_id in the input) is refused too: the subagent skip is only for pre and post
    const sub = JSON.parse(toolInput(w, 'Edit', { file_path: w.file(REPORT), old_string: lines.join('\n'), new_string: '' }).input);
    const rs = hook(w, ['guard', '--report', REPORT], { input: JSON.stringify({ ...sub, agent_id: 'a1b2c3' }) });
    assert.equal(JSON.parse(rs.stdout).hookSpecificOutput.permissionDecision, 'deny');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('guard allows: other sections, an append, another file, another tool and bad stdin; no output and no stderr', () => {
  const w = work(reportText(THREE_STEPS, '\n## Implementation\n\n- files: 2 changed\n'));
  try {
    const report = w.read(REPORT);
    w.put(HANDOFF, '# Handoff\n- 09:10:00 — Step 1: done — a\n');
    const cases = [
      ['an Edit of a ## Implementation line', toolInput(w, 'Edit', { file_path: w.file(REPORT), old_string: '- files: 2 changed', new_string: '- files: 3 changed' })],
      ['a Write with every line and one new Timeline line', toolInput(w, 'Write', { file_path: REPORT, content: report.replace('- 09:30:00 — Step 3: done — c', '- 09:30:00 — Step 3: done — c\n- 09:40:00 — Step 4: done — d') })],
      ['an Edit of the handoff file that removes a Timeline-shaped line', toolInput(w, 'Edit', { file_path: w.file(HANDOFF), old_string: '- 09:10:00 — Step 1: done — a\n', new_string: '' })],
      ['a Read', toolInput(w, 'Read', { file_path: w.file(REPORT) })],
      ['bad stdin', { input: 'not json{' }],
    ];
    for (const [name, opts] of cases) {
      const r = hook(w, ['guard', '--report', REPORT], opts);
      assert.equal(r.stdout, '', name);
      assert.equal(r.stderr, '', name);
    }
    assert.equal(w.read(REPORT), report);
    // fail open: a --report outside .plans/auto-runs (checkReport throws) gives no output, exit 0
    w.put('notes/r.md', report);
    const removeAll = toolInput(w, 'Write', { file_path: w.file('notes/r.md'), content: '# empty\n' });
    const r = hook(w, ['guard', '--report', 'notes/r.md'], removeAll);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr, '');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('guard, the web report shape: a Write that drops only a launcher line after ## Implementation is refused', () => {
  const extra = '\n## Implementation\n\n- files: 2 changed\n- 2026-12-10 09:40:00 — fresh session for verify started\n';
  const w = work(reportText(THREE_STEPS, extra));
  try {
    const report = w.read(REPORT);
    const content = report.replace('- 2026-12-10 09:40:00 — fresh session for verify started\n', '');
    const r = hook(w, ['guard', '--report', REPORT], toolInput(w, 'Write', { file_path: w.file(REPORT), content }));
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(out.permissionDecision, 'deny');
    assert.match(out.permissionDecisionReason, /removes 1 Timeline line of the run report \(for example "- 2026-12-10 09:40:00 — fresh session for verify started"\)/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('write_run_settings: the two hooks with a slug and the window on; each command keeps a path with an apostrophe as one word', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const main = path.join(dir, "Ana's repo");
    const bin = path.join(dir, 'bin');
    mkdirSync(main); mkdirSync(bin);
    // a fake node that prints its arguments, one per line
    writeFileSync(path.join(bin, 'node'), '#!/bin/sh\nfor a in "$@"; do printf \'%s\\n\' "$a"; done\n', { mode: 0o755 });
    const fns = ['real_read_rules', 'home_bash_rules', 'local_git_rules', 'browser_port_rules', 'compact_window', 'lean_start', 'write_run_settings'];
    // a temporary HOME: the lean start reads ~/.claude/skills/
    const home = path.join(dir, 'home');
    mkdirSync(home);
    const settings = (name, args, env = {}) => {
      const out = path.join(dir, name);
      const r = pipelineBash(repo, fns, `REPO="$T_MAIN"; write_run_settings "${out}" ${args}`,
        { T_MAIN: main, HOME: home, DASH_LOCAL_REPOS: '', AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '', AUTO_PIPELINE_LEAN_START: '', ...env });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(readFileSync(out, 'utf8'));
    };
    const on = settings('on.json', `pr "" ${SLUG}`);
    // the window is in env too, so an env value of the user settings does not override it;
    // the lean start adds its two keys
    assert.deepEqual(on.env, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1' });
    assert.equal(on.hooks.PreCompact[0].matcher, 'auto');
    assert.equal(on.hooks.SessionStart[0].matcher, 'compact');
    const script = path.join(main, '.claude/scripts/compact-hooks.mjs');
    const report = path.join(main, '.plans/auto-runs', `${SLUG}.md`);
    assert.equal(on.hooks.PreToolUse[0].matcher, 'Edit|MultiEdit|Write');
    for (const [event, cmd] of [['PreCompact', 'pre'], ['SessionStart', 'post'], ['PreToolUse', 'guard']]) {
      const h = on.hooks[event][0].hooks[0];
      assert.equal(h.type, 'command');
      const r = spawnSync('bash', ['-c', h.command], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(r.stdout.split('\n').filter(Boolean), [script, cmd, '--report', report]);
    }
    const offWindow = settings('off-window.json', `pr "" ${SLUG}`, { AUTO_PIPELINE_COMPACT_WINDOW: '0' });
    const offFresh = settings('off-fresh.json', `pr "" ${SLUG}`, { AUTO_PIPELINE_FRESH_SESSIONS: '0' });
    const noSlug = settings('no-slug.json', 'pr');
    const lean = { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1' };
    // the report guard comes first in PreToolUse, then the Read hook (big-file-guard.mjs)
    assert.deepEqual(on.hooks.PreToolUse.map((e) => e.matcher), ['Edit|MultiEdit|Write', 'Read']);
    // the window off: only the PreToolUse hooks stay (the report guard and the Read hook are tied to the slug, not to the window)
    for (const s of [offWindow, offFresh]) {
      assert.deepEqual(Object.keys(s.hooks), ['PreToolUse'], JSON.stringify(s).slice(0, 200));
      assert.deepEqual(s.hooks.PreToolUse, on.hooks.PreToolUse);
    }
    assert.ok(!('hooks' in noSlug), JSON.stringify(noSlug).slice(0, 200));
    for (const s of [offWindow, offFresh, noSlug]) assert.deepEqual(s.env, lean, 'no window key, the lean keys stay');
    // with the lean start off too: no env at all
    const offWindowLean = settings('off-window-lean.json', `pr "" ${SLUG}`, { AUTO_PIPELINE_COMPACT_WINDOW: '0', AUTO_PIPELINE_LEAN_START: '0' });
    assert.ok(!('env' in offWindowLean) && Object.keys(offWindowLean.hooks).join() === 'PreToolUse', JSON.stringify(offWindowLean).slice(0, 200));
    assert.deepEqual(offFresh.permissions, offWindow.permissions);
    // the big-file rule off: the report guard stays alone
    const offRead = settings('off-read.json', `pr "" ${SLUG}`, { AUTO_PIPELINE_COMPACT_WINDOW: '0', AUTO_PIPELINE_BIG_FILE_RULE: '0' });
    assert.deepEqual(offRead.hooks.PreToolUse, [on.hooks.PreToolUse[0]]);
    const offBoth = settings('off-both.json', 'pr', { AUTO_PIPELINE_LEAN_START: '0' });
    assert.ok(!('hooks' in offBoth) && !('env' in offBoth), JSON.stringify(offBoth).slice(0, 200));
    assert.deepEqual(on.permissions, offWindow.permissions);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('compact_window: the default, a value, and each off reason; it exits 0 under set -euo pipefail', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const w = (env) => {
      const r = pipelineBash(repo, ['compact_window'], 'compact_window; echo "|rc=$?"', { AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '', ...env });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    assert.equal(w({}), '200000\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_COMPACT_WINDOW: '300000' }), '300000\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_COMPACT_WINDOW: '0' }), 'off: AUTO_PIPELINE_COMPACT_WINDOW=0\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_COMPACT_WINDOW: 'abc' }), 'off: AUTO_PIPELINE_COMPACT_WINDOW is not a whole number (abc)\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_COMPACT_WINDOW: '99999' }), 'off: AUTO_PIPELINE_COMPACT_WINDOW 99999 is under 100000\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_FRESH_SESSIONS: '0' }), 'off: AUTO_PIPELINE_FRESH_SESSIONS=0\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_FRESH_SESSIONS: '0', AUTO_PIPELINE_COMPACT_WINDOW: 'abc' }), 'off: AUTO_PIPELINE_FRESH_SESSIONS=0\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_COMPACT_WINDOW: '99999999999999999999' }), 'off: AUTO_PIPELINE_COMPACT_WINDOW 99999999999999999999 is over 9999999\n|rc=0');
    // leading zeros: base 10, and only the real digits count
    assert.equal(w({ AUTO_PIPELINE_COMPACT_WINDOW: '00' }), 'off: AUTO_PIPELINE_COMPACT_WINDOW=0\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_COMPACT_WINDOW: '0150000' }), '150000\n|rc=0');
    assert.equal(w({ AUTO_PIPELINE_COMPACT_WINDOW: '000000200000' }), '200000\n|rc=0');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the usage of auto-pipeline.sh prints the AUTO_PIPELINE_COMPACT_WINDOW lines and ends at the last header line', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const r = spawnSync('bash', [f, '--help'], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /AUTO_PIPELINE_COMPACT_WINDOW: unset = 200000/);
    assert.match(r.stdout, /Off also with AUTO_PIPELINE_FRESH_SESSIONS=0\./);
    // the last "#" line before "set -euo pipefail" is the last usage line
    const src = readFileSync(f, 'utf8').split('\n');
    const last = src[src.indexOf('set -euo pipefail') - 1].replace(/^# ?/, '');
    assert.equal(r.stdout.trimEnd().split('\n').pop(), last);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/** A made-up plan with the steps 1-3 under the heading; step 2 is on lines 14-15. */
const stepsPlan = (heading = 'Steps') => ['# Plan: order notes', '', '- **Base**: main', '', '## Hard rules', '', '- No real customer data.', '',
  `## ${heading}`, '', '1. Add the service.', '', '', '2. Add the controller.', '   With a continuation line.', '3. Add the docs.', '',
  '## Tests', '', '- Unit tests.', ''].join('\n');

/** Runs post with the rendered hook of repo on a report and a plan; returns the additionalContext. */
function renderedPost(repo, report, plan) {
  const put = (f, t) => { mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); writeFileSync(path.join(repo, f), t); };
  put(REPORT, report);
  put(`.plans/${SLUG}.md`, plan);
  const res = spawnSync(process.execPath, [path.join(repo, '.claude/scripts/compact-hooks.mjs'), 'post', '--report', REPORT], {
    cwd: repo, encoding: 'utf8', input: JSON.stringify({ session_id: 's-1', trigger: 'auto', cwd: repo }), env: { ...process.env, AUTO_PIPELINE_RUN_ENDED: '' },
  });
  assert.equal(res.status, 0, res.stderr);
  return context(res);
}

test('post on a rendered repo: the next open plan step in the Implement phase, the old text after it', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const report = reportText(['- 09:10:00 — Step 1: done — a']);
    const t = renderedPost(repo, report, stepsPlan());
    assert.ok(t.includes('Next open plan step (plan lines 14-15):\n2. Add the controller.'), t);
    assert.ok(t.includes('Do not read the whole plan again'));
    assert.ok(!t.includes('3. Add the docs.'));
    assert.match(readF(repo, REPORT), /— compaction inside a step: context restored\n$/);
    // after the Implement phase: the old text, no plan lines
    const later = renderedPost(repo, reportText(['- 09:10:00 — Step 1: done — a'], '\n## Implementation\n\nDone.\n'), stepsPlan());
    assert.ok(later.includes('and the plan again before you continue'));
    assert.ok(!later.includes('Next open plan step'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('post on a rendered repo with rules.planSections.steps: the step is found under that heading', () => {
  const { dir, repo } = bootstrapRepo((p) => ({ ...p, rules: { ...p.rules, planSections: { ...p.rules.planSections, steps: 'Implementation steps' } } }));
  try {
    const t = renderedPost(repo, reportText(['- 09:10:00 — Step 1: done — a']), stepsPlan('Implementation steps'));
    assert.ok(t.includes('Next open plan step (plan lines 14-15):\n2. Add the controller.'), t);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the steps heading default of the rendered hook is PLAN_SECTION_DEFAULTS.steps of render.mjs', async () => {
  const { PLAN_SECTION_DEFAULTS } = await import(path.join(SKILL, 'scripts/render.mjs'));
  const { dir, repo } = bootstrapRepo();
  const empty = mkdtempSync(path.join(os.tmpdir(), 'compact-hooks-empty-'));
  try {
    const { stepsHeading } = await import(path.join(repo, '.claude/scripts/compact-hooks.mjs'));
    assert.equal(stepsHeading(empty), PLAN_SECTION_DEFAULTS.steps);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(empty, { recursive: true, force: true });
  }
});

test('references/checklist.md names compact-hooks.mjs and the compact-hooks row', () => {
  const text = readFileSync(path.join(SKILL, 'references/checklist.md'), 'utf8');
  assert.ok(text.includes('`.claude/scripts/compact-hooks.mjs`, `compact-hooks.selftest.mjs`'));
  assert.ok(text.includes('the `compact-hooks` row'));
});
