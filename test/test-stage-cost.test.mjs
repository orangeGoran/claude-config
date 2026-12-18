// Tests for scripts/test-stage-cost.mjs.
//   node --test test/test-stage-cost.test.mjs
// Temp folders and temp git repos with made-up runs only; the graph case reads the file list of this repo, read only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, reportFacts, codexWaits, claudeWaits, sortLines, claudeTestCost, codexTestRollouts, prCommits, scopeVariants, totalsOf, formatTables, main } from '../scripts/test-stage-cost.mjs';
import { importGraph } from '../skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/test-stage-cost.mjs', import.meta.url));
const ROOT = path.dirname(path.dirname(SCRIPT));
const SLUG = '20260101-000000-sample-run';
const GIT_ID = ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const git = (cwd, ...args) => execFileSync('git', [...GIT_ID, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** A temp folder with the given files; removed after the test. */
const folder = (t, files = {}) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'test-stage-cost-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  return dir;
};
const jsonl = (lines) => lines.map((o) => JSON.stringify(o)).join('\n') + '\n';

// ---------- parseArgs

test('parseArgs: a valid call gives the runs and the options', () => {
  const o = parseArgs(['--run', `${SLUG}:12`, '--run', '20260102-030405-other-run:7', '--cut', 'lib/x.mjs', '--json', '--ref', 'main']);
  assert.deepEqual(o.runs, [{ slug: SLUG, pr: 12 }, { slug: '20260102-030405-other-run', pr: 7 }]);
  assert.deepEqual(o.cuts, ['lib/x.mjs']);
  assert.equal(o.json, true);
  assert.equal(o.ref, 'main');
  assert.equal(o.repo, null);
  assert.equal(parseArgs(['--run', `${SLUG}:1`]).ref, 'origin/main');
});

test('parseArgs: a bad slug or pr, no --run, the same slug twice or an unknown option give the usage', () => {
  for (const argv of [
    ['--run', 'sample-run:12'],
    ['--run', `${SLUG}:x`],
    ['--run', `${SLUG}:1.5`],
    ['--run', SLUG],
    [],
    ['--json'],
    ['--run', `${SLUG}:1`, '--run', `${SLUG}:2`],
    ['--run', `${SLUG}:1`, '--bogus'],
    ['--run', `${SLUG}:1`, '--cut'],
  ]) assert.match(parseArgs(argv).usage ?? '', /^usage:/, argv.join(' '));
});

// ---------- reportFacts

const REPORT = `# Auto-pipeline run: sample
- **Launched**: 2026-01-01 23:50:00
- **Worktree**: \`/tmp/wt-sample\`
## Status: RUNNING
## Timeline
- 23:55:00 — test step: scope full exit 0 — scoped: 205 test files
- 00:10:00 — codex test: started
- 00:20:00 — test engine: codex → claude (tests failing)
- 00:40:00 — test step: scope full exit 0 — scoped: 9 test files
- 00:50:00 — test engine: codex → claude (codex out of quota)
`;

test('reportFacts: a sample report gives each value', () => {
  const f = reportFacts(REPORT);
  assert.equal(f.worktree, '/tmp/wt-sample');
  assert.equal(f.launchedMs, new Date(2026, 0, 1, 23, 50, 0).getTime());
  // the HH:MM:SS line is earlier than Launched: the next day
  assert.equal(f.codexTestStartMs, new Date(2026, 0, 2, 0, 10, 0).getTime());
  assert.deepEqual(f.fallbacks, ['tests failing', 'codex out of quota']);
  assert.equal(f.scopedLine, 205);
  const dated = reportFacts('- **Launched**: 2026-01-01 10:00:00\n- 2026-01-03 08:00:00 — codex test: started\n');
  assert.equal(dated.codexTestStartMs, new Date(2026, 0, 3, 8, 0, 0).getTime());
});

test('reportFacts: a report with none of the lines gives nulls and []', () => {
  assert.deepEqual(reportFacts('# nothing here\n'), { worktree: null, launchedMs: null, codexTestStartMs: null, fallbacks: [], scopedLine: null });
  assert.deepEqual(reportFacts(null).fallbacks, []);
});

// ---------- codexWaits

const meta = (cwd, iso) => ({ timestamp: iso, type: 'session_meta', payload: { originator: 'codex_exec', cwd, timestamp: iso } });
const tc = (input, cached = 0, output = 0) => ({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, total_tokens: input + output } } } });
const call = (name, args) => ({ type: 'response_item', payload: { type: 'function_call', name, arguments: JSON.stringify(args) } });

test('codexWaits: 3 calls, 2 write_stdin waits, the exact wait input', () => {
  const text = jsonl([
    meta('/w', '2026-01-01T10:00:00Z'),
    tc(1000, 800, 50),
    call('exec_command', { cmd: 'npm test' }),
    tc(2000, 1500, 60),
    call('write_stdin', { session_id: 1, chars: '' }),
    tc(3500, 2500, 80),
    call('write_stdin', { session_id: 1, chars: '' }),
    tc(3700, 3000, 120),
  ]);
  assert.deepEqual(codexWaits(text), { calls: 3, waits: 2, waitInput: 1500 + 200, waitsUnmeasured: 0, input: 3700, cached: 3000, output: 120 });
});

test('codexWaits: two waits share one rise; a wait after the last token_count is not measured; no token_count gives null', () => {
  const shared = codexWaits(jsonl([
    tc(1000),
    call('exec_command', { cmd: 'node .claude/scripts/check-slot.mjs wait out.txt' }),
    call('exec_command', { cmd: 'sleep 30' }),
    tc(1000),
    tc(1500),
    call('exec_command', { cmd: 'tail -n 5 out.txt' }),
  ]));
  // a token_count with no rise is no model turn: the waits stay open until the rise of 500
  assert.equal(shared.waits, 3);
  assert.equal(shared.waitInput, 500);
  assert.equal(shared.waitsUnmeasured, 1);
  assert.equal(shared.input, 1500);
  // an apply_patch call whose patch text holds "sleep " or "detail " is a call, not a wait
  const patch = { type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', input: '*** Begin Patch\n+await sleep (10); // more detail here\n*** End Patch' } };
  assert.deepEqual(codexWaits(jsonl([tc(10), patch, tc(20)])), { calls: 1, waits: 0, waitInput: 0, waitsUnmeasured: 0, input: 20, cached: 0, output: 0 });
  const none = codexWaits(jsonl([call('write_stdin', {}), call('exec_command', { cmd: 'ls' })]));
  assert.deepEqual(none, { calls: 2, waits: 1, waitInput: null, waitsUnmeasured: 1, input: null, cached: null, output: null });
});

// ---------- claudeWaits and claudeTestCost

const ts = (m) => new Date(Date.UTC(2026, 0, 1, 10, m)).toISOString();
const init = (sid, m) => ({ type: 'system', subtype: 'init', session_id: sid, timestamp: ts(m) });
const usage = (input, cacheRead, cacheWrite, output) => ({ input_tokens: input, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheWrite, output_tokens: output });
const asst = (sid, id, m, u, tools = []) => ({ type: 'assistant', session_id: sid, parent_tool_use_id: null, timestamp: ts(m), message: { id, usage: u, content: tools.map((x, i) => ({ type: 'tool_use', id: `${id}-t${i}`, name: x.name, input: x.input })) } });
const result = (sid, m, cost) => ({ type: 'result', session_id: sid, timestamp: ts(m), total_cost_usd: cost });
const skill = (name) => ({ name: 'Skill', input: { skill: name } });
const waitCall = { name: 'Bash', input: { command: 'node .claude/scripts/check-slot.mjs wait /tmp/out.txt' } };

/** A stream-json log: sess-test-1 (preflight + test, one wait), sess-verify-1 (preflight + verify, one wait), and an optional second test session. */
const claudeLog = ({ secondTest = false, results = true } = {}) => jsonl([
  init('sess-test-1', 0),
  asst('sess-test-1', 'm1', 1, usage(100, 0, 0, 10)),
  asst('sess-test-1', 'm2', 2, usage(200, 0, 0, 20), [skill('skill-3-test')]),
  asst('sess-test-1', 'm3', 3, usage(300, 1000, 50, 5), [waitCall]),
  asst('sess-test-1', 'm4', 4, usage(10, 2000, 30, 7)),
  ...(results ? [result('sess-test-1', 5, 1)] : []),
  init('sess-verify-1', 6),
  asst('sess-verify-1', 'm5', 7, usage(50, 0, 0, 5)),
  asst('sess-verify-1', 'm6', 8, usage(500, 0, 0, 50), [skill('skill-4-verify'), waitCall]),
  asst('sess-verify-1', 'm7', 9, usage(40, 4000, 0, 4)),
  ...(results ? [result('sess-verify-1', 10, 2)] : []),
  ...(secondTest ? [
    init('sess-test-2', 11),
    asst('sess-test-2', 'm8', 12, usage(1000, 0, 0, 0), [skill('skill-3-test')]),
    result('sess-test-2', 13, 0.5),
  ] : []),
]);

test('claudeWaits: one wait and the exact tokens of the next turn; another session is not counted', () => {
  const log = claudeLog();
  assert.deepEqual(claudeWaits(log, ['sess-test-1']), { waits: 1, waitTokens: 10 + 2000 + 30, waitsUnmeasured: 0 });
  assert.deepEqual(claudeWaits(log, ['sess-verify-1']), { waits: 1, waitTokens: 40 + 4000, waitsUnmeasured: 0 });
  // a wait with no later assistant line of its session
  const open = jsonl([init('s9', 0), asst('s9', 'x1', 1, usage(1, 0, 0, 1), [waitCall]), asst('s8', 'x2', 2, usage(5, 0, 0, 1))]);
  assert.deepEqual(claudeWaits(open, ['s9']), { waits: 1, waitTokens: 0, waitsUnmeasured: 1 });
});

test('claudeWaits: with rows, a wait in a later verify row of the Test session does not count', () => {
  const log = jsonl([
    init('s1', 0),
    asst('s1', 'k1', 1, usage(1, 0, 0, 1), [skill('skill-3-test')]),
    asst('s1', 'k2', 2, usage(1, 0, 0, 1), [waitCall]),
    asst('s1', 'k3', 3, usage(7, 0, 0, 1)),
    asst('s1', 'k4', 4, usage(1, 0, 0, 1), [skill('skill-4-verify'), waitCall]),
    asst('s1', 'k5', 5, usage(900, 0, 0, 1)),
  ]);
  assert.deepEqual(claudeWaits(log, ['s1']), { waits: 2, waitTokens: 7 + 900, waitsUnmeasured: 0 });
  assert.deepEqual(claudeWaits(log, ['s1'], new Set(['preflight', 'test'])), { waits: 1, waitTokens: 7, waitsUnmeasured: 0 });
});

test('claudeTestCost: only the preflight and test rows of the session with a test row', (t) => {
  const projects = folder(t, { 'proj-a/sess-test-1.jsonl': '{"type":"user"}\n', 'proj-a/sess-verify-1.jsonl': '{"type":"user"}\n' });
  const runs = folder(t, { 'run.log': claudeLog() });
  const c = claudeTestCost(path.join(runs, 'run.log'), projects);
  assert.equal(c.sessions, 1);
  assert.deepEqual(c.sessionIds, ['sess-test-1']);
  // preflight 110 + test 220 + 1355 + 2047
  assert.equal(c.tokens, 110 + 220 + 1355 + 2047);
  // The two selected rows receive 18 and 128 cents of the $3 run cost by token weight.
  assert.equal(c.cost, 1.46);
  assert.equal(c.sessionsUnmeasured, 0);
  assert.equal(c.note, null);
});

test('claudeTestCost: in a session that ran implement before test, the preflight row is no Test work', (t) => {
  const log = jsonl([
    init('s1', 0),
    asst('s1', 'p1', 1, usage(100, 0, 0, 10), [waitCall]),
    asst('s1', 'p2', 2, usage(50, 0, 0, 0), [skill('skill-2-implement')]),
    asst('s1', 'p3', 3, usage(7, 0, 0, 1), [skill('skill-3-test')]),
    result('s1', 4, 1),
  ]);
  const runs = folder(t, { 'run.log': log });
  const c = claudeTestCost(path.join(runs, 'run.log'), folder(t));
  assert.equal(c.tokens, 7 + 1);
  assert.deepEqual([...c.testRows.get('s1')], ['test']);
  // the wait in the preflight row is the start of the run, not a Test wait
  assert.deepEqual(claudeWaits(log, ['s1'], c.testRows), { waits: 0, waitTokens: 0, waitsUnmeasured: 0 });
  assert.equal(claudeWaits(log, ['s1'], new Set(['preflight', 'test'])).waits, 1);
});

test('claudeTestCost: a log with no result line gives a reason', (t) => {
  const runs = folder(t, { 'run.log': claudeLog({ results: false }) });
  assert.deepEqual(claudeTestCost(path.join(runs, 'run.log'), folder(t)), { reason: 'no result line' });
});

test('claudeTestCost: a test session with no transcript is partial', (t) => {
  const projects = folder(t, { 'proj-a/sess-test-1.jsonl': '{"type":"user"}\n' });
  const runs = folder(t, { 'run.log': claudeLog({ secondTest: true }) });
  const c = claudeTestCost(path.join(runs, 'run.log'), projects);
  assert.equal(c.sessions, 2);
  assert.equal(c.sessionsUnmeasured, 1);
  assert.equal(c.note, 'partial: 1 of 2 sessions without a transcript');
  assert.equal(c.tokens, 110 + 220 + 1355 + 2047 + 1000);
});

// ---------- sortLines

test('sortLines: each kind of line counts in its own number', () => {
  const text = [
    '# Codex test result', '', '## Test runs',
    '- failed: test/a.test.mjs — in the change',
    '- failed: test/b.test.mjs — in the change',
    '- failed: test/c.test.mjs — in the change',
    '- failed: test/d.test.mjs — fails on the branch, not on origin/main: x',
    '- base failure: test/e.test.mjs:12 — old case',
    '- flaky: test/f.test.mjs — passed alone',
    '', '## Other', '- failed: test/z.test.mjs — in the change',
  ].join('\n');
  const s = sortLines(text, ['test/a.test.mjs', 'src/a.mjs']);
  assert.deepEqual({ ...s, files: undefined }, { failed: 4, inDiff: 1, scopedOnly: 2, other: 1, baseFailures: 1, flaky: 1, files: undefined });
  assert.deepEqual(s.files, ['test/a.test.mjs', 'test/b.test.mjs', 'test/c.test.mjs', 'test/d.test.mjs']);
  assert.deepEqual(sortLines('## Test runs\n- passed\n', []), { failed: 0, inDiff: 0, scopedOnly: 0, other: 0, baseFailures: 0, flaky: 0, files: [] });
  const noDiff = sortLines(text, null);
  assert.equal(noDiff.inDiff, null);
  assert.equal(noDiff.scopedOnly, null);
  assert.equal(noDiff.failed, 4);
});

// ---------- codexTestRollouts

const userMsg = (text) => ({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
const rollout = (cwd, iso, step, counts = true) => jsonl([
  meta(cwd, iso),
  userMsg('# AGENTS.md instructions for the repo\nUse the pipeline-verify skill from this repository'),
  userMsg(`Use the ${step} skill from this repository.`),
  call('write_stdin', {}),
  ...(counts ? [tc(100, 50, 10), call('exec_command', { cmd: 'ls' }), tc(160, 90, 20)] : []),
]);
const localIso = (h, m) => new Date(2026, 0, 1, h, m).toISOString();
const dayDir = (codexDir) => path.join(codexDir, '2026', '01', '01');

test('codexTestRollouts: only the pipeline-test rollout of the worktree inside the window', (t) => {
  const wt = path.join(os.tmpdir(), 'wt-sample-run');
  const codexDir = folder(t);
  const day = dayDir(codexDir);
  mkdirSync(day, { recursive: true });
  writeFileSync(path.join(day, 'r1.jsonl'), rollout(wt, localIso(10, 5), 'pipeline-test'));
  writeFileSync(path.join(day, 'r2.jsonl'), rollout(path.join(os.tmpdir(), 'wt-other-run'), localIso(10, 6), 'pipeline-test'));
  writeFileSync(path.join(day, 'r3.jsonl'), rollout(wt, localIso(15, 0), 'pipeline-test'));
  writeFileSync(path.join(day, 'r4.jsonl'), rollout(path.join(wt, 'sub'), localIso(10, 7), 'pipeline-verify'));
  writeFileSync(path.join(day, 'r5.jsonl'), rollout(path.join(wt, 'sub'), localIso(10, 8), 'pipeline-test'));
  const from = new Date(2026, 0, 1, 10, 0).getTime();
  const to = new Date(2026, 0, 1, 11, 0).getTime();
  assert.deepEqual(codexTestRollouts({ codexDir, worktree: wt, from, to }), [path.join(day, 'r1.jsonl'), path.join(day, 'r5.jsonl')]);
  // the slack is one minute: from 10:06 keeps 10:05, from 10:07 drops it
  assert.deepEqual(codexTestRollouts({ codexDir, worktree: wt, from: from + 6 * 60000, to }), [path.join(day, 'r1.jsonl'), path.join(day, 'r5.jsonl')]);
  assert.deepEqual(codexTestRollouts({ codexDir, worktree: wt, from: from + 7 * 60000, to }), [path.join(day, 'r5.jsonl')]);
  assert.deepEqual(codexTestRollouts({ codexDir: folder(t), worktree: wt, from, to }), []);
  assert.deepEqual(codexTestRollouts({ codexDir, worktree: null, from, to }), []);
});

// ---------- prCommits

/** A temp git repo on main with one base commit. */
const gitRepo = (t, files) => {
  const dir = folder(t, files);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  return dir;
};
const rev = (dir, ref) => git(dir, 'rev-parse', ref).trim();

test('prCommits: the merge commit gives head and base; one parent or an unknown pr gives a reason', (t) => {
  const dir = gitRepo(t, { 'a.txt': 'a\n' });
  const base = rev(dir, 'HEAD');
  git(dir, 'checkout', '-q', '-b', 'feature');
  writeFileSync(path.join(dir, 'b.txt'), 'b\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'feature work');
  const head = rev(dir, 'HEAD');
  git(dir, 'checkout', '-q', 'main');
  writeFileSync(path.join(dir, 'c.txt'), 'c\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'main work');
  git(dir, 'merge', '-q', '--no-ff', '-m', 'Merge pull request #7 from x/y', 'feature');
  const merge = rev(dir, 'HEAD');
  writeFileSync(path.join(dir, 'd.txt'), 'd\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'Merge pull request #8 from z');
  assert.deepEqual(prCommits(dir, 'main', 7), { merge, head, base });
  assert.match(prCommits(dir, 'main', 8).reason, /has 1 parents/);
  assert.match(prCommits(dir, 'main', 9).reason, /no merge commit of PR #9/);
  // #7 is no prefix of #70
  assert.match(prCommits(dir, 'main', 70).reason, /no merge commit/);
  assert.ok(prCommits(dir, 'origin/main', 7).reason.length > 0);
});

// ---------- scopeVariants

const SCOPE_FILES = {
  'src/a.mjs': 'export const a = 1;\n',
  'src/b.mjs': 'export const b = 1;\n',
  'lib/registry.mjs': "import '../src/a.mjs';\nimport '../src/b.mjs';\n",
  'tools/roots.mjs': "export const roots = ['src/'];\n",
  'test/a.test.mjs': "import '../src/a.mjs';\n",
  'test/helper.test.mjs': "import '../src/a.mjs';\n",
  'test/b.test.mjs': "import './helper.test.mjs';\n",
  'test/reg.test.mjs': "import '../lib/registry.mjs';\n",
  'test/roots.test.mjs': "import '../tools/roots.mjs';\n",
};
const snapshot = (dir) => git(dir, 'worktree', 'list', '--porcelain') + git(dir, 'for-each-ref');
// the temp clones go into a folder of this test only, so a parallel run of this file elsewhere does not count
const tempClones = (parent) => readdirSync(parent);

test('scopeVariants: the variants pick their files, the PR tests count only the code change, the repo stays unchanged', (t) => {
  const dir = gitRepo(t, SCOPE_FILES);
  const base = rev(dir, 'HEAD');
  git(dir, 'checkout', '-q', '-b', 'work');
  writeFileSync(path.join(dir, 'src', 'b.mjs'), 'export const b = 2;\n');
  writeFileSync(path.join(dir, 'test', 'reg.test.mjs'), "import '../lib/registry.mjs';\n// more\n");
  writeFileSync(path.join(dir, 'test', 'extra.test.mjs'), 'export const x = 1;\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'change');
  const head = rev(dir, 'HEAD');
  git(dir, 'checkout', '-q', 'main');
  const before = snapshot(dir);
  const tmpParent = folder(t);
  const s = scopeVariants(dir, base, head, ['lib/registry.mjs'], tmpParent);
  assert.equal(s.change, 3);
  const by = Object.fromEntries(s.variants.map((v) => [v.name, v]));
  assert.deepEqual(Object.keys(by), ['before', 'today', 'no-name-key', 'no-folders', 'no-test-walk', 'cut', 'combined']);
  // the old rule: the folder text 'src/' of tools/roots.mjs links test/roots.test.mjs too
  assert.equal(by.before.picked, 3);
  // the default links no folder
  assert.equal(by.today.picked, 2);
  assert.equal(by['no-folders'].picked, 2);
  assert.equal(by.today.of, 6);
  assert.equal(by.today.prTests, 2);
  assert.equal(by.today.prTestsPicked, 1);
  // the cut path is not walked through: src/b.mjs no longer reaches test/reg.test.mjs
  assert.equal(by.cut.prTestsPicked, 0);
  assert.equal(snapshot(dir), before);
  assert.deepEqual(tempClones(tmpParent), []);
  assert.equal(scopeVariants(dir, base, head, [], tmpParent).variants.some((v) => v.name === 'cut'), false);
});

test('scopeVariants: a deleted test file is no PR test; a gitlink gives the unknown submodule reason; a bad head throws and cleans up', (t) => {
  const dir = gitRepo(t, SCOPE_FILES);
  const base = rev(dir, 'HEAD');
  git(dir, 'checkout', '-q', '-b', 'work');
  git(dir, 'rm', '-q', 'test/a.test.mjs');
  writeFileSync(path.join(dir, 'src', 'a.mjs'), 'export const a = 2;\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'delete a test');
  const delHead = rev(dir, 'HEAD');
  const del = scopeVariants(dir, base, delHead);
  assert.equal(del.variants[0].prTests, 0);
  git(dir, 'update-index', '--add', '--cacheinfo', `160000,${base},sub`);
  git(dir, 'commit', '-q', '-m', 'add a gitlink');
  assert.deepEqual(scopeVariants(dir, base, rev(dir, 'HEAD')), { reason: 'unknown submodule: sub' });
  const before = snapshot(dir);
  const tmpParent = folder(t);
  assert.throws(() => scopeVariants(dir, base, 'no-such-ref', [], tmpParent));
  assert.equal(snapshot(dir), before);
  assert.deepEqual(tempClones(tmpParent), []);
});

// ---------- main

test('totals and Markdown: measured runs add up and missing runs remain visible', () => {
  const measured = (slug, tokens, picked) => ({
    slug, pr: 5, reportScoped: 205,
    claude: { tokens, cost: 1.25, sessions: 1, sessionsUnmeasured: 0, note: null },
    claudeWaits: { waits: 2, waitTokens: 300, waitsUnmeasured: 0 },
    codex: { input: 400, output: 20, cached: 250, calls: 4, rollouts: 1, rolloutsUnmeasured: 0, waits: 3, waitInput: 200, waitsUnmeasured: 0, note: null },
    fallbacks: ['tests failing'],
    scope: { variants: [{ name: 'today', picked, of: 10, prTests: 2, prTestsPicked: 1 }] },
    sort: { failed: 3, inDiff: 1, scopedOnly: 2, other: 0, baseFailures: 1, flaky: 1, note: null },
  });
  const missing = { slug: 'missing', pr: 6, reportScoped: null, claude: { reason: 'no run log' }, claudeWaits: { reason: 'no run log' }, codex: { reason: 'no run log' }, fallbacks: { reason: 'no report' }, scope: { reason: 'no commits' }, sort: { reason: 'no result' } };
  const records = [measured('first', 1000, 3), measured('second', 2000, 4), missing];
  const totals = totalsOf(records);
  assert.deepEqual(totals.claudeTokens, { value: 3000, runs: 2, of: 3, partial: 0 });
  assert.deepEqual(totals.scope.today.picked, { value: 7, runs: 2, of: 3, partial: 0 });
  assert.deepEqual(totals.sortBaseFailures, { value: 2, runs: 2, of: 3, partial: 0 });
  const text = formatTables(records, totals);
  assert.match(text, /\| Claude test \| 1\.0k tokens, ≈ 1\.25 USD \(estimate\), 1 sessions \|/);
  assert.match(text, /\| Codex test \| 420 tokens \(250 cached\), 4 calls, 1 rollouts \|/);
  assert.match(text, /\| Claude waits \| 2 waits, 300 tokens after waits \|/);
  assert.match(text, /\| Codex waits \| 3 waits \(incl\. tail\), 200 input tokens after waits \|/);
  assert.match(text, /\| fallback \| tests failing \|/);
  assert.match(text, /\| scope today \| 3 of 10 unit test files; PR tests picked by the code change: 1 of 2 \(report scoped: 205\) \|/);
  assert.match(text, /\| sort lines \| 3 failed files, 1 in the diff, 2 only scoped tests, 0 other, 1 base failures, 1 flaky \|/);
  assert.match(text, /\| Claude test tokens \| 3\.0k \| 2 of 3 runs measured \|/);
  assert.match(text, /\| scope today \| 7 of 20 unit test files; PR tests picked: 2 of 4 \| 2 of 3 runs measured \|/);
});

/** Calls main and gives { code, out, err }. */
const callMain = (argv) => {
  const out = [], err = [];
  const code = main(argv, { log: (s) => out.push(s), error: (s) => err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
};

test('main --json: a run with a report and a sort result but no log', (t) => {
  const repo = gitRepo(t, { 'a.txt': 'a\n' });
  const runs = folder(t, {
    [`${SLUG}.md`]: REPORT,
    [`${SLUG}-codex-test.txt`]: '## Test runs\n- failed: test/a.test.mjs — in the change\n- flaky: test/f.test.mjs — passed alone\n',
  });
  const r = callMain(['--run', `${SLUG}:5`, '--repo', repo, '--runs-dir', runs, '--projects-dir', folder(t), '--codex-dir', folder(t), '--json']);
  assert.equal(r.code, 0, r.err);
  const { runs: recs, totals } = JSON.parse(r.out);
  const rec = recs[0];
  assert.deepEqual(rec.claude, { reason: 'no run log' });
  assert.deepEqual(rec.codex, { reason: 'no run log' });
  assert.ok(rec.scope.reason.length > 0, 'the scope part has the git reason');
  assert.equal(rec.sort.failed, 1);
  assert.equal(rec.sort.flaky, 1);
  assert.equal(rec.sort.inDiff, null);
  assert.deepEqual(rec.fallbacks, ['tests failing', 'codex out of quota']);
  assert.equal(totals.claudeTokens.runs, 0);
  assert.equal(totals.claudeTokens.of, 1);
  // the output holds no absolute path
  assert.ok(!r.out.includes(repo) && !r.out.includes(runs), 'a temp path in the output');
  const md = callMain(['--run', `${SLUG}:5`, '--repo', repo, '--runs-dir', runs, '--projects-dir', folder(t), '--codex-dir', folder(t)]);
  assert.match(md.out, /\| Claude test tokens \| n\/a \| 0 of 1 runs measured \|/);
  assert.match(md.out, /\| Claude test \| n\/a: no run log \|/);
});

test('main: a slug with no report exits 1; a bad argument exits 2', (t) => {
  const repo = gitRepo(t, { 'a.txt': 'a\n' });
  const r = callMain(['--run', `${SLUG}:5`, '--repo', repo, '--runs-dir', folder(t), '--projects-dir', folder(t), '--codex-dir', folder(t), '--json']);
  assert.equal(r.code, 1);
  assert.deepEqual(JSON.parse(r.out).runs[0].fallbacks, { reason: 'no report' });
  const bad = callMain(['--run', 'nope:1']);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /^usage:/);
});

test('main --json: the Codex rollouts of a run are summed, a rollout with no token_count is partial', (t) => {
  const repo = gitRepo(t, { 'a.txt': 'a\n' });
  const wt = path.join(os.tmpdir(), 'wt-sample-main');
  const report = `# Auto-pipeline run\n- **Launched**: 2026-01-01 10:00:00\n- **Worktree**: \`${wt}\`\n## Timeline\n`;
  const log = jsonl([{ ...init('sess-test-1', 0), timestamp: localIso(10, 1) }, asst('sess-test-1', 'm1', 1, usage(10, 0, 0, 1)), result('sess-test-1', 2, 0.1)]);
  const runs = folder(t, { [`${SLUG}.md`]: report, [`${SLUG}.log`]: log });
  const logTime = new Date(2026, 0, 1, 12, 0);
  utimesSync(path.join(runs, `${SLUG}.log`), logTime, logTime);
  const codexDir = folder(t);
  const day = dayDir(codexDir);
  mkdirSync(day, { recursive: true });
  writeFileSync(path.join(day, 'r1.jsonl'), rollout(wt, localIso(10, 30), 'pipeline-test'));
  writeFileSync(path.join(day, 'r2.jsonl'), rollout(wt, localIso(11, 0), 'pipeline-test', false));
  const r = callMain(['--run', `${SLUG}:5`, '--repo', repo, '--runs-dir', runs, '--projects-dir', folder(t), '--codex-dir', codexDir, '--json']);
  assert.equal(r.code, 0, r.err);
  const x = JSON.parse(r.out).runs[0].codex;
  assert.equal(x.rollouts, 2);
  assert.equal(x.rolloutsUnmeasured, 1);
  assert.equal(x.note, 'partial: 1 of 2 rollouts not measured');
  assert.equal(x.calls, 3);
  assert.equal(x.waits, 2);
  assert.equal(x.input, 160);
  assert.equal(x.cached, 90);
  assert.equal(x.waitInput, 100);
  assert.equal(x.waitsUnmeasured, 1);
  assert.ok(!r.out.includes(wt), 'the worktree path in the output');
  // a partial run is named in the totals, so the total does not look complete
  const totals = JSON.parse(r.out).totals;
  assert.equal(totals.codexTokens.runs, 1);
  assert.equal(totals.codexTokens.partial, 1);
  assert.equal(totals.codexWaitInput.partial, 1);
  assert.equal(totals.codexCalls.partial, 0);
  const md = callMain(['--run', `${SLUG}:5`, '--repo', repo, '--runs-dir', runs, '--projects-dir', folder(t), '--codex-dir', codexDir]);
  assert.match(md.out, /\| Codex test tokens \| [^|]+ \| 1 of 1 runs, 1 partial \|/);
  assert.match(md.out, /\| Codex calls \| 3 \| 1 of 1 runs \|/);
  const multi = callMain(['--run', `${SLUG}:5`, '--run', '20260102-000000-missing-run:6', '--repo', repo, '--runs-dir', runs, '--projects-dir', folder(t), '--codex-dir', codexDir, '--json']);
  assert.equal(multi.code, 1);
  const multiTotals = JSON.parse(multi.out).totals;
  assert.deepEqual(multiTotals.codexTokens, { value: 180, runs: 1, of: 2, partial: 1 });
  assert.deepEqual(multiTotals.codexCalls, { value: 3, runs: 1, of: 2, partial: 0 });
});

test('main --json: no absolute path from a sort line or a fallback reason reaches the output', (t) => {
  const repo = gitRepo(t, { 'a.txt': 'a\n' });
  const wt = path.join(os.tmpdir(), 'wt-sample-paths');
  const home = os.homedir();
  const report = `# Auto-pipeline run\n- **Worktree**: \`${wt}\`\n## Timeline\n- 10:00:00 — test engine: codex → claude (sort failed in ${wt}/x)\n`;
  const result = `## Test runs\n- failed: ${wt}/test/a.test.mjs — in the change\n- failed: ${home}/elsewhere/b.test.mjs — sort exit 2: no file\n`;
  const runs = folder(t, { [`${SLUG}.md`]: report, [`${SLUG}-codex-test.txt`]: result });
  const r = callMain(['--run', `${SLUG}:5`, '--repo', repo, '--runs-dir', runs, '--projects-dir', folder(t), '--codex-dir', folder(t), '--json']);
  assert.equal(r.code, 0, r.err);
  const rec = JSON.parse(r.out).runs[0];
  assert.deepEqual(rec.sort.files, ['test/a.test.mjs', '<home>/elsewhere/b.test.mjs']);
  assert.deepEqual(rec.fallbacks, ['sort failed in <worktree>/x']);
  assert.ok(!r.out.includes(wt) && !r.out.includes(home + '/'), 'an absolute path in the output');
});

test('main --json: an absolute path outside the known folders becomes <path>; a non-ASCII file of the diff counts in the diff', (t) => {
  const repo = gitRepo(t, { 'a.txt': 'a\n' });
  git(repo, 'checkout', '-q', '-b', 'feature');
  mkdirSync(path.join(repo, 'test'), { recursive: true });
  writeFileSync(path.join(repo, 'test', 'č.test.mjs'), 'export {};\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'feature work');
  git(repo, 'checkout', '-q', 'main');
  git(repo, 'merge', '-q', '--no-ff', '-m', 'Merge pull request #5 from x/y', 'feature');
  const report = '# Auto-pipeline run\n## Timeline\n- 10:00:00 — test engine: codex → claude (sort failed in /opt/sample-elsewhere/x)\n';
  const result = '## Test runs\n- failed: test/č.test.mjs — in the change\n- failed: /opt/sample-elsewhere/c.test.mjs — sort exit 2: no file\n';
  const runs = folder(t, { [`${SLUG}.md`]: report, [`${SLUG}-codex-test.txt`]: result });
  const r = callMain(['--run', `${SLUG}:5`, '--repo', repo, '--runs-dir', runs, '--projects-dir', folder(t), '--codex-dir', folder(t), '--ref', 'main', '--json']);
  assert.equal(r.code, 0, r.err);
  const rec = JSON.parse(r.out).runs[0];
  assert.deepEqual(rec.sort.files, ['test/č.test.mjs', '<path>']);
  assert.deepEqual(rec.fallbacks, ['sort failed in <path>']);
  assert.equal(rec.sort.inDiff, 1);
  assert.ok(!r.out.includes('/opt/sample-elsewhere'), 'an absolute path in the output');
});

// ---------- the import graph of the new files

test('graph: the new files link only to the files they import', () => {
  const list = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter((s) => s !== '');
  const scriptRel = path.relative(ROOT, SCRIPT).split(path.sep).join('/');
  const testRel = path.relative(ROOT, fileURLToPath(import.meta.url)).split(path.sep).join('/');
  assert.ok(list.includes(scriptRel) && list.includes(testRel), 'the new files are in the list');
  // the script's own imports, read from its text, so this test names no other file
  const scriptImports = [...readFileSync(SCRIPT, 'utf8').matchAll(/^import .* from '(\.\.?\/[^']+)';$/gm)]
    .map((m) => path.posix.normalize(path.posix.join(path.posix.dirname(scriptRel), m[1])));
  assert.equal(scriptImports.length, 2);
  const allowed = new Map([[scriptRel, new Set([...scriptImports, scriptRel])], [testRel, new Set([scriptRel, testRel, ...scriptImports])]]);
  const bad = [];
  for (const [target, importers] of importGraph(ROOT, list)) {
    for (const [from, ok] of allowed) if (importers.has(from) && !ok.has(target)) bad.push(`${from} -> ${target}`);
  }
  assert.deepEqual(bad, []);
});
