// Tests of side-a.mjs: side A from the records of a past run. Made-up transcripts, rollouts and runs in temp folders only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { rollouts, findPlanSession, mergeWindows, planSessions, sideAMetrics, slugMs, windowUsage, writeSideA } from '../side-a.mjs';
import { diffStat } from '../metrics.mjs';
import { folder, fakeRepo, fakeTranscript, fakeRollout, fakeRun, tl } from './ab-helpers.mjs';

const SLUG = '20260105-100000-ana-button';
const S = slugMs(SLUG);
const sec = (n) => S + n * 1000;
const u = (input, output = 0) => ({ input_tokens: input, output_tokens: output });
const write = (id, file) => ({ id, name: 'Write', input: { file_path: file, content: 'x' } });

/**
 * A plan session and a run of ticket 9001 with fixed numbers:
 * plan window +60 s (skill-1-plan line) to +200 s (validation round 1; the round 2 Write at +350 s is after the run start),
 * tokens 15 + 20 + 30 + 7 (subagent) = 72,
 * one Codex rollout of 500 tokens; run from +300 s (Launched) to +900 s (log change time), FAKE_LOG (0.5 USD, 460 tokens),
 * one background check-slot call with `started after 20s`, one Codex run rollout of 1000 tokens.
 */
function scenario(t) {
  const root = folder(t, 'ab-side-a-');
  const projectsDir = path.join(root, 'projects'), codexDir = path.join(root, 'codex'), tasks = path.join(root, 'tasks');
  mkdirSync(codexDir, { recursive: true });
  mkdirSync(tasks, { recursive: true });
  const r = fakeRepo(t);
  const planFile = `${r.repo}/.plans/${SLUG}.md`;
  fakeTranscript(t, {
    projectsDir, project: '-work-main', sessionId: 'plan-s',
    lines: [
      tl.assistant(sec(10), 'm0', { usage: u(1000) }),
      tl.user(sec(60), '<command-name>/skill-1-plan</command-name> Ana Example adds a button'),
      tl.assistant(sec(70), 'm1', { usage: u(10, 5) }),
      tl.assistant(sec(71), 'm1', { usage: u(10, 5) }),
      tl.assistant(sec(100), 'm2', { use: write('w1', planFile), usage: u(20) }),
      tl.assistant(sec(200), 'm3', { use: write('w2', `${r.repo}/.plans/.validations/${SLUG}-validation-round-1.md`), usage: u(30) }),
      tl.assistant(sec(350), 'm5', { use: write('w4', `${r.repo}/.plans/.validations/${SLUG}-validation-round-2.md`), usage: u(40) }),
      tl.assistant(sec(400), 'm4', { use: write('w3', planFile), usage: u(5000) }),
    ],
    subagents: [[tl.assistant(sec(150), 'sa1', { usage: u(7) }), tl.assistant(sec(500), 'sa2', { usage: u(9000) })]],
  });
  fakeRollout(t, { codexDir, startMs: sec(120), cwd: r.repo, prompt: `Validate the plan .plans/${SLUG}.md`, tokens: 500 });
  fakeRollout(t, { codexDir, startMs: sec(130), cwd: r.repo, prompt: 'Validate the plan .plans/20260105-090000-other.md', tokens: 9999 });

  const run = fakeRun(t, { repo: r.repo, slug: SLUG, launchedMs: sec(300), firstMs: sec(310), endMs: sec(900) });
  const out = path.join(tasks, 'bg1.output');
  writeFileSync(out, '[check-slot] in line: 1 tickets ahead, 8/8 cores in use; waiting…\n[check-slot] started after 20s\n[check-slot] one: 1 ticket, 4 workers\n[check-slot] done: exit 0\n');
  utimesSync(out, new Date(sec(420)), new Date(sec(420)));
  fakeTranscript(t, {
    projectsDir, project: '-work-wt-ana', sessionId: 's-run',
    lines: [
      tl.assistant(sec(320), 'r1', { use: { id: 'b1', name: 'Bash', input: { command: 'node .claude/scripts/check-slot.mjs one src/a.test.mjs' } } }),
      tl.result(sec(321), 'b1', `Command running in background with ID: bg1. Output is being written to: ${out}. You will be notified.`),
      tl.assistant(sec(330), 'r2', { use: { id: 'b2', name: 'Bash', input: { command: 'node .claude/scripts/suite-mark.mjs scope full --base main' } } }),
      tl.result(sec(331), 'b2', 'scoped: 3 test files (2 changed files)'),
    ],
  });
  fakeRollout(t, {
    codexDir, startMs: sec(600), cwd: '/work/wt-ana', prompt: 'Use the pipeline-test skill from this repository', tokens: 1000,
    commands: [{ command: 'node .claude/scripts/check-slot.mjs one src/a.test.mjs', output: '[check-slot] one: 1 ticket, 4 workers\n[check-slot] done: exit 0', duration: { secs: 40, nanos: 0 }, endMs: sec(700) }],
  });
  const ticket = { number: 9001, pr: 42, base: r.base, merge: r.merge, repo: r.repo };
  return { r, ticket, projectsDir, codexDir, runsDir: run.runsDir };
}

test('rollouts gives the file, cwd, start, prompt and tokens of each rollout in the range and skips one outside it', (t) => {
  const codexDir = path.join(folder(t), 'codex');
  const inFile = fakeRollout(t, { codexDir, startMs: sec(100), cwd: '/work/repo', prompt: 'hello Ana', tokens: 42 });
  fakeRollout(t, { codexDir, startMs: sec(5000), cwd: '/work/repo', prompt: 'late', tokens: 1 });
  fakeRollout(t, { codexDir, startMs: sec(100), cwd: '/work/other', prompt: 'other folder', tokens: 1 });
  fakeRollout(t, { codexDir, startMs: sec(110), cwd: '/work/repo/sub', prompt: 'below the root', tokens: null });
  const got = rollouts({ codexDir, from: sec(0), to: sec(1000), roots: ['/work/repo'] }).sort((a, b) => a.startMs - b.startMs);
  // endMs: the token_count line 1 s after the start; a rollout with no later line ends at its start
  assert.deepEqual(got, [
    { file: inFile, cwd: '/work/repo', startMs: sec(100), endMs: sec(101), prompt: 'hello Ana', tokens: 42 },
    { file: got[1].file, cwd: '/work/repo/sub', startMs: sec(110), endMs: sec(110), prompt: 'below the root', tokens: null },
  ]);
});

test('findPlanSession finds the first Write of the plan, also in a chat that went on after the launch, and skips an old transcript', (t) => {
  const projectsDir = path.join(folder(t), 'projects');
  const planFile = `/work/repo/.plans/${SLUG}.md`;
  const late = fakeTranscript(t, { projectsDir, project: '-a', sessionId: 'later', lines: [tl.assistant(sec(900), 'x', { use: write('w9', planFile) })] });
  const lead = fakeTranscript(t, { projectsDir, project: '-b', sessionId: 'lead', lines: [
    tl.assistant(sec(50), 'y', { use: write('w1', '/work/repo/.plans/other.md') }),
    tl.assistant(sec(100), 'z', { use: write('w2', planFile) }),
    tl.assistant(sec(99999), 'z2', { use: write('w3', '/work/repo/.plans/more.md') }),
  ] });
  const old = fakeTranscript(t, { projectsDir, project: '-c', sessionId: 'old', lines: [tl.assistant(sec(10), 'o', { use: write('w0', planFile) })] });
  utimesSync(old, new Date(S - 3600000), new Date(S - 3600000));
  assert.ok(late && lead);
  assert.deepEqual(findPlanSession({ projectsDir, slug: SLUG, from: S }), { file: lead, sessionId: 'lead', writeMs: sec(100) });
});

test('windowUsage counts a repeated message id once and leaves out lines outside the window', (t) => {
  const projectsDir = path.join(folder(t), 'projects');
  const file = fakeTranscript(t, { projectsDir, sessionId: 'w', lines: [
    tl.assistant(sec(1), 'a', { usage: u(100) }), tl.assistant(sec(10), 'b', { usage: u(3, 1) }), tl.assistant(sec(11), 'b', { usage: u(3, 1) }),
    tl.assistant(sec(50), 'c', { usage: u(100) }),
  ] });
  assert.deepEqual(windowUsage({ file, from: sec(5), to: sec(20) }), { tokens: { input: 3, cacheWrite: 0, cacheRead: 0, output: 1 }, firstMs: sec(10), lastMs: sec(11) });
});

test('windowUsage with a shared seen set counts an anonymous line of each file and a real message id once', (t) => {
  const projectsDir = path.join(folder(t), 'projects');
  const anon = (ms, usage) => ({ type: 'assistant', timestamp: new Date(ms).toISOString(), message: { role: 'assistant', usage, content: [] } });
  const f1 = fakeTranscript(t, { projectsDir, sessionId: 'one', lines: [anon(sec(1), u(3)), tl.assistant(sec(2), 'x', { usage: u(50) })] });
  const f2 = fakeTranscript(t, { projectsDir, sessionId: 'two', lines: [anon(sec(1), u(4)), tl.assistant(sec(2), 'x', { usage: u(50) })] });
  const seen = new Set();
  const a = windowUsage({ file: f1, from: sec(0), to: sec(10), seen });
  const b = windowUsage({ file: f2, from: sec(0), to: sec(10), seen });
  assert.equal(a.tokens.input + b.tokens.input, 3 + 4 + 50);
});

test('mergeWindows joins the windows that overlap or touch and keeps the others apart', () => {
  assert.deepEqual(mergeWindows([{ from: 40, to: 50 }, { from: 0, to: 10 }]), [{ from: 0, to: 10 }, { from: 40, to: 50 }]);
  assert.deepEqual(mergeWindows([{ from: 5, to: 20 }, { from: 0, to: 10 }]), [{ from: 0, to: 20 }]);
  assert.deepEqual(mergeWindows([{ from: 0, to: 10 }, { from: 10, to: 15 }]), [{ from: 0, to: 15 }]);
  assert.deepEqual(mergeWindows([{ from: 0, to: 30 }, { from: 5, to: 10 }]), [{ from: 0, to: 30 }]);
  assert.deepEqual(mergeWindows([{ from: null, to: 3 }]), []);
});

test('planSessions counts only the window from the skill-1-plan line to the last validation round, with subagents and its own rollouts', (t) => {
  const s = scenario(t);
  const p = planSessions({ projectsDir: s.projectsDir, codexDir: s.codexDir, slug: SLUG, runStartMs: sec(300), repo: s.r.repo });
  assert.deepEqual(p.claude, { tokens: { input: 67, cacheWrite: 0, cacheRead: 0, output: 5 }, total: 72 });
  assert.deepEqual(p.codex, { total: 500, sessions: 1, unmeasured: 0 });
  assert.equal(p.from, sec(60));
  // the validation round 2 Write at +350 s comes after the run start (+300 s): the window still ends at +200 s
  assert.equal(p.to, sec(200));
  // every gap of the window is below 10 min: the active minutes are the whole window
  assert.equal(p.wallMin, 140 / 60);
  assert.equal(p.activeMin, 140 / 60);
  assert.equal(p.min, p.activeMin);
  assert.deepEqual(p.sessions, [{ sessionId: 'plan-s', from: new Date(sec(60)).toISOString(), to: new Date(sec(200)).toISOString(), notes: [] }]);
  assert.deepEqual(p.notes, []);
});

test('planSessions with no transcript that writes the plan gives the note and null parts', (t) => {
  const root = folder(t);
  const p = planSessions({ projectsDir: path.join(root, 'projects'), codexDir: path.join(root, 'codex'), slug: SLUG, runStartMs: sec(300), repo: '/work/repo' });
  assert.deepEqual(p, { claude: null, codex: null, min: null, activeMin: null, wallMin: null, from: null, to: null, sessions: [], notes: ['plan session not found'] });
});

test('planSessions sums the plan chat and the lead chat that wrote the rounds: one count per message and per rollout', (t) => {
  const root = folder(t);
  const projectsDir = path.join(root, 'projects'), codexDir = path.join(root, 'codex');
  const repo = '/work/repo';
  const round = (n) => `${repo}/.plans/.validations/${SLUG}-validation-round-${n}.md`;
  // the plan chat: a typed line, then a task notice (not typed), no skill-1-plan line
  fakeTranscript(t, { projectsDir, project: '-work-chat', sessionId: 'chat-s', lines: [
    tl.user(sec(10), 'Ana Example: make a plan for the button and add it to the sprint'),
    tl.user(sec(20), '<task-notification>a background job ended</task-notification>'),
    tl.assistant(sec(25), 'a1', { usage: u(100) }),
    tl.assistant(sec(35), 'shared', { usage: u(1000) }),
    tl.assistant(sec(40), 'a2', { use: write('w1', `${repo}/.plans/${SLUG}.md`), usage: u(10) }),
  ] });
  // the lead chat: a Skill call, the same message id again, 2 rounds before the run start and 1 after it
  fakeTranscript(t, { projectsDir, project: '-work-lead', sessionId: 'lead-s', lines: [
    tl.assistant(sec(30), 'v0', { use: { id: 'k1', name: 'Skill', input: { skill: 'skill-auto-validate-plan', args: `.plans/${SLUG}.md --max-rounds 2` } }, usage: u(5) }),
    tl.assistant(sec(1150), 'shared', { usage: u(1000) }),
    tl.assistant(sec(1200), 'v1', { use: write('w2', round(1)), usage: u(20) }),
    tl.assistant(sec(1500), 'v2', { use: write('w3', round(2)), usage: u(30) }),
    tl.assistant(sec(4000), 'v3', { use: write('w4', round(3)), usage: u(9000) }),
  ] });
  // starts in both windows (10–40 and 30–1500): counts once
  fakeRollout(t, { codexDir, startMs: sec(35), cwd: repo, prompt: `Validate the plan .plans/${SLUG}.md`, tokens: 500 });
  const p = planSessions({ projectsDir, codexDir, slug: SLUG, runStartMs: sec(3000), repo });
  assert.equal(p.claude.total, 100 + 1000 + 10 + 5 + 20 + 30);
  assert.deepEqual(p.codex, { total: 500, sessions: 1, unmeasured: 0 });
  const iso = (n) => new Date(sec(n)).toISOString();
  const why = 'no skill-1-plan line before the plan Write, the window starts at the last typed user line';
  assert.deepEqual(p.sessions, [
    { sessionId: 'chat-s', from: iso(10), to: iso(40), notes: [why] },
    { sessionId: 'lead-s', from: iso(30), to: iso(1500), notes: [] },
  ]);
  assert.deepEqual(p.notes, [`plan session chat-s: ${why}`]);
  assert.equal(p.from, sec(10));
  assert.equal(p.to, sec(1500));
  // one interval 10–1500 s: the 1110 s gap (40 → 1150) counts 600 s, the rest in full
  assert.equal(p.wallMin, 1490 / 60);
  assert.equal(p.activeMin, (30 + 600 + 350) / 60);
});

test('planSessions counts a session that only Edits the plan', (t) => {
  const root = folder(t);
  const projectsDir = path.join(root, 'projects');
  fakeTranscript(t, { projectsDir, sessionId: 'edit-s', lines: [
    tl.user(sec(100), `/skill-auto-validate-plan .plans/${SLUG}.md`),
    tl.assistant(sec(160), 'e1', { use: { id: 'w1', name: 'Edit', input: { file_path: `/work/repo/.plans/${SLUG}.md`, old_string: 'a', new_string: 'b' } }, usage: u(7) }),
  ] });
  const p = planSessions({ projectsDir, codexDir: path.join(root, 'codex'), slug: SLUG, runStartMs: sec(3000), repo: '/work/repo' });
  assert.equal(p.claude.total, 7);
  assert.deepEqual(p.sessions.map((x) => [x.sessionId, x.from, x.to]), [['edit-s', new Date(sec(100)).toISOString(), new Date(sec(160)).toISOString()]]);
});

test('planSessions starts a later session at the slug time at the earliest: a mark of another plan before it does not count', (t) => {
  const root = folder(t);
  const projectsDir = path.join(root, 'projects');
  fakeTranscript(t, { projectsDir, project: '-p', sessionId: 'plan-s', lines: [
    tl.user(sec(10), '/skill-1-plan Ana Example adds a button'),
    tl.assistant(sec(20), 'p1', { use: write('w1', `/work/repo/.plans/${SLUG}.md`), usage: u(1) }),
  ] });
  // a long chat: the skill-1-plan line of another plan one day before the slug time, then one Edit of this plan
  fakeTranscript(t, { projectsDir, project: '-c', sessionId: 'chat-s', lines: [
    tl.user(sec(-86400), '/skill-1-plan another plan'),
    tl.assistant(sec(-86000), 'old', { usage: u(9000) }),
    tl.assistant(sec(500), 'e1', { use: { id: 'w2', name: 'Edit', input: { file_path: `/work/repo/.plans/${SLUG}.md`, old_string: 'a', new_string: 'b' } }, usage: u(3) }),
  ] });
  const p = planSessions({ projectsDir, codexDir: path.join(root, 'codex'), slug: SLUG, runStartMs: sec(3000), repo: '/work/repo' });
  assert.equal(p.claude.total, 1 + 3);
  const chat = p.sessions.find((x) => x.sessionId === 'chat-s');
  assert.equal(chat.from, new Date(S).toISOString());
});

test('planSessions takes no plan Write after the run start as the anchor: the pre-run Edit sets the window', (t) => {
  const root = folder(t);
  const projectsDir = path.join(root, 'projects');
  const planFile = `/work/repo/.plans/${SLUG}.md`;
  // the session Edits the plan before the run start (+3000 s), and its first Write of the plan comes after it
  fakeTranscript(t, { projectsDir, sessionId: 'edit-s', lines: [
    tl.user(sec(100), `/skill-auto-validate-plan .plans/${SLUG}.md`),
    tl.assistant(sec(160), 'e1', { use: { id: 'w1', name: 'Edit', input: { file_path: planFile, old_string: 'a', new_string: 'b' } }, usage: u(7) }),
    tl.user(sec(4000), '/skill-1-plan Ana Example plans again'),
    tl.assistant(sec(4100), 'e2', { use: write('w2', planFile), usage: u(9000) }),
  ] });
  const p = planSessions({ projectsDir, codexDir: path.join(root, 'codex'), slug: SLUG, runStartMs: sec(3000), repo: '/work/repo' });
  assert.deepEqual(p.sessions.map((x) => [x.sessionId, x.from, x.to]), [['edit-s', new Date(sec(100)).toISOString(), new Date(sec(160)).toISOString()]]);
  assert.equal(p.claude.total, 7);
});

/** Two writer transcripts: a plan chat from `a` to `a + len` s and a lead chat from `b` to `b + len` s (dense lines). */
function twoWindows(t, { a, b, len }) {
  const root = folder(t);
  const projectsDir = path.join(root, 'projects');
  fakeTranscript(t, { projectsDir, project: '-p', sessionId: 'plan-s', lines: [
    tl.user(sec(a), '/skill-1-plan Ana Example adds a button'),
    tl.assistant(sec(a + len), 'p1', { use: write('w1', `/work/repo/.plans/${SLUG}.md`), usage: u(1) }),
  ] });
  fakeTranscript(t, { projectsDir, project: '-l', sessionId: 'lead-s', lines: [
    tl.user(sec(b), `/skill-auto-validate-plan .plans/${SLUG}.md`),
    tl.assistant(sec(b + len), 'l1', { use: write('w2', `/work/repo/.plans/.validations/${SLUG}-validation-round-1.md`), usage: u(1) }),
  ] });
  return planSessions({ projectsDir, codexDir: path.join(root, 'codex'), slug: SLUG, runStartMs: sec(99999), repo: '/work/repo' });
}

test('planSessions counts nothing for the gap between 2 windows and an overlap once', (t) => {
  // 0–60 s and 1860–1920 s: the 30 min gap counts 0
  const apart = twoWindows(t, { a: 0, b: 1860, len: 60 });
  assert.equal(apart.wallMin, 2);
  assert.equal(apart.activeMin, 2);
  // 0–600 s and 300–900 s: one interval 0–900 s, not 10 + 10 min
  const overlap = twoWindows(t, { a: 0, b: 300, len: 600 });
  assert.equal(overlap.wallMin, 15);
  assert.equal(overlap.activeMin, 15);
});

test('planSessions clips a counted rollout to the window that counted it: a later window keeps its pause', (t) => {
  const root = folder(t);
  const projectsDir = path.join(root, 'projects'), codexDir = path.join(root, 'codex');
  const repo = '/work/repo';
  fakeTranscript(t, { projectsDir, project: '-p', sessionId: 'plan-s', lines: [
    tl.user(sec(0), '/skill-1-plan Ana Example adds a button'),
    tl.assistant(sec(60), 'p1', { use: write('w1', `${repo}/.plans/${SLUG}.md`), usage: u(1) }),
  ] });
  // the lead window 3600–5400 s has no line in between: its 30 min gap counts 10
  fakeTranscript(t, { projectsDir, project: '-l', sessionId: 'lead-s', lines: [
    tl.user(sec(3600), `/skill-auto-validate-plan .plans/${SLUG}.md`),
    tl.assistant(sec(5400), 'l1', { use: write('w2', `${repo}/.plans/.validations/${SLUG}-validation-round-1.md`), usage: u(1) }),
  ] });
  // the rollout starts in the plan window (counted there) and runs on to 5400 s
  fakeRollout(t, { codexDir, startMs: sec(30), cwd: repo, prompt: `Validate the plan .plans/${SLUG}.md`, tokens: 5,
    commands: [{ command: 'ls', output: 'ok', duration: { secs: 1, nanos: 0 }, endMs: sec(5400) }] });
  const p = planSessions({ projectsDir, codexDir, slug: SLUG, runStartMs: sec(99999), repo });
  assert.deepEqual(p.codex, { total: 5, sessions: 1, unmeasured: 0 });
  // 1 min (the plan window) + 10 min (the lead window's capped gap), not 1 + 30
  assert.equal(p.activeMin, 11);
});

/**
 * A run of ticket 9001 with a log of the given lines (each `{ m, ... }`, m in minutes from the slug time, or no `m` for a
 * line with no timestamp) and the log change time `mtimeM`; no plan session. Gives the sideAMetrics() call.
 */
function runWithLog(t, { lines, mtimeM, rollout = null }) {
  const root = folder(t);
  const projectsDir = path.join(root, 'projects'), codexDir = path.join(root, 'codex');
  mkdirSync(codexDir, { recursive: true });
  const r = fakeRepo(t);
  const run = fakeRun(t, { repo: r.repo, slug: SLUG, launchedMs: S, firstMs: S, endMs: S });
  const at = (m) => new Date(S + m * 60000).toISOString();
  const text = lines.map(({ m, ...o }) => JSON.stringify(m === undefined ? o : { ...o, timestamp: at(m) })).join('\n') + '\n';
  writeFileSync(run.log, text);
  utimesSync(run.log, new Date(S + mtimeM * 60000), new Date(S + mtimeM * 60000));
  if (rollout) fakeRollout(t, { codexDir, cwd: '/work/wt-ana', prompt: 'Use the pipeline-test skill from this repository', ...rollout });
  return () => sideAMetrics({ ticket: { number: 9001, pr: 42, base: r.base, merge: r.merge, repo: r.repo }, repo: r.repo, slug: SLUG, runsDir: run.runsDir, projectsDir, codexDir });
}
const INIT = { type: 'system', subtype: 'init', session_id: 's-run', model: 'claude-test-1' };
const RESULT = { type: 'result', subtype: 'success', is_error: false, session_id: 's-run', total_cost_usd: 0.5 };
const text = (m) => ({ m, type: 'assistant', message: { id: `t${m}`, content: [{ type: 'text', text: 'ok' }] } });
const call = (m, id) => ({ m, type: 'assistant', message: { id: `c${m}`, content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'npm test' } }] } });
const done = (m, id) => ({ m, type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });

test('sideAMetrics takes the run minutes from the log events: a 4 h gap with no open call is a pause, the log change time is not used', (t) => {
  const m = runWithLog(t, { lines: [INIT, text(0), call(1, 'b1'), done(2, 'b1'), text(242), RESULT], mtimeM: 242 + 120 })();
  assert.equal(m.split.run.wallMin, 242);
  // 1 + 1 + the 240 min gap capped at 10
  assert.equal(m.split.run.activeMin, 12);
  assert.equal(m.split.run.min, 12);
  assert.equal(m.split.run.pausedMin, 230);
  assert.ok(m.split.run.activeMin < m.split.run.wallMin);
  assert.equal(m.endedAt, new Date(S + 242 * 60000).toISOString());
});

test('sideAMetrics counts a Codex rollout of the run inside a log gap in full', (t) => {
  // log lines at 0 and 60 min, the rollout lines only at 10 and 50 min: 10 + 40 + 10
  const m = runWithLog(t, { lines: [INIT, text(0), text(60), RESULT], mtimeM: 61, rollout: { startMs: S + 10 * 60000, commands: [{ command: 'ls', output: 'ok', duration: { secs: 1, nanos: 0 }, endMs: S + 50 * 60000 }] } })();
  assert.equal(m.split.run.activeMin, 60);
  assert.equal(m.split.run.wallMin, 60);
});

test('sideAMetrics ends an open call at the last timestamp before an init line: the pause counts 10', (t) => {
  const m = runWithLog(t, { lines: [INIT, call(0, 'b1'), INIT, done(240, 'b1'), text(241), RESULT], mtimeM: 241 })();
  assert.equal(m.split.run.activeMin, 11);
  assert.equal(m.split.run.pausedMin, 230);
});

test('sideAMetrics with a log with no timestamps gives null minutes and the note', (t) => {
  const m = runWithLog(t, { lines: [INIT, { type: 'assistant', message: { id: 'x', content: [] } }, RESULT], mtimeM: 30 })();
  assert.equal(m.split.run.wallMin, null);
  assert.equal(m.split.run.activeMin, null);
  assert.equal(m.activeMin, null);
  assert.ok(m.notes.includes('run minutes: the log has no timestamps'));
  assert.equal(m.endedAt, new Date(S + 30 * 60000).toISOString());
});

test('sideAMetrics with a log with one timestamp gives null run minutes, not 0', (t) => {
  const m = runWithLog(t, { lines: [INIT, call(0, 'b1'), { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'b1', content: 'ok' }] } }, RESULT], mtimeM: 30 })();
  assert.equal(m.split.run.wallMin, null);
  assert.equal(m.split.run.activeMin, null);
  assert.equal(m.split.run.pausedMin, null);
});

test('writeSideA keeps the tests of an earlier side-a and writes a new split when the old one is null', (t) => {
  const s = scenario(t);
  const dir = folder(t);
  writeFileSync(path.join(dir, 'ticket.json'), JSON.stringify(s.ticket));
  const deps = { runsDir: s.runsDir, projectsDir: s.projectsDir, codexDir: s.codexDir };
  const runDir = path.join(dir, 'runs', 'a-1');
  mkdirSync(runDir, { recursive: true });
  const oldTests = { queueSec: 1, runSec: 999, calls: 7, scope: [], unitFiles: 3 };
  writeFileSync(path.join(runDir, 'metrics.json'), JSON.stringify({ v: 1, tests: oldTests, quality: null }));
  const kept = writeSideA({ dir, slug: SLUG, repo: s.r.repo, deps }).metrics;
  assert.deepEqual(kept.tests, oldTests);
  assert.ok(kept.notes.includes('tests: kept from the earlier side-a'));
  writeFileSync(path.join(runDir, 'metrics.json'), JSON.stringify({ v: 1, tests: null, quality: null }));
  const fresh = writeSideA({ dir, slug: SLUG, repo: s.r.repo, deps }).metrics;
  assert.equal(fresh.tests.calls, 2);
  assert.ok(!fresh.notes.includes('tests: kept from the earlier side-a'));
});

test('writeSideA keeps the quality2 of the judge v2 on a second call', (t) => {
  const s = scenario(t);
  const dir = folder(t);
  writeFileSync(path.join(dir, 'ticket.json'), JSON.stringify(s.ticket));
  const deps = { runsDir: s.runsDir, projectsDir: s.projectsDir, codexDir: s.codexDir };
  const first = writeSideA({ dir, slug: SLUG, repo: s.r.repo, deps });
  assert.equal(first.metrics.quality2, undefined);
  const quality2 = { requirements: { met: 3, partial: 0, missing: 1, total: 4, coverage: 0.75 }, findings: [], confirmed: { high: 0, medium: 1, low: 0, test: 0 } };
  writeFileSync(first.file, JSON.stringify({ ...first.metrics, quality2 }));
  const again = writeSideA({ dir, slug: SLUG, repo: s.r.repo, deps });
  assert.deepEqual(again.metrics.quality2, quality2);
  assert.deepEqual(JSON.parse(readFileSync(again.file, 'utf8')).quality2, quality2);
});

test('writeSideA keeps the quality3 of the judge v3 on a second call', (t) => {
  const s = scenario(t);
  const dir = folder(t);
  writeFileSync(path.join(dir, 'ticket.json'), JSON.stringify(s.ticket));
  const deps = { runsDir: s.runsDir, projectsDir: s.projectsDir, codexDir: s.codexDir };
  const first = writeSideA({ dir, slug: SLUG, repo: s.r.repo, deps });
  assert.equal(first.metrics.quality3, undefined);
  const quality3 = { keptId: 'k-9001', rate: 0.9, unjudged: 0, aDefects: 1, failures: [] };
  writeFileSync(first.file, JSON.stringify({ ...first.metrics, quality3 }));
  const again = writeSideA({ dir, slug: SLUG, repo: s.r.repo, deps });
  assert.deepEqual(again.metrics.quality3, quality3);
  assert.deepEqual(JSON.parse(readFileSync(again.file, 'utf8')).quality3, quality3);
});

test('writeSideA keeps the script checks of the merge commit on a second call', (t) => {
  const s = scenario(t);
  const dir = folder(t);
  writeFileSync(path.join(dir, 'ticket.json'), JSON.stringify(s.ticket));
  const deps = { runsDir: s.runsDir, projectsDir: s.projectsDir, codexDir: s.codexDir };
  const first = writeSideA({ dir, slug: SLUG, repo: s.r.repo, deps });
  assert.equal(first.metrics.checks, undefined);
  const checks = [{ label: 'lint', exit: 0, errors: 0, firstLine: 'clean' }];
  writeFileSync(first.file, JSON.stringify({ ...first.metrics, checks, checksCommit: 'abc123' }));
  const again = JSON.parse(readFileSync(writeSideA({ dir, slug: SLUG, repo: s.r.repo, deps }).file, 'utf8'));
  assert.deepEqual([again.checks, again.checksCommit], [checks, 'abc123']);
});

test('sideAMetrics adds the plan session to the run: tokens, an estimated cost, minutes and the test time', (t) => {
  const s = scenario(t);
  const m = sideAMetrics({ ticket: s.ticket, repo: s.r.repo, slug: SLUG, runsDir: s.runsDir, projectsDir: s.projectsDir, codexDir: s.codexDir });
  assert.equal(m.side, 'a');
  assert.equal(m.status, 'merged');
  assert.equal(m.plan, null);
  assert.equal(m.leak, null);
  assert.equal(m.claude.total, 460 + 72);
  // run price per weighted token: 0.5 / (100 + 40 * 1.25 + 300 * 0.1 + 20 * 5) = 0.5 / 280; plan weight 67 + 5 * 5 = 92
  const planCost = (0.5 / 280) * 92;
  assert.ok(Math.abs(m.claude.cost - (0.5 + planCost)) < 1e-9, String(m.claude.cost));
  assert.equal(m.split.plan.claude.costSource, 'estimate');
  assert.ok(Math.abs(m.split.plan.claude.cost - planCost) < 1e-9);
  assert.deepEqual(m.codex, { total: 1500, sessions: 2, unmeasured: 0 });
  // the run log has 4 lines 1 s apart (+310 to +313 s): the log change time (+900 s) and the late rollout do not count
  const round1 = (v) => Math.round(v * 10) / 10;
  assert.equal(m.split.run.wallMin, round1(3 / 60));
  assert.equal(m.split.run.min, round1(3 / 60));
  assert.equal(m.split.run.pausedMin, 0);
  assert.equal(m.split.plan.activeMin, round1(140 / 60));
  assert.equal(m.wallMin, round1(3 / 60 + 140 / 60));
  assert.equal(m.activeMin, round1(3 / 60 + 140 / 60));
  assert.equal(m.endedAt, new Date(sec(313)).toISOString());
  assert.equal(m.tests.queueSec, 20);
  // Claude call: +320 s to the output file change at +420 s, 20 s of it in the line; Codex call: 40 s, started at once
  assert.equal(m.tests.runSec, 80 + 40);
  assert.equal(m.tests.calls, 2);
  assert.deepEqual(m.tests.scope, [{ k: 3, n: 2 }]);
  assert.equal(m.tests.unitFiles, null);
  assert.deepEqual(m.diff, diffStat(s.r.repo, s.r.base, s.r.merge));
});
