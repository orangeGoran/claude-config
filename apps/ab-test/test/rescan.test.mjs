import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { listStages, rescanStage } from '../rescan.mjs';
import { folder } from './ab-helpers.mjs';

// a Codex event stream: one completed command item per command
const codexLog = (commands) => commands.map((command, i) => JSON.stringify({ type: 'item.completed', item: { id: `i${i}`, type: 'command_execution', command } })).join('\n') + '\n';
// a Claude stream-json log: one Bash call per command
const claudeLog = (commands) => [
  { type: 'system', subtype: 'init', session_id: 's-1', model: 'claude-test-1' },
  ...commands.map((command, i) => ({ type: 'assistant', message: { id: `m${i}`, content: [{ type: 'tool_use', id: `t${i}`, name: 'Bash', input: { command } }] } })),
  { type: 'result', is_error: false, session_id: 's-1' },
].map((o) => JSON.stringify(o)).join('\n') + '\n';

const OLD_LEAK = { suspect: true, lines: ['Bash (path outside the tree): {"command":"/bin/zsh -lc ..."}'] };
const HEREDOC = "/bin/zsh -lc \"cat > src/a.mjs <<'EOF'\nimport x from '../../lib/x.mjs';\nEOF\"";

/** A made-up sandbox: ticket.json, runs/x-1 (Codex), reviews/x-1-codex, reviews/b-1-claude, a .try folder, runs/a-1 and runs/b-1. */
function stageSandbox(t) {
  const dir = folder(t);
  const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
  const metrics = (engine, leak) => JSON.stringify({ v: 1, ticket: 9001, pr: 42, status: 'done', stage: 'x', engine, activeMin: 7, leak }, null, 2) + '\n';
  put('ticket.json', JSON.stringify({ number: 9001, pr: 42, title: 'Ana Example adds a button' }));
  mkdirSync(path.join(dir, 'runs/x-1/tree/src'), { recursive: true });
  put('runs/x-1/metrics.json', metrics('codex', OLD_LEAK));
  put('runs/x-1/codex.jsonl', codexLog([HEREDOC, '/bin/zsh -lc "npm test"']));
  mkdirSync(path.join(dir, 'reviews/x-1-codex/code'), { recursive: true });
  put('reviews/x-1-codex/metrics.json', metrics('codex', OLD_LEAK));
  put('reviews/x-1-codex/codex.jsonl', codexLog(["/bin/zsh -lc \"sed -n '1,5p' ../change.patch\""]));
  put('reviews/b-1-claude/metrics.json', metrics('claude', { suspect: false, lines: [] }));
  put('reviews/b-1-claude/log.jsonl', claudeLog(['cat ../../../ticket.json']));
  mkdirSync(path.join(dir, 'reviews/x-1-codex.try-1'), { recursive: true });
  mkdirSync(path.join(dir, 'runs/a-1'), { recursive: true });
  mkdirSync(path.join(dir, 'runs/b-1'), { recursive: true });
  return { dir, file: (name) => path.join(dir, name, 'metrics.json') };
}
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

test('listStages gives the runs, then the reviews and rechecks, and leaves out .try, A and B folders', (t) => {
  const { dir } = stageSandbox(t);
  mkdirSync(path.join(dir, 'runs/x-10'), { recursive: true });
  mkdirSync(path.join(dir, 'runs/x-2'), { recursive: true });
  mkdirSync(path.join(dir, 'rechecks/c1-1-codex'), { recursive: true });
  assert.deepEqual(listStages(dir), ['runs/x-1', 'runs/x-2', 'runs/x-10', 'reviews/b-1-claude', 'reviews/x-1-codex', 'rechecks/c1-1-codex']);
  assert.deepEqual(listStages(folder(t)), []);
});

test('rescanStage clears a zsh -lc heredoc write of a Codex run, keeps every other key and the first leakBefore', (t) => {
  const { dir, file } = stageSandbox(t);
  const before = readJson(file('runs/x-1'));
  const out = rescanStage({ dir, name: 'runs/x-1', repo: null });
  assert.deepEqual(out, { name: 'runs/x-1', leak: { suspect: false, lines: [] }, leakBefore: OLD_LEAK });
  const m = readJson(file('runs/x-1'));
  const { leak, leakBefore, ...rest } = m;
  const { leak: oldLeak, ...oldRest } = before;
  assert.deepEqual(rest, oldRest);
  assert.deepEqual(leakBefore, OLD_LEAK);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  // a second rescan keeps the first old value
  rescanStage({ dir, name: 'runs/x-1', repo: null });
  assert.deepEqual(readJson(file('runs/x-1')).leakBefore, OLD_LEAK);
  // a Codex review: a read of its own input from code/ is not a hit
  assert.deepEqual(rescanStage({ dir, name: 'reviews/x-1-codex', repo: null }).leak, { suspect: false, lines: [] });
});

test('rescanStage with extra flags a Codex stage that read an extra path; with no extra it does not', (t) => {
  const { dir } = stageSandbox(t);
  const deny = '/tmp/ab-deny-target-api';
  writeFileSync(path.join(dir, 'runs/x-1/codex.jsonl'), codexLog([`/bin/zsh -lc "cat ${deny}/secrets.txt"`]));
  assert.equal(rescanStage({ dir, name: 'runs/x-1', repo: null, extra: [deny] }).leak.suspect, true);
  assert.equal(rescanStage({ dir, name: 'runs/x-1', repo: null }).leak.suspect, false);
});

test('rescanStage of a Claude review reads log.jsonl', (t) => {
  const { dir, file } = stageSandbox(t);
  const out = rescanStage({ dir, name: 'reviews/b-1-claude', repo: null });
  assert.equal(out.leak.suspect, true);
  assert.match(out.leak.lines[0], /^Bash \(path outside the tree\): .*ticket\.json/);
  assert.deepEqual(readJson(file('reviews/b-1-claude')).leakBefore, { suspect: false, lines: [] });
});

test('rescanStage with no metrics, no engine or no log throws with missing and frees the lock', (t) => {
  const { dir, file } = stageSandbox(t);
  mkdirSync(path.join(dir, 'runs/x-2'), { recursive: true });
  assert.throws(() => rescanStage({ dir, name: 'runs/x-2', repo: null }), (e) => e.message === 'runs/x-2 has no metrics.json' && e.refused === true && e.missing === true);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  writeFileSync(file('runs/x-2'), JSON.stringify({ v: 1, status: 'done' }));
  assert.throws(() => rescanStage({ dir, name: 'runs/x-2', repo: null }), (e) => e.message === 'runs/x-2 has no engine' && e.missing === true);
  writeFileSync(file('runs/x-2'), JSON.stringify({ v: 1, status: 'done', engine: 'codex' }));
  assert.throws(() => rescanStage({ dir, name: 'runs/x-2', repo: null }), (e) => e.message === 'runs/x-2 has no codex.jsonl' && e.missing === true);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
});

test('rescanStage refuses a sandbox that another live process holds and leaves metrics.json unchanged', (t) => {
  const { dir, file } = stageSandbox(t);
  const lock = JSON.stringify({ pid: process.ppid, start: 1, run: 'x-9' });
  writeFileSync(path.join(dir, '.lock'), lock);
  const before = readFileSync(file('runs/x-1'), 'utf8');
  assert.throws(() => rescanStage({ dir, name: 'runs/x-1', repo: null }), (e) => e.refused === true && e.missing === false && /sandbox busy: x-9/.test(e.message));
  assert.equal(readFileSync(file('runs/x-1'), 'utf8'), before);
  assert.equal(readFileSync(path.join(dir, '.lock'), 'utf8'), lock);
});
