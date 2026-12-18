import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { scanLog, claudeUsage, promptCount, agentsReads, leakNeedles, leakScan, diffStat, buildMetrics, writeMetrics, readPlan, BLIND_EXCLUDES, PROMPT_RULE } from '../metrics.mjs';
import { folder, git, fakeRepo } from './ab-helpers.mjs';

const mu = (input, output, cost) => ({ 'claude-test-1': { inputTokens: input, outputTokens: output, cacheReadInputTokens: 10, cacheCreationInputTokens: 5, costUSD: cost } });
const LOG = [
  { type: 'system', subtype: 'init', session_id: 's-1', model: 'claude-test-1' },
  { type: 'assistant', session_id: 's-1', parent_tool_use_id: null, message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }] } },
  { type: 'user', session_id: 's-1', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: 'fail' }] } },
  { type: 'assistant', session_id: 's-1', parent_tool_use_id: 'task-1', message: { id: 'm2', content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'cat x' } }] } },
  { type: 'user', session_id: 's-1', parent_tool_use_id: 'task-1', message: { content: [{ type: 'tool_result', tool_use_id: 't2', is_error: true, content: 'no x' }] } },
  { type: 'result', is_error: false, session_id: 's-1', total_cost_usd: 0.3, model_usage_since_last_result: mu(100, 20, 0.3) },
  { type: 'result', is_error: true, session_id: 's-1', total_cost_usd: 0.5, model_usage_since_last_result: mu(50, 10, 0.2) },
].map((o) => JSON.stringify(o)).join('\n');

test('scanLog counts the tool errors (also of a subagent), the results and the models', () => {
  const s = scanLog(LOG);
  assert.equal(s.toolErrors, 2);
  assert.equal(s.results.length, 2);
  assert.deepEqual(s.models, ['claude-test-1']);
  assert.deepEqual(s.toolUses.map((u) => u.input.command), ['npm test', 'cat x']);
});

test('claudeUsage sums the tokens of both result lines and the model usage cost', (t) => {
  const u = claudeUsage(LOG, folder(t));
  assert.deepEqual(u.tokens, { input: 150, cacheWrite: 10, cacheRead: 20, output: 30 });
  assert.equal(u.total, 210);
  assert.equal(Math.round(u.cost * 100) / 100, 0.5);
  assert.equal(claudeUsage('{"type":"system","subtype":"init"}', folder(t)), null);
});

test('promptCount counts the Bash calls that are not read-only, plus one for edits', () => {
  const b = (command) => ({ name: 'Bash', input: { command } });
  const cases = { 'ls -la': 0, 'git status': 0, 'npm test': 1, 'cd x && ls': 1, 'ls && npm test': 1, 'cat a | sh': 1, lsof: 1 };
  for (const [cmd, n] of Object.entries(cases)) assert.equal(promptCount([b(cmd)]), n, cmd);
  assert.equal(promptCount([b('ls'), { name: 'Edit', input: {} }, { name: 'Write', input: {} }]), 1);
});

test('agentsReads counts the Reads of AGENTS.md files', () => {
  assert.equal(agentsReads([{ name: 'Read', input: { file_path: 'apps/x/AGENTS.md' } }, { name: 'Read', input: { file_path: 'README.md' } }]), 1);
});

test('leakScan flags the main checkout, other runs, ../.. paths and the PR number', (t) => {
  const repo = folder(t);
  const sandbox = '/tmp/ab/9001';
  const needles = leakNeedles({ repo, pr: 335, sandbox, own: 'b-2' });
  const hits = [
    { name: 'Bash', input: { command: `cat ${repo}/src/a.mjs` } },
    { name: 'Bash', input: { command: 'cat ../../runs/a-1/tree/x' } },
    { name: 'Read', input: { file_path: `${sandbox}/runs/b-1/tree/x` } },
    { name: 'Bash', input: { command: 'cat ../../x' } },
    { name: 'Bash', input: { command: 'echo see #335' } },
    { name: 'Bash', input: { command: `cat ${sandbox}/ticket.json` } },
    // each of these matches one needle only: the other run, pull/<pr>, pr view <pr>
    { name: 'Bash', input: { command: 'cat runs/a-1/tree/x' } },
    { name: 'Bash', input: { command: 'open https://example.test/pull/335' } },
    { name: 'Bash', input: { command: 'gh pr view 335' } },
  ];
  for (const h of hits) assert.equal(leakScan([h], needles).suspect, true, JSON.stringify(h));
  const clean = [
    { name: 'Read', input: { file_path: `${sandbox}/runs/b-2/tree/apps/x.mjs` } },
    { name: 'Write', input: { file_path: 'a.mjs', content: "import '../../core/x.mjs';" } },
    { name: 'Bash', input: { command: 'echo #3350' } },
  ];
  assert.deepEqual(leakScan(clean, needles), { suspect: false, lines: [] });
  const r = leakScan(hits, needles);
  assert.equal(r.lines.length, 9);
  assert.match(r.lines[0], /^Bash: \{"command":"cat /);
});

test('leakScan flags a path of another worktree of the main checkout', (t) => {
  const repo = folder(t);
  const wt = folder(t);
  const needles = leakNeedles({ repo, pr: 335, sandbox: '/tmp/ab/9001', own: 'b-2', others: [wt] });
  assert.equal(leakScan([{ name: 'Read', input: { file_path: `${wt}/apps/x.mjs` } }], needles).suspect, true);
  assert.equal(leakScan([{ name: 'Bash', input: { command: `cat ${wt}/apps/x.mjs` } }], needles).suspect, true);
  // a longer folder name that only starts with the worktree path is not a hit
  assert.equal(leakScan([{ name: 'Bash', input: { command: `ls ${wt}-other` } }], needles).suspect, false);
  // without others, the same read is not flagged
  const plain = leakNeedles({ repo, pr: 335, sandbox: '/tmp/ab/9001', own: 'b-2' });
  assert.equal(leakScan([{ name: 'Read', input: { file_path: `${wt}/apps/x.mjs` } }], plain).suspect, false);
});

test('diffStat counts an added, a changed and a binary file', (t) => {
  const dir = folder(t);
  git(dir, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(dir, 'a.txt'), '1\n2\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'a');
  const from = git(dir, 'rev-parse', 'HEAD');
  writeFileSync(path.join(dir, 'a.txt'), '1\n3\n');
  writeFileSync(path.join(dir, 'b.txt'), 'x\ny\nz\n');
  writeFileSync(path.join(dir, 'c.bin'), Buffer.from([0, 1, 2, 0, 255]));
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'b');
  assert.deepEqual(diffStat(dir, from, 'HEAD'), { files: 3, added: 4, deleted: 1 });
});

test('writeMetrics writes v 1 with every field of the shape', (t) => {
  const dir = folder(t);
  const m = buildMetrics({ ticket: 9001, pr: 42, side: 'b', n: 1, base: 'abc', startedAt: 0, endedAt: 90000, status: 'done', logText: LOG,
    projectsDir: dir, needles: leakNeedles({ repo: dir, pr: 42, sandbox: dir, own: 'b-1' }), diff: { files: 1, added: 2, deleted: 0 }, resultCommit: 'def', notes: [] });
  const file = path.join(dir, 'metrics.json');
  writeMetrics(file, m);
  const back = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(Object.keys(back), ['v', 'ticket', 'pr', 'side', 'n', 'base', 'models', 'startedAt', 'endedAt', 'wallMin', 'status', 'claude', 'codex',
    'errors', 'interactions', 'load', 'diff', 'reads', 'leak', 'resultCommit', 'notes', 'plan', 'tests', 'split', 'quality', 'target', 'setup']);
  for (const k of ['plan', 'tests', 'split', 'quality', 'target', 'setup']) assert.equal(back[k], null, k);
  assert.equal(back.v, 1);
  assert.equal(back.wallMin, 1.5);
  assert.deepEqual(back.errors, { toolErrors: 2, resultErrors: 1, retries: 1 });
  assert.deepEqual(back.interactions, { count: 1, rule: PROMPT_RULE });
  assert.deepEqual(Object.keys(back.claude), ['tokens', 'total', 'cost']);
  assert.deepEqual(Object.keys(back.load), ['cpuSec', 'samples', 'missed', 'tickets', 'ticketCoreSec', 'workerJobs']);
  assert.equal(back.codex, null);
  assert.equal(back.quality, null);
});

test('buildMetrics keeps only the path and the sha of a plan', (t) => {
  const dir = folder(t);
  const m = buildMetrics({ ticket: 9001, pr: 42, side: 'b', n: 1, base: 'abc', startedAt: 0, endedAt: 1, status: 'done', logText: LOG,
    projectsDir: dir, needles: null, plan: { path: '.plans/x.md', text: '# Plan x\n', sha: 'f00' } });
  assert.deepEqual(m.plan, { path: '.plans/x.md', sha: 'f00' });
});

test('buildMetrics writes the target key and the setup result', (t) => {
  const dir = folder(t);
  const setup = { sec: 40.2, ok: true, cmd: 'pnpm install --frozen-lockfile', code: null, endedAt: 1000, signal: null };
  const m = buildMetrics({ ticket: 9001, pr: 9001, side: 'b', n: 1, base: 'abc', startedAt: 0, endedAt: 1, status: 'done', logText: LOG,
    projectsDir: dir, needles: null, target: 'web', setup });
  assert.equal(m.target, 'web');
  assert.deepEqual(m.setup, { sec: 40.2, ok: true, cmd: 'pnpm install --frozen-lockfile', endedAt: 1000 });
});

test('diffStat with BLIND_EXCLUDES leaves out the .plans files', (t) => {
  const r = fakeRepo(t);
  assert.deepEqual(BLIND_EXCLUDES, ['.plans', 'changelog.d']);
  const blind = diffStat(r.repo, r.base, r.merge, undefined, BLIND_EXCLUDES);
  assert.equal(blind.files, 2);
  assert.deepEqual(git(r.repo, 'diff', '--name-only', r.base, r.merge, '--', '.', ':!.plans', ':!changelog.d').split('\n').sort(), ['src/a.mjs', 'src/a.test.mjs']);
  // no excludes: the move of .plans/x.md (2 files: delete and add) and .plans/x-parent.md count too
  assert.equal(diffStat(r.repo, r.base, r.merge).files, 5);
});

test('readPlan gives the base text and its sha256, and throws for a path that is not in the base', (t) => {
  const r = fakeRepo(t);
  const p = readPlan({ repo: r.repo, base: r.base, file: '.plans/x.md' });
  assert.equal(p.path, '.plans/x.md');
  assert.equal(p.text, '# Plan x\n');
  assert.equal(p.sha, createHash('sha256').update('# Plan x\n').digest('hex'));
  assert.throws(() => readPlan({ repo: r.repo, base: r.base, file: '.plans/none.md' }),
    new RegExp(`^Error: plan \\.plans/none\\.md is not in the base commit ${r.base.slice(0, 8)}$`));
});
