// Tests for skills/bootstrap-project: the Codex implement and test steps of the launcher (plan 8b):
// codex_phase_for, codex_step and the chain of start_session with a fake codex and the fake claude.
// The shared helpers are in bootstrap-project-helpers.mjs. Made-up data only (Ana Example, acme-api).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, symlinkSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { readF, bootstrapRepo, pipelineBash, NO_JQ, between, chainSetup, chainReport, sleepMs, CHAIN_SLUG } from './bootstrap-project-helpers.mjs';

const IMPL_DONE = ['## Result: done', '## Summary', '- notes.txt changed', '## Steps', '- Step 1: done — change the notes',
  '- Step 2: done — add the notes test', '## Open questions', 'none', '## Lint', 'not available yet'].join('\n');
// Codex writes the plan tests line; the launcher's gate adds the scoped line (the fake scripts of the worktree)
const TEST_DONE = ['## Result: done', '## Summary', '- 2 test files written', '## Test runs', '- plan tests: 1 test files, 3 passed',
  '## Lint', 'not available yet'].join('\n');
// both steps on Codex, every step fresh; the Claude verify session ends the chain
const CODEX_ENV = { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_ENGINE_TEST: 'codex', AUTO_PIPELINE_FRESH_SESSIONS: '',
  FAKE_VERIFY: 'VERIFIED — AWAITING REVIEW;;' };
const PLAN = `${CHAIN_SLUG}.md`;
const TAG = `auto-pipeline codex: /skill-auto-pipeline ${PLAN}`;
const LAUNCH_RESUME = '--resume — RESUME MODE: Codex started the Implement phase';

const cleanup = (t, s) => t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const bashN = (file) => spawnSync('bash', ['-n', file], { encoding: 'utf8' }).status;
const args = (r) => r.codex.filter((l) => l.startsWith('ARG ')).map((l) => l.slice(4));
const execs = (r) => r.codex.filter((l) => l === 'CODEX').length;
const codexFile = (s, name) => path.join(s.runs, `${CHAIN_SLUG}-codex-${name}`);
// a fake post-edit-lint.sh in the worktree: it records each input; it exits 2 with a message on stderr
// for the file FAKE_LINT_FAIL, and with FAKE_LINT_PROTECTED it writes .codex/x
const fakeLint = (s) => {
  const rec = path.join(s.dir, 'lint-rec');
  writeFileSync(path.join(s.wt, '.claude/scripts/post-edit-lint.sh'), `in="$(cat)"
echo "LINT $in" >> "${rec}"
[ -z "\${FAKE_LINT_PROTECTED:-}" ] || { mkdir -p .codex; echo y > .codex/x; }
case "$in" in *"\${FAKE_LINT_FAIL:-@none@}"*) echo "lint error: unused value in $FAKE_LINT_FAIL" >&2; exit 2 ;; esac
exit 0
`);
  return rec;
};

// ---- codex_phase_for ----

test('codex_phase_for: codex only for the exact value with fresh sessions all and the skill file; else the reason line', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const report = path.join(s.dir, 'phase-report.md');
  const call = (phase, env, wt = s.wt, fast = '') => {
    writeFileSync(report, '');
    const r = pipelineBash(s.repo, ['now', 'fresh_flag', 'codex_phase_for'],
      `REPO="${s.repo}"\ncodex_phase_for ${phase} "${report}" "${wt}" "${PLAN}" "${s.handoff}" "${fast}"`,
      { AUTO_PIPELINE_ENGINE_IMPLEMENT: '', AUTO_PIPELINE_ENGINE_TEST: '', AUTO_PIPELINE_FRESH_SESSIONS: '', ...env });
    assert.equal(r.status, 0, r.stderr);
    return { out: r.stdout, line: readFileSync(report, 'utf8').trim() };
  };
  assert.deepEqual(call('implement', { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex' }), { out: 'codex', line: '' });
  assert.deepEqual(call('test', { AUTO_PIPELINE_ENGINE_TEST: 'codex' }), { out: 'codex', line: '' });
  // env claude, or a value that is not exactly codex → nothing and no line
  assert.deepEqual(call('implement', { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'claude' }), { out: '', line: '' });
  assert.deepEqual(call('implement', { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'Codex' }), { out: '', line: '' });
  const reason = (r) => { assert.equal(r.out, ''); return r.line.replace(/^- .* — /, ''); };
  assert.equal(reason(call('implement', { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_FRESH_SESSIONS: '0' })), 'implement engine: claude (fresh sessions off)');
  assert.equal(reason(call('implement', { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_FRESH_SESSIONS: '3' })), 'implement engine: claude (fresh sessions 3)');
  assert.equal(reason(call('implement', { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex' }, s.wt, 'fast')), 'implement engine: claude (fast run)');
  // the fast run wins over fresh sessions off (the first reason that matches)
  assert.equal(reason(call('test', { AUTO_PIPELINE_ENGINE_TEST: 'codex', AUTO_PIPELINE_FRESH_SESSIONS: '0' }, s.wt, 'fast')), 'test engine: claude (fast run)');
  const bare = mkdtempSync(path.join(os.tmpdir(), 'codex-phase-'));
  t.after(() => rmSync(bare, { recursive: true, force: true }));
  assert.equal(reason(call('implement', { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex' }, bare)), 'implement engine: claude (no .codex/skills/pipeline-implement)');
  // test: the plan cannot be read → plan not read; a real Browser test section → the stays reason
  mkdirSync(path.join(bare, '.codex/skills/pipeline-test'), { recursive: true });
  writeFileSync(path.join(bare, '.codex/skills/pipeline-test/SKILL.md'), 'x\n');
  assert.equal(reason(call('test', { AUTO_PIPELINE_ENGINE_TEST: 'codex' }, bare)), 'test engine: claude (plan not read)');
  mkdirSync(path.join(bare, '.plans'));
  writeFileSync(path.join(bare, '.plans', PLAN), '# Plan: order notes\n\n## Browser test\n\n- Routes: `/orders`.\n');
  assert.equal(reason(call('test', { AUTO_PIPELINE_ENGINE_TEST: 'codex' }, bare)), 'test engine: claude (browser test in the plan)');
  // F7: a crash of codex-step.mjs also exits 1, with no codex line → the test step stays on Claude
  writeFileSync(path.join(bare, '.plans', PLAN), '# Plan: order notes\n\n## Browser test\n\nNone — no page.\n');
  assert.deepEqual(call('test', { AUTO_PIPELINE_ENGINE_TEST: 'codex' }, bare), { out: 'codex', line: '' });
  writeFileSync(path.join(s.repo, '.claude/scripts/codex-step.mjs'), "throw new Error('codex-step crashed');\n");
  assert.equal(reason(call('test', { AUTO_PIPELINE_ENGINE_TEST: 'codex' }, bare)), 'test engine: claude (stays check failed)');
});

// ---- resume_codex_phase and the resumed chain ----

const CUT = (phase) => `- 10:00:00 — handoff: written; ${phase} starts in a new session`;
const FELL_BACK = (why, step = 'test') => `- 2026-12-23 10:30:00 — ${step} engine: codex → claude (${why})`;
const STARTED = '- 2026-12-23 09:00:00 — pipeline session started (pid 4242)';
const EARLIER = 'An earlier session of this step stopped: the worktree can hold its uncommitted work.';
// calls resume_codex_phase on the report text; gives its output and the reason lines that it added
const resumePhase = (s, text, env = {}) => {
  const report = path.join(s.dir, 'resume-report.md');
  writeFileSync(report, text);
  const r = pipelineBash(s.repo, ['now', 'cut_lines', 'report_status', 'fresh_flag', 'codex_phase_for', 'resume_codex_phase'],
    `REPO="${s.repo}"\nresume_codex_phase "${report}" "${s.handoff}" "${s.wt}" "${PLAN}"`,
    { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex', AUTO_PIPELINE_ENGINE_TEST: 'codex', AUTO_PIPELINE_FRESH_SESSIONS: '', ...env });
  assert.equal(r.status, 0, r.stderr);
  const after = readFileSync(report, 'utf8');
  assert.ok(after.startsWith(text), 'the function only adds lines');
  return { out: r.stdout, line: after.slice(text.length).trim().replace(/^- .*? — /, '') };
};

test('resume_codex_phase: the step comes from the cut lines, and only the exact engine value starts Codex', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  writeFileSync(s.handoff, '# Handoff\n');
  const at = (timeline, env, status = 'RUNNING') => resumePhase(s, chainReport('pr', status, timeline), env);
  const none = { out: '', line: '' };
  assert.deepEqual(at([]), { out: 'implement', line: '' });
  assert.deepEqual(at([CUT('Test')]), { out: 'test', line: '' });
  for (const p of ['Verify', 'Document', 'Finish']) assert.deepEqual(at([CUT('Test'), CUT(p)]), none, p);
  assert.deepEqual(at([CUT('Test'), 'PR: https://github.com/acme/acme-api/pull/7']), none, 'a PR line');
  assert.deepEqual(at([], { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'claude' }), none);
  assert.deepEqual(at([], { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'Codex' }), none);
  assert.deepEqual(at([CUT('Test')], { AUTO_PIPELINE_ENGINE_TEST: '' }), none);
  assert.deepEqual(at([CUT('Test')], { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'claude' }), { out: 'test', line: '' }, 'only the engine of the step counts');
  assert.deepEqual(at([], {}, 'ENDED — session exited'), { out: 'implement', line: '' });
});

test('resume_codex_phase: each reason keeps Claude with its line; the first one that matches counts', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  writeFileSync(s.handoff, '# Handoff\n');
  const at = (timeline, status = 'RUNNING', tail = '', env = {}) => resumePhase(s, chainReport('pr', status, timeline) + tail, env);
  const keeps = (r, step, reason) => assert.deepEqual(r, { out: '', line: `${step} engine: claude (${reason})` });
  const starts = (r, step, why) => assert.deepEqual(r, { out: step, line: '' }, why);
  // the stop states
  keeps(at([STARTED], 'NEEDS DECISION — 2 questions'), 'implement', 'resume after NEEDS DECISION');
  keeps(at([STARTED, CUT('Test')], 'FAILED: test'), 'test', 'resume after FAILED');
  keeps(at([STARTED], 'BLOCKED: submodule libs/notes is not initialized'), 'implement', 'resume after BLOCKED');
  starts(at([], 'BLOCKED: preflight — see Diagnosis'), 'implement', 'no session ran yet');
  keeps(at([STARTED, '- 10:00:00 — FAILED: implement'], 'BLOCKED: preflight — see Diagnosis'), 'implement', 'resume after BLOCKED');
  // a failed preflight of a resume hides a failed launch: no session ran, and a resume does not install again
  for (const line of ['install failed; fix the cause and Resume', 'submodule checkout failed (access to the submodule remote?); fix the cause and Resume']) {
    assert.ok(readF(s.repo, '.claude/scripts/auto-pipeline.sh').includes(`— ${line}"`), 'the launcher writes this line');
    keeps(at([`- 2026-12-23 09:00:00 — ${line}`], 'BLOCKED: preflight — see Diagnosis'), 'implement', 'resume after BLOCKED');
  }
  // the report of the step
  keeps(at(['- 10:00:00 — lane: fast → full (guard: 9 files)']), 'implement', 'run left the fast lane');
  keeps(at([], 'RUNNING', '\n## Implementation\n\n- x\n'), 'implement', 'implement section is in the report');
  keeps(at([CUT('Test')], 'RUNNING', '\n## Tests\n\n- x\n'), 'test', 'test section is in the report');
  starts(at([CUT('Test')], 'RUNNING', '\n## Implementation\n\n### Tests\n\n- x\n'), 'test', 'another section, or a deeper heading');
  // the hook checks and the lint of an earlier Codex step
  keeps(at(['- 10:00:00 — codex hook checks: failed (commit made)']), 'implement', 'codex hook checks failed before');
  keeps(at(['- 10:00:00 — codex hook checks: not run (exit 2)']), 'implement', 'codex hook checks failed before');
  const LINT = '- 10:00:00 — codex hook checks: lint errors in 1 files (lint.txt)', FIXED = '- 10:10:00 — codex lint fixed: 1 files';
  keeps(at([LINT, CUT('Test')]), 'test', 'lint errors of codex are open');
  const LATER = LINT.replace('10:00:00', '2026-12-23 10:20:00');
  keeps(at([LINT, FIXED, LATER, CUT('Test')]), 'test', 'lint errors of codex are open');
  keeps(at([LINT, FIXED, FIXED, LATER, CUT('Test')]), 'test', 'lint errors of codex are open');
  starts(at([LINT, FIXED, CUT('Test')]), 'test', 'the lint errors are fixed');
  // the real layout: the launcher adds its line after the last section, a session adds its line in the Timeline
  const implemented = (lintLine) => `\n## Implementation\n\n- x\n${lintLine}\n`;
  starts(at([FIXED, CUT('Test')], 'RUNNING', implemented(LINT.replace('10:00:00', '2026-12-23 10:00:00'))), 'test', 'fixed after the lint line');
  keeps(at([FIXED, CUT('Test')], 'RUNNING', implemented(LATER)), 'test', 'lint errors of codex are open');
  keeps(at([FIXED.replace('10:10:00', '00:10:00'), CUT('Test')], 'RUNNING', implemented(LINT.replace('10:00:00', '2026-12-23 23:50:00'))), 'test',
    'lint errors of codex are open');
  // an earlier fallback of the same step
  for (const why of ['quota or rate limit', 'codex not available', 'mark failed']) starts(at([CUT('Test'), FELL_BACK(why)]), 'test', why);
  keeps(at([CUT('Test'), FELL_BACK('tests failed: test/a.test.mjs')]), 'test', 'codex fell back before: tests failed: test/a.test.mjs');
  keeps(at([CUT('Test'), FELL_BACK('quota or rate limit'), FELL_BACK('timeout')]), 'test', 'codex fell back before: timeout');
  starts(at([CUT('Test'), FELL_BACK('timeout'), FELL_BACK('quota or rate limit')]), 'test', 'the last fallback line counts');
  starts(at([FELL_BACK('timeout', 'implement'), CUT('Test')]), 'test', 'a fallback of the other step');
  // the first reason wins, and there is one line
  keeps(at([CUT('Test'), FELL_BACK('timeout')], 'FAILED: test', '\n## Tests\n'), 'test', 'resume after FAILED');
  // no reason of its own: codex_phase_for writes the line
  keeps(at([], 'RUNNING', '', { AUTO_PIPELINE_FRESH_SESSIONS: '3' }), 'implement', 'fresh sessions 3');
  // the worktree: an empty or missing submodule folder
  const modules = path.join(s.wt, '.gitmodules');
  // git names a submodule by its path: the name has a space too
  writeFileSync(modules, '[submodule "libs/order notes"]\n\tpath = libs/order notes\n\turl = https://example.test/notes.git\n');
  keeps(at([]), 'implement', 'submodule libs/order notes is not checked out');
  mkdirSync(path.join(s.wt, 'libs/order notes'), { recursive: true });
  keeps(at([]), 'implement', 'submodule libs/order notes is not checked out');
  writeFileSync(path.join(s.wt, 'libs/order notes/a.txt'), 'x\n');
  starts(at([]), 'implement', 'the submodule is checked out');
  rmSync(modules);
  // the handoff file counts for test only
  rmSync(s.handoff);
  keeps(at([CUT('Test')]), 'test', 'no handoff file');
  starts(at([]), 'implement', 'implement needs no handoff file');
  // a browser test in the plan: the line of codex_phase_for
  writeFileSync(s.handoff, '# Handoff\n');
  writeFileSync(path.join(s.wt, '.plans', PLAN), '# Plan: order notes\n\n## Browser test\n\n- Routes: `/orders`.\n');
  keeps(at([CUT('Test')]), 'test', 'browser test in the plan');
});

const resumePrompt = (s) => `${s.base} --resume — RESUME MODE: made-up`;
const codexPrompts = (r) => args(r).filter((x) => x.startsWith('Use the pipeline-'));

test('resumed chain: the test step starts on Codex with the text about the earlier session, then Claude verifies', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const r = s.run({ mode: 'verify', codexFirst: 'test', prompt: resumePrompt(s), timeline: [CUT('Test')], handoffText: '# Handoff\n',
    env: { ...CODEX_ENV, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_TEST: TEST_DONE } });
  assert.equal(execs(r), 1, r.codex.join('\n'));
  const [p] = codexPrompts(r);
  assert.ok(p.startsWith('Use the pipeline-test skill'), p);
  assert.ok(p.includes(`${EARLIER} Read git status and git diff first, keep the work that matches the plan, and do the rest. `
    + `Read the run report ${s.report} and the handoff file ${s.handoff} for the state and the decisions of the run; never write them. Your final message`), p);
  assert.deepEqual(r.prompts, [`${s.base} --start-at=verify --handoff=${s.handoff}`]);
  assert.match(r.out, /test engine: codex$/m);
  // lastSession() of apps/dashboard/core/watch.mjs reads this log line: a new form of it breaks the limit stop there
  assert.match(r.log, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d codex test: started/m);
});

test('resumed chain: only the first Codex step gets the text about the earlier session; a launch chain never', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const env = { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_TEST: TEST_DONE };
  let p = codexPrompts(s.run({ mode: 'verify', codexFirst: 'implement', prompt: resumePrompt(s), env }));
  assert.equal(p.length, 2, p.join('\n'));
  // no handoff file yet: the text names only the report
  assert.ok(p[0].includes(EARLIER) && p[0].includes(`Read the run report ${s.report} for the state`), p[0]);
  assert.ok(!p[1].includes('An earlier session'), p[1]);
  rmSync(path.join(s.wt, 'notes.txt'));
  p = codexPrompts(s.run({ mode: 'verify', codexFirst: 'implement', env }));
  assert.equal(p.length, 2, p.join('\n'));
  for (const x of p) assert.ok(!x.includes('An earlier session'), x);
});

test('resumed chain: a Codex step that falls back gives Claude the test start or the resume prompt as it is', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const prompt = resumePrompt(s);
  let r = s.run({ codexFirst: 'test', prompt, timeline: [CUT('Test')], handoffText: '# Handoff\n', env: { ...CODEX_ENV, FAKE_CODEX_TEST: '## Result: failed — no plan' } });
  assert.deepEqual(r.prompts, [`${s.base} --start-at=test --handoff=${s.handoff}`]);
  // no changed file (the work was complete already)
  r = s.run({ codexFirst: 'implement', prompt, env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE } });
  assert.match(r.out, /implement engine: codex → claude \(no change\)/);
  assert.deepEqual(r.prompts, [prompt]);
  // a changed file: --resume is in the prompt one time
  r = s.run({ codexFirst: 'implement', prompt, env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: '## Result: failed — no plan', FAKE_CODEX_EDIT: 'notes.txt' } });
  assert.match(r.out, /implement engine: codex → claude \(no plan\)/);
  assert.deepEqual(r.prompts, [prompt]);
});

test('resumed chain: a Codex usage limit keeps the changed file, and the next resume starts the test step on Codex again', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const r = s.run({ codexFirst: 'test', prompt: resumePrompt(s), timeline: [CUT('Test')], handoffText: '# Handoff\n',
    env: { ...CODEX_ENV, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_SAY: 'error: usage limit reached', FAKE_CODEX_EXIT: '1' } });
  assert.match(r.out, /test engine: codex → claude \(quota or rate limit\)/);
  assert.equal(readFileSync(path.join(s.wt, 'notes.txt'), 'utf8'), 'changed by codex\n');
  assert.deepEqual(resumePhase(s, r.out), { out: 'test', line: '' });
});

test('resumed chain: a chain that runs only Codex never compacts an old session of the log', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  mkdirSync(s.tdir, { recursive: true });
  writeFileSync(path.join(s.tdir, 'sess-old.jsonl'), ['{"type":"user","entrypoint":"sdk-cli","message":{"content":"/skill-auto-pipeline old"}}',
    '{"type":"assistant","isSidechain":false,"message":{"usage":{"input_tokens":10,"cache_read_input_tokens":500000,"cache_creation_input_tokens":0}}}', ''].join('\n'));
  const r = s.run({ codexFirst: 'test', prompt: resumePrompt(s), timeline: [CUT('Test')], handoffText: '# Handoff\n', compact: 1000,
    logText: '{"type":"system","subtype":"init","session_id":"sess-old"}\n', env: { ...CODEX_ENV, FAKE_CODEX_TEST: TEST_DONE, FAKE_CODEX_COMMIT: '1' } });
  assert.match(r.out, /^## Status: FAILED: test$/m);
  assert.deepEqual(r.prompts, []);
  assert.deepEqual(r.compacts, []);
  assert.match(r.out, /compaction skipped: no session id/);
});

// F13: a CODEX_STEP_TIMEOUT that is not a whole number becomes 5400, so the watchdog still fires
test('CODEX_STEP_TIMEOUT: a whole number stays, any other value becomes 5400', () => {
  const s = chainSetup();
  try {
    const src = readFileSync(path.join(s.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
    const lines = src.split('\n').filter((l) => /^CODEX_STEP_TIMEOUT=|^case "\$CODEX_STEP_TIMEOUT"/.test(l));
    assert.equal(lines.length, 2, 'the default line and the guard line');
    const value = (v) => {
      const env = { ...process.env };
      if (v === undefined) delete env.CODEX_STEP_TIMEOUT; else env.CODEX_STEP_TIMEOUT = v;
      const r = spawnSync('bash', ['-c', `set -euo pipefail\n${lines.join('\n')}\nprintf %s "$CODEX_STEP_TIMEOUT"`], { encoding: 'utf8', env });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    assert.equal(value(undefined), '5400');
    assert.equal(value('120'), '120');
    for (const bad of ['', '90m', '1.5', '-1', 'ten']) assert.equal(value(bad), '5400', `value ${JSON.stringify(bad)}`);
  } finally { rmSync(s.dir, { recursive: true, force: true }); }
});

// ---- the chain with a fake codex ----

test('codex chain: implement and test on Codex, both done → one Claude session (verify), the lines in order', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const r = s.run({ mode: 'verify', codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_TEST: TEST_DONE } });
  assert.equal(execs(r), 2, r.codex.join('\n'));
  const a = args(r);
  assert.equal(a[0], 'exec');
  assert.equal(a[a.indexOf('--sandbox') + 1], 'danger-full-access');
  assert.ok(!a.some((x) => x.includes('network_access')), a.join(' '));
  assert.equal(a[a.indexOf('-o') + 1], codexFile(s, 'implement.txt'));
  const implementArg = a.find((x) => x.startsWith('Use the pipeline-implement'));
  assert.ok(implementArg?.includes('.codex/skills/pipeline-implement/SKILL.md'), implementArg);
  assert.ok(implementArg.includes(`Plan: .plans/${PLAN}. Base: develop.`), implementArg);
  assert.ok(a.some((x) => x.includes('.codex/skills/pipeline-test/SKILL.md')));
  const parents = r.codex.filter((l) => l.startsWith('PARENT '));
  assert.ok(parents[0].includes(`${TAG} implement`), parents[0]);
  assert.ok(parents[1].includes(`${TAG} test`), parents[1]);
  assert.deepEqual(r.prompts, [`${s.base} --start-at=verify --handoff=${s.handoff}`]);
  const at = (re) => { const m = r.out.match(re); assert.ok(m, `missing ${re}\n${r.out}`); return m.index; };
  const order = [/codex implement: started/, /^- [\d:]+ — Step 1: done — change the notes$/m, /implement engine: codex$/m, /handoff: written; Test starts in a new session/,
    /codex test: started/, /codex test: gate started/, /codex scoped: 2 test files, exit 0, 14 tests, 14 pass/, /test engine: codex$/m,
    /handoff: written; Verify starts in a new session/, /fresh session for verify started/].map(at);
  assert.deepEqual(order, [...order].sort((x, y) => x - y), r.out);
  // the gate ran the scope and the scoped run of the worktree, with the run base
  assert.deepEqual(r.suite, ['MARK scope full --base origin/develop', 'SLOT one test/a.test.mjs test/b.test.mjs']);
  assert.match(r.out, /^## Implementation$/m);
  assert.match(r.out, /^## Tests$/m);
  assert.match(r.out, /^## Status: VERIFIED — AWAITING REVIEW$/m);
  // no Claude session wrote the test cut: the Test session did not start on Claude
  assert.doesNotMatch(r.out, /fresh session for test started/);
  // the runs folder: no new .log and no new .md except the report and the handoff file
  const files = readdirSync(s.runs);
  assert.deepEqual(files.filter((f) => f.endsWith('.md')).sort(), [`${CHAIN_SLUG}-handoff.md`, `${CHAIN_SLUG}.md`]);
  assert.deepEqual(files.filter((f) => f.endsWith('.log')), [`${CHAIN_SLUG}.log`]);
});

test('codex chain: an incomplete result with a changed file → fallback with its reason and the resume prompt for Claude', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const noSteps = IMPL_DONE.replace(/## Steps\n- Step 1[^\n]*\n- Step 2[^\n]*\n/, '');
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: noSteps, FAKE_CODEX_EDIT: 'notes.txt' } });
  assert.match(r.out, /implement engine: codex → claude \(incomplete result: ## Steps\)/);
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.ok(r.prompts[0].startsWith(`${s.base} ${LAUNCH_RESUME}`), r.prompts[0]);
});

test('codex chain: a done implement result with no changed file → fallback no change and the launch prompt (#112)', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE } });
  assert.match(r.out, /implement engine: codex → claude \(no change\)/);
  assert.doesNotMatch(r.out, /implement engine: codex$/m);
  assert.doesNotMatch(r.out, /^## Implementation$/m);
  assert.deepEqual(r.prompts, [s.base]);
});

test('codex chain: a failed result with no tree change → the launch prompt; with a changed file → the resume prompt', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  let r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: '## Result: failed — no plan' } });
  assert.match(r.out, /implement engine: codex → claude \(no plan\)/);
  assert.deepEqual(r.prompts, [s.base]);
  r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: '## Result: failed — no plan', FAKE_CODEX_EDIT: 'notes.txt' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.ok(r.prompts[0].startsWith(`${s.base} ${LAUNCH_RESUME}`), r.prompts[0]);
});

test('codex chain: a test result with a sandbox line → the Claude test session with --start-at=test', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const sandbox = TEST_DONE.replace('- plan tests: 1 test files, 3 passed', '- plan tests: 1 test files, 3 passed\n- sandbox: test/orders.test.mjs — listen EPERM');
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_TEST: sandbox } });
  assert.match(r.out, /test engine: codex → claude \(sandbox: test\/orders\.test\.mjs\)/);
  assert.deepEqual(r.prompts, [`${s.base} --start-at=test --handoff=${s.handoff}`]);
  // test/orders.test.mjs is no file of the worktree: the gate cannot run it, the line stays open, and the
  // gate still runs the scope, so the Claude session gets the partial step (the - scoped: line is there)
  assert.deepEqual(r.suite, ['MARK scope full --base origin/develop', 'SLOT one test/a.test.mjs test/b.test.mjs']);
  assert.match(r.log, /gate: open files outside the sandbox: 0 passed, 1 lines still open/);
  assert.match(readFileSync(codexFile(s, 'test.txt'), 'utf8'), /^- scoped: 2 test files, exit 0/m);
});

test('codex chain: a sandbox end-to-end file that passes in the gate → the test step stays on Codex (Verify next)', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const sandbox = TEST_DONE.replace('- plan tests: 1 test files, 3 passed', '- plan tests: 1 test files, 3 passed\n- sandbox: orders.e2e-spec.ts — end-to-end');
  const r = s.run({ mode: 'verify', codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'orders.e2e-spec.ts', FAKE_CODEX_TEST: sandbox } });
  // the launcher's gate ran the file with the "Test (end to end)" row of the worktree, then the scope
  assert.deepEqual(r.suite, ['SLOT e2e orders.e2e-spec.ts', 'MARK scope full --base origin/develop', 'SLOT one test/a.test.mjs test/b.test.mjs']);
  assert.match(r.out, /test engine: codex$/m);
  assert.match(r.out, /codex gate: 1 open files passed outside the Codex sandbox/);
  assert.doesNotMatch(r.out, /test engine: codex → claude/);
  assert.deepEqual(r.prompts, [`${s.base} --start-at=verify --handoff=${s.handoff}`]);
});

test('codex chain: a failing scoped gate → the Claude test session with --start-at=test and the failed file', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  // test/a.test.mjs is no repo file of the chain worktree: the sort of the gate calls it "not a test file"
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_TEST: TEST_DONE, FAKE_SLOT_EXIT: '1' } });
  assert.match(r.out, /codex test: gate started/);
  assert.match(r.out, /test engine: codex → claude \(tests failed: test\/a\.test\.mjs\)/);
  assert.doesNotMatch(r.out, /test engine: codex$/m);
  assert.deepEqual(r.prompts, [`${s.base} --start-at=test --handoff=${s.handoff}`]);
  assert.match(readFileSync(codexFile(s, 'test.txt'), 'utf8'), /^- failed: test\/a\.test\.mjs — not a test file: test\/a\.test\.mjs$/m);
  assert.ok(existsSync(codexFile(s, 'gate.out')), 'the gate log stays for the Claude session');
});

test('codex chain: Codex changes a file and exits 1 → the check and the lint run first, then the resume fallback', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const lintRec = fakeLint(s);
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt', FAKE_CODEX_EXIT: '1' } });
  assert.match(readFileSync(lintRec, 'utf8'), new RegExp(`"file_path":\\s*"${path.join(s.wt, 'notes.txt').replace(/[.]/g, '\\.')}"`));
  assert.match(r.out, /implement engine: codex → claude \(codex exit 1\)/);
  assert.doesNotMatch(r.out, /implement engine: codex$/m);
  assert.equal(r.prompts.length, 1);
  assert.ok(r.prompts[0].startsWith(`${s.base} ${LAUNCH_RESUME}`), r.prompts[0]);
});

test('codex chain: a usage-limit message with a non-zero exit → fallback quota or rate limit; with exit 0 → no fallback', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_SAY: 'error: usage limit reached', FAKE_CODEX_EXIT: '1' } });
  assert.match(r.out, /implement engine: codex → claude \(quota or rate limit\)/);
  assert.deepEqual(r.prompts, [s.base]);
  const s2 = chainSetup({ git: true });
  cleanup(t, s2);
  const r2 = s2.run({ mode: 'verify', codexFirst: 'implement', env: { ...CODEX_ENV, AUTO_PIPELINE_ENGINE_TEST: '', FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt',
    FAKE_CODEX_SAY: 'note: the rate limit is fine', FAKE_TEST: 'TESTED;;' } });
  assert.match(r2.out, /^- [^\n]*implement engine: codex$/m);
  assert.doesNotMatch(r2.out, /quota or rate limit/);
});

test('codex chain: the lint exits 2 for one file → the lint file, the Timeline line and the handoff section', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  fakeLint(s);
  const r = s.run({ mode: 'verify', codexFirst: 'implement', env: { ...CODEX_ENV, AUTO_PIPELINE_ENGINE_TEST: '', FAKE_CODEX_IMPLEMENT: IMPL_DONE,
    FAKE_CODEX_EDIT: 'notes.txt', FAKE_LINT_FAIL: 'notes.txt', FAKE_TEST: 'TESTED;;' } });
  const lint = codexFile(s, 'implement-lint.txt');
  assert.match(readFileSync(lint, 'utf8'), /lint error: unused value in notes\.txt/);
  assert.ok(r.out.includes(`codex hook checks: lint errors in 1 files (${lint})`), r.out);
  assert.match(readFileSync(s.handoff, 'utf8'), /^## Lint after Codex$/m);
  // the test step stays on Claude (env empty): the Claude test session starts at the cut
  assert.deepEqual(r.prompts, [`${s.base} --start-at=test --handoff=${s.handoff}`]);
});

test('codex chain: the lint writes .codex/x → the second check refuses → FAILED: implement', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  fakeLint(s);
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_EDIT: 'notes.txt', FAKE_LINT_PROTECTED: '1' } });
  assert.match(r.out, /^## Status: FAILED: implement$/m);
  assert.match(r.out, /codex changed \.codex\/x/);
  assert.deepEqual(r.prompts, []);
});

test('codex chain: a commit or a .codex change by Codex → FAILED: implement with the Diagnosis, and no Claude session', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  let r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_COMMIT: '1' } });
  assert.match(r.out, /^## Status: FAILED: implement$/m);
  assert.match(between(r.out, '## Diagnosis', 'Resume.'), /codex made a commit \(HEAD [0-9a-f]{7} → [0-9a-f]{7}\)/);
  assert.match(r.out, /codex hook checks: failed \(codex made a commit/);
  assert.deepEqual(r.prompts, []);
  const s2 = chainSetup({ git: true });
  cleanup(t, s2);
  r = s2.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_PROTECTED: '1' } });
  assert.match(r.out, /^## Status: FAILED: implement$/m);
  assert.match(r.out, /^- codex changed \.codex\/x\.$/m);
  assert.deepEqual(r.prompts, []);
});

test('codex chain: a check that cannot run (the mark file deleted) → FAILED: implement, fail closed', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_RM_MARK: codexFile(s, 'mark.json') } });
  assert.match(r.out, /^## Status: FAILED: implement$/m);
  assert.match(r.out, /the hook check after Codex could not run \(exit 2\); check the tree by hand, then Resume/);
  assert.match(r.out, /codex hook checks: not run \(exit 2\)/);
  assert.deepEqual(r.prompts, []);
});

test('codex chain: a failed mark (the mark path is a folder) → fallback mark failed, and codex never ran', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  mkdirSync(codexFile(s, 'mark.json'));
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE } });
  assert.match(r.out, /implement engine: codex → claude \(mark failed\)/);
  assert.equal(execs(r), 0);
  assert.deepEqual(r.prompts, [s.base]);
});

// a PATH with no codex: each PATH folder that holds a codex is replaced by a folder of links to its other files
const pathWithoutCodex = (dir, bin) => {
  const parts = [bin];
  for (const d of (process.env.PATH || '').split(':').filter(Boolean)) {
    if (!existsSync(path.join(d, 'codex'))) { parts.push(d); continue; }
    const copy = path.join(dir, `path-${parts.length}`);
    mkdirSync(copy);
    for (const f of readdirSync(d)) if (f !== 'codex') { try { symlinkSync(path.join(d, f), path.join(copy, f)); } catch { /* skip */ } }
    parts.push(copy);
  }
  return parts.join(':');
};

test('codex chain: no codex on PATH and none in ~/.local/bin → fallback codex not available, one Claude session', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  rmSync(path.join(s.bin, 'codex'));
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, PATH: pathWithoutCodex(s.dir, s.bin) } });
  assert.match(r.out, /implement engine: codex → claude \(codex not available\)/);
  assert.doesNotMatch(r.out, /codex implement: started/);
  assert.deepEqual(r.prompts, [s.base]);
  // not logged in counts the same
  const s2 = chainSetup({ git: true });
  cleanup(t, s2);
  const r2 = s2.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_LOGIN: '1' } });
  assert.match(r2.out, /implement engine: codex → claude \(codex not available\)/);
});

test('codex chain: a Codex pass that hangs → the watchdog stops its process group, fallback timeout', { skip: NO_JQ }, (t) => {
  const s = chainSetup({ git: true });
  cleanup(t, s);
  const t0 = Date.now();
  const r = s.run({ codexFirst: 'implement', env: { ...CODEX_ENV, FAKE_CODEX_IMPLEMENT: IMPL_DONE, FAKE_CODEX_HANG: '1', CODEX_STEP_TIMEOUT: '1' } });
  // the group stop ends the wait long before the fake sleep 30 ends by itself
  assert.ok(Date.now() - t0 < 25000, `the run took ${Date.now() - t0} ms`);
  assert.match(r.out, /implement engine: codex → claude \(timeout\)/);
  assert.deepEqual(r.prompts, [s.base]);
  const pids = r.codex.find((l) => l.startsWith('PIDS ')).split(' ').slice(1).map(Number);
  assert.equal(pids.length, 2);
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (let i = 0; i < 20 && pids.some(alive); i++) sleepMs(100);
  assert.deepEqual(pids.filter(alive), [], 'the fake codex and its child are gone');
});

// ---- the engines file: engines_save and engines_restore ----

// each case first unsets the five names (a pipeline run passes its own engine env to the test process)
const ENGINE_NAMES = ['AUTO_PIPELINE_ENGINE_IMPLEMENT', 'AUTO_PIPELINE_ENGINE_TEST', 'AUTO_PIPELINE_ENGINE_CODE_REVIEW',
  'AUTO_PIPELINE_ENGINE_TEST_REVIEW', 'AUTO_PIPELINE_ENGINE_NOTE'];
const UNSET = `unset ${ENGINE_NAMES.join(' ')}\n`;
const FOUR_A = { AUTO_PIPELINE_ENGINE_IMPLEMENT: 'claude', AUTO_PIPELINE_ENGINE_TEST: 'codex', AUTO_PIPELINE_ENGINE_CODE_REVIEW: 'claude',
  AUTO_PIPELINE_ENGINE_TEST_REVIEW: 'codex', AUTO_PIPELINE_ENGINE_NOTE: 'sprint lang-demo' };
const exportsOf = (vals) => Object.entries(vals).map(([k, v]) => `export ${k}='${v}'\n`).join('');
const RESTORED = 'engines requested: implement claude, test codex, code-review claude, test-review codex (sprint lang-demo; restored from the last start)';

test('engines file: save writes the exact values, restore reads them back only with no engine env, odd lines change nothing', (t) => {
  const c = bootstrapRepo();
  cleanup(t, c);
  const file = path.join(c.dir, 'acme-web-engines.env');
  const report = path.join(c.dir, 'engines-report.md');
  const run = (body) => {
    const r = pipelineBash(c.repo, ['now', 'engine_line', 'engines_save', 'engines_restore'], UNSET + body);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const line = () => readFileSync(report, 'utf8').trim().split('\n').pop().replace(/^- .* — /, '');
  const fresh = () => { rmSync(file, { force: true }); writeFileSync(report, ''); };
  // (a) save with the four step values and the note → five lines
  fresh();
  run(`${exportsOf(FOUR_A)}engines_save "${file}"`);
  assert.deepEqual(readFileSync(file, 'utf8').trim().split('\n'), ['AUTO_PIPELINE_ENGINE_IMPLEMENT=claude', 'AUTO_PIPELINE_ENGINE_TEST=codex',
    'AUTO_PIPELINE_ENGINE_CODE_REVIEW=claude', 'AUTO_PIPELINE_ENGINE_TEST_REVIEW=codex', 'AUTO_PIPELINE_ENGINE_NOTE=sprint lang-demo']);
  assert.equal(existsSync(file + '.tmp'), false);
  // (a2) a failed write of one step line keeps the last complete file and removes the temp file
  const complete = readFileSync(file, 'utf8');
  run(`printf() { case "$*" in *'AUTO_PIPELINE_ENGINE_TEST codex'*|*AUTO_PIPELINE_ENGINE_TEST=codex*) return 1 ;; esac; builtin printf "$@"; }\n`
    + `${exportsOf({ ...FOUR_A, AUTO_PIPELINE_ENGINE_IMPLEMENT: 'codex' })}engines_save "${file}"`);
  assert.equal(readFileSync(file, 'utf8'), complete);
  assert.equal(existsSync(file + '.tmp'), false);
  // (b) the four step values unset → no file
  fresh();
  run(`export AUTO_PIPELINE_ENGINE_NOTE='sprint lang-demo'\nengines_save "${file}"`);
  assert.equal(existsSync(file), false);
  // (c) restore with the four unset, then engine_line
  fresh();
  run(`${exportsOf(FOUR_A)}engines_save "${file}"`);
  run(`engines_restore "${file}"\nengine_line "${report}"`);
  assert.equal(line(), RESTORED);
  // (c2) two hand resumes: restore, save, restore again → the mark once; also with a note of 160 characters
  run(`engines_restore "${file}"\nengines_save "${file}"`);
  run(`engines_restore "${file}"\nengines_save "${file}"\nengine_line "${report}"`);
  assert.equal(line(), RESTORED);
  fresh();
  const long = 'n'.repeat(160);
  run(`${exportsOf({ ...FOUR_A, AUTO_PIPELINE_ENGINE_NOTE: long })}engines_save "${file}"`);
  assert.ok(readFileSync(file, 'utf8').includes('AUTO_PIPELINE_ENGINE_NOTE=' + long + '\n'));
  for (let i = 0; i < 3; i++) run(`engines_restore "${file}"\nengines_save "${file}"`);
  run(`engines_restore "${file}"\nengine_line "${report}"`);
  assert.equal(line().split('restored from the last start').length - 1, 1, line());
  assert.ok(line().includes('n'.repeat(120) + '; restored from the last start'), line());
  // (d) a set step value wins: restore changes nothing
  fresh();
  run(`${exportsOf(FOUR_A)}engines_save "${file}"`);
  run(`export AUTO_PIPELINE_ENGINE_TEST=claude\nengines_restore "${file}"\nengine_line "${report}"`);
  assert.equal(line(), 'engines requested: implement claude, test claude, code-review claude, test-review claude');
  // (e) an extra PATH line and values that are not exact → PATH stays, neither step becomes codex
  fresh();
  writeFileSync(file, 'PATH=/tmp\nAUTO_PIPELINE_ENGINE_TEST=codex;rm -rf x\nAUTO_PIPELINE_ENGINE_TEST_REVIEW=co$dex\n');
  assert.equal(run(`engines_restore "${file}"\nprintf '%s|%s|%s' "$PATH" "\${AUTO_PIPELINE_ENGINE_TEST:-none}" "\${AUTO_PIPELINE_ENGINE_TEST_REVIEW:-none}"`),
    `${process.env.PATH}|none|none`);
  // no step value was accepted, so the note does not say that the engines were restored
  run(`engines_restore "${file}"\nengine_line "${report}"`);
  assert.equal(line(), 'engines requested: implement claude, test claude, code-review claude, test-review claude');
  // (e1) a save of a value that is not exact writes no line for that step
  fresh();
  run(`export AUTO_PIPELINE_ENGINE_TEST='co$dex'\nexport AUTO_PIPELINE_ENGINE_TEST_REVIEW=codex\nengines_save "${file}"`);
  assert.deepEqual(readFileSync(file, 'utf8').trim().split('\n'), ['AUTO_PIPELINE_ENGINE_TEST_REVIEW=codex', 'AUTO_PIPELINE_ENGINE_NOTE=']);
  // (e2) no file → nothing set, the default line
  fresh();
  run(`engines_restore "${file}"\nengine_line "${report}"`);
  assert.equal(line(), 'engines requested: implement claude, test claude, code-review claude, test-review claude');
});

test('the rendered launcher: the resume restores then saves the engines file, the launch saves it before the worktree, the cleanup removes it', (t) => {
  const c = bootstrapRepo();
  cleanup(t, c);
  const sh = readF(c.repo, '.claude/scripts/auto-pipeline.sh');
  const F = '"$RUNS_DIR/$slug-engines.env"';
  // (f) the resume branch: restore, save, then engine_line
  const resume = sh.slice(sh.indexOf('resume requested (mode: $STOP_AFTER)'));
  const [r1, r2, r3] = [`engines_restore ${F}`, `engines_save ${F}`, 'engine_line "$report"'].map((s) => resume.indexOf(s));
  assert.ok(r1 > 0 && r1 < r2 && r2 < r3, `resume order ${r1} ${r2} ${r3}`);
  // the launch: rm, then save, before the worktree is made
  const wtAdd = sh.indexOf('git -C "$REPO" worktree add');
  const launch = sh.slice(sh.lastIndexOf('rm -f "$RUNS_DIR/$slug-handoff.md"', wtAdd), wtAdd);
  assert.ok(launch.indexOf(`rm -f ${F}`) >= 0 && launch.indexOf(`rm -f ${F}`) < launch.indexOf(`engines_save ${F}`), launch);
  // the cleanup and the launch remove it; the resume and the launch save it; the resume restores it
  assert.equal(sh.split(`rm -f ${F}`).length - 1, 2);
  assert.equal(sh.split(F).length - 1, 5);
});

// ---- the rendered launcher, the skills and the phase files ----

test('the rendered launcher: the launch passes implement, the resume guard, the cleanup and no stop by name', (t) => {
  const c = bootstrapRepo();
  cleanup(t, c);
  const sh = readF(c.repo, '.claude/scripts/auto-pipeline.sh');
  assert.equal(bashN(path.join(c.repo, '.claude/scripts/auto-pipeline.sh')), 0);
  const launch = sh.slice(sh.lastIndexOf('engine_line "$report"'));
  assert.match(launch, /\[ -z "\$fast_arg" \] \|\| codex_fast=fast/);
  assert.match(launch, /codex_first="\$\(codex_phase_for implement "\$report" "\$wt" "\$plan_base" "\$RUNS_DIR\/\$slug-handoff\.md" "\$codex_fast"\)"/);
  // fresh sessions 3 also never reach a test cut: only a chain with --fresh-sessions=all skips the launch line
  assert.match(launch, /\{ \[ -n "\$chain" \] && \[ "\$\(fresh_flag\)" = " --fresh-sessions=all" \]; \} \\\n\s+\|\| codex_phase_for test /);
  assert.match(launch, /"\$report" "\$log" "\$run_settings" "\$chain" "\$codex_first"/);
  // the resume block refuses a live Codex step, and passes its first Codex step, read after the engines are restored
  const resume = between(sh, 'pgrep -f "claude -p /skill-auto-pipeline $plan_base"', 'engine_line "$report"\n  # the first step');
  assert.ok(resume.includes('pgrep -f "auto-pipeline codex: /skill-auto-pipeline $plan_base"'));
  assert.ok(resume.includes('A Codex step of $slug is still running.'));
  const resumeCall = sh.slice(sh.indexOf('start_session "$wt" "/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$run_base$related_arg$fresh_arg$engine_arg$fast_arg --resume'));
  assert.match(resumeCall.split('\n')[1], /"\$report" "\$log" "\$run_settings" "\$chain" "\$codex_first"$/);
  const first = sh.indexOf('[ -z "$chain" ] || codex_first="$(resume_codex_phase "$report" "$RUNS_DIR/$slug-handoff.md" "$wt" "$plan_base")"');
  assert.ok(first > sh.indexOf('engines_restore "$RUNS_DIR/$slug-engines.env"') && first < sh.indexOf(resumeCall), 'after the restore, before the call');
  // the cleanup and the launch remove the eight Codex files
  for (const f of ['codex-implement.txt', 'codex-test.txt', 'codex-implement.out', 'codex-test.out', 'codex-mark.json', 'codex-implement-lint.txt',
    'codex-test-lint.txt', 'codex-gate.out']) {
    assert.equal(sh.split(`"$RUNS_DIR/$slug-${f}"`).length - 1, 2, f);
  }
  assert.doesNotMatch(sh, /\bpkill\b|\bkillall\b/);
  assert.doesNotMatch(readF(c.repo, '.claude/scripts/codex-step.mjs'), /\bpkill\b|\bkillall\b/);
});

test('rendering: the codex module adds the two pipeline skills; without it neither exists and no codex exec', (t) => {
  const on = bootstrapRepo();
  cleanup(t, on);
  for (const [p, skill] of [['implement', 'skill-2-implement'], ['test', 'skill-3-test']]) {
    const text = readF(on.repo, `.codex/skills/pipeline-${p}/SKILL.md`);
    assert.match(text, new RegExp(`^name: pipeline-${p}$`, 'm'));
    assert.ok(text.includes(`.claude/skills/${skill}/SKILL.md`));
    for (const h of ['## Result: done', '## Summary', '## Lint', p === 'implement' ? '## Steps' : '## Test runs']) assert.ok(text.includes(h), `${p}: ${h}`);
    if (p === 'implement') assert.ok(text.includes('## Open questions'));
    assert.ok(text.includes('Never edit a file under `.claude/`, `.vscode/` or `.codex/`.'));
    assert.ok(text.includes('Never edit the plan file.'));
    // the "Test (one file)" row writes its ticket in the test line pool: named as the one allowed write outside the worktree
    assert.ok(text.includes('The "Test (one file)" row** runs `check-slot.mjs one`'), `${p}: the one-file row and the test line`);
    const exception = p === 'implement'
      ? 'The one exception: `check-slot.mjs` writes its ticket in the test line folder `~/.cache/claude-check-slots/`; never write there yourself.'
      : 'The one exception: `check-slot.mjs` writes its ticket in the test line folder `~/.cache/claude-check-slots/`; never write there yourself.';
    assert.ok(text.includes(exception), `${p}: the Limits exception`);
    // issue #322: the test rows use the system temp folder, and the agent never moves TMPDIR into the worktree
    assert.ok(text.includes('The test rows make and remove their throwaway test folders in the system temp folder: these writes of the test processes are allowed.'), p + ': the test process temp folder allowance');
    assert.ok(text.includes('never set `TMPDIR` to a folder in the worktree.'), p + ': the temp folder rule');
    if (p === 'test') {
      // Codex runs only its own and the plan's test files; the launcher's gate runs the scope and the sort after the session
      for (const s of ['[check-slot] failing in part <i>/<n> (exit <code>):', 'the launcher runs the scoped gate after it (codex-step.mjs gate)',
        'only with the test files that you wrote or changed and the test files that the plan\'s Tests section names, also in each run of the fix loop',
        'Do not run `suite-mark.mjs scope` and do not run the scoped list.', 'it adds the `- scoped:` line and the sort lines to your block',
        '`- failed: <file> — in the change`', '- plan tests: <k> test files, <counts>',
        'A `## Result: done` block with no `- plan tests:` line is still done', 'A `- base failure:` or `- flaky:` line of the gate does not send the step back',
        '**The sort rules of the test skill**', 'full access limited to the worktree and the test line folder']) assert.ok(text.includes(s), `test: ${s}`);
      for (const s of ['codex-step.mjs sort', '- scoped: <k> test files', 'scope full --base origin/<base>']) assert.ok(!text.includes(s), `test: no ${s}`);
    }
    assert.doesNotMatch(text, /@@/);
  }
  assert.match(readF(on.repo, '.claude/scripts/auto-pipeline.sh'), /"\$cli" exec/);
  const off = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  cleanup(t, off);
  assert.ok(!existsSync(path.join(off.repo, '.codex/skills/pipeline-implement/SKILL.md')));
  assert.ok(!existsSync(path.join(off.repo, '.codex/skills/pipeline-test/SKILL.md')));
  const sh = readF(off.repo, '.claude/scripts/auto-pipeline.sh');
  // the header comment names the switch; the code that runs codex is gone
  assert.doesNotMatch(sh, /"\$cli" exec|codex_step\(\)|codex-step\.mjs/);
  assert.match(sh, /^codex_phase_for\(\) \{ return 0; \}$/m);
  assert.match(sh, /^resume_codex_phase\(\) \{ return 0; \}$/m);
  assert.equal(bashN(path.join(off.repo, '.claude/scripts/auto-pipeline.sh')), 0);
});

test('rendering: the protected paths and the move checks in the Codex skills, skill-4-verify and the test reviewer', (t) => {
  const on = bootstrapRepo((p) => { p.pipeline.codexInVerify = true; return p; });
  cleanup(t, on);
  const read = (f) => readF(on.repo, f);
  for (const f of ['.codex/skills/pipeline-implement/SKILL.md', '.codex/skills/pipeline-test/SKILL.md', '.codex/skills/test-review/SKILL.md']) {
    const text = read(f);
    assert.ok(text.includes('Never edit a path that matches a `rules.protectedPaths` glob'), f);
    assert.ok(text.includes('Never edit a file under `.claude/`, `.vscode/` or `.codex/`.'), f);
    assert.doesNotMatch(text, /@@/, f);
  }
  const impl = read('.codex/skills/pipeline-implement/SKILL.md');
  assert.ok(impl.includes('live ES re-export'));
  assert.ok(!impl.includes('a copy or a re-export'));
  const vi = read('.codex/skills/validate-implementation/SKILL.md');
  const moves = between(vi, '### Moves', '### Performance');
  for (const w of ['export let', '`get`/`set`', 'ctx', 'fallback', 'old path', 'live ES re-export', '10 or more removed lines', 'git merge-base <base> HEAD']) {
    assert.ok(moves.includes(w), `validate-implementation Moves: ${w}`);
  }
  assert.ok(!moves.includes('<base>...HEAD'));
  assert.match(vi, /^- \[ \] Moves: export let behind a copy/m);
  assert.doesNotMatch(vi, /@@/);
  const verifyChecks = (v, label) => {
    assert.ok(v.includes('### Move check (subagent, Grep and Read only)'), label);
    for (const w of ['`git merge-base develop HEAD`', '`git ls-files --others --exclude-standard`', '`git diff --find-renames --name-status <merge-base>`',
      'live ES re-export', '10 or more removed lines', 'move check: no move']) assert.ok(v.includes(w), `${label}: ${w}`);
    const move = v.slice(v.indexOf('### Move check'), v.indexOf('## Step 2'));
    for (const w of ['In round 1 only', 'an `export let`', '`get`/`set`', '`const { x } = ctx`', 'a fallback for a missing or removed export',
      'an old path', '`git diff <merge-base> -- <candidate sources>`']) assert.ok(move.includes(w), `${label} move check: ${w}`);
    assert.match(v, /^\| 1 \| Code review \|.*`move check: <n> hits, <n> fixed` or `move check: no move` \|$/m, `${label}: row 1`);
    assert.doesNotMatch(v, /@@/, label);
  };
  const v = read('.claude/skills/skill-4-verify/SKILL.md');
  verifyChecks(v, 'codex in verify');
  assert.ok(v.includes('`rules.protectedPaths` glob of `.claude/bootstrap.json`'));
  const tr = read('.claude/agents/test-reviewer.md');
  assert.ok(tr.includes('Exception: when code moved'));
  assert.ok(tr.includes('old path'));
  assert.ok(tr.includes('cannot see a stale `export let`'));
  assert.ok(tr.includes('passes because it is skipped or not in the run'));
  assert.doesNotMatch(tr, /@@/);
  const off = bootstrapRepo((p) => { p.modules.codex = false; return p; });
  cleanup(t, off);
  const vOff = readF(off.repo, '.claude/skills/skill-4-verify/SKILL.md');
  verifyChecks(vOff, 'codex off');
  assert.doesNotMatch(between(vOff, '## Step 1', '## Step 2'), /Codex/);
});

test('the phase files hold the Codex rules; the core does not', (t) => {
  const c = bootstrapRepo();
  cleanup(t, c);
  const impl = readF(c.repo, '.claude/skills/skill-auto-pipeline/phase-implement-test.md');
  assert.ok(impl.includes('**After a Codex step.**'));
  assert.ok(impl.includes('codex lint fixed'));
  assert.ok(impl.includes('Apply `needs-decision.md` item 1 (the policy) before the Test phase'));
  // after a test fallback, the Claude test session runs only the open files of the Codex result
  assert.ok(impl.includes('Invoke `/skill-3-test` with `--after-codex` added'));
  const verify = readF(c.repo, '.claude/skills/skill-auto-pipeline/phase-verify.md');
  assert.ok(verify.includes('**After a Codex test step**'));
  // a fallback line is no Codex test step: the re-run is for the success path only
  assert.ok(verify.includes('the Timeline line that ends in `test engine: codex`, not `test engine: codex → claude (…)`'));
  assert.ok(verify.includes('with the gate `codex test re-run`'));
  const core = readF(c.repo, '.claude/skills/skill-auto-pipeline/SKILL.md');
  assert.ok(!core.includes('codex test re-run'));
  assert.ok(!core.includes('pipeline-implement'));
  assert.ok(statSync(path.join(c.repo, '.claude/skills/skill-auto-pipeline/SKILL.md')).size <= 16000);
});
