// Tests of side-a.mjs: side A from the records of a past run. Made-up transcripts, rollouts and runs in temp folders only.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { rollouts, findPlanSession, planSession, sideAMetrics, slugMs, windowUsage } from '../side-a.mjs';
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
  assert.deepEqual(got, [
    { file: inFile, cwd: '/work/repo', startMs: sec(100), prompt: 'hello Ana', tokens: 42 },
    { file: got[1].file, cwd: '/work/repo/sub', startMs: sec(110), prompt: 'below the root', tokens: null },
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

test('planSession counts only the window from the skill-1-plan line to the last validation round, with subagents and its own rollouts', (t) => {
  const s = scenario(t);
  const p = planSession({ projectsDir: s.projectsDir, codexDir: s.codexDir, slug: SLUG, runStartMs: sec(300), repo: s.r.repo });
  assert.deepEqual(p.claude, { tokens: { input: 67, cacheWrite: 0, cacheRead: 0, output: 5 }, total: 72 });
  assert.deepEqual(p.codex, { total: 500, sessions: 1, unmeasured: 0 });
  assert.equal(p.from, sec(60));
  // the validation round 2 Write at +350 s comes after the run start (+300 s): the window still ends at +200 s
  assert.equal(p.to, sec(200));
  assert.equal(p.min, 140 / 60);
  assert.deepEqual(p.notes, []);
});

test('planSession with no transcript that writes the plan gives the note and null parts', (t) => {
  const root = folder(t);
  const p = planSession({ projectsDir: path.join(root, 'projects'), codexDir: path.join(root, 'codex'), slug: SLUG, runStartMs: sec(300), repo: '/work/repo' });
  assert.deepEqual(p, { claude: null, codex: null, min: null, from: null, to: null, notes: ['plan session not found'] });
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
  assert.equal(m.split.run.min, 10);
  assert.equal(m.wallMin, Math.round((10 + 140 / 60) * 10) / 10);
  assert.equal(m.tests.queueSec, 20);
  // Claude call: +320 s to the output file change at +420 s, 20 s of it in the line; Codex call: 40 s, started at once
  assert.equal(m.tests.runSec, 80 + 40);
  assert.equal(m.tests.calls, 2);
  assert.deepEqual(m.tests.scope, [{ k: 3, n: 2 }]);
  assert.equal(m.tests.unitFiles, null);
  assert.deepEqual(m.diff, diffStat(s.r.repo, s.r.base, s.r.merge));
});
