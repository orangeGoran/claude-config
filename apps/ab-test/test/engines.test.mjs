// Tests of engines.mjs: the Codex config, home, arguments and usage readers, the Claude stage arguments and the answer
// checks. Made-up data only ("Ana Example", ticket 9001); they never start the real claude or codex.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { authLinkOk, checkCoverage, checkShape, claudeStageArgs, codexArgs, codexDefaults, codexLoadedAgents,
  codexRolloutUsage, codexToolUses, codexUsage, coverageOk, coverageText, makeCodexHome, SCHEMAS, structuredAnswer } from '../engines.mjs';
import { claudeArgs, DENY } from '../side-b.mjs';
import { AGENTS_TEXT } from '../side-a.mjs';
import { folder } from './ab-helpers.mjs';

const jsonl = (lines) => lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
const iso = (ms) => new Date(ms).toISOString();
const countLine = (ms, total) => ({ timestamp: iso(ms), type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: total } } } });

/** Writes a rollout file below `<codexHome>/sessions/2026/12/18/`. */
const writeRollout = (codexHome, name, lines) => {
  const d = path.join(codexHome, 'sessions', '2026', '12', '18');
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, name), jsonl(lines));
};

test('SCHEMAS names the 8 schema files, and each exists', () => {
  assert.deepEqual(Object.keys(SCHEMAS).sort(), ['acceptance', 'confirm', 'findings', 'judge2', 'recheck', 'requirements', 'triage', 'wording']);
  for (const p of Object.values(SCHEMAS)) assert.ok(existsSync(p), p);
});

test('codexDefaults reads the model and the effort, and gives null for a missing key or file', (t) => {
  const home = folder(t);
  mkdirSync(path.join(home, '.codex'));
  writeFileSync(path.join(home, '.codex', 'config.toml'), 'model = "fake-model-1"\nmodel_reasoning_effort = "high"\n[profiles.x]\nname = "Ana Example"\n');
  assert.deepEqual(codexDefaults(home), { model: 'fake-model-1', effort: 'high' });
  writeFileSync(path.join(home, '.codex', 'config.toml'), 'model = "fake-model-1"\n');
  assert.deepEqual(codexDefaults(home), { model: 'fake-model-1', effort: null });
  assert.deepEqual(codexDefaults(folder(t)), { model: null, effort: null });
});

test('makeCodexHome makes only the auth link, and authLinkOk turns false when the link becomes a file or points elsewhere', (t) => {
  const real = folder(t), dir = folder(t);
  mkdirSync(path.join(real, '.codex'));
  writeFileSync(path.join(real, '.codex', 'auth.json'), '{"token":"sk-test-0000"}');
  const home = makeCodexHome(dir, real);
  assert.equal(home, path.join(dir, 'codex-home'));
  assert.deepEqual(readdirSync(home), ['auth.json']);
  assert.ok(lstatSync(path.join(home, 'auth.json')).isSymbolicLink());
  assert.equal(authLinkOk(home, real), true);
  assert.equal(authLinkOk(home, folder(t)), false, 'a link to another home is not the real login');
  rmSync(path.join(home, 'auth.json'));
  writeFileSync(path.join(home, 'auth.json'), '{"token":"sk-test-0000"}');
  assert.equal(authLinkOk(home, real), false);
  rmSync(path.join(home, 'auth.json'));
  assert.equal(authLinkOk(home, real), false, 'a missing link is not ok');
});

test('codexArgs of each mode holds its sandbox, no AGENTS.md, the model and (impl, fix) the pool folder', () => {
  const m = { model: 'fake-model-1', effort: 'high' };
  const hasPair = (a, x, y) => a.some((v, i) => v === x && a[i + 1] === y);
  const impl = codexArgs({ mode: 'impl', ...m, tree: '/tmp/ana/tree', poolDir: '/tmp/ana/pool' });
  assert.deepEqual(impl.slice(0, 3), ['exec', '-s', 'workspace-write']);
  assert.ok(hasPair(impl, '-C', '/tmp/ana/tree'));
  assert.ok(impl.includes('--json'));
  assert.equal(impl.at(-1), '-');
  const fix = codexArgs({ mode: 'fix', ...m, resume: 'thread-9001', poolDir: '/tmp/ana/pool' });
  assert.deepEqual(fix.slice(0, 3), ['exec', 'resume', 'thread-9001']);
  assert.ok(hasPair(fix, '-c', 'sandbox_mode="workspace-write"'));
  assert.ok(hasPair(fix, '-c', 'approval_policy="never"'));
  assert.ok(!fix.includes('-s'), 'codex exec resume has no -s flag');
  assert.equal(fix.at(-1), '-');
  const review = codexArgs({ mode: 'review', ...m });
  assert.ok(review.includes('--json'));
  assert.ok(!review.includes('workspace-write') && !review.some((a) => a.includes('writable_roots')), 'a review never gets a write sandbox');
  for (const a of [impl, fix, review]) {
    assert.ok(hasPair(a, '-c', 'project_doc_max_bytes=0'));
    assert.ok(hasPair(a, '-m', 'fake-model-1'));
    assert.ok(hasPair(a, '-c', 'model_reasoning_effort=high'));
  }
  for (const a of [impl, fix]) assert.ok(hasPair(a, '-c', 'sandbox_workspace_write.writable_roots=["/tmp/ana/pool"]'));
  assert.throws(() => codexArgs({ mode: 'fix', ...m }), /thread id/);
  assert.throws(() => codexArgs({ mode: 'other' }), /unknown mode/);
  assert.ok(!codexArgs({ mode: 'review' }).includes('-m'), 'no model gives no -m flag');
});

test('codexRolloutUsage gives the token delta after the start and the active minutes of the line times', (t) => {
  const home = folder(t);
  const start = Date.parse('2026-12-18T10:00:00Z');
  writeRollout(home, 'rollout-a.jsonl', [
    { timestamp: iso(start - 60000), type: 'session_meta', payload: { cwd: '/tmp/ana' } },
    countLine(start - 30000, 100),
    { timestamp: iso(start + 1000), type: 'event_msg', payload: { type: 'user_message', message: 'fix it' } },
    countLine(start + 4 * 60000, 200),
    countLine(start + 5 * 60000 + 1000, 250),
  ]);
  const u = codexRolloutUsage({ codexHome: home, startMs: start });
  assert.equal(u.total, 150);
  assert.equal(u.activeMin, 5);
  // a second file of the same session adds its own delta (0 before the start)
  writeRollout(home, 'rollout-b.jsonl', [countLine(start + 6 * 60000 + 1000, 40)]);
  assert.equal(codexRolloutUsage({ codexHome: home, startMs: start }).total, 190);
  // no line after the start: not measured
  assert.deepEqual(codexRolloutUsage({ codexHome: home, startMs: start + 3600000 }), { total: null, activeMin: null });
  assert.equal(codexRolloutUsage({ codexHome: folder(t), startMs: start }).total, null);
});

test('codexUsage reads the thread id and the last turn.completed usage', () => {
  const text = jsonl([
    { type: 'thread.started', thread_id: 'thread-9001' },
    { type: 'turn.completed', usage: { input_tokens: 10, cached_input_tokens: 5, output_tokens: 2 } },
    { type: 'turn.completed', usage: { input_tokens: 30, cached_input_tokens: 20, output_tokens: 7 } },
  ]) + 'not json\n';
  assert.deepEqual(codexUsage(text), { threadId: 'thread-9001', total: 37 });
  assert.deepEqual(codexUsage(''), { threadId: null, total: null });
});

test('codexToolUses gives one Bash use per completed command item', () => {
  const text = jsonl([
    { type: 'item.started', item: { type: 'command_execution', command: 'ls' } },
    { type: 'item.completed', item: { type: 'command_execution', command: 'cat ../../judge/review-b-1.json' } },
    { type: 'item.completed', item: { type: 'agent_message', text: 'done' } },
    { type: 'item.completed', item: { type: 'command_execution', command: 'git diff' } },
  ]);
  assert.deepEqual(codexToolUses(text), [
    { name: 'Bash', input: { command: 'cat ../../judge/review-b-1.json' } },
    { name: 'Bash', input: { command: 'git diff' } },
  ]);
});

test('codexLoadedAgents is true only for a rollout whose user message starts with the AGENTS.md text', (t) => {
  const home = folder(t);
  writeRollout(home, 'rollout-a.jsonl', [
    { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Implement this plan' }] } },
  ]);
  assert.equal(codexLoadedAgents(home), false);
  writeRollout(home, 'rollout-b.jsonl', [
    { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `${AGENTS_TEXT}/tmp/ana\n\nrules` }] } },
  ]);
  assert.equal(codexLoadedAgents(home), true);
  assert.equal(codexLoadedAgents(folder(t)), false);
});

test('claudeStageArgs readonly cannot edit, keeps the DENY rules and adds the schema', () => {
  const repo = '/tmp/ana/repo', sandbox = '/tmp/ana/9001';
  const base = claudeArgs({ model: 'fake-claude', repo, sandbox });
  const a = claudeStageArgs({ base, mode: 'readonly', schemaText: '{"type":"object"}' });
  assert.ok(!a.includes('acceptEdits'));
  const pm = a.indexOf('--permission-mode');
  assert.deepEqual(a.slice(pm, pm + 4), ['--permission-mode', 'default', '--permission-prompts', 'none']);
  const al = a.indexOf('--allowedTools');
  assert.deepEqual(a.slice(al, al + 4), ['--allowedTools', 'Read', 'Glob', 'Grep']);
  assert.ok(!a.slice(al + 1, a.indexOf('--disallowedTools')).includes('Edit'));
  const deny = a.slice(a.indexOf('--disallowedTools') + 1, a.indexOf('--json-schema'));
  for (const tool of ['Edit', 'Write', 'NotebookEdit', 'Bash']) assert.ok(deny.includes(tool), tool);
  for (const rule of DENY(repo, sandbox)) assert.ok(deny.includes(rule), rule);
  assert.equal(a[a.indexOf('--json-schema') + 1], '{"type":"object"}');
  assert.ok(a.includes('--strict-mcp-config') && a.includes('fake-claude'));
  assert.ok(!a.includes('--resume'));
});

test('claudeStageArgs fix resumes a fork, keeps acceptEdits and adds the denyMore rules', () => {
  const base = claudeArgs({ model: null, repo: '/tmp/ana/repo', sandbox: '/tmp/ana/9001' });
  const more = ['Edit(//tmp/ana/9001/runs/c3-1/**)', 'Write(//tmp/ana/9001/runs/c3-1/**)'];
  const a = claudeStageArgs({ base, mode: 'fix', resume: 'sess-9001', denyMore: more });
  assert.ok(a.includes('acceptEdits'));
  const r = a.indexOf('--resume');
  assert.deepEqual(a.slice(r, r + 3), ['--resume', 'sess-9001', '--fork-session']);
  const deny = a.slice(a.indexOf('--disallowedTools') + 1, r);
  for (const rule of more) assert.ok(deny.includes(rule), rule);
  assert.ok(!deny.includes('Edit'), 'a fix may edit its own tree');
  assert.throws(() => claudeStageArgs({ base, mode: 'fix' }), /session id/);
});

test('structuredAnswer takes structured_output, then the JSON in result, else null', () => {
  const answer = { findings: [] };
  assert.deepEqual(structuredAnswer(jsonl([{ type: 'system', subtype: 'init' }, { type: 'result', structured_output: answer, result: 'x' }])), answer);
  assert.deepEqual(structuredAnswer(jsonl([{ type: 'result', result: 'Here it is: {"findings": [{"a": 1}]} done.' }])), { findings: [{ a: 1 }] });
  assert.deepEqual(structuredAnswer(jsonl([{ type: 'result', result: '{"a":1}' }, { type: 'result', result: '{"b":2}' }])), { b: 2 }, 'the last result line');
  assert.equal(structuredAnswer(jsonl([{ type: 'result', result: 'no json' }])), null);
  assert.equal(structuredAnswer(''), null);
});

test('checkShape accepts a right answer and rejects a wrong severity, a missing key and an unknown key', () => {
  const f = { severity: 'high', kind: 'bug', file: 'src/a.mjs', line: null, title: 'Ana Example breaks', detail: 'x' };
  assert.deepEqual(checkShape({ findings: [f] }, 'findings'), []);
  assert.deepEqual(checkShape({ findings: [{ ...f, line: 3 }] }, 'findings'), []);
  assert.match(checkShape({ findings: [{ ...f, severity: 'urgent' }] }, 'findings').join(), /severity/);
  const { detail, ...noDetail } = f;
  assert.match(checkShape({ findings: [noDetail] }, 'findings').join(), /detail: missing/);
  assert.match(checkShape({ findings: [], extra: 1 }, 'findings').join(), /unknown key/);
  assert.match(checkShape({ findings: [{ ...f, line: 1.5 }] }, 'findings').join(), /line/);
  assert.match(checkShape(null, 'findings').join(), /not object/);
  assert.deepEqual(checkShape({ items: [{ id: 'F1', status: 'fixed', note: '' }], newFindings: [] }, 'recheck'), []);
  assert.match(checkShape({ items: [{ id: 'F1', status: 'done', note: '' }], newFindings: [] }, 'recheck').join(), /status/);
  assert.deepEqual(checkShape({ items: [{ index: 0, verdict: 'confirmed', file: 'a', quote: 'b', why: 'c' }] }, 'confirm'), []);
  assert.throws(() => checkShape({}, 'other'), /unknown schema/);
});

test('checkCoverage reports a missing, a repeated and an unknown id', () => {
  const judge = { requirements: [{ id: 'R1' }, { id: 'R1' }, { id: 'R9' }] };
  const c = checkCoverage(judge, 'judge', ['R1', 'R2']);
  assert.deepEqual(c, { missing: ['R2'], repeated: ['R1'], unknown: ['R9'] });
  assert.equal(coverageOk(c), false);
  assert.equal(coverageText(c), 'missing R2, repeated R1, unknown R9');
  assert.equal(coverageOk(checkCoverage({ items: [{ id: 'F2' }, { id: 'F1' }] }, 'recheck', ['F1', 'F2'])), true);
  assert.deepEqual(checkCoverage({ items: [{ index: 0 }] }, 'confirm', [0, 1]).missing, [1]);
  assert.throws(() => checkCoverage({}, 'other', []), /unknown kind/);
});

test('acceptance: a missing R3 is missing, a repeat of R1 in 2 files is fine, R99 is unknown', () => {
  const ids = ['R1', 'R2', 'R3'];
  const answer = {
    files: [{ folder: 'apps/ab-test/test', suffix: '.test.mjs', text: 'x', covers: ['R1', 'R2'] }, { folder: 'apps/ab-test/test', suffix: '.test.mjs', text: 'y', covers: ['R1'] }],
    untestable: [],
  };
  assert.deepEqual(checkShape(answer, 'acceptance'), []);
  assert.match(checkShape({ files: [{ folder: 'test', text: 'x', covers: ['R1'] }], untestable: [] }, 'acceptance').join(), /suffix: missing/);
  assert.deepEqual(checkCoverage(answer, 'acceptance', ids), { missing: ['R3'], repeated: [], unknown: [] });
  const full = { ...answer, untestable: [{ id: 'R3', why: 'no name in the plan' }] };
  assert.equal(coverageOk(checkCoverage(full, 'acceptance', ids)), true);
  const extra = { ...full, files: [...full.files, { folder: 'test', suffix: '.test.mjs', text: 'z', covers: ['R99'] }] };
  assert.deepEqual(checkCoverage(extra, 'acceptance', ids).unknown, ['R99']);
  assert.match(checkShape({ files: [{ folder: 'test', suffix: '.test.mjs', text: 'x' }], untestable: [] }, 'acceptance').join(), /covers: missing/);
  assert.match(checkShape({ files: [], untestable: [], note: 1 }, 'acceptance').join(), /unknown key/);
});

test('triage: a repeated index fails the coverage, a wrong verdict fails the shape', () => {
  const item = { index: 0, verdict: 'a-defect', planQuote: 'p', testQuote: 't', file: 'src/a.mjs', codeQuote: 'c', why: 'w' };
  assert.deepEqual(checkShape({ items: [item, { ...item, index: 1, verdict: 'bad-test' }] }, 'triage'), []);
  const bad = { items: [item, { ...item, verdict: 'maybe' }] };
  assert.match(checkShape(bad, 'triage').join(), /verdict/);
  const c = checkCoverage(bad, 'triage', [0, 1]);
  assert.deepEqual(c, { missing: [1], repeated: [0], unknown: [] });
  assert.equal(coverageOk(c), false);
  assert.deepEqual(checkShape({ items: [{ ...item, verdict: 'wording-only' }] }, 'triage'), []);
});

test('wording: a full answer passes the shape; a missing resultQuote, the verdict maybe and a repeated index fail', () => {
  const item = { index: 1, verdict: 'wording-only', planQuote: 'p', testQuote: 't', file: 'docs/a.md', resultQuote: 'r', why: 'w' };
  assert.deepEqual(checkShape({ items: [item, { ...item, index: 2, verdict: 'real' }] }, 'wording'), []);
  const { resultQuote, ...noQuote } = item;
  assert.match(checkShape({ items: [noQuote] }, 'wording').join(), /resultQuote/);
  assert.match(checkShape({ items: [{ ...item, verdict: 'maybe' }] }, 'wording').join(), /verdict/);
  const c = checkCoverage({ items: [item, item] }, 'wording', [1, 2]);
  assert.deepEqual(c, { missing: [2], repeated: [1], unknown: [] });
});
