// Tests of the insights ledger (apps/dashboard/insights.mjs) and its --migrate command.
// Every case works in a throwaway folder with made-up projects (demo-api, demo-web), made-up
// sessions and made-up costs. No case reads the real ~/.claude or matches a real run with pgrep.
//
//   node --test apps/dashboard/features/insights/insights.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import {
  mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, symlinkSync, utimesSync, statSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  runRecord, readLedger, syncLedger, takeLedgerLock, releaseLedgerLock, registryProjects, pgrepLive, DEFAULT_STALE_MS,
  isParentPlan, planCounts, planStamps, insightsRuns, runMinutes, runEta, ETA_MIN_RUNS, planUsage, liveRunUsage, chatTurnLine, appendChatTurn, insightsChats,
  sessionMessages, backfillSources, backfillChats, transcriptDir,
} from '../../insights.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'insights.mjs');
const SID = 'sess-demo-1';
const T = (min) => new Date(Date.UTC(2026, 10, 20, 10, 0) + min * 60000).toISOString();
const init = (sid = SID) => JSON.stringify({ type: 'system', subtype: 'init', session_id: sid, timestamp: T(0) });
const asst = ({ id, min, sid = SID, inp = 0, out = 0, tools = [] }) => JSON.stringify({
  type: 'assistant', session_id: sid, parent_tool_use_id: null, timestamp: T(min),
  message: { id, usage: { input_tokens: inp, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: out }, content: tools },
});
const skill = (name) => ({ type: 'tool_use', id: 'toolu-demo-s-' + name, name: 'Skill', input: { skill: name } });
const agentCall = (id) => ({ type: 'tool_use', id, name: 'Agent', input: { prompt: 'review' } });
const result = ({ min, sid = SID, cost, total, tok = null }) => JSON.stringify({
  type: 'result', session_id: sid, timestamp: T(min),
  ...(cost === undefined ? {} : { model_usage_since_last_result: { 'model-demo': {
    costUSD: cost, inputTokens: tok?.input ?? 0, cacheCreationInputTokens: tok?.cacheWrite ?? 0,
    cacheReadInputTokens: tok?.cacheRead ?? 0, outputTokens: tok?.output ?? 0 } } }),
  ...(total === undefined ? {} : { total_cost_usd: total }),
});
const joinLines = (lines) => lines.join('\n') + '\n';

// two phases, two result lines: 2.5 + 1.25
const TOK1 = { input: 100, cacheWrite: 20, cacheRead: 300, output: 10 };
const TOK2 = { input: 50, cacheWrite: 5, cacheRead: 200, output: 5 };
const LOG_TWO = joinLines([
  init(),
  asst({ id: 'msg-1', min: 1, inp: 1000, out: 200, tools: [skill('skill-2-implement')] }),
  result({ min: 2, cost: 2.5, tok: TOK1 }),
  asst({ id: 'msg-2', min: 3, inp: 800, out: 100, tools: [skill('skill-3-test')] }),
  result({ min: 4, cost: 1.25, tok: TOK2 }),
]);
// a log whose test phase starts a subagent (toolu_demo1)
const LOG_AGENT = (sid = SID) => joinLines([
  init(sid),
  asst({ id: 'msg-a1-' + sid, sid, min: 1, inp: 1000, out: 100, tools: [skill('skill-2-implement')] }),
  asst({ id: 'msg-a2-' + sid, sid, min: 2, inp: 1000, out: 100 }),
  asst({ id: 'msg-a3-' + sid, sid, min: 3, inp: 1000, out: 100, tools: [skill('skill-3-test')] }),
  asst({ id: 'msg-a4-' + sid, sid, min: 4, inp: 1000, out: 100, tools: [agentCall('toolu_demo1')] }),
  result({ min: 5, sid, cost: 4 }),
]);
const transcript = (projectsDir, sid = SID) => {
  const dir = path.join(projectsDir, '-demo-folder', sid, 'subagents');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'agent-1.jsonl'), joinLines([1, 2].map((i) => JSON.stringify({
    type: 'assistant', message: { id: 'msg-sub-' + sid + '-' + i, usage: { input_tokens: 500000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100000 } },
  }))));
  writeFileSync(path.join(dir, 'agent-1.meta.json'), JSON.stringify({ toolUseId: 'toolu_demo1' }));
};
const LOG_ONE = (cost = 1.5) => joinLines([init(), asst({ id: 'msg-o1', min: 1, inp: 100, out: 10 }), result({ min: 2, cost })]);

const reportOf = ({ status = 'PR OPEN — https://example.test/o/r/pull/7', outcome = 'needs-you', mode = 'pr',
  launched = '2026-11-20 10:00:00', pr = 'https://example.test/o/r/pull/7' } = {}) => [
  '# Auto-pipeline run: demo',
  '',
  ...(mode === null ? [] : [`- **Mode**: ${mode} (to PR)`]),
  ...(outcome === null ? [] : [`- **Outcome**: ${outcome}`]),
  ...(launched === null ? [] : [`- **Launched**: ${launched}`]),
  '',
  ...(status === null ? [] : [`## Status: ${status}`]),
  '',
  ...(pr === null ? [] : [`PR: ${pr}`]),
  '',
].join('\n');

const SRC = { logSize: 100, logMtimeMs: Date.UTC(2026, 10, 20, 11, 0), reportSize: 50, reportMtimeMs: Date.UTC(2026, 10, 20, 11, 0) };
const tmpDir = () => realpathSync(mkdtempSync(path.join(os.tmpdir(), 'insights-test-')));
const sumCost = (phases) => Math.round(Object.values(phases).reduce((a, p) => a + p.cost, 0) * 100) / 100;
const lines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()) : []);

// a world: a ledger file and a subagent folder in a throwaway folder
const world = () => {
  const dir = tmpDir();
  return { dir, file: path.join(dir, 'dash', 'insights.jsonl'), projectsDir: path.join(dir, 'projects') };
};
const project = (w, name, sub = '') => {
  const autoRunsDir = path.join(w.dir, name + sub, '.plans', 'auto-runs');
  mkdirSync(autoRunsDir, { recursive: true });
  return { name, autoRunsDir };
};
const putRun = (proj, slug, { log = LOG_ONE(), report = reportOf() } = {}) => {
  writeFileSync(path.join(proj.autoRunsDir, slug + '.log'), log);
  if (report !== null) writeFileSync(path.join(proj.autoRunsDir, slug + '.md'), report);
};
const opts = (w, extra = {}) => ({ file: w.file, projectsDir: w.projectsDir, isLive: () => false, ...extra });

// ---------- runRecord ----------

test('syncLedger: a log that changes while it is read gives changing and no line', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    const logPath = path.join(p.autoRunsDir, 'run-a.log');
    // the run writes one more line while the ledger reads the log
    const readFile = (f, enc) => {
      const text = readFileSync(f, enc);
      if (f === logPath) appendFileSync(logPath, result({ min: 9, cost: 1 }) + '\n');
      return text;
    };
    const r = await syncLedger(opts(w, { projects: [p], readFile }));
    assert.equal(r.changing, 1);
    assert.equal(r.added, 0);
    assert.equal(lines(w.file).length, 0);
    assert.equal((await syncLedger(opts(w, { projects: [p] }))).added, 1, 'the next call adds it');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('runRecord: a phase with no wall minutes gives null minutes', () => {
  // assistant lines without timestamps: run-usage gives no wall minutes for the row
  const noTimes = joinLines([
    JSON.stringify({ type: 'system', subtype: 'init', session_id: SID }),
    JSON.stringify({ type: 'assistant', session_id: SID, parent_tool_use_id: null,
      message: { id: 'msg-nt', usage: { input_tokens: 10, output_tokens: 1 }, content: [skill('skill-2-implement')] } }),
    JSON.stringify({ type: 'result', session_id: SID, model_usage_since_last_result: { 'model-demo': { costUSD: 1 } } }),
  ]);
  const r = runRecord({ project: 'demo-api', slug: 'x', logText: noTimes, reportText: null, src: SRC, projectsDir: '/nonexistent' });
  assert.equal(r.cost, 1);
  assert.equal(r.phases.implement.wall, null);
  assert.equal(r.minutes, null, 'one null wall value makes the sum null');
});

test('runRecord: mtime-based reuse needs the same log size and change time', () => {
  const previous = runRecord({ project: 'demo-api', slug: 'x', logText: LOG_TWO, reportText: reportOf(), src: SRC, projectsDir: '/nonexistent' });
  const changed = runRecord({ project: 'demo-api', slug: 'x', logText: LOG_ONE(9), reportText: reportOf(), previous,
    src: { ...SRC, logMtimeMs: SRC.logMtimeMs + 1 }, projectsDir: '/nonexistent' });
  assert.equal(changed.cost, 9, 'a changed log is parsed again');
});

// ---------- the Insights page: plan counts and the run list ----------
test('isParentPlan: the looksRoadmap rule of plan-lanes.mjs', () => {
  assert.equal(isParentPlan('# Parent plan: Demo\n\nText.\n'), true);
  assert.equal(isParentPlan('# Demo work\n\n> **Master plan.** This file holds no implementation steps.\n\n## Plans\n'), true);
  assert.equal(isParentPlan('# Plan: Demo\n\n- **Parent**: .plans/x-parent.md\n\n## Goal\n'), false);
  assert.equal(isParentPlan('# Plan: Demo\n\n- **Base**: main\n\n## Goal\n\nThe parent file says Master plan. at the top.\n'), false,
    'a "Master plan." after the first ## heading does not count');
  assert.equal(isParentPlan(null), false);
  // a heading with "parent" counts only in the first 5 lines
  assert.equal(isParentPlan('# Plan: Demo\n\n- **Base**: main\n- **Waits for**: none\n\nText.\n# Notes on the parent\n\n## Goal\n'), false,
    'a "parent" heading on line 7 is no parent plan');
  // the title must say "parent plan": a word such as /merge-parent in a child plan's title is not enough
  assert.equal(isParentPlan('# Plan: /merge-parent gives the version its next step\n\n- **Parent**: .plans/x-parent.md\n\n## Goal\n'), false);
  assert.equal(isParentPlan('# Plan: Demo work — parent plan\n\nText.\n'), true);
});

test('isParentPlan: the whole header block counts, also after 9 KB', () => {
  const long = '# Demo work\n\n' + ('- a long header line of made-up text\n'.repeat(260)) + '\n> **Master plan.** No steps.\n\n## Plans\n';
  assert.ok(long.indexOf('Master plan.') > 9000);
  assert.equal(isParentPlan(long), true);
});

test('planCounts: open, parent and done plan files; missing folders give 0', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'insights-counts-'));
  try {
    const plansDir = path.join(dir, '.plans'), doneDir = path.join(plansDir, 'done');
    mkdirSync(doneDir, { recursive: true });
    writeFileSync(path.join(plansDir, 'a.md'), '# Plan: A\n\n- **Parent**: .plans/b-parent.md\n\n## Goal\n');
    writeFileSync(path.join(plansDir, 'b-parent.md'), '# Demo work\n\n> **Master plan.** No steps.\n\n## Plans\n');
    writeFileSync(path.join(plansDir, 'notes.txt'), 'not a plan');
    writeFileSync(path.join(doneDir, 'c.md'), '# Plan: C\n');
    writeFileSync(path.join(doneDir, 'd.md'), '# Plan: D\n');
    assert.deepEqual(planCounts({ plansDir, doneDir }), { open: 2, parent: 1, done: 2 });
    assert.deepEqual(planCounts({ plansDir: path.join(dir, 'gone'), doneDir: path.join(dir, 'gone', 'done') }), { open: 0, parent: 0, done: 0 });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('planStamps: the time stamps of the open and done plan file names, oldest first; a name with no stamp is left out', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'insights-stamps-'));
  try {
    const plansDir = path.join(dir, '.plans'), doneDir = path.join(plansDir, 'done');
    mkdirSync(doneDir, { recursive: true });
    writeFileSync(path.join(plansDir, '20261130-135209-demo-gate.md'), '# Plan\n');
    writeFileSync(path.join(plansDir, 'notes.md'), '# Notes\n');
    writeFileSync(path.join(plansDir, '20261130-135209-demo.txt'), 'not a plan');
    writeFileSync(path.join(doneDir, '20261101-080000-demo-old.md'), '# Plan\n');
    assert.deepEqual(planStamps({ plansDir, doneDir }), ['20261101-080000', '20261130-135209']);
    assert.deepEqual(planStamps({ plansDir: path.join(dir, 'gone'), doneDir: null }), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('planCounts: a file is read again only when its size or change time changed; a removed file leaves the cache', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'insights-counts-cache-'));
  try {
    const plansDir = path.join(dir, '.plans'), doneDir = path.join(plansDir, 'done'), cache = new Map();
    mkdirSync(plansDir, { recursive: true });
    const a = path.join(plansDir, 'a.md'), b = path.join(plansDir, 'b.md');
    writeFileSync(a, '# Plan: A\n\n## Goal\n');
    writeFileSync(b, '# Plan: B\n\n## Goal\n');
    assert.deepEqual(planCounts({ plansDir, doneDir }, cache), { open: 2, parent: 0, done: 0 });
    // an unchanged file keeps its last answer: a cache entry set by hand to "parent" counts, so the file was not read
    cache.get(plansDir).get('a.md').parent = true;
    assert.deepEqual(planCounts({ plansDir, doneDir }, cache), { open: 2, parent: 1, done: 0 });
    // an edit that makes b a parent plan (new size) is read again, though the folder has the same files
    writeFileSync(b, '# Demo work\n\n> **Master plan.** No steps.\n\n## Plans\n');
    assert.deepEqual(planCounts({ plansDir, doneDir }, cache), { open: 2, parent: 2, done: 0 });
    // an edit with the same size and a new change time is read again too
    writeFileSync(a, '# Plan: Z\n\n## Goal\n');
    utimesSync(a, new Date(2026, 0, 1), new Date(2026, 0, 1));
    assert.deepEqual(planCounts({ plansDir, doneDir }, cache), { open: 2, parent: 1, done: 0 });
    rmSync(b);
    assert.deepEqual(planCounts({ plansDir, doneDir }, cache), { open: 1, parent: 0, done: 0 });
    assert.deepEqual([...cache.get(plansDir).keys()], ['a.md'], 'the removed file left the cache');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('insightsRuns: v 1, v 2 and v 3 lines, the page fields only, newest first by launched or ended', () => {
  const src = { logSize: 1, logMtimeMs: 1, reportSize: null, reportMtimeMs: null };
  const ledger = new Map([
    ['demo-api/run-a', { v: 1, project: 'demo-api', slug: 'run-a', src, launched: '2026-11-20T10:00:00.000Z', ended: '2026-11-20T11:00:00.000Z',
      mode: 'pr', outcome: 'needs-you', status: 'PR OPEN — x', pr: { number: 7, url: 'https://github.test/o/r/pull/7' },
      results: 3, cost: 3.75, costSource: 'model_usage', tokens: { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 },
      phases: { implement: { cost: 2, wall: 10, active: 8 } }, minutes: 30 }],
    ['demo-web/run-b', { v: 1, project: 'demo-web', slug: 'run-b', src, launched: null, ended: '2026-11-24T09:00:00.000Z',
      mode: 'verify', outcome: 'failed', status: 'FAILED: test', pr: null, results: 1, cost: 1.25, costSource: 'total', tokens: null, minutes: 5 }],
    ['demo-web/run-c', { v: 4, project: 'demo-web', slug: 'run-c', src, launched: '2026-11-25T09:00:00.000Z', ended: '2026-11-25T09:00:00.000Z' }],
    ['demo-web/run-e', { v: 3, project: 'demo-web', slug: 'run-e', src, launched: '2026-11-18T09:00:00.000Z', ended: '2026-11-18T10:00:00.000Z',
      cost: 1, accounts: [{ account: 'acct-demo-1', share: 0.7, tokenShare: 0.6 }, { account: null, share: 0.3, tokenShare: 0.4 }] }],
    ['demo-web/run-d', { v: 2, project: 'demo-web', slug: 'run-d', src, launched: '2026-11-19T09:00:00.000Z', ended: '2026-11-19T10:00:00.000Z',
      rounds: 2, findings: { fixed: 1, deferred: 1, decided: 0, other: 0 }, revert: { killed: 4, survived: 1, invalid: 0 }, cost: 2 }],
  ]);
  const runs = insightsRuns(ledger);
  assert.deepEqual(runs.map((r) => r.slug), ['run-b', 'run-a', 'run-d', 'run-e'], 'a v: 4 line is left out');
  assert.equal(runs[2].accounts, null, 'a v: 2 line has no accounts');
  assert.deepEqual(runs[3].accounts, [{ account: 'acct-demo-1', share: 0.7, tokenShare: 0.6 }, { account: null, share: 0.3, tokenShare: 0.4 }]);
  for (const r of runs) for (const k of ['src', 'status', 'costSource', 'v']) assert.equal(k in r, false, k + ' is left out');
  assert.deepEqual(runs[1].tokens, { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 }, 'the tokens go to the page ($ / Tokens switch)');
  assert.equal(runs[0].tokens, null);
  assert.deepEqual(runs[0].phases, {});
  assert.equal(runs[0].launched, null);
  assert.deepEqual(runs[1].pr, { number: 7, url: 'https://github.test/o/r/pull/7' });
  assert.equal(runs[1].cost, 3.75);
  assert.deepEqual(Object.keys(runs[1]).sort(), ['accounts', 'cost', 'ended', 'findings', 'launched', 'minutes', 'mode', 'outcome', 'phases', 'pr', 'project',
    'results', 'revert', 'rounds', 'slug', 'tokens']);
  for (const k of ['rounds', 'findings', 'revert']) assert.equal(runs[1][k], null, 'a v: 1 line has no ' + k);
  assert.equal(runs[2].rounds, 2);
  assert.deepEqual(runs[2].findings, { fixed: 1, deferred: 1, decided: 0, other: 0 });
  assert.deepEqual(runs[2].revert, { killed: 4, survived: 1, invalid: 0 });
});

// ---------- the quality fields (review rounds, findings, revert checks) ----------

// a made-up report with a ## Code review and a ## Test review section (each only when given), plus extra sections
const qualityReport = ({ review = null, tests = null, extra = '' } = {}) => reportOf() +
  (review === null ? '' : '\n## Code review\n\n' + review.join('\n') + '\n') +
  (tests === null ? '' : '\n## Test review\n\n' + tests.join('\n') + '\n') + extra;
const rq = (reportText, previous = null) => {
  const r = runRecord({ project: 'demo-api', slug: 'q', logText: '', reportText, src: SRC, previous, projectsDir: '/nonexistent' });
  return { v: r.v, rounds: r.rounds, findings: r.findings, revert: r.revert };
};
const FULL_REVIEW = [
  '- Round 1, Claude: 3 findings.',
  '- Round 1, Codex ON: 2 findings.',
  '- Round 2 — Claude: no new finding.',
  '- F1. app.js — gist — fixed (test).',
  '- F2 (codex). server.mjs — gist — deferred (later).',
  '- F3. docs — gist — decided: kept (by the plan).',
  '- F4. (codex) gist — INVALID (ran).',
  '- F5. a — gist — other repo (demo-web)',
];

test('runRecord quality: all lines', () => {
  assert.deepEqual(rq(qualityReport({ review: FULL_REVIEW, tests: ['Revert checks: 4 killed, 1 survived, 0 invalid.'] })), {
    v: 3, rounds: 2, findings: { fixed: 1, deferred: 1, decided: 1, other: 2 }, revert: { killed: 4, survived: 1, invalid: 0 },
  });
  // the same lines under ## Verification count too; **F1.** in bold counts
  const ver = reportOf() + '\n## Verification\n\n- **Round 1**: Claude.\n- **F1.** a.js — gist — fixed\n';
  assert.deepEqual(rq(ver).findings, { fixed: 1, deferred: 0, decided: 0, other: 0 });
  assert.equal(rq(ver).rounds, 1);
});

test('runRecord quality: the lean reviewer round line of skill-4-verify counts as a round', () => {
  const r = rq(qualityReport({ review: [
    '- Round 1, Claude (lean reviewer): 3 findings, 2 fixed, 0 deferred, 1 rejected',
    '- Round 2, Claude (lean reviewer): 0 findings, 0 fixed, 0 deferred, 0 rejected',
    '- F1 (lean). a.js — gist — fixed (test)', '- F2 (lean). b.js — gist — fixed', '- F3 (lean). c.js — gist — INVALID (it ran)'] }));
  assert.equal(r.rounds, 2);
  assert.deepEqual(r.findings, { fixed: 2, deferred: 0, decided: 0, other: 1 });
});

test('runRecord quality: only the review sections are read', () => {
  const r = rq(reportOf() + '\n## Browser test\n\n- Round 3 (browser): 2 findings.\n- F1. x — gist — fixed\n' +
    '\n## Implementation\n\nRevert checks: 9 killed, 0 survived, 0 invalid.\n');
  assert.deepEqual(r, { v: 3, rounds: null, findings: null, revert: null });
  // a ### heading does not end a section; the next ## heading does
  const s = rq(qualityReport({ review: ['- Round 1: x', '### Notes', '- Round 2: y'], extra: '\n## Browser test\n\n- Round 5: z\n' }));
  assert.equal(s.rounds, 2);
});

test('runRecord quality: the state rule', () => {
  const r = rq(qualityReport({ review: [
    '- F1. a.js — the fix was deferred by mistake — deferred',
    '- F2. b.js — gist — **deferred** (later)',
    '- F3. c.js — gist',
    '- F1. a.js — the fix was deferred by mistake — fixed (test)',
    '- F4. d.js — the fixed-width part — decidedly odd',
  ] }));
  assert.deepEqual(r.findings, { fixed: 1, deferred: 1, decided: 0, other: 2 }, 'F1 counts once, with its last line');
  assert.equal(r.rounds, null);
  // the last line of a number wins, also when it has no state part (it counts as other)
  const o = rq(qualityReport({ review: ['- F1. a.js — gist — fixed (test)', '- F2. b.js — gist — fixed', '- F1. a.js — gist — INVALID (it ran)'] }));
  assert.deepEqual(o.findings, { fixed: 1, deferred: 0, decided: 0, other: 1 });
  // a state word in capitals counts; rounds is the highest number, not the last line
  const c = rq(qualityReport({ review: ['- Round 2: Codex.', '- Round 1: Claude.', '- F9. x — gist — Fixed (test)'] }));
  assert.deepEqual(c.findings, { fixed: 1, deferred: 0, decided: 0, other: 0 });
  assert.equal(c.rounds, 2);
});

test('runRecord quality: no data versus zero; the Revert line forms', () => {
  assert.deepEqual(rq(qualityReport({ review: ['- Round 1: 0 findings.'] })), {
    v: 3, rounds: 1, findings: { fixed: 0, deferred: 0, decided: 0, other: 0 }, revert: null,
  });
  assert.deepEqual(rq(reportOf()), { v: 3, rounds: null, findings: null, revert: null });
  assert.deepEqual(rq(null), { v: 3, rounds: null, findings: null, revert: null });
  assert.deepEqual(rq(qualityReport({ tests: ['Revert checks: 2 killed, 0 survived, 1 invalid'] })).revert, { killed: 2, survived: 0, invalid: 1 }, 'no final dot');
  assert.deepEqual(rq(qualityReport({ tests: ['Revert checks: 1 killed, 0 survived, 0 invalid.', 'Revert checks: 5 killed, 2 survived, 0 invalid.'] })).revert,
    { killed: 5, survived: 2, invalid: 0 }, 'the last line counts');
  assert.deepEqual(rq(qualityReport({ tests: ['Revert checks: 3 killed (R1 after --fix), 0 survived, 0 invalid.'] })).revert, { killed: 3, survived: 0, invalid: 0 });
  assert.deepEqual(rq(qualityReport({ tests: ['Revert checks: 3 killed, 0 survived, 0 invalid (R8 killed after the fix).'] })).revert, { killed: 3, survived: 0, invalid: 0 });
  assert.deepEqual(rq(qualityReport({ tests: ['Revert checks: 7 killed, 0 survived, 0 invalid; 4 not run (cap).'] })).revert, { killed: 7, survived: 0, invalid: 0 });
  assert.equal(rq(qualityReport({ tests: ['Revert checks: 3 killed'] })).revert, null);
  assert.equal(rq(qualityReport({ review: ['- Round 0: nothing.'] })).rounds, null, 'Round 0 does not count');
  assert.equal(rq(qualityReport({ review: ['- Round 0: nothing.'] })).findings, null);
  // the real shape: a fenced block under ## Test review
  assert.deepEqual(rq(qualityReport({ tests: ['```', 'Test review: 3 behaviours, all tested.', 'Revert checks: 2 killed, 0 survived, 0 invalid.',
    'Open for a human: none', '```'] })).revert, { killed: 2, survived: 0, invalid: 0 });
});

test('runRecord quality: a cleanup report keeps the quality fields of the previous line', () => {
  const previous = runRecord({ project: 'demo-api', slug: 'q', logText: '', src: SRC, projectsDir: '/nonexistent',
    reportText: qualityReport({ review: FULL_REVIEW, tests: ['Revert checks: 4 killed, 1 survived, 0 invalid.'] }) });
  const cleaned = reportOf({ outcome: null, status: 'CLEANED — shipped' });
  const r = rq(cleaned, previous);
  assert.equal(r.rounds, 2);
  assert.deepEqual(r.findings, previous.findings);
  assert.deepEqual(r.revert, previous.revert);
});

// a v: 1 line of a run whose files are on disk now (the src of the real files: sameSrc() compares the change times exactly)
const oldLine = (proj, slug, extra = {}) => {
  const st = statSync(path.join(proj.autoRunsDir, slug + '.log'));
  let rs = null;
  try { rs = statSync(path.join(proj.autoRunsDir, slug + '.md')); } catch {}
  return JSON.stringify({ v: 1, project: proj.name, slug, launched: null, ended: new Date(st.mtimeMs).toISOString(), mode: 'pr', outcome: 'needs-you',
    status: 'PR OPEN', pr: null, results: 1, cost: 9.99, costSource: 'model_usage', tokens: null, phases: {}, minutes: 1,
    src: { logSize: st.size, logMtimeMs: st.mtimeMs, reportSize: rs ? rs.size : null, reportMtimeMs: rs ? rs.mtimeMs : null }, ...extra });
};
const QREPORT = qualityReport({ review: FULL_REVIEW, tests: ['Revert checks: 4 killed, 1 survived, 0 invalid.'] });

test('syncLedger upgrade: a v 1 line with the same files gets one v 3 line, with the stored usage fields and accounts', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a', { report: QREPORT });
    mkdirSync(path.dirname(w.file), { recursive: true });
    writeFileSync(w.file, oldLine(p, 'run-a') + '\n');
    const dry = await syncLedger(opts(w, { projects: [p], dryRun: true }));
    assert.equal(dry.upgraded, 1);
    assert.equal(dry.added, 0);
    assert.equal(lines(w.file).length, 1, 'a dry run writes no line');
    const r = await syncLedger(opts(w, { projects: [p] }));
    assert.equal(r.upgraded, 1);
    assert.equal(r.added, 0);
    assert.equal(lines(w.file).length, 2);
    const last = readLedger(w.file).get('demo-api/run-a');
    assert.equal(last.v, 3);
    assert.equal(last.rounds, 2);
    assert.deepEqual(last.findings, { fixed: 1, deferred: 1, decided: 1, other: 2 });
    assert.deepEqual(last.revert, { killed: 4, survived: 1, invalid: 0 });
    assert.equal(last.cost, 9.99, 'the cost of the old line: the usage fields of the log (cost 1.5) are not used');
    assert.equal(last.minutes, 1);
    assert.deepEqual(last.accounts, [{ account: null, share: 1, tokenShare: 1 }], 'no transcript: Unknown');
    const again = await syncLedger(opts(w, { projects: [p] }));
    assert.equal(again.unchanged, 1);
    assert.equal(again.upgraded, 0);
    assert.equal(lines(w.file).length, 2);

    // a v: 1 line whose report changed counts as added, not upgraded
    putRun(p, 'run-b', { report: QREPORT });
    appendFileSync(w.file, oldLine(p, 'run-b') + '\n');
    writeFileSync(path.join(p.autoRunsDir, 'run-b.md'), QREPORT + '\nmore\n');
    const ch = await syncLedger(opts(w, { projects: [p] }));
    assert.equal(ch.added, 1);
    assert.equal(ch.upgraded, 0);
    assert.equal(readLedger(w.file).get('demo-api/run-b').v, 3);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger upgrade: the upgrades count against limit', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    for (const s of ['run-a', 'run-b', 'run-c']) putRun(p, s, { report: QREPORT });
    mkdirSync(path.dirname(w.file), { recursive: true });
    writeFileSync(w.file, ['run-a', 'run-b', 'run-c'].map((s) => oldLine(p, s)).join('\n') + '\n');
    const r = await syncLedger(opts(w, { projects: [p], limit: 2 }));
    assert.equal(r.upgraded, 2);
    assert.equal(r.deferred, 1);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a line of a newer format is never replaced', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a', { report: QREPORT });
    mkdirSync(path.dirname(w.file), { recursive: true });
    writeFileSync(w.file, oldLine(p, 'run-a', { v: 4 }) + '\n');
    assert.equal((await syncLedger(opts(w, { projects: [p] }))).unchanged, 1);
    writeFileSync(path.join(p.autoRunsDir, 'run-a.md'), QREPORT + '\nmore\n');
    assert.equal((await syncLedger(opts(w, { projects: [p] }))).unchanged, 1, 'a changed report');
    appendFileSync(path.join(p.autoRunsDir, 'run-a.log'), result({ min: 9, cost: 2 }) + '\n');
    const r = await syncLedger(opts(w, { projects: [p] }));
    assert.equal(r.unchanged, 1, 'a changed log');
    assert.equal(r.added, 0);
    assert.equal(lines(w.file).length, 1);
    assert.equal(readLedger(w.file).get('demo-api/run-a').v, 4);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a v 1 line whose log is gone stays, with no quality data', async () => {
  for (const keepReport of [true, false]) {
    const w = world();
    try {
      const p = project(w, 'demo-api');
      putRun(p, 'run-a', { report: QREPORT });
      mkdirSync(path.dirname(w.file), { recursive: true });
      writeFileSync(w.file, oldLine(p, 'run-a') + '\n');
      rmSync(path.join(p.autoRunsDir, 'run-a.log'));
      if (!keepReport) rmSync(path.join(p.autoRunsDir, 'run-a.md'));
      const r = await syncLedger(opts(w, { projects: [p] }));
      assert.equal(r.added + r.upgraded, 0);
      assert.equal(lines(w.file).length, 1);
      const line = readLedger(w.file).get('demo-api/run-a');
      assert.equal(line.v, 1);
      const [run] = insightsRuns(readLedger(w.file));
      for (const k of ['rounds', 'findings', 'revert']) assert.equal(run[k], null, k);
    } finally { rmSync(w.dir, { recursive: true, force: true }); }
  }
});

test('runMinutes: gives the minutes of the last line of a plan, reads the log again after a change', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'run-minutes-'));
  try {
    const file = path.join(dir, 'insights.jsonl');
    assert.equal(runMinutes('demo/a', file), null, 'no log');
    const line = (slug, minutes) => JSON.stringify({ v: 2, project: 'demo', slug, src: {}, minutes }) + '\n';
    writeFileSync(file, line('a', 12.5) + line('b', null) + 'not json\n');
    assert.equal(runMinutes('demo/a', file), 12.5);
    assert.equal(runMinutes('demo/b', file), null, 'a run with no minutes');
    assert.equal(runMinutes('demo/c', file), null, 'a plan with no run');
    appendFileSync(file, line('a', 155.9));
    assert.equal(runMinutes('demo/a', file), 155.9, 'the last line of the plan wins, the changed log is read again');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- the chat usage log ----------
const chatResult = (o = {}) => ({ type: 'result', subtype: 'success', session_id: 'sess-chat-1', uuid: 'res-1', num_turns: 2, duration_ms: 900,
  model_usage_since_last_result: { 'model-demo': { costUSD: 0.5, inputTokens: 10, cacheCreationInputTokens: 20, cacheReadInputTokens: 300, outputTokens: 5 } }, ...o });

test('chatTurnLine: takes the cost and tokens of the turn, falls back to usage, refuses a bad kind', () => {
  const l = chatTurnLine({ at: Date.UTC(2026, 11, 7, 9), project: 'demo-api', group: 'demo', kind: 'plan', slug: '20261207-090000-demo', result: chatResult() });
  assert.deepEqual(l, { v: 1, at: '2026-12-07T09:00:00.000Z', key: 'res-1', project: 'demo-api', group: 'demo', kind: 'plan',
    slug: '20261207-090000-demo', session: 'sess-chat-1', cost: 0.5, tokens: { input: 10, cacheWrite: 20, cacheRead: 300, output: 5 } });
  const u = chatTurnLine({ at: 0, kind: 'conductor', group: 'demo', slug: 'conductor', result: chatResult({ uuid: undefined, model_usage_since_last_result: undefined,
    usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 3, output_tokens: 4 } }) });
  assert.equal(u.key, 'sess-chat-1:2:900');
  assert.equal(u.cost, null);
  assert.deepEqual(u.tokens, { input: 1, cacheWrite: 2, cacheRead: 3, output: 4 });
  assert.equal(chatTurnLine({ at: 0, kind: 'other', slug: 'x', result: chatResult() }), null);
  assert.equal(chatTurnLine({ at: 0, kind: 'plan', slug: 'x', result: chatResult({ model_usage_since_last_result: undefined }) }), null);
});

test('appendChatTurn: writes a key once, also for a new process that reads the log', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ins-chat-'));
  try {
    const file = path.join(dir, 'chats.jsonl');
    const l = chatTurnLine({ at: 0, project: 'demo-api', kind: 'lead', slug: 'lead', result: chatResult() });
    assert.equal(appendChatTurn(l, file), true);
    assert.equal(appendChatTurn(l, file), false);   // the relay replays the last result after a restart
    assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 1);
    // a second file starts its key set from its own lines
    const other = path.join(dir, 'other.jsonl');
    writeFileSync(other, JSON.stringify(l) + '\n');
    assert.equal(appendChatTurn(l, other), false);
    assert.equal(appendChatTurn({ ...l, key: 'res-2' }, other), true);
    assert.equal(appendChatTurn(null, file), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('insightsChats: one entry per local day and chat, with the turns, the cost and the tokens added', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ins-chat-'));
  try {
    const file = path.join(dir, 'chats.jsonl');
    const day = (h, m = 0) => new Date(2026, 11, 7, h, m).getTime();
    const mk = (at, key, kind = 'plan', slug = 'p1', o = {}) => chatTurnLine({ at, project: 'demo-api', kind, slug, result: chatResult({ uuid: key, ...o }) });
    const lines = [mk(day(10), 'a'), mk(day(9), 'b'), mk(day(9, 30), 'c', 'planning', 'chat-20261207-090000'),
      mk(new Date(2026, 11, 8, 8).getTime(), 'd'), mk(day(11), 'e', 'plan', 'p1', { model_usage_since_last_result: undefined, usage: { output_tokens: 7 } })];
    writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\nnot json\n' + JSON.stringify({ v: 1, kind: 'bad', at: lines[0].at, tokens: {} }) + '\n');
    const out = insightsChats(file);
    assert.equal(out.length, 3);
    assert.deepEqual(out.map((e) => [e.kind, e.turns]), [['plan', 1], ['planning', 1], ['plan', 3]]);
    const p = out[2];
    assert.equal(p.launched, new Date(day(9)).toISOString());   // the first turn of the day
    assert.equal(p.cost, 1);                                      // the turn with no cost adds nothing
    assert.deepEqual(p.tokens, { input: 20, cacheWrite: 40, cacheRead: 600, output: 17 });
    assert.deepEqual(insightsChats(path.join(dir, 'missing.jsonl')), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- the chat backfill ----------
const tAt = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();   // local time, December 2026
const tPrompt = (at, text = 'hello') => JSON.stringify({ type: 'user', timestamp: at, message: { role: 'user', content: text } });
const tTool = (at) => JSON.stringify({ type: 'user', timestamp: at, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu-demo', content: 'ok' }] } });
const tMsg = (at, id, out, cr = 0) => JSON.stringify({ type: 'assistant', timestamp: at,
  message: { id, usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: cr, output_tokens: out } } });

test('sessionMessages: one message per id with its last tokens, subagents too, prompts only from typed text', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ins-bf-'));
  try {
    writeFileSync(path.join(dir, 's1.jsonl'), joinLines([tPrompt(tAt(5, 9)), tMsg(tAt(5, 9, 1), 'm1', 3), tMsg(tAt(5, 9, 2), 'm1', 5),
      tTool(tAt(5, 9, 3)), tMsg(tAt(5, 9, 4), 'm2', 7), 'not json']));
    mkdirSync(path.join(dir, 's1', 'subagents'), { recursive: true });
    writeFileSync(path.join(dir, 's1', 'subagents', 'agent-a.jsonl'), joinLines([tPrompt(tAt(5, 9, 5), 'sub task'), tMsg(tAt(5, 9, 6), 'm3', 11)]));
    const seen = new Set(['m2']);
    const r = sessionMessages(dir, 's1', seen);
    assert.deepEqual(r.messages.map((m) => [m.id, m.tokens.output, m.at]), [['m1', 5, Date.parse(tAt(5, 9, 1))], ['m3', 11, Date.parse(tAt(5, 9, 6))]]);
    assert.deepEqual(r.prompts, [Date.parse(tAt(5, 9))]);   // not the tool result, not the subagent's prompt
    assert.ok(seen.has('m1') && seen.has('m3'));
    assert.deepEqual(sessionMessages(dir, 'missing').messages, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('backfillChats: tokens per session and day before the cut, a fork counts once, a second call adds nothing', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ins-bf-'));
  try {
    // the conductor folder holds only conductor sessions; the project chat's session is in the repo folder
    const tdir = path.join(dir, 'transcripts'), rdir = path.join(dir, 'repo-transcripts'), file = path.join(dir, 'chats.jsonl');
    mkdirSync(tdir); mkdirSync(rdir);
    // s1: two days, then a turn on 7 Dec that the live log already has (the replay at a restart)
    writeFileSync(path.join(tdir, 's1.jsonl'), joinLines([tPrompt(tAt(5, 9)), tMsg(tAt(5, 9, 1), 'a1', 10), tPrompt(tAt(5, 10)), tMsg(tAt(5, 10, 1), 'a2', 20),
      tPrompt(tAt(6, 9)), tMsg(tAt(6, 9, 1), 'a3', 30), tPrompt(tAt(7, 8)), tMsg(tAt(7, 8, 1), 'a4', 40)]));
    // s2: a fork of s1 (repeats a1) with one new message; its last message is after the start of the log
    writeFileSync(path.join(rdir, 's2.jsonl'), joinLines([tMsg(tAt(5, 9, 1), 'a1', 10), tPrompt(tAt(6, 11)), tMsg(tAt(6, 11, 1), 'b1', 50),
      tPrompt(tAt(7, 13)), tMsg(tAt(7, 13, 1), 'b2', 60)]));
    writeFileSync(file, JSON.stringify({ v: 1, at: tAt(7, 8, 2), key: 'live-1', project: null, group: 'demo', kind: 'conductor', slug: 'conductor',
      session: 's1', cost: 0.1, tokens: { input: 1, cacheWrite: 2, cacheRead: 0, output: 40 } }) + '\n');
    const sources = [{ project: null, group: 'demo', kind: 'conductor', slug: 'conductor', dir: tdir, sessions: null },
      { project: 'demo-api', group: 'demo', kind: 'project', slug: 'chat-20261205-090000', dir: rdir, sessions: ['s2'] }];
    const dry = backfillChats({ sources, file, dryRun: true });
    assert.deepEqual(dry, { lines: 3, sessions: 2, tokens: 10 + 20 + 30 + 50 + 3 * 4 });
    assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 1);   // the dry run writes nothing
    assert.deepEqual(backfillChats({ sources, file }), dry);
    assert.deepEqual(backfillChats({ sources, file }), { lines: 0, sessions: 0, tokens: 0 });
    const chats = insightsChats(file);
    const conductor5 = chats.find((c) => c.kind === 'conductor' && c.launched === tAt(5, 9, 1));
    assert.deepEqual([conductor5.turns, conductor5.cost, conductor5.tokens.output, conductor5.backfill], [2, null, 30, true]);
    const live = chats.find((c) => c.launched === tAt(7, 8, 2));
    assert.deepEqual([live.turns, live.cost, live.backfill], [1, 0.1, undefined]);   // a4 is in the live line only
    const fork = chats.find((c) => c.kind === 'project');
    assert.deepEqual([fork.tokens.output, fork.turns], [50, 1]);   // not a1 (seen in s1), not b2 (after the start of the log)
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('backfillSources: a conductor per group and the project chats with the sessions of their record', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ins-bf-'));
  try {
    const central = path.join(dir, 'central'), reg = path.join(dir, 'projects.json');
    writeFileSync(reg, JSON.stringify({ projects: [{ name: 'demo-api', root: path.join(dir, 'repo-api'), group: 'demo' },
      { name: 'demo-web', root: path.join(dir, 'repo-web') }, { name: 'no-root' }] }));
    const ask = path.join(central, 'state', 'demo-api', 'ask');
    mkdirSync(ask, { recursive: true });
    writeFileSync(path.join(ask, 'chat-20261205-090000.json'), JSON.stringify({ chat: 'plan', own: ['s1'], current: { id: 's2', base: 's1' }, copies: ['s3'] }));
    writeFileSync(path.join(ask, 'chat-20261205-100000.json'), JSON.stringify({ chat: 'ask', current: null }));   // no session yet
    writeFileSync(path.join(ask, '20261205-090000-demo-plan.json'), JSON.stringify({ current: { id: 's9' } }));     // a plan chat: left out
    const out = backfillSources({ regFile: reg, central, projectsDir: path.join(dir, 'p') });
    assert.deepEqual(out, [
      { project: null, group: 'demo', kind: 'conductor', slug: 'conductor', dir: transcriptDir(path.join(dir, 'p'), path.join(central, 'groups', 'demo')), sessions: null },
      { project: 'demo-api', group: 'demo', kind: 'planning', slug: 'chat-20261205-090000', dir: transcriptDir(path.join(dir, 'p'), path.join(dir, 'repo-api')), sessions: ['s1', 's2', 's3'] },
    ]);
    assert.deepEqual(backfillSources({ regFile: path.join(dir, 'missing.json'), central }), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('planUsage: adds the last pipeline run and the plan chat turns of a plan, reads the logs again after a change', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'plan-usage-'));
  try {
    const runFile = path.join(dir, 'insights.jsonl'), chatFile = path.join(dir, 'insights-chats.jsonl');
    const files = { runFile, chatFile };
    assert.equal(planUsage('demo/a', files), null, 'no logs');
    const tok = (n) => ({ input: n, cacheWrite: 0, cacheRead: 0, output: 0 });
    const run = (slug, tokens, cost) => JSON.stringify({ v: 2, project: 'demo', slug, src: {}, tokens, cost }) + '\n';
    const chat = (slug, kind, tokens, cost) => JSON.stringify({ v: 1, at: '2026-12-07T10:00:00.000Z', key: Math.random().toString(36),
      project: 'demo', kind, slug, tokens, cost }) + '\n';
    writeFileSync(runFile, run('a', { input: 1000, cacheWrite: 200, cacheRead: 3000, output: 800 }, 4.8) + run('b', null, null) + 'not json\n');
    writeFileSync(chatFile, chat('a', 'plan', tok(500), 1.3) + chat('a', 'plan', tok(500), null) + chat('a', 'project', tok(9999), 9)
      + chat('c', 'plan', tok(70), null));
    assert.deepEqual(planUsage('demo/a', files), { tokens: 6000, cost: 6.1,
      run: { tokens: 5000, cost: 4.8 }, chat: { tokens: 1000, cost: 1.3, turns: 2 } }, 'run + plan chat; a project chat does not count');
    assert.equal(planUsage('demo/b', files), null, 'a run with no tokens and no chat');
    assert.deepEqual(planUsage('demo/c', files), { tokens: 70, cost: null, run: null, chat: { tokens: 70, cost: null, turns: 1 } }, 'a chat with no run and no cost');
    appendFileSync(runFile, run('a', tok(100), 0.5));
    assert.equal(planUsage('demo/a', files).tokens, 1100, 'the last run line of the plan wins, the changed log is read again');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('liveRunUsage: counts a growing run log, finished sessions from their result lines, the open session from its messages', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'live-usage-'));
  try {
    const file = path.join(dir, 'demo.log'), cache = new Map();
    assert.equal(liveRunUsage(file, cache), null, 'no log');
    const msg = (id, n) => JSON.stringify({ type: 'assistant', session_id: 's1', parent_tool_use_id: null,
      message: { id, usage: { input_tokens: n, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 } } }) + '\n';
    const result = (n, cost) => JSON.stringify({ type: 'result', session_id: 's1',
      model_usage_since_last_result: { 'claude-x': { inputTokens: n, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: cost } } }) + '\n';
    writeFileSync(file, '-> launcher text\n' + msg('m1', 100) + msg('m1', 120) + msg('m2', 30));
    assert.deepEqual(liveRunUsage(file, cache), { tokens: 150, cost: null, live: true }, 'one count per message id, its last line');
    appendFileSync(file, result(400, 1.25) + msg('m3', 50).slice(0, 20));
    assert.deepEqual(liveRunUsage(file, cache), { tokens: 400, cost: 1.25, live: true }, 'the result replaces the messages; a cut line waits');
    appendFileSync(file, msg('m3', 50).slice(20));
    assert.deepEqual(liveRunUsage(file, cache), { tokens: 450, cost: 1.25, live: true }, 'the rest of the cut line counts');
    writeFileSync(file, msg('n1', 7));
    assert.deepEqual(liveRunUsage(file, cache), { tokens: 7, cost: null, live: true }, 'a shorter log is read again from the start');
    const resetAt = /^=== session /, up = path.join(dir, 'upgrade.log');
    writeFileSync(up, '=== session a\n' + result(400, 1.25) + '=== session b\n' + msg('k1', 60));
    assert.deepEqual(liveRunUsage(up, cache, { resetAt }), { tokens: 60, cost: null, live: true }, 'only the session after the last reset line counts');
    appendFileSync(up, '=== session c\n');
    assert.equal(liveRunUsage(up, cache, { resetAt }), null, 'a new session with no usage yet');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('planUsage: a given run takes the place of the run of the run log, the plan chat stays', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'plan-usage-live-'));
  try {
    const runFile = path.join(dir, 'insights.jsonl'), chatFile = path.join(dir, 'insights-chats.jsonl');
    writeFileSync(runFile, JSON.stringify({ v: 2, project: 'demo', slug: 'a', src: {}, tokens: { input: 900, cacheWrite: 0, cacheRead: 0, output: 0 }, cost: 9 }) + '\n');
    writeFileSync(chatFile, JSON.stringify({ v: 1, at: '2026-12-07T10:00:00.000Z', key: 'k1', project: 'demo', kind: 'plan', slug: 'a',
      tokens: { input: 10, cacheWrite: 0, cacheRead: 0, output: 0 }, cost: 0.1 }) + '\n');
    const live = { tokens: 50, cost: null, live: true };
    assert.deepEqual(planUsage('demo/a', { runFile, chatFile, run: live }), { tokens: 60, cost: 0.1, run: live, chat: { tokens: 10, cost: 0.1, turns: 1 } });
    assert.equal(planUsage('demo/b', { runFile, chatFile, run: null }), null, 'no live usage and no chat');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('runEta: the expected end of a running run from the past runs that ran longer', () => {
  const t0 = Date.parse('2026-12-09T00:00:00.000Z'), min = 60000;
  // a past "to PR" run of `project` that ran `m` minutes
  const past = (project, m, extra = {}) => ({ project, mode: 'pr', pr: { number: 1 }, launched: new Date(t0).toISOString(),
    ended: new Date(t0 + m * min).toISOString(), ...extra });
  const own = [40, 50, 60, 70, 80, 90, 100].map((m) => past('acme-web', m));
  const run = { project: 'acme-web', startedAt: new Date(t0).toISOString() };
  // 10 minutes in: all 7 runs count; median 70, 25 % 60 (rank 1.5 rounds to 2), 75 % 90
  let e = runEta(run, own, t0 + 10 * min);
  assert.deepEqual(e, { at: t0 + 70 * min, from: t0 + 60 * min, to: t0 + 90 * min, n: 7, scope: 'project' });
  // 55 minutes in: only the 5 runs above 55 count, so the ETA moves later
  e = runEta(run, own, t0 + 55 * min);
  assert.equal(e.n, 5);
  assert.equal(e.at, t0 + 80 * min);
  // 75 minutes in: 3 own runs are too few, so the runs of all projects count
  const other = [120, 130, 140].map((m) => past('acme-api', m));
  e = runEta(run, [...own, ...other], t0 + 75 * min);
  assert.equal(e.scope, 'all');
  assert.equal(e.n, 6);
  // too few runs in all: no ETA
  assert.equal(runEta(run, own, t0 + 85 * min), null);
  // runs that do not count: another mode, no PR, no launch time
  const bad = [past('acme-web', 60, { mode: 'verify' }), past('acme-web', 60, { pr: null }), past('acme-web', 60, { launched: null })];
  assert.equal(runEta(run, [...bad, ...own.slice(0, ETA_MIN_RUNS - 1)], t0), null);
  // no start time: no ETA
  assert.equal(runEta({ project: 'acme-web', startedAt: null }, own, t0), null);
});

// ---------- the split per Claude account (made-up accounts acct-demo-1 and acct-demo-2) ----------

const owner = (acc) => JSON.stringify({ type: 'session-owner', accountUuid: acc, organizationUuid: 'org-demo' });
const txMsg = (id, min) => JSON.stringify({ type: 'assistant', timestamp: T(min), message: { id } });
// the session transcript of LOG_AGENT(sid): a1 to a3 on acct-demo-1, a4 on acct-demo-2 (each message weighs the same)
const sessionTx = (projectsDir, sid = SID) => {
  const dir = path.join(projectsDir, '-demo-folder');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, sid + '.jsonl'), joinLines([owner('acct-demo-1'), txMsg('msg-a1-' + sid, 1), txMsg('msg-a2-' + sid, 2),
    txMsg('msg-a3-' + sid, 3), owner('acct-demo-2'), txMsg('msg-a4-' + sid, 4)]));
  return path.join(dir, sid + '.jsonl');
};
const SPLIT = [{ account: 'acct-demo-1', share: 0.75, tokenShare: 0.75 }, { account: 'acct-demo-2', share: 0.25, tokenShare: 0.25 }];

test('syncLedger accounts: a new run gets accounts, a cleanup keeps them, a v 2 line gets v 3 with the same usage fields', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a', { log: LOG_AGENT(), report: QREPORT });
    const dayAgo = new Date(Date.now() - 86400000);
    utimesSync(path.join(p.autoRunsDir, 'run-a.log'), dayAgo, dayAgo);
    transcript(w.projectsDir);
    sessionTx(w.projectsDir);
    assert.equal((await syncLedger(opts(w, { projects: [p] }))).added, 1);
    const first = readLedger(w.file).get('demo-api/run-a');
    assert.equal(first.v, 3);
    assert.deepEqual(first.accounts, SPLIT);
    // a report-only change (a cleanup): the log is not read again, the accounts stay
    const cleanedReport = path.join(p.autoRunsDir, 'run-a.md');
    writeFileSync(cleanedReport, reportOf({ outcome: null, status: 'CLEANED — shipped' }));
    // a day old (the log too, above): a run with no Outcome line whose files were just written counts as a live run
    utimesSync(cleanedReport, dayAgo, dayAgo);
    const clean = await syncLedger(opts(w, { projects: [p], readFile: (f, enc) => {
      if (f.endsWith('.log')) throw new Error('the log must not be read');
      return readFileSync(f, enc);
    } }));
    assert.equal(clean.added, 1);
    assert.equal(clean.errors.length, 0);
    const cleaned = readLedger(w.file).get('demo-api/run-a');
    assert.deepEqual(cleaned.accounts, SPLIT);
    // the same line as v: 2 (no accounts), and the subagent transcripts are gone: the stored fields stay. The launch time
    // is the one of another time zone (the computer moved after the line was written): the report is not parsed again
    const { accounts, ...rest } = cleaned;
    const v2 = { ...rest, v: 2, launched: new Date(Date.parse(cleaned.launched) - 5 * 3600000).toISOString() };
    writeFileSync(w.file, JSON.stringify(v2) + '\n');
    rmSync(path.join(w.projectsDir, '-demo-folder', SID), { recursive: true, force: true });
    const up = await syncLedger(opts(w, { projects: [p] }));
    assert.equal(up.upgraded, 1);
    const last = readLedger(w.file).get('demo-api/run-a');
    assert.equal(last.v, 3);
    assert.deepEqual(last, { ...v2, v: 3, accounts: SPLIT }, 'every stored field stays, only accounts is new');
    assert.deepEqual(last.phases, first.phases,'the phases of the v 2 line, with the subagent cost');
    assert.equal(last.cost, first.cost);
    assert.deepEqual(last.tokens, first.tokens);
    assert.equal(lines(w.file).length, 2);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger accounts: a transcript that cannot be read gives no line, deferred, a retry after 10 minutes', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a', { log: LOG_AGENT() });
    putRun(p, 'run-b', { log: LOG_AGENT('sess-demo-2') });
    const txA = sessionTx(w.projectsDir);
    sessionTx(w.projectsDir, 'sess-demo-2');
    let broken = true, readsA = 0;
    const readTranscript = (f, enc) => {
      if (f === txA) { readsA++; if (broken) { const e = new Error('i/o error'); e.code = 'EIO'; throw e; } }
      return readFileSync(f, enc);
    };
    const failed = new Map(), now = Date.now();
    const r = await syncLedger(opts(w, { projects: [p], readTranscript, failed, now }));
    assert.equal(r.added, 1, 'run-b after it is still added');
    assert.equal(r.deferred, 1);
    assert.deepEqual(r.errors, []);
    assert.equal(readLedger(w.file).has('demo-api/run-a'), false);
    assert.ok(failed.has('demo-api/run-a'));
    const again = await syncLedger(opts(w, { projects: [p], readTranscript, failed, now: now + 5 * 60000 }));
    assert.equal(again.added, 0);
    assert.equal(readsA, 1, 'not read again within 10 minutes');
    broken = false;
    const later = await syncLedger(opts(w, { projects: [p], readTranscript, failed, now: now + 11 * 60000 }));
    assert.equal(later.added, 1);
    const line = readLedger(w.file).get('demo-api/run-a');
    assert.equal(line.v, 3);
    assert.deepEqual(line.accounts, SPLIT);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger accounts: a log that changes while the transcripts are read counts as changing', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a', { log: LOG_AGENT() });
    sessionTx(w.projectsDir);
    const logPath = path.join(p.autoRunsDir, 'run-a.log');
    const readTranscript = (f, enc) => { appendFileSync(logPath, result({ min: 9, cost: 1 }) + '\n'); return readFileSync(f, enc); };
    const r = await syncLedger(opts(w, { projects: [p], readTranscript }));
    assert.equal(r.changing, 1);
    assert.equal(r.added, 0);
    assert.equal(lines(w.file).length, 0);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger accounts: the transcript bytes count against maxBytes', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a', { log: LOG_AGENT() });
    putRun(p, 'run-b', { log: LOG_AGENT('sess-demo-2') });
    sessionTx(w.projectsDir);
    sessionTx(w.projectsDir, 'sess-demo-2');
    // more than the first log, less than the first log and its transcript
    const maxBytes = statSync(path.join(p.autoRunsDir, 'run-a.log')).size + 1;
    const r = await syncLedger(opts(w, { projects: [p], maxBytes }));
    assert.equal(r.added, 1);
    assert.equal(r.deferred, 1);
    assert.equal(readLedger(w.file).has('demo-api/run-b'), false);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

// a chat usage log with one line of the made-up session sess-chat-1, and its transcript
const chatWorld = (w) => {
  const chatFile = path.join(w.dir, 'dash', 'insights-chats.jsonl');
  mkdirSync(path.dirname(chatFile), { recursive: true });
  writeFileSync(chatFile, JSON.stringify({ v: 1, at: T(1), key: 'k-chat-1', kind: 'project', session: 'sess-chat-1', cost: null,
    tokens: { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 } }) + '\n');
  const dir = path.join(w.projectsDir, '-demo-folder');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'sess-chat-1.jsonl'), joinLines([owner('acct-demo-1'), txMsg('msg-c1', 1)]));
  return chatFile;
};

test('syncLedger accounts: a session cache that cannot be saved gives sessionsWarning, not an error', async () => {
  const w = world();
  try {
    const chatFile = chatWorld(w);
    const cache = path.join(w.dir, 'dash', 'session-accounts.json');
    mkdirSync(cache);   // a folder: the rename fails
    const r = await syncLedger(opts(w, { projects: [], sessions: { chatFile, file: cache } }));
    assert.match(r.sessionsWarning, /\S/);
    assert.deepEqual(r.errors, []);
    rmSync(cache, { recursive: true });
    const ok = await syncLedger(opts(w, { projects: [], sessions: { chatFile, file: cache } }));
    assert.equal(ok.sessionsWarning, undefined);
    assert.deepEqual(JSON.parse(readFileSync(cache, 'utf8')).sessions['sess-chat-1'].state.segs, [{ account: 'acct-demo-1', from: null }]);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger accounts: a dry run does not write the session cache', async () => {
  const w = world();
  try {
    const sessions = { chatFile: chatWorld(w), file: path.join(w.dir, 'dash', 'session-accounts.json') };
    await syncLedger(opts(w, { projects: [], sessions, dryRun: true }));
    assert.equal(existsSync(sessions.file), false);
    await syncLedger(opts(w, { projects: [], sessions }));
    assert.equal(existsSync(sessions.file), true, 'the same call without dryRun writes it');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger accounts: a beforeWrite that throws in the session cache save stops the call with that error', async () => {
  const w = world();
  try {
    const chatFile = chatWorld(w);
    const cache = path.join(w.dir, 'dash', 'session-accounts.json');
    const lost = new Error('lost lock');
    await assert.rejects(syncLedger(opts(w, { projects: [], sessions: { chatFile, file: cache }, beforeWrite: () => { throw lost; } })), (e) => e === lost);
    assert.equal(existsSync(cache), false);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('insightsChats: an accountOf that switches splits one chat day, with the same sum', () => {
  const dir = tmpDir();
  try {
    const file = path.join(dir, 'chats.jsonl');
    const line = (min, input) => JSON.stringify({ v: 1, at: T(min), key: 'k' + min, kind: 'plan', project: 'demo-api', slug: 'run-a',
      session: 'sess-chat-1', cost: 1, tokens: { input, cacheWrite: 0, cacheRead: 0, output: 0 } });
    writeFileSync(file, [line(1, 10), line(2, 20), line(40, 30)].join('\n') + '\n');
    assert.deepEqual(insightsChats(file).map((e) => e.account), [null], 'no accountOf: one entry, account null');
    const switchAt = Date.parse(T(30));
    const entries = insightsChats(file, (o) => (Date.parse(o.at) < switchAt ? 'acct-demo-1' : 'acct-demo-2'));
    assert.deepEqual(entries.map((e) => [e.account, e.turns, e.tokens.input, e.cost]), [['acct-demo-2', 1, 30, 1], ['acct-demo-1', 2, 30, 2]]);
    assert.equal(entries.reduce((a, e) => a + e.tokens.input, 0), insightsChats(file)[0].tokens.input);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
