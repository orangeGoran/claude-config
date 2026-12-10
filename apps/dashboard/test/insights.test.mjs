// Tests of the insights ledger (apps/dashboard/insights.mjs) and its --migrate command.
// Every case works in a throwaway folder with made-up projects (demo-api, demo-web), made-up
// sessions and made-up costs. No case reads the real ~/.claude or matches a real run with pgrep.
//
//   node --test apps/dashboard/test/insights.test.mjs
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
} from '../insights.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'insights.mjs');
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

test('runRecord: cost, tokens, phases and the report fields of a finished run', () => {
  const r = runRecord({ project: 'demo-api', slug: 'run-a', logText: LOG_TWO, reportText: reportOf(), src: SRC, projectsDir: '/nonexistent' });
  assert.equal(r.v, 2);
  assert.equal(r.project, 'demo-api');
  assert.equal(r.slug, 'run-a');
  assert.deepEqual(r.src, SRC);
  assert.equal(r.results, 2);
  assert.equal(r.cost, 3.75);
  assert.equal(r.costSource, 'model_usage');
  assert.equal(r.mode, 'pr');
  assert.equal(r.outcome, 'needs-you');
  assert.deepEqual(r.pr, { number: 7, url: 'https://example.test/o/r/pull/7' });
  assert.equal(r.launched, new Date(2026, 10, 20, 10, 0, 0).toISOString(), 'local time, as ISO');
  assert.equal(r.ended, new Date(SRC.logMtimeMs).toISOString());
  assert.equal(r.status, 'PR OPEN — https://example.test/o/r/pull/7');
  assert.deepEqual(r.tokens, { input: 150, cacheWrite: 25, cacheRead: 500, output: 15 });
  assert.deepEqual(Object.keys(r.phases).sort(), ['implement', 'preflight', 'test']);
  assert.equal(sumCost(r.phases), 3.75);
  assert.equal(r.minutes, 4, 'wall minutes of all rows: 0..1 preflight, 1..3 implement, 3..4 test');
});

test('runRecord: a log with only total_cost_usd, and a mixed log', () => {
  const only = runRecord({ project: 'demo-api', slug: 'x', logText: joinLines([init(), asst({ id: 'msg-t', min: 1, inp: 10 }), result({ min: 2, total: 5 })]),
    reportText: null, src: SRC, projectsDir: '/nonexistent' });
  assert.equal(only.cost, 5);
  assert.equal(only.costSource, 'total_cost_usd');
  assert.equal(only.tokens, null);

  const mixed = runRecord({ project: 'demo-api', slug: 'x', src: SRC, reportText: null, projectsDir: '/nonexistent',
    logText: joinLines([init(), asst({ id: 'msg-m', min: 1, inp: 10 }), result({ min: 2, cost: 2, tok: TOK1 }), result({ min: 3, total: 5 })]) });
  assert.equal(mixed.cost, 2, 'applyCosts sums the model-usage lines only (the known limit)');
  assert.equal(mixed.costSource, 'model_usage');
  assert.deepEqual(mixed.tokens, TOK1, 'only the line with usage gives tokens');
});

test('runRecord: no report gives null report fields; no result line gives results 0', () => {
  const r = runRecord({ project: 'demo-api', slug: 'x', logText: LOG_TWO, reportText: null, src: SRC, projectsDir: '/nonexistent' });
  for (const k of ['launched', 'mode', 'outcome', 'status', 'pr']) assert.equal(r[k], null, k);
  assert.equal(r.cost, 3.75);

  const empty = runRecord({ project: 'demo-api', slug: 'x', logText: joinLines([init(), asst({ id: 'msg-e', min: 1, inp: 10 })]),
    reportText: reportOf(), src: SRC, projectsDir: '/nonexistent' });
  assert.equal(empty.results, 0);
  assert.equal(empty.cost, null);
  assert.equal(empty.costSource, null);
  assert.equal(empty.tokens, null);
  assert.deepEqual(empty.phases, {});
});

test('runRecord: a subagent transcript moves cost to the phase that started it', () => {
  const w = world();
  try {
    const base = runRecord({ project: 'demo-api', slug: 'x', logText: LOG_AGENT(), reportText: null, src: SRC, projectsDir: path.join(w.dir, 'empty') });
    transcript(w.projectsDir);
    const r = runRecord({ project: 'demo-api', slug: 'x', logText: LOG_AGENT(), reportText: null, src: SRC, projectsDir: w.projectsDir });
    assert.ok(r.phases.test.cost > base.phases.test.cost, `test ${r.phases.test.cost} > ${base.phases.test.cost}`);
    assert.ok(r.phases.implement.cost < base.phases.implement.cost);
    assert.equal(sumCost(r.phases), 4);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('runRecord: the outcome rules of the dashboard, and the Launched format check', () => {
  const rec = (report) => runRecord({ project: 'demo-api', slug: 'x', logText: '', reportText: report, src: SRC });
  assert.equal(rec(reportOf({ outcome: 'failed', status: 'PR OPEN — fixed later' })).outcome, 'needs-you', 'a stale failed');
  assert.equal(rec(reportOf({ outcome: 'failed', status: 'FAILED: verify' })).outcome, 'failed');
  assert.equal(rec(reportOf({ outcome: 'Needs-You', status: 'RUNNING' })).outcome, 'needs-you', 'any case');
  assert.equal(rec(reportOf({ outcome: 'maybe', status: 'BLOCKED: no tests' })).outcome, 'failed');
  assert.equal(rec(reportOf({ outcome: null, status: 'PR OPEN — x' })).outcome, 'needs-you');
  assert.equal(rec(reportOf({ outcome: null, status: 'pr open — x' })).outcome, 'needs-you', 'status words in any case');
  assert.equal(rec(reportOf({ outcome: null, status: 'FAILED: test' })).outcome, 'failed');
  assert.equal(rec(reportOf({ outcome: null, status: 'CLEANED — shipped' })).outcome, null);
  assert.equal(rec(reportOf({ outcome: 'running', status: 'RUNNING' })).outcome, 'running');
  assert.equal(rec(reportOf({ launched: 'soon' })).launched, null);
  assert.equal(rec(reportOf({ status: 'X'.repeat(100) })).status.length, 80);
  const twoPrs = reportOf() + 'PR: https://example.test/o/r/pull/9\n';
  assert.equal(rec(twoPrs).pr.number, 9, 'the last PR line');
});

test('runRecord: a cleanup keeps the outcome and the PR of the previous line', () => {
  const previous = runRecord({ project: 'demo-api', slug: 'x', logText: LOG_TWO, reportText: reportOf(), src: SRC, projectsDir: '/nonexistent' });
  const cleaned = reportOf({ outcome: null, mode: null, launched: null, pr: null,
    status: 'CLEANED — shipped in abc1234, worktree and branch removed 2026-11-26' });
  const src = { ...SRC, reportSize: 99, reportMtimeMs: SRC.reportMtimeMs + 1000 };
  const r = runRecord({ project: 'demo-api', slug: 'x', logText: null, reportText: cleaned, src, previous });
  assert.equal(r.outcome, 'needs-you');
  assert.equal(r.pr.number, 7);
  assert.equal(r.mode, 'pr');
  assert.equal(r.launched, previous.launched);
  assert.match(r.status, /^CLEANED/);
  assert.equal(r.cost, 3.75, 'the usage comes from the previous line: the log did not change');
  assert.deepEqual(r.phases, previous.phases);
});

// ---------- readLedger ----------

test('readLedger: the last line of a pair; bad lines are skipped; a missing file is empty', () => {
  const dir = tmpDir();
  try {
    const f = path.join(dir, 'insights.jsonl');
    assert.equal(readLedger(f).size, 0);
    const line = (cost, extra = {}) => JSON.stringify({ v: 1, project: 'demo-api', slug: 'a', src: SRC, cost, ...extra });
    writeFileSync(f, [line(1), 'not json', JSON.stringify({ v: 1, project: 'demo-api', src: SRC }), '', line(2),
      JSON.stringify({ v: 1, project: 'demo-api', slug: 'b', src: SRC }).slice(0, 20)].join('\n'));
    const m = readLedger(f);
    assert.deepEqual([...m.keys()], ['demo-api/a']);
    assert.equal(m.get('demo-api/a').cost, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- syncLedger ----------

test('syncLedger: two projects, then a second call adds nothing', async () => {
  const w = world();
  try {
    putRun(project(w, 'demo-api'), 'run-a');
    putRun(project(w, 'demo-web'), 'run-b', { log: LOG_TWO });
    const projects = [project(w, 'demo-api'), project(w, 'demo-web')];
    const r = await syncLedger(opts(w, { projects }));
    assert.equal(r.added, 2);
    assert.equal(lines(w.file).length, 2);
    assert.equal(readLedger(w.file).get('demo-web/run-b').cost, 3.75);
    const again = await syncLedger(opts(w, { projects }));
    assert.equal(again.added, 0);
    assert.equal(again.unchanged, 2);
    assert.equal(lines(w.file).length, 2);
    assert.equal(existsSync(w.file + '.lock'), false, 'the lock is removed at the end');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a new result line and a report-only change each add one line', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a', { report: reportOf({ outcome: 'running', status: 'RUNNING', pr: null }) });
    const now = Date.now() + DEFAULT_STALE_MS + 1000;
    assert.equal((await syncLedger(opts(w, { projects: [p], now }))).added, 1);
    appendFileSync(path.join(p.autoRunsDir, 'run-a.log'), result({ min: 9, cost: 2 }) + '\n');
    assert.equal((await syncLedger(opts(w, { projects: [p], now }))).added, 1);
    assert.equal(readLedger(w.file).get('demo-api/run-a').cost, 3.5);
    assert.equal(readLedger(w.file).get('demo-api/run-a').outcome, 'running');
    writeFileSync(path.join(p.autoRunsDir, 'run-a.md'), reportOf());
    assert.equal((await syncLedger(opts(w, { projects: [p], now }))).added, 1);
    const last = readLedger(w.file).get('demo-api/run-a');
    assert.equal(last.outcome, 'needs-you');
    assert.equal(last.pr.number, 7);
    assert.equal(last.cost, 3.5);
    assert.equal(lines(w.file).length, 3);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: live runs wait; a stale running run and a run with no report count after staleMs', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'live-one');
    putRun(p, 'running-one', { report: reportOf({ outcome: 'running', status: 'RUNNING' }) });
    putRun(p, 'no-report', { report: null });
    const live = await syncLedger(opts(w, { projects: [p], isLive: (name, slug) => name === 'demo-api' && slug === 'live-one' }));
    assert.equal(live.added, 0);
    assert.equal(live.live, 3);
    const later = await syncLedger(opts(w, { projects: [p], now: Date.now() + DEFAULT_STALE_MS + 1000, isLive: (n, s) => s === 'live-one' }));
    assert.equal(later.added, 2);
    assert.equal(later.live, 1, 'a live process wins over any outcome');
    assert.equal(readLedger(w.file).get('demo-api/no-report').outcome, null);
    assert.equal(readLedger(w.file).get('demo-api/running-one').outcome, 'running');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: limit and maxBytes defer the rest', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    putRun(p, 'run-b');
    const r = await syncLedger(opts(w, { projects: [p], limit: 1 }));
    assert.equal(r.added, 1);
    assert.equal(r.deferred, 1);
    const w2 = world();
    try {
      const q = project(w2, 'demo-api');
      putRun(q, 'run-a');
      putRun(q, 'run-b');
      const s = await syncLedger(opts(w2, { projects: [q], maxBytes: 10 }));
      assert.equal(s.added, 1, 'one log larger than maxBytes is still read when it is the first');
      assert.equal(s.deferred, 1);
    } finally { rmSync(w2.dir, { recursive: true, force: true }); }
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a beforeWrite that throws stops the call and writes nothing', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    const lost = new Error('lost the lock');
    await assert.rejects(syncLedger(opts(w, { projects: [p], beforeWrite: () => { throw lost; } })), (e) => e === lost);
    assert.equal(lines(w.file).length, 0);
    assert.equal(existsSync(w.file + '.lock'), false);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: an append that fails stops the call and is no run error', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    mkdirSync(w.file, { recursive: true });   // a folder in place of the ledger: the append fails
    const failed = new Map();
    await assert.rejects(syncLedger(opts(w, { projects: [p], failed })), (e) => e.code === 'EISDIR');
    assert.equal(failed.size, 0, 'the run is not marked as failed');
    assert.equal(existsSync(w.file + '.lock'), false);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: an unreadable log and a missing folder; a failed run is not tried again at once', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    mkdirSync(path.join(p.autoRunsDir, 'x.log'));
    writeFileSync(path.join(p.autoRunsDir, 'x.md'), reportOf());   // finished, so the log is read
    putRun(p, 'run-a');
    writeFileSync(path.join(p.autoRunsDir, '_launcher.log'), 'not a run');
    const gone = { name: 'demo-web', autoRunsDir: path.join(w.dir, 'nothing-here') };
    const failed = new Map();
    const r = await syncLedger(opts(w, { projects: [p, gone], failed }));
    assert.deepEqual(r.errors, [path.join(p.autoRunsDir, 'x.log')]);
    assert.equal(r.missing, 1);
    assert.equal(r.added, 1);
    const again = await syncLedger(opts(w, { projects: [p, gone], failed }));
    assert.deepEqual(again.errors, []);
    assert.equal(again.added, 0);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a log that is gone after the folder read is no error; a failed run names its log', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    // a dangling link: readdir lists it, stat gives ENOENT (a log deleted after the folder read)
    symlinkSync(path.join(w.dir, 'no-such.log'), path.join(p.autoRunsDir, 'gone.log'));
    mkdirSync(path.join(p.autoRunsDir, 'x.log'));
    writeFileSync(path.join(p.autoRunsDir, 'x.md'), reportOf());
    putRun(p, 'run-a', { report: reportOf({ mode: 'to-pr' }) });
    const failed = new Map();
    const r = await syncLedger(opts(w, { projects: [p], failed }));
    assert.deepEqual(r.errors, [path.join(p.autoRunsDir, 'x.log')]);
    assert.equal(r.changing, 1);
    assert.equal(r.added, 1);
    assert.equal(failed.get('demo-api/x').log, path.join(p.autoRunsDir, 'x.log'));
    assert.equal(readLedger(w.file).get('demo-api/run-a').mode, 'to-pr', 'the Mode rule of parseReport()');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a read error is retried after 10 minutes; a report read error is no missing report', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    putRun(p, 'run-b');
    let thrown = false;
    const readFile = (f, enc) => {
      if (!thrown && f.endsWith('run-a.log')) { thrown = true; throw Object.assign(new Error('denied'), { code: 'EACCES' }); }
      return readFileSync(f, enc);
    };
    const failed = new Map(), now = Date.now();
    const r1 = await syncLedger(opts(w, { projects: [p], failed, now, readFile }));
    assert.equal(r1.errors.length, 1);
    assert.equal(r1.added, 1, 'the next run of the same project is still added');
    const r2 = await syncLedger(opts(w, { projects: [p], failed, now, readFile }));
    assert.equal(r2.added, 0);
    const r3 = await syncLedger(opts(w, { projects: [p], failed, now: now + 11 * 60 * 1000, readFile }));
    assert.equal(r3.added, 1);
    assert.ok(readLedger(w.file).has('demo-api/run-a'));

    const w2 = world();
    try {
      const q = project(w2, 'demo-api');
      putRun(q, 'run-a');
      const denyReport = (f, enc) => {
        if (f.endsWith('run-a.md')) throw Object.assign(new Error('denied'), { code: 'EACCES' });
        return readFileSync(f, enc);
      };
      const s = await syncLedger(opts(w2, { projects: [q], readFile: denyReport, now: Date.now() + DEFAULT_STALE_MS + 1000 }));
      assert.equal(s.errors.length, 1);
      assert.equal(s.added, 0);
      assert.equal(lines(w2.file).length, 0);
    } finally { rmSync(w2.dir, { recursive: true, force: true }); }
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a ledger whose last line has no line end', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    mkdirSync(path.dirname(w.file), { recursive: true });
    writeFileSync(w.file, '{"v":1,"project":"demo-a');
    await syncLedger(opts(w, { projects: [p] }));
    assert.ok(readLedger(w.file).has('demo-api/run-a'), 'after a partial line');

    const w2 = world();
    try {
      const q = project(w2, 'demo-api');
      putRun(q, 'run-a');
      mkdirSync(path.dirname(w2.file), { recursive: true });
      writeFileSync(w2.file, JSON.stringify({ v: 1, project: 'demo-old', slug: 'old', src: SRC }));
      await syncLedger(opts(w2, { projects: [q] }));
      const m = readLedger(w2.file);
      assert.ok(m.has('demo-old/old'), 'the old valid line stays');
      assert.ok(m.has('demo-api/run-a'));
    } finally { rmSync(w2.dir, { recursive: true, force: true }); }
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a cleanup edit keeps the outcome; two entries with one folder count once', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    assert.equal((await syncLedger(opts(w, { projects: [p, { ...p, name: 'demo-web' }] }))).added, 1);
    writeFileSync(path.join(p.autoRunsDir, 'run-a.md'), reportOf({ outcome: null,
      status: 'CLEANED — shipped in abc1234, worktree and branch removed 2026-11-26' }));
    const r = await syncLedger(opts(w, { projects: [p], now: Date.now() + DEFAULT_STALE_MS + 1000 }));
    assert.equal(r.added, 1);
    const last = readLedger(w.file).get('demo-api/run-a');
    assert.equal(last.outcome, 'needs-you');
    assert.match(last.status, /^CLEANED/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a report-only change after the transcript was deleted keeps the phases', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    transcript(w.projectsDir);
    putRun(p, 'run-a', { log: LOG_AGENT(), report: reportOf({ outcome: 'failed', status: 'FAILED: verify' }) });
    await syncLedger(opts(w, { projects: [p] }));
    const first = readLedger(w.file).get('demo-api/run-a');
    rmSync(w.projectsDir, { recursive: true, force: true });
    writeFileSync(path.join(p.autoRunsDir, 'run-a.md'), reportOf());
    assert.equal((await syncLedger(opts(w, { projects: [p] }))).added, 1);
    const last = readLedger(w.file).get('demo-api/run-a');
    assert.deepEqual(last.phases, first.phases);
    assert.equal(first.outcome, 'failed');
    assert.equal(last.outcome, 'needs-you');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: a ledger that cannot be read stops the call and writes nothing', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    mkdirSync(w.file, { recursive: true });   // a folder where the ledger is: reads fail with EISDIR
    await assert.rejects(syncLedger(opts(w, { projects: [p] })), /EISDIR/);
    assert.equal(existsSync(w.file + '.lock'), false, 'the lock is released');
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test('syncLedger: creates the ledger folder in a fresh place; a dry run writes nothing', async () => {
  const w = world();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    const dry = await syncLedger(opts(w, { projects: [p], dryRun: true }));
    assert.equal(dry.added, 1);
    assert.equal(existsSync(path.dirname(w.file)), false, 'a dry run makes no folder');
    await syncLedger(opts(w, { projects: [p] }));
    assert.equal(lines(w.file).length, 1);
    assert.equal(existsSync(w.file + '.lock'), false);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

const psOf = (pid) => execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).trim();
const waitChild = () => {
  const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  return c;
};
const stopChild = async (c) => { if (c.exitCode == null && c.signalCode == null) { c.kill('SIGKILL'); await new Promise((r) => c.once('exit', r)); } };

test('syncLedger lock: a live holder makes it busy; a dead holder is replaced; release keeps a lock of another pid', async () => {
  const w = world();
  const child = waitChild();
  try {
    const p = project(w, 'demo-api');
    putRun(p, 'run-a');
    mkdirSync(path.dirname(w.file), { recursive: true });
    const lock = w.file + '.lock';
    for (let i = 0; i < 50 && !psOf(child.pid).includes('setInterval'); i++) await new Promise((r) => setTimeout(r, 50));
    writeFileSync(lock, JSON.stringify({ pid: child.pid, cmd: psOf(child.pid) }));
    assert.deepEqual(await syncLedger(opts(w, { projects: [p] })), { busy: true, reason: 'busy' });
    assert.equal(existsSync(w.file), false);
    releaseLedgerLock(lock);
    assert.ok(existsSync(lock), 'release keeps a lock that holds another pid');
    const dead = child.pid;
    await stopChild(child);
    writeFileSync(lock, JSON.stringify({ pid: dead, cmd: 'node -e old' }));
    const r = await syncLedger(opts(w, { projects: [p] }));
    assert.equal(r.added, 1);
    assert.equal(existsSync(lock), false);
  } finally { await stopChild(child); rmSync(w.dir, { recursive: true, force: true }); }
});

test('takeLedgerLock: a stale lock is taken; a second process then gets busy', async () => {
  const dir = tmpDir();
  const lock = path.join(dir, 'insights.jsonl.lock');
  try {
    const c = waitChild();
    const dead = c.pid;
    await stopChild(c);
    writeFileSync(lock, JSON.stringify({ pid: dead, cmd: 'node -e old' }));
    assert.equal(takeLedgerLock(lock), 'ok');
    const code = `import { takeLedgerLock } from ${JSON.stringify(pathToFileURL(SCRIPT).href)}; console.log(takeLedgerLock(process.argv[1]));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', code, lock], { encoding: 'utf8' }).trim();
    assert.equal(out, 'busy');
    assert.equal(JSON.parse(readFileSync(lock, 'utf8')).pid, process.pid);
  } finally { releaseLedgerLock(lock); rmSync(dir, { recursive: true, force: true }); }
});

test('takeLedgerLock: a live pid with another command line, and an unreadable lock older than 10 s, are stale', async () => {
  const dir = tmpDir();
  const lock = path.join(dir, 'insights.jsonl.lock');
  const child = waitChild();
  try {
    // the pid runs, but another program has it now (pid reuse)
    writeFileSync(lock, JSON.stringify({ pid: child.pid, cmd: 'some-other-program --flag' }));
    assert.equal(takeLedgerLock(lock), 'ok');
    assert.equal(JSON.parse(readFileSync(lock, 'utf8')).pid, process.pid);
    releaseLedgerLock(lock);
    // a half-written lock: young is busy, older than 10 s is stale
    writeFileSync(lock, '{"pid": 12');
    assert.equal(takeLedgerLock(lock), 'busy', 'a young unreadable lock may still be in the middle of a write');
    const old = (Date.now() - 60000) / 1000;
    utimesSync(lock, old, old);
    assert.equal(takeLedgerLock(lock), 'ok');
    assert.equal(JSON.parse(readFileSync(lock, 'utf8')).pid, process.pid);
  } finally { releaseLedgerLock(lock); await stopChild(child); rmSync(dir, { recursive: true, force: true }); }
});

// ---------- registryProjects, pgrepLive ----------

test('registryProjects: only the pipeline projects', () => {
  const dir = tmpDir();
  try {
    const pipe = path.join(dir, 'demo-api'), generic = path.join(dir, 'demo-web');
    mkdirSync(path.join(pipe, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(pipe, '.claude', 'scripts', 'auto-pipeline.sh'), '');
    mkdirSync(path.join(generic, '.plans', 'auto-runs'), { recursive: true });
    writeFileSync(path.join(generic, '.plans', 'auto-runs', 'x.log'), 'x');
    const reg = path.join(dir, 'pipeline-projects.json');
    writeFileSync(reg, JSON.stringify({ projects: [{ name: 'demo-api', root: pipe }, { name: 'demo-web', root: generic }, { name: 'demo-none' },
      { name: 'demo-own-plans', root: pipe, plansDir: path.join(dir, 'elsewhere', 'plans') }] }));
    assert.deepEqual(registryProjects(reg), [
      { name: 'demo-api', autoRunsDir: path.join(pipe, '.plans', 'auto-runs') },
      { name: 'demo-own-plans', autoRunsDir: path.join(dir, 'elsewhere', 'plans', 'auto-runs') },
    ], 'a plansDir moves the auto-runs folder');
    assert.deepEqual(registryProjects(path.join(dir, 'missing.json')), []);
    const broken = path.join(dir, 'broken.json');
    writeFileSync(broken, '{"projects": [');
    assert.throws(() => registryProjects(broken), SyntaxError, 'a registry that is not JSON is no empty registry');
    assert.throws(() => registryProjects(dir), /EISDIR/, 'a registry that cannot be read is no empty registry');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('pgrepLive: the pattern, and every exit code but 0 gives false', () => {
  const dir = tmpDir();
  const oldPath = process.env.PATH;
  try {
    const bin = path.join(dir, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'pgrep'), '#!/bin/sh\nprintf "%s\\n" "$@" > "$PGREP_LOG"\nexit "$PGREP_CODE"\n', { mode: 0o755 });
    process.env.PATH = bin + ':' + oldPath;
    process.env.PGREP_LOG = path.join(dir, 'args.log');
    process.env.PGREP_CODE = '0';
    assert.equal(pgrepLive('demo.run'), true);
    assert.deepEqual(readFileSync(process.env.PGREP_LOG, 'utf8').trim().split('\n'), ['-f', '[s]kill-auto-pipeline demo\\.run\\.md']);
    process.env.PGREP_CODE = '1';
    assert.equal(pgrepLive('demo.run'), false);
    process.env.PGREP_CODE = '2';
    assert.equal(pgrepLive('demo.run'), false);
  } finally {
    process.env.PATH = oldPath;
    delete process.env.PGREP_LOG;
    delete process.env.PGREP_CODE;
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------- the command ----------

test('--migrate: one line per run, the default projects folder, --dry-run, errors and unknown options', () => {
  const home = tmpDir();
  try {
    const roots = ['demo-api', 'demo-web'].map((n) => {
      const root = path.join(home, 'Workspace', n);
      mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
      writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '');
      mkdirSync(path.join(root, '.plans', 'auto-runs'), { recursive: true });
      return root;
    });
    mkdirSync(path.join(home, '.claude'), { recursive: true });
    writeFileSync(path.join(home, '.claude', 'pipeline-projects.json'),
      JSON.stringify({ projects: [{ name: 'demo-api', root: roots[0] }, { name: 'demo-web', root: '~/Workspace/demo-web' }] }));
    const runs = (root) => path.join(root, '.plans', 'auto-runs');
    writeFileSync(path.join(runs(roots[0]), 'agent-run.log'), LOG_AGENT());
    writeFileSync(path.join(runs(roots[0]), 'agent-run.md'), reportOf());
    writeFileSync(path.join(runs(roots[1]), 'one-run.log'), LOG_ONE(1.5));
    writeFileSync(path.join(runs(roots[1]), 'one-run.md'), reportOf());
    transcript(path.join(home, '.claude', 'projects'));
    const ledger = path.join(home, '.claude', 'pipeline-dashboard', 'insights.jsonl');
    const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home } });

    const dry = cli('--migrate', '--dry-run');
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /would add: 2/);
    assert.match(dry.stdout, /would upgrade: 0/);
    assert.equal(existsSync(ledger), false, '--dry-run writes no file');

    const r = cli('--migrate');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, /added: 2/);
    assert.match(r.stdout, /^upgraded: 0$/m);
    assert.match(r.stdout, /unchanged: 0/);
    assert.ok(r.stdout.includes(ledger));
    const m = readLedger(ledger);
    assert.equal(m.size, 2);
    assert.equal(lines(ledger).length, 2);
    const base = runRecord({ project: 'demo-api', slug: 'x', logText: LOG_AGENT(), reportText: null, src: SRC, projectsDir: path.join(home, 'none') });
    assert.ok(m.get('demo-api/agent-run').phases.test.cost > base.phases.test.cost, 'the default projects folder is read');
    assert.equal(m.get('demo-web/one-run').cost, 1.5);

    // a line of the older format (v: 1) with the same files: the command upgrades it and says so
    appendFileSync(ledger, JSON.stringify({ ...m.get('demo-web/one-run'), v: 1 }) + '\n');
    const up = cli('--migrate');
    assert.equal(up.status, 0, up.stderr + up.stdout);
    assert.match(up.stdout, /^added: 0$/m);
    assert.match(up.stdout, /^upgraded: 1$/m);
    assert.equal(readLedger(ledger).get('demo-web/one-run').v, 2);

    mkdirSync(path.join(runs(roots[1]), 'broken.log'));
    writeFileSync(path.join(runs(roots[1]), 'broken.md'), reportOf());
    const bad = cli('--migrate');
    assert.equal(bad.status, 1);
    assert.ok(bad.stdout.includes(path.join(runs(roots[1]), 'broken.log')));

    const unknown = cli('--bogus');
    assert.equal(unknown.status, 1);
    assert.match(unknown.stderr, /usage/);

    writeFileSync(path.join(home, '.claude', 'pipeline-projects.json'), '{"projects": [');
    const broken = cli('--migrate');
    assert.equal(broken.status, 1, 'a broken registry is no migration of zero projects');
    assert.match(broken.stderr, /^insights: /);

    const link = path.join(home, 'insights-link.mjs');
    symlinkSync(SCRIPT, link);
    const viaLink = spawnSync(process.execPath, [link, '--bogus'], { encoding: 'utf8', env: { ...process.env, HOME: home } });
    assert.equal(viaLink.status, 1, 'the command also runs through a symlink');
    assert.match(viaLink.stderr, /usage/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('--migrate waits while another process holds the ledger lock, then writes', async () => {
  const home = tmpDir();
  const holder = waitChild();
  try {
    const root = path.join(home, 'Workspace', 'demo-api');
    mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
    writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '');
    mkdirSync(path.join(root, '.plans', 'auto-runs'), { recursive: true });
    writeFileSync(path.join(root, '.plans', 'auto-runs', 'run-a.log'), LOG_ONE(2));
    writeFileSync(path.join(root, '.plans', 'auto-runs', 'run-a.md'), reportOf());
    const dash = path.join(home, '.claude', 'pipeline-dashboard');
    mkdirSync(dash, { recursive: true });
    writeFileSync(path.join(home, '.claude', 'pipeline-projects.json'), JSON.stringify({ projects: [{ name: 'demo-api', root }] }));
    for (let i = 0; i < 50 && !psOf(holder.pid).includes('setInterval'); i++) await new Promise((r) => setTimeout(r, 50));
    const lock = path.join(dash, 'insights.jsonl.lock');
    writeFileSync(lock, JSON.stringify({ pid: holder.pid, cmd: psOf(holder.pid) }));
    const cli = spawn(process.execPath, [SCRIPT, '--migrate'], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    cli.stdout.on('data', (c) => (out += c));
    const exited = new Promise((r) => cli.once('exit', r));
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(existsSync(path.join(dash, 'insights.jsonl')), false, 'nothing is written while the lock is held');
    assert.equal(cli.exitCode, null, 'the command still waits');
    await stopChild(holder);   // the holder ends: its lock is stale now
    const code = await exited;
    assert.equal(code, 0, out);
    assert.match(out, /added: 1/);
    assert.equal(lines(path.join(dash, 'insights.jsonl')).length, 1);
  } finally { await stopChild(holder); rmSync(home, { recursive: true, force: true }); }
});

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

test('insightsRuns: v 1 and v 2 lines, the page fields only, newest first by launched or ended', () => {
  const src = { logSize: 1, logMtimeMs: 1, reportSize: null, reportMtimeMs: null };
  const ledger = new Map([
    ['demo-api/run-a', { v: 1, project: 'demo-api', slug: 'run-a', src, launched: '2026-11-20T10:00:00.000Z', ended: '2026-11-20T11:00:00.000Z',
      mode: 'pr', outcome: 'needs-you', status: 'PR OPEN — x', pr: { number: 7, url: 'https://github.test/o/r/pull/7' },
      results: 3, cost: 3.75, costSource: 'model_usage', tokens: { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 },
      phases: { implement: { cost: 2, wall: 10, active: 8 } }, minutes: 30 }],
    ['demo-web/run-b', { v: 1, project: 'demo-web', slug: 'run-b', src, launched: null, ended: '2026-11-24T09:00:00.000Z',
      mode: 'verify', outcome: 'failed', status: 'FAILED: test', pr: null, results: 1, cost: 1.25, costSource: 'total', tokens: null, minutes: 5 }],
    ['demo-web/run-c', { v: 3, project: 'demo-web', slug: 'run-c', src, launched: '2026-11-25T09:00:00.000Z', ended: '2026-11-25T09:00:00.000Z' }],
    ['demo-web/run-d', { v: 2, project: 'demo-web', slug: 'run-d', src, launched: '2026-11-19T09:00:00.000Z', ended: '2026-11-19T10:00:00.000Z',
      rounds: 2, findings: { fixed: 1, deferred: 1, decided: 0, other: 0 }, revert: { killed: 4, survived: 1, invalid: 0 }, cost: 2 }],
  ]);
  const runs = insightsRuns(ledger);
  assert.deepEqual(runs.map((r) => r.slug), ['run-b', 'run-a', 'run-d'], 'a v: 3 line is left out');
  for (const r of runs) for (const k of ['src', 'status', 'costSource', 'v']) assert.equal(k in r, false, k + ' is left out');
  assert.deepEqual(runs[1].tokens, { input: 1, cacheWrite: 0, cacheRead: 0, output: 1 }, 'the tokens go to the page ($ / Tokens switch)');
  assert.equal(runs[0].tokens, null);
  assert.deepEqual(runs[0].phases, {});
  assert.equal(runs[0].launched, null);
  assert.deepEqual(runs[1].pr, { number: 7, url: 'https://github.test/o/r/pull/7' });
  assert.equal(runs[1].cost, 3.75);
  assert.deepEqual(Object.keys(runs[1]).sort(), ['cost', 'ended', 'findings', 'launched', 'minutes', 'mode', 'outcome', 'phases', 'pr', 'project',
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
    v: 2, rounds: 2, findings: { fixed: 1, deferred: 1, decided: 1, other: 2 }, revert: { killed: 4, survived: 1, invalid: 0 },
  });
  // the same lines under ## Verification count too; **F1.** in bold counts
  const ver = reportOf() + '\n## Verification\n\n- **Round 1**: Claude.\n- **F1.** a.js — gist — fixed\n';
  assert.deepEqual(rq(ver).findings, { fixed: 1, deferred: 0, decided: 0, other: 0 });
  assert.equal(rq(ver).rounds, 1);
});

test('runRecord quality: only the review sections are read', () => {
  const r = rq(reportOf() + '\n## Browser test\n\n- Round 3 (browser): 2 findings.\n- F1. x — gist — fixed\n' +
    '\n## Implementation\n\nRevert checks: 9 killed, 0 survived, 0 invalid.\n');
  assert.deepEqual(r, { v: 2, rounds: null, findings: null, revert: null });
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
    v: 2, rounds: 1, findings: { fixed: 0, deferred: 0, decided: 0, other: 0 }, revert: null,
  });
  assert.deepEqual(rq(reportOf()), { v: 2, rounds: null, findings: null, revert: null });
  assert.deepEqual(rq(null), { v: 2, rounds: null, findings: null, revert: null });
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

test('syncLedger upgrade: a v 1 line with the same files gets one v 2 line, the log is not read', async () => {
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
    assert.equal(last.v, 2);
    assert.equal(last.rounds, 2);
    assert.deepEqual(last.findings, { fixed: 1, deferred: 1, decided: 1, other: 2 });
    assert.deepEqual(last.revert, { killed: 4, survived: 1, invalid: 0 });
    assert.equal(last.cost, 9.99, 'the cost of the old line: the log (cost 1.5) was not parsed');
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
    assert.equal(readLedger(w.file).get('demo-api/run-b').v, 2);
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
    writeFileSync(w.file, oldLine(p, 'run-a', { v: 3 }) + '\n');
    assert.equal((await syncLedger(opts(w, { projects: [p] }))).unchanged, 1);
    writeFileSync(path.join(p.autoRunsDir, 'run-a.md'), QREPORT + '\nmore\n');
    assert.equal((await syncLedger(opts(w, { projects: [p] }))).unchanged, 1, 'a changed report');
    appendFileSync(path.join(p.autoRunsDir, 'run-a.log'), result({ min: 9, cost: 2 }) + '\n');
    const r = await syncLedger(opts(w, { projects: [p] }));
    assert.equal(r.unchanged, 1, 'a changed log');
    assert.equal(r.added, 0);
    assert.equal(lines(w.file).length, 1);
    assert.equal(readLedger(w.file).get('demo-api/run-a').v, 3);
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
