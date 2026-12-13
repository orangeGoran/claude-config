// Tests of the run usage of one run (features/insights/run-stats.mjs). Every case works in a throwaway folder with
// made-up logs, made-up Codex session files and the made-up project demo-api. No case reads the real ~/.claude or ~/.codex.
//
//   node --test apps/dashboard/features/insights/run-stats.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, rmSync, realpathSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLog, phaseRows } from '../../../../.claude/scripts/run-usage.mjs';
import { runStats, codexRunUsage, formatRunStats, runStatsText, cachedRunStatsText, RUN_STATS_NOTES } from './run-stats.mjs';
import { insightsRoutes } from './routes.mjs';

const box = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'run-stats-test-')));
after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
let seq = 0;
const fresh = (name) => { const d = path.join(box, `${name}-${++seq}`); mkdirSync(d, { recursive: true }); return d; };
const NO_PROJECTS = path.join(box, 'no-projects');

// log builders (as the top of insights.test.mjs), with times in local time: BASE = 2026-11-20 10:00:00 local
const SID = 'sess-demo-1';
const BASE = new Date(2026, 10, 20, 10, 0, 0).getTime();
const T = (min) => new Date(BASE + min * 60000).toISOString();
const LAUNCHED = '2026-11-20 10:00:00';
const init = (sid = SID, min = 0) => JSON.stringify({ type: 'system', subtype: 'init', session_id: sid, timestamp: T(min) });
const asst = ({ id, min, sid = SID, inp = 0, out = 0, tools = [] }) => JSON.stringify({
  type: 'assistant', session_id: sid, parent_tool_use_id: null, timestamp: T(min),
  message: { id, usage: { input_tokens: inp, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: out }, content: tools },
});
const skill = (name) => ({ type: 'tool_use', id: 'toolu-demo-s-' + name, name: 'Skill', input: { skill: name } });
const readCall = (id, file) => ({ type: 'tool_use', id, name: 'Read', input: { file_path: file } });
const bashCall = (id) => ({ type: 'tool_use', id, name: 'Bash', input: { command: 'ls src' } });
const readResult = (toolUseId, text, sid = SID, min = 0) => JSON.stringify({
  type: 'user', session_id: sid, parent_tool_use_id: null, timestamp: T(min),
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseId, content: text }] },
});
const result = ({ min, sid = SID, cost, total, tok = null }) => JSON.stringify({
  type: 'result', session_id: sid, timestamp: T(min),
  ...(cost === undefined ? {} : { model_usage_since_last_result: { 'model-demo': {
    costUSD: cost, inputTokens: tok?.input ?? 0, cacheCreationInputTokens: tok?.cacheWrite ?? 0,
    cacheReadInputTokens: tok?.cacheRead ?? 0, outputTokens: tok?.output ?? 0 } } }),
  ...(total === undefined ? {} : { total_cost_usd: total }),
});
const joinLines = (lines) => lines.join('\n') + '\n';
const reportOf = ({ launched = LAUNCHED, worktree = null } = {}) => [
  '# Auto-pipeline run: demo', '',
  ...(worktree ? ['- **Worktree**: `' + worktree + '`'] : []),
  ...(launched ? ['- **Launched**: ' + launched] : []),
  '', '## Status: PR OPEN', '',
].join('\n');
const sumTok = (t) => t.input + t.cacheWrite + t.cacheRead + t.output;

const TOK1 = { input: 100, cacheWrite: 20, cacheRead: 300, output: 10 };
const TOK2 = { input: 50, cacheWrite: 5, cacheRead: 200, output: 5 };
// preflight 0–1, implement 1–3, verify › setup 3–4, verify › code-review 4–8 (the result lines are its lines too)
const LOG_STEPS = joinLines([
  init(),
  asst({ id: 'msg-1', min: 1, inp: 1000, out: 100, tools: [skill('skill-2-implement')] }),
  asst({ id: 'msg-2', min: 2, inp: 500, out: 50 }),
  asst({ id: 'msg-3', min: 3, inp: 200, out: 20, tools: [skill('skill-4-verify')] }),
  asst({ id: 'msg-4', min: 4, inp: 300, out: 30, tools: [skill('code-review')] }),
  asst({ id: 'msg-5', min: 6, inp: 400, out: 40 }),
  result({ min: 7, cost: 2, tok: TOK1 }),
  result({ min: 8, cost: 1, tok: TOK2 }),
]);

// Codex session files: codexDir/YYYY/MM/DD/<name>.jsonl (local day of ts)
const dayDir = (codexDir, ms) => {
  const d = new Date(ms), pad = (n) => String(n).padStart(2, '0');
  return path.join(codexDir, String(d.getFullYear()), pad(d.getMonth() + 1), pad(d.getDate()));
};
const usage = (total) => ({ input_tokens: total - 100, cached_input_tokens: 50, output_tokens: 100, reasoning_output_tokens: 0, total_tokens: total });
const codexFile = (codexDir, name, { cwd, at, originator = 'codex_exec', skillName = 'pipeline-implement', line1 = '', counts = [] }) => {
  const dir = dayDir(codexDir, at);
  mkdirSync(dir, { recursive: true });
  const lines = [
    JSON.stringify({ timestamp: new Date(at).toISOString(), type: 'session_meta',
      payload: { id: 'codex-demo-' + name, timestamp: new Date(at).toISOString(), cwd, originator, instructions: line1 } }),
    ...(skillName ? [JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user',
      content: [{ type: 'input_text', text: `Use the ${skillName} skill from this repository (.codex/skills/${skillName}/SKILL.md) and follow it exactly.` }] } })] : []),
    ...counts.map((c) => JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: c === null ? null : { total_token_usage: usage(c) } } })),
  ];
  const file = path.join(dir, name + '.jsonl');
  writeFileSync(file, joinLines(lines));
  return file;
};

test('runStats per step: exact Claude sums, the verify subtotal before its sub-rows, the totals and a session time that counts each row once', () => {
  const s = runStats({ logText: LOG_STEPS, reportText: null, logMtimeMs: BASE + 10 * 60000, projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  const names = s.steps.map((r) => r.name);
  assert.deepEqual(names, ['preflight', 'implement', 'verify', 'verify › setup', 'verify › code-review']);
  const row = (n) => s.steps.find((r) => r.name === n);
  assert.equal(sumTok(row('implement').tokens), 1500 + 150);
  assert.equal(sumTok(row('verify › code-review').tokens), 700 + 70);
  const sub = row('verify');
  assert.equal(sub.subtotal, true);
  assert.equal(names.indexOf('verify'), names.findIndex((n) => n.startsWith('verify ›')) - 1, 'the subtotal comes right before the first verify › row');
  assert.equal(sumTok(sub.tokens), 220 + 770);
  assert.equal(s.claude.total, sumTok(TOK1) + sumTok(TOK2));
  assert.equal(s.claude.cost, 3);
  assert.equal(s.claude.costSource, 'model_usage');
  const walls = s.steps.filter((r) => !r.subtotal && r.name !== 'unattributed').reduce((a, r) => a + r.wall, 0);
  assert.equal(s.sessionMin, walls);
  assert.equal(s.sessionMin, 8);
});

test('runStats: two sessions with the same step name (a resumed run) give one merged row', () => {
  const B = 'sess-demo-2';
  const log = joinLines([
    init(), asst({ id: 'm-a1', min: 1, inp: 100, out: 10, tools: [skill('skill-2-implement')] }), asst({ id: 'm-a2', min: 3, inp: 100, out: 10 }), result({ min: 4, cost: 1 }),
    init(B, 20), asst({ id: 'm-b1', sid: B, min: 21, inp: 300, out: 30, tools: [skill('skill-2-implement')] }), asst({ id: 'm-b2', sid: B, min: 25, inp: 300, out: 30 }), result({ min: 26, sid: B, cost: 1 }),
  ]);
  const s = runStats({ logText: log, reportText: null, logMtimeMs: BASE + 30 * 60000, projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  const impl = s.steps.filter((r) => r.name === 'implement');
  assert.equal(impl.length, 1);
  assert.equal(sumTok(impl[0].tokens), 220 + 660);
  const per = phaseRows(parseLog(log)).sessions.flatMap((x) => x.rows).filter((r) => r.name === 'implement');
  assert.equal(per.length, 2);
  assert.equal(impl[0].wall, per[0].wall + per[1].wall);
});

test('runStats times: run time from the earlier of Launched and the first log line, session time, no start gives null', () => {
  const mtime = BASE + 75 * 60000;
  const log = joinLines([init(), asst({ id: 't1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1 })]);
  const a = runStats({ logText: log, reportText: reportOf(), logMtimeMs: mtime, projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  assert.equal(Math.round(a.runMin), 75);
  const early = joinLines([init(SID, -30), asst({ id: 't2', min: -29, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: -28, cost: 1 })]);
  const b = runStats({ logText: early, reportText: reportOf(), logMtimeMs: mtime, projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  assert.equal(Math.round(b.runMin), 105);
  assert.equal(a.sessionMin, a.steps.filter((r) => r.name !== 'unattributed' && !r.subtotal).reduce((x, r) => x + r.wall, 0));
  const noTs = joinLines([JSON.stringify({ type: 'system', subtype: 'init', session_id: SID }), JSON.stringify({ type: 'result', session_id: SID, total_cost_usd: 1 })]);
  const c = runStats({ logText: noTs, reportText: reportOf({ launched: null }), logMtimeMs: mtime, projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  assert.equal(c.runMin, null);
  assert.match(formatRunStats(c), /Codex: not measured \(no run start time\)/);
});

test('runStats top files: grouped by path, sorted by the largest read, first 10, no Bash result', () => {
  const lines = [init(), asst({ id: 'f0', min: 1, inp: 10, tools: [skill('skill-2-implement')] })];
  // 11 paths: file-1 is 400 chars … file-11 is 4400 chars; file-3 is read twice (1200 + 2000 chars)
  for (let i = 1; i <= 11; i++) {
    lines.push(asst({ id: 'fr' + i, min: 1 + i, inp: 10, tools: [readCall('toolu-r' + i, `src/file-${i}.js`)] }), readResult('toolu-r' + i, 'x'.repeat(400 * i)));
  }
  lines.push(asst({ id: 'fr-again', min: 13, inp: 10, tools: [readCall('toolu-r3b', 'src/file-3.js')] }), readResult('toolu-r3b', 'y'.repeat(2000)));
  lines.push(asst({ id: 'fb', min: 14, inp: 10, tools: [bashCall('toolu-b1')] }), readResult('toolu-b1', 'z'.repeat(100000)));
  lines.push(asst({ id: 'fend', min: 15, inp: 10 }), result({ min: 16, cost: 1 }));
  const s = runStats({ logText: joinLines(lines), reportText: null, logMtimeMs: BASE + 20 * 60000, projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  assert.equal(s.topFiles.length, 10);
  assert.deepEqual(s.topFiles.map((f) => f.path).slice(0, 3), ['src/file-11.js', 'src/file-10.js', 'src/file-9.js']);
  for (let i = 1; i < s.topFiles.length; i++) assert.ok(s.topFiles[i - 1].largest >= s.topFiles[i].largest);
  const three = s.topFiles.find((f) => f.path === 'src/file-3.js');
  assert.equal(three.reads, 2);
  assert.equal(three.largest, 500);
  assert.equal(three.tokens, 300 + 500);
  assert.ok(!s.topFiles.some((f) => f.path.includes('ls src')), 'a Bash result is not a file read');
  assert.ok(!s.topFiles.some((f) => f.path === 'src/file-1.js'), 'the smallest of 11 files is cut');
});

test('runStats: no result line and no Codex session gives null; a Codex-only run keeps its Codex part; runStatsText with no log', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-codex-only');
  assert.equal(runStats({ logText: '', reportText: null, logMtimeMs: BASE, projectsDir: NO_PROJECTS, codexDir: cx }), null);
  const noResult = joinLines([init(), asst({ id: 'n1', min: 1, inp: 10, tools: [skill('skill-2-implement')] })]);
  assert.equal(runStats({ logText: noResult, reportText: reportOf({ worktree: wt }), logMtimeMs: BASE + 60 * 60000, projectsDir: NO_PROJECTS, codexDir: cx }), null);
  codexFile(cx, 'only', { cwd: wt, at: BASE + 5 * 60000, skillName: 'pipeline-implement', counts: [4000] });
  const s = runStats({ logText: noResult, reportText: reportOf({ worktree: wt }), logMtimeMs: BASE + 60 * 60000, projectsDir: NO_PROJECTS, codexDir: cx });
  assert.equal(s.claude, null);
  assert.equal(s.steps.find((r) => r.name === 'implement').codex.total, 4000);
  assert.match(formatRunStats(s), /Claude: no finished session in the run log/);
  assert.equal(runStatsText({ logFile: path.join(box, 'missing.log'), reportFile: path.join(box, 'missing.md'), projectsDir: NO_PROJECTS, codexDir: cx }), '(no run log)');
});

test('cachedRunStatsText: no log, the cache inside its age, a new Codex total after the age, new numbers at once after a log append (worker thread build)', async () => {
  const dir = fresh('cache'), cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-cache');
  const cache = new Map();
  const logFile = path.join(dir, 'run.log'), reportFile = path.join(dir, 'run.md');
  const opts = (now) => ({ logFile, reportFile, projectsDir: NO_PROJECTS, codexDir: cx, now, maxAgeMs: 1000 });
  assert.equal(await cachedRunStatsText(cache, 'demo-api/run', opts(0)), '(no run log)');
  assert.equal(cache.size, 0);
  writeFileSync(reportFile, reportOf({ worktree: wt }));
  writeFileSync(logFile, joinLines([init(), asst({ id: 'c1', min: 1, inp: 1000, out: 100, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1, tok: TOK1 })]));
  codexFile(cx, 'first', { cwd: wt, at: BASE + 60000, counts: [5000] });
  const first = await cachedRunStatsText(cache, 'demo-api/run', opts(10));
  assert.match(first, /Codex tokens: 5\.0k \(1 session;/);
  assert.equal(first, runStatsText({ logFile, reportFile, projectsDir: NO_PROJECTS, codexDir: cx }), 'the worker gives the same text as runStatsText()');
  codexFile(cx, 'second', { cwd: wt, at: BASE + 90000, counts: [3000] });
  assert.equal(await cachedRunStatsText(cache, 'demo-api/run', opts(500)), first, 'inside the age: the cached text');
  const later = await cachedRunStatsText(cache, 'demo-api/run', opts(2000));
  assert.match(later, /Codex tokens: 8\.0k \(2 sessions;/);
  appendFileSync(logFile, joinLines([asst({ id: 'c2', min: 3, inp: 9000, out: 900 }), result({ min: 4, cost: 2, tok: TOK2 })]));
  const appended = await cachedRunStatsText(cache, 'demo-api/run', opts(2001));
  assert.notEqual(appended, later);
  assert.match(appended, /cost \$3\.00/);
});

test('cachedRunStatsText: two requests during one build share it; a failed build leaves no entry and keeps the error code (worker thread)', async () => {
  const dir = fresh('cache-share'), cache = new Map();
  const logFile = path.join(dir, 'run.log'), reportFile = path.join(dir, 'run.md');
  writeFileSync(logFile, joinLines([init(), asst({ id: 'p1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1 })]));
  let calls = 0, release;
  const build = () => { calls++; return new Promise((r) => { release = () => r('demo text'); }); };
  const opts = { logFile, reportFile, projectsDir: NO_PROJECTS, codexDir: fresh('cx'), now: 10, maxAgeMs: 1000, build };
  let otherRelease;
  cache.set('demo-api/other', { stamp: 'y', at: 0, pending: new Promise((r) => { otherRelease = r; }) });
  const a = cachedRunStatsText(cache, 'demo-api/run', opts);
  // past maxAgeMs while the build runs: the request still joins it, and the running build of another run stays
  const b = cachedRunStatsText(cache, 'demo-api/run', { ...opts, now: 5000 });
  await new Promise((r) => setImmediate(r));
  assert.equal(calls, 1, 'one build for both requests');
  assert.equal(cache.has('demo-api/other'), true, 'a running build of another run is not pruned');
  otherRelease('x');
  release();
  assert.deepEqual(await Promise.all([a, b]), ['demo text', 'demo text']);
  const kept = cache.get('demo-api/run');
  assert.equal(kept.text, 'demo text');
  assert.equal(kept.pending, undefined, 'the finished build replaces the running entry');
  // a folder in place of the report: runStatsText() throws EISDIR inside the worker
  const bad = fresh('cache-bad'), badLog = path.join(bad, 'run.log'), badReport = path.join(bad, 'run.md');
  writeFileSync(badLog, joinLines([init(), result({ min: 2, cost: 1 })]));
  mkdirSync(badReport);
  await assert.rejects(cachedRunStatsText(cache, 'demo-api/bad', { logFile: badLog, reportFile: badReport, projectsDir: NO_PROJECTS, codexDir: fresh('cx') }), { code: 'EISDIR' });
  assert.equal(cache.has('demo-api/bad'), false);
});

test('cachedRunStatsText: a build of an older log does not replace or remove the entry of a newer build', async () => {
  const dir = fresh('cache-race'), cache = new Map();
  const logFile = path.join(dir, 'run.log'), reportFile = path.join(dir, 'run.md');
  writeFileSync(logFile, joinLines([init(), result({ min: 2, cost: 1 })]));
  const gates = [];
  const build = () => new Promise((resolve, reject) => gates.push({ resolve, reject }));
  const opts = { logFile, reportFile, projectsDir: NO_PROJECTS, codexDir: fresh('cx'), now: 10, maxAgeMs: 1000, build };
  const older = cachedRunStatsText(cache, 'demo-api/run', opts);
  appendFileSync(logFile, joinLines([result({ min: 3, cost: 1 })]));
  const newer = cachedRunStatsText(cache, 'demo-api/run', opts);
  await new Promise((r) => setImmediate(r));
  assert.equal(gates.length, 2, 'a log change starts a new build');
  gates[1].resolve('new text');
  assert.equal(await newer, 'new text');
  gates[0].resolve('old text');
  assert.equal(await older, 'old text');
  assert.equal(cache.get('demo-api/run').text, 'new text', 'the older answer does not replace the newer entry');
  // the same with an older build that fails: the newer entry stays
  appendFileSync(logFile, joinLines([result({ min: 4, cost: 1 })]));
  const older2 = cachedRunStatsText(cache, 'demo-api/run', opts);
  appendFileSync(logFile, joinLines([result({ min: 5, cost: 1 })]));
  const newer2 = cachedRunStatsText(cache, 'demo-api/run', opts);
  await new Promise((r) => setImmediate(r));
  gates[3].resolve('newest text');
  await newer2;
  gates[2].reject(Object.assign(new Error('demo failure'), { code: 'EDEMO' }));
  await assert.rejects(older2, { code: 'EDEMO' });
  assert.equal(cache.get('demo-api/run')?.text, 'newest text', 'the failed older build does not remove the newer entry');
});

test('cachedRunStatsText: the default build runs off the main thread (a setImmediate fires before the answer)', async () => {
  const dir = fresh('cache-thread'), cache = new Map();
  const logFile = path.join(dir, 'run.log');
  writeFileSync(logFile, joinLines([init(), asst({ id: 't1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1 })]));
  let ticked = false;
  setImmediate(() => { ticked = true; });
  const text = await cachedRunStatsText(cache, 'demo-api/run', { logFile, reportFile: path.join(dir, 'none.md'), projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  assert.match(text, /## Per step/);
  assert.equal(ticked, true, 'a build on the main thread answers before the event loop turns');
});

test('codexRunUsage edge cases: not measured sessions, the prompt line, no start, a symlinked worktree, no Codex folder, info null', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-edges');
  const from = BASE, to = BASE + 60 * 60000;
  codexFile(cx, 'a-measured', { cwd: wt, at: BASE + 60000, skillName: 'pipeline-implement', counts: [1000, 5000] });
  codexFile(cx, 'b-none', { cwd: wt, at: BASE + 120000, skillName: 'pipeline-implement', counts: [] });
  codexFile(cx, 'c-line1', { cwd: wt, at: BASE + 180000, skillName: null, line1: 'Use the pipeline-test skill from this repository', counts: [700] });
  codexFile(cx, 'd-null-after', { cwd: wt, at: BASE + 240000, skillName: 'test-review', counts: [900, null] });
  const u = codexRunUsage({ worktree: wt, from, to, codexDir: cx });
  assert.equal(u.sessions.length, 4);
  assert.equal(u.unmeasured, 1);
  assert.equal(u.total, 5000 + 700 + 900, 'only measured sessions; the measured value before info: null counts');
  assert.equal(u.sessions.find((x) => x.total === null).step, 'implement');
  assert.equal(u.sessions.find((x) => x.total === 700).step, 'codex (other)', 'a prompt only on line 1 gives codex (other)');
  assert.equal(u.sessions.find((x) => x.total === 900).step, 'verify › test-review');
  // the step row: one measured (5000) and one not measured session
  const log = joinLines([init(), asst({ id: 'e1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1 })]);
  const s = runStats({ logText: log, reportText: reportOf({ worktree: wt }), logMtimeMs: to, projectsDir: NO_PROJECTS, codexDir: cx });
  assert.match(formatRunStats(s), /\| implement \|[^\n]*\| 5\.0k \(\+1 not measured\) \|/);
  // no start: no folder read
  assert.equal(codexRunUsage({ worktree: wt, from: NaN, to, codexDir: path.join(box, 'never-read') }), null);
  assert.equal(codexRunUsage({ worktree: '', from, to, codexDir: cx }), null);
  // a symlinked worktree: Codex writes the real path
  const realWt = fresh('real-wt'), link = path.join(box, 'link-wt-' + seq);
  symlinkSync(realWt, link);
  const cx2 = fresh('cx');
  codexFile(cx2, 'real', { cwd: realWt, at: BASE + 60000, counts: [1234] });
  codexFile(cx2, 'below', { cwd: realWt + '/apps', at: BASE + 70000, counts: [1] });
  assert.equal(codexRunUsage({ worktree: link, from, to, codexDir: cx2 }).total, 1235);
  // no Codex folder: not measured, not "no session found"
  const gone = path.join(box, 'no-codex-here');
  assert.deepEqual(codexRunUsage({ worktree: wt, from, to, codexDir: gone }), { unavailable: 'no ~/.codex/sessions folder' });
  const g = formatRunStats(runStats({ logText: log, reportText: reportOf({ worktree: wt }), logMtimeMs: to, projectsDir: NO_PROJECTS, codexDir: gone }));
  assert.match(g, /Codex: not measured \(no ~\/\.codex\/sessions folder\)/);
  assert.doesNotMatch(g, /no session found/);
  // only not measured sessions: the Totals sums are n/a, not 0
  const cx3 = fresh('cx');
  codexFile(cx3, 'none-only', { cwd: wt, at: BASE + 60000, skillName: 'pipeline-implement', counts: [] });
  const n = formatRunStats(runStats({ logText: log, reportText: reportOf({ worktree: wt }), logMtimeMs: to, projectsDir: NO_PROJECTS, codexDir: cx3 }));
  assert.match(n, /- Codex tokens: n\/a \(1 session; cached input n\/a, output n\/a; 1 not measured\)/);
});

test('runStats relaunch: a Codex session at the time of the first log session, 3 hours before Launched, counts', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-relaunch');
  const log = joinLines([init(), asst({ id: 'r1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1 })]);
  codexFile(cx, 'early', { cwd: wt, at: BASE + 60000, counts: [2500] });
  const s = runStats({ logText: log, reportText: reportOf({ worktree: wt, launched: '2026-11-20 13:00:00' }), logMtimeMs: BASE + 4 * 3600000, projectsDir: NO_PROJECTS, codexDir: cx });
  assert.equal(s.codex.total, 2500);
});

test('runStatsText: a log with no report gives the Claude numbers; a report read error that is not ENOENT throws', () => {
  const dir = fresh('text'), logFile = path.join(dir, 'run.log');
  writeFileSync(logFile, joinLines([init(), asst({ id: 'x1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1.5, tok: TOK1 })]));
  const t = runStatsText({ logFile, reportFile: path.join(dir, 'none.md'), projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  assert.match(t, /Claude tokens: 430 /);
  assert.match(t, /cost \$1\.50/);
  const folder = fresh('report-is-a-folder');
  assert.throws(() => runStatsText({ logFile, reportFile: folder, projectsDir: NO_PROJECTS, codexDir: fresh('cx') }));
});

test('runStats: result lines with no model_usage_since_last_result give Claude tokens n/a and the cost from total_cost_usd', () => {
  const log = joinLines([init(), asst({ id: 'y1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, total: 1.75 })]);
  const s = runStats({ logText: log, reportText: null, logMtimeMs: BASE + 5 * 60000, projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  assert.equal(s.claude.tokens, null);
  assert.match(formatRunStats(s), /- Claude tokens: n\/a; cost \$1\.75 \(from total_cost_usd\)/);
});

test('codexRunUsage match: only codex_exec sessions of this worktree inside the run window count, by step', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-match');
  const from = BASE, to = BASE + 60 * 60000;
  codexFile(cx, 'a', { cwd: wt, at: BASE + 5 * 60000, skillName: 'pipeline-implement', counts: [1000, 5000] });
  codexFile(cx, 'b', { cwd: wt, at: BASE + 30 * 60000, skillName: 'validate-implementation', counts: [3000] });
  codexFile(cx, 'c', { cwd: path.join(box, 'worktrees', 'demo-api', 'another-run'), at: BASE + 10 * 60000, counts: [7000] });
  codexFile(cx, 'd', { cwd: wt, at: BASE - 2 * 3600000, counts: [9000] });
  codexFile(cx, 'e', { cwd: wt, at: BASE + 10 * 60000, originator: 'codex_cli_rs', counts: [11000] });
  // the 1-minute slack: 30 s before `from` counts, 90 s after `to` does not
  codexFile(cx, 'f', { cwd: wt, at: from - 30000, counts: [400] });
  codexFile(cx, 'g', { cwd: wt, at: to + 90000, counts: [13000] });
  const u = codexRunUsage({ worktree: wt, from, to, codexDir: cx });
  assert.deepEqual(u.sessions.map((x) => [x.step, x.total]).sort(), [['implement', 400], ['implement', 5000], ['verify › code-review', 3000]]);
  assert.equal(u.total, 8400);
  assert.equal(u.unmeasured, 0);
});

test('codexRunUsage: a day folder after midnight, no worktree, a broken JSON line', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-235000-night');
  const from = new Date(2026, 10, 20, 23, 50).getTime(), at = new Date(2026, 10, 21, 0, 5).getTime(), to = new Date(2026, 10, 21, 0, 30).getTime();
  const file = codexFile(cx, 'night', { cwd: wt, at, counts: [600] });
  assert.match(file, /2026\/11\/21/);
  appendFileSync(file, '{ not json\n{"type":"event_msg","payload":{"type":"token_cou');
  const u = codexRunUsage({ worktree: wt, from, to, codexDir: cx });
  assert.equal(u.total, 600);
  assert.equal(codexRunUsage({ worktree: null, from, to, codexDir: cx }), null);
  // the walk starts one day early: a session at 23:59:45 inside the slack of a run that starts at 00:00:30 the next day
  const cx2 = fresh('cx');
  const early = codexFile(cx2, 'early', { cwd: wt, at: new Date(2026, 10, 20, 23, 59, 45).getTime(), counts: [250] });
  assert.match(early, /2026\/11\/20/);
  const e = codexRunUsage({ worktree: wt, from: new Date(2026, 10, 21, 0, 0, 30).getTime(), to: new Date(2026, 10, 21, 0, 20).getTime(), codexDir: cx2 });
  assert.equal(e.total, 250);
});

test('runStats with Codex: the total in the Claude step row; a Codex step with no Claude row gets its own row', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-rows');
  codexFile(cx, 'impl', { cwd: wt, at: BASE + 60000, skillName: 'pipeline-implement', counts: [4200] });
  codexFile(cx, 'test', { cwd: wt, at: BASE + 120000, skillName: 'pipeline-test', counts: [1800] });
  const log = joinLines([init(), asst({ id: 'w1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1 })]);
  const s = runStats({ logText: log, reportText: reportOf({ worktree: wt }), logMtimeMs: BASE + 30 * 60000, projectsDir: NO_PROJECTS, codexDir: cx });
  assert.equal(s.steps.find((r) => r.name === 'implement').codex.total, 4200);
  const t = s.steps.find((r) => r.name === 'test');
  assert.equal(t.codex.total, 1800);
  assert.equal(sumTok(t.tokens), 0);
  assert.equal(t.wall, null);
  assert.equal(s.steps.at(-1).name, 'test', 'the Codex-only row comes last');
});

test('runStats with a Codex-only verify › row: it comes after the last verify › row, and the verify subtotal keeps its Claude cost and minutes', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-codex-review');
  codexFile(cx, 'review', { cwd: wt, at: BASE + 4 * 60000, skillName: 'validate-implementation', counts: [3000] });
  const log = joinLines([
    init(),
    asst({ id: 'v1', min: 1, inp: 100, out: 10, tools: [skill('skill-2-implement')] }),
    asst({ id: 'v2', min: 3, inp: 100, out: 10, tools: [skill('skill-4-verify')] }),
    asst({ id: 'v3', min: 6, inp: 100, out: 10, tools: [readCall('toolu-ship', '.claude/skills/skill-5-ship/SKILL.md')] }),
    asst({ id: 'v4', min: 8, inp: 100, out: 10 }),
    result({ min: 9, cost: 1 }),
  ]);
  const s = runStats({ logText: log, reportText: reportOf({ worktree: wt }), logMtimeMs: BASE + 10 * 60000, projectsDir: NO_PROJECTS, codexDir: cx });
  assert.deepEqual(s.steps.map((r) => r.name), ['preflight', 'implement', 'verify', 'verify › setup', 'verify › code-review', 'ship']);
  const row = (n) => s.steps.find((r) => r.name === n);
  assert.equal(row('verify').wall, row('verify › setup').wall);
  assert.equal(row('verify').cost, row('verify › setup').cost);
  assert.notEqual(row('verify').wall, null);
  assert.equal(row('verify').codex.total, 3000);
});

test('codexRunUsage: the prompt phrase in a tool output (not a user message) gives codex (other)', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-tool-output');
  const file = codexFile(cx, 'quote', { cwd: wt, at: BASE + 60000, skillName: null, counts: [800] });
  appendFileSync(file, JSON.stringify({ type: 'response_item', payload: { type: 'function_call_output', call_id: 'call-demo-1',
    output: 'codex exec "Use the validate-implementation skill from this repository and follow it exactly."' } }) + '\n');
  const u = codexRunUsage({ worktree: wt, from: BASE, to: BASE + 60 * 60000, codexDir: cx });
  assert.deepEqual(u.sessions.map((x) => [x.step, x.total]), [['codex (other)', 800]]);
});

test('codexRunUsage: the prompt phrase in the AGENTS.md user message does not set the step; the real prompt after it does', () => {
  const cx = fresh('cx'), wt = path.join(box, 'worktrees', 'demo-api', '20261120-100000-agents-text');
  const file = codexFile(cx, 'agents', { cwd: wt, at: BASE + 60000, skillName: null, counts: [] });
  appendFileSync(file, joinLines([
    JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text',
      text: `# AGENTS.md instructions for ${wt}\n\n<INSTRUCTIONS>\nRun: "Use the validate-implementation skill from this repository".\n</INSTRUCTIONS>` }] } }),
    JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text',
      text: 'Use the pipeline-test skill from this repository (.codex/skills/pipeline-test/SKILL.md) and follow it exactly.' }] } }),
    JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: usage(900) } } }),
  ]));
  const u = codexRunUsage({ worktree: wt, from: BASE, to: BASE + 60 * 60000, codexDir: cx });
  assert.deepEqual(u.sessions.map((x) => [x.step, x.total]), [['test', 900]]);
});

test('runStats top files: a Read that failed is not a file read', () => {
  const errResult = JSON.stringify({ type: 'user', session_id: SID, parent_tool_use_id: null, timestamp: T(3),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu-err', is_error: true, content: 'File does not exist.' + 'e'.repeat(4000) }] } });
  const log = joinLines([init(), asst({ id: 'g0', min: 1, inp: 10, tools: [skill('skill-2-implement')] }),
    asst({ id: 'g1', min: 2, inp: 10, tools: [readCall('toolu-ok', 'src/ok.js')] }), readResult('toolu-ok', 'x'.repeat(400)),
    asst({ id: 'g2', min: 3, inp: 10, tools: [readCall('toolu-err', 'src/missing.js')] }), errResult,
    asst({ id: 'g3', min: 4, inp: 10 }), result({ min: 5, cost: 1 })]);
  const s = runStats({ logText: log, reportText: null, logMtimeMs: BASE + 10 * 60000, projectsDir: NO_PROJECTS, codexDir: fresh('cx') });
  assert.deepEqual(s.topFiles.map((f) => f.path), ['src/ok.js']);
});

test('cachedRunStatsText: an entry older than the age of another run leaves the Map', async () => {
  const dir = fresh('cache-evict'), cache = new Map();
  const logFile = path.join(dir, 'run.log');
  writeFileSync(logFile, joinLines([init(), asst({ id: 'k1', min: 1, inp: 10, tools: [skill('skill-2-implement')] }), result({ min: 2, cost: 1 })]));
  cache.set('demo-api/old-run', { stamp: 'x', at: 0, text: 'old' });
  await cachedRunStatsText(cache, 'demo-api/run', { logFile, reportFile: path.join(dir, 'none.md'), projectsDir: NO_PROJECTS, codexDir: fresh('cx'), now: 5000, maxAgeMs: 1000 });
  assert.deepEqual([...cache.keys()], ['demo-api/run']);
});

test('formatRunStats: four headings, a | in a path becomes ¦, each table row has the header column count, n/a for no wall, no Codex', () => {
  const stats = {
    claude: { tokens: { ...TOK1 }, total: sumTok(TOK1), cost: 1.2, costSource: 'model_usage' },
    runMin: 12.34, sessionMin: null, codex: null, codexWhy: null, notes: [],
    steps: [{ name: 'implement', tokens: { ...TOK1 }, cost: 1.2, wall: null, active: null, maxContext: 1500, codex: null }],
    topFiles: [{ path: 'src/a|b`c.js', reads: 1, largest: 1200, tokens: 1200, carried: 2400000 }],
  };
  const t = formatRunStats(stats);
  for (const h of ['## Totals', '## Per step', '## Biggest files read (top 10)', '## Notes']) assert.ok(t.includes(h), h);
  assert.ok(t.includes("src/a¦b'c.js"));
  assert.match(t, /\| implement \| 430 \| 300 \| 10 \| — \| 1\.20 \| n\/a \| n\/a \| 1\.5k \|/);
  assert.match(t, /Codex: no session found for this worktree/);
  assert.match(t, /Session time: n\/a min/);
  const pipes = (l) => (l.match(/\|/g) || []).length;
  for (const block of t.split('\n\n')) {
    const rows = block.split('\n').filter((l) => l.startsWith('|'));
    if (!rows.length) continue;
    for (const r of rows) assert.equal(pipes(r), pipes(rows[0]), r);
  }
});

test('runStatsText json: { stats, notes } of runStats(); the worker build and the route give it for ?format=json, Markdown without it', async () => {
  const dir = fresh('json'), cx = fresh('cx'), logFile = path.join(dir, 'run.log'), reportFile = path.join(dir, 'run.md');
  writeFileSync(logFile, LOG_STEPS);
  const j = JSON.parse(runStatsText({ logFile, reportFile, projectsDir: NO_PROJECTS, codexDir: cx, format: 'json' }));
  assert.deepEqual(j.stats.steps.map((r) => r.name), ['preflight', 'implement', 'verify', 'verify › setup', 'verify › code-review']);
  assert.equal(j.stats.claude.cost, 3);
  assert.deepEqual(j.notes, [...RUN_STATS_NOTES]);
  assert.equal(runStatsText({ logFile: path.join(dir, 'missing.log'), reportFile, projectsDir: NO_PROJECTS, codexDir: cx, format: 'json' }), '(no run log)', 'a missing log stays plain text');
  const cache = new Map();
  const viaWorker = await cachedRunStatsText(cache, 'demo-api/run#json', { logFile, reportFile, projectsDir: NO_PROJECTS, codexDir: cx, format: 'json' });
  assert.deepEqual(JSON.parse(viaWorker), j, 'the worker passes the format on');
  // the route: ?format=json gives JSON, no format gives Markdown, each in its own cache entry
  const proj = { name: 'demo-api', autoRunsDir: dir };
  writeFileSync(path.join(dir, 'plan-a.log'), LOG_STEPS);
  const sent = [];
  const { routes } = insightsRoutes({ insightsBody: () => '{}', redact: (x) => x, json: (res, code, body) => sent.push({ code, body }), text: (res, body) => sent.push({ body }), safeName: (n) => /^[\w.-]+$/.test(n) });
  const usageRoute = routes.find((r) => r.path === '/api/run-usage');
  await usageRoute.handler({ res: {}, url: new URL('http://x/api/run-usage?project=demo-api&slug=plan-a&format=json'), slug: 'plan-a', getProj: () => proj });
  await usageRoute.handler({ res: {}, url: new URL('http://x/api/run-usage?project=demo-api&slug=plan-a'), slug: 'plan-a', getProj: () => proj });
  assert.equal(JSON.parse(sent[0].body).stats.claude.cost, 3);
  assert.match(sent[1].body, /^## Totals/);
});
