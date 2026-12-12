// Tests for skills/bootstrap-project: fresh sessions (the session chain of the launcher).
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { SKILL, readF, skillOf, pipelineOf, bootstrapRepo, webUi, pipelineBash, NO_JQ, between, chainReport, chainSetup } from './bootstrap-project-helpers.mjs';

// ---- fresh sessions (plan 20261206-151536-handoff-default) ----
const PR_FAKE = { FAKE_FIRST: 'TESTED;1;Verify', FAKE_VERIFY: 'VERIFIED;1;Document', FAKE_DOCUMENT: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;' };
const freshLines = (out) => out.split('\n').filter((l) => / — fresh session for (verify|document) started$/.test(l));

test('fresh sessions, mode pr: three sessions in order (verify, then document), and the run ends at PR OPEN, not ENDED', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: PR_FAKE });
  assert.deepEqual(r.prompts, [s.base, `${s.base} --start-at=verify --handoff=${s.handoff}`, `${s.base} --start-at=document --handoff=${s.handoff}`]);
  assert.equal(freshLines(r.out).length, 2, r.out);
  assert.ok(r.out.indexOf('fresh session for verify started') < r.out.indexOf('fresh session for document started'));
  assert.match(r.out, /^## Status: PR OPEN — https:\/\/github\.com\/acme\/acme-api\/pull\/812$/m);
  assert.doesNotMatch(r.out, /ENDED/);
  // the fake writes its cut line in the same second as the session start: the cut does not depend on a file time
});

test('fresh sessions, mode verify: two sessions, no document session', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ mode: 'verify', env: { ...PR_FAKE, FAKE_VERIFY: 'VERIFIED — AWAITING REVIEW;1;Document' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.prompts[1].endsWith(`--start-at=verify --handoff=${s.handoff}`));
  assert.ok(!r.prompts.some((p) => p.includes('--start-at=document')));
  assert.match(r.out, /^## Status: VERIFIED — AWAITING REVIEW$/m);
  assert.doesNotMatch(r.out, /ENDED/);
});

test('fresh sessions: an early exit (a cut line but status RUNNING) starts no third session and ends ENDED', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { ...PR_FAKE, FAKE_VERIFY: 'RUNNING;1;Document' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED — session exited before finishing; Resume$/m);
});

test('fresh sessions: the first session with no earlier cut line still starts the verify session', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { FAKE_FIRST: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.prompts[1].includes('--start-at=verify'));
});

test('fresh sessions: no new cut line, no handoff file, or no chain prompt → one session only', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  // an old cut line of an earlier session stays in the report; this session adds none
  let r = s.run({ timeline: ['- 08:00:00 — handoff: written; Verify starts in a new session'], env: { FAKE_FIRST: 'TESTED;1;' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED — session exited before finishing; Resume$/m);
  // a cut line but no handoff file
  r = s.run({ env: { FAKE_FIRST: 'TESTED;0;Verify' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  // five arguments (AUTO_PIPELINE_FRESH_SESSIONS=0): set -u does not stop the block
  r = s.run({ chain: null, env: { FAKE_FIRST: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.equal(freshLines(r.out).length, 0);
});

test('fresh sessions go only forward: verify once, and document never twice', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  let r = s.run({ env: { FAKE_FIRST: 'TESTED;1;Verify', FAKE_VERIFY: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
  // a resume after Verify: the first session ends at VERIFIED, the document session ends at VERIFIED again
  r = s.run({ prompt: `${s.base} --resume — RESUME MODE`, env: { FAKE_FIRST: 'VERIFIED;1;Document', FAKE_DOCUMENT: 'VERIFIED;1;Document' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.prompts[1].endsWith(`--start-at=document --handoff=${s.handoff}`));
  assert.match(r.out, /^## Status: ENDED/m);
});

test('fresh sessions: only the last session of the chain is compacted', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ compact: 1, env: { ...PR_FAKE, FAKE_TRANSCRIPT_DIR: s.tdir } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.deepEqual(r.compacts, ['sess-3']);
  assert.match(r.out, /session compacted 5k -> 1k \(session sess-3\)/);
});

test('lean start in the launcher: --strict-mcp-config on each claude -p call and the /compact call, one Timeline line; AUTO_PIPELINE_LEAN_START=0 drops both', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const leanLines = (out) => out.split('\n').filter((l) => / — lean start: /.test(l)).map((l) => l.replace(/^.* — /, ''));
  let r = s.run({ compact: 1, env: { ...PR_FAKE, FAKE_TRANSCRIPT_DIR: s.tdir, AUTO_PIPELINE_LEAN_START: '' } });
  assert.deepEqual(r.strict, ['prompt yes', 'prompt yes', 'prompt yes', 'compact yes']);
  assert.deepEqual(leanLines(r.out), ['lean start: on']);
  r = s.run({ compact: 1, env: { ...PR_FAKE, FAKE_TRANSCRIPT_DIR: s.tdir, AUTO_PIPELINE_LEAN_START: '0' } });
  assert.deepEqual(r.strict, ['prompt no', 'prompt no', 'prompt no', 'compact no']);
  assert.deepEqual(leanLines(r.out), ['lean start: off (AUTO_PIPELINE_LEAN_START=0)']);
});

const windowLines = (out) => out.split('\n').filter((l) => / — compaction window: /.test(l));

test('compaction window: every session gets 200000 by default, and one Timeline line per launch; 0 turns it off', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const off = { AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '' };
  let r = s.run({ env: { ...PR_FAKE, ...off } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.deepEqual(r.windows, ['200000', '200000', '200000']);
  assert.deepEqual(windowLines(r.out).map((l) => l.replace(/^.* — /, '')), ['compaction window: 200k (AUTO_PIPELINE_COMPACT_WINDOW)']);
  // the window line comes before "pipeline session started", not in a race with it
  assert.ok(r.out.indexOf('compaction window: ') < r.out.indexOf('pipeline session started'), r.out);
  // off: no env var, also when the caller's shell has one
  r = s.run({ env: { ...PR_FAKE, ...off, AUTO_PIPELINE_COMPACT_WINDOW: '0', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '500000' } });
  assert.deepEqual(r.windows, ['unset', 'unset', 'unset']);
  assert.deepEqual(windowLines(r.out).map((l) => l.replace(/^.* — /, '')), ['compaction window: off (AUTO_PIPELINE_COMPACT_WINDOW=0)']);
});

test('big-file rule: one Timeline line per launch, on by default and off with AUTO_PIPELINE_BIG_FILE_RULE=0', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const ruleLines = (out) => out.split('\n').filter((l) => / — big-file rule: /.test(l)).map((l) => l.replace(/^.* — /, ''));
  const clean = { AUTO_PIPELINE_COMPACT_WINDOW: '', AUTO_PIPELINE_FRESH_SESSIONS: '', AUTO_PIPELINE_BIG_FILE_RULE: '' };
  let r = s.run({ env: { ...PR_FAKE, ...clean } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.deepEqual(ruleLines(r.out), ['big-file rule: on (over 800 lines, max 200-line ranges)']);
  assert.ok(r.out.indexOf('big-file rule: ') < r.out.indexOf('pipeline session started'), r.out);
  r = s.run({ env: { ...PR_FAKE, ...clean, AUTO_PIPELINE_BIG_FILE_RULE: '0' } });
  assert.deepEqual(ruleLines(r.out), ['big-file rule: off (AUTO_PIPELINE_BIG_FILE_RULE=0)']);
});

test('an automatic compaction inside a session keeps its id: the end-of-run compaction resumes it, with AUTO_PIPELINE_RUN_ENDED=1', { skip: NO_JQ }, (t) => {
  // regression guards: they pass on the code before the compaction window, and fail when the id
  // logic reads the compact_boundary or the second init line as a new session
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  let r = s.run({ compact: 1, env: { FAKE_AUTO_COMPACT: '1', FAKE_TRANSCRIPT_DIR: s.tdir } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.match(r.log, /"subtype":"compact_boundary"/);
  assert.deepEqual(r.compacts, ['sess-1']);
  assert.deepEqual(r.ended, ['1']);
  // a chain of two sessions: the first one compacts itself, the end-of-run compaction resumes the second
  r = s.run({ mode: 'verify', compact: 1, env: { FAKE_FIRST: 'TESTED;1;Verify', FAKE_VERIFY: 'VERIFIED — AWAITING REVIEW;1;', FAKE_AUTO_COMPACT: '1', FAKE_TRANSCRIPT_DIR: s.tdir } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.deepEqual(r.compacts, ['sess-2']);
});

test('the rendered skills: skill-2-implement writes Step lines with --report, and skill-auto-pipeline passes --report to it', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const impl = readFileSync(path.join(repo, '.claude/skills/skill-2-implement/SKILL.md'), 'utf8');
    for (const want of ['--report=<abs-path>', "run-report.mjs timeline --report <report> --line 'Step <n>: done", "--line 'Step <n>: skipped"]) assert.ok(impl.includes(want), want);
    const pipe = pipelineOf(repo);
    assert.ok(pipe.includes('/skill-2-implement <plan-file> --unattended --report=<report>'));
    assert.ok(pipe.includes('A compaction is no cut'));
    // the decided-in-the-plan steps of the policy also write their Step lines
    assert.ok(pipe.includes('write the `Step <n>: done` line of each such step'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('next_fresh_phase, fresh_args, cut_lines and new_cut_line alone', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const cut = (p) => `- 09:30:00 — handoff: written; ${p} starts in a new session`;
  // before: the cut lines before the session (written to the copy file); text: the whole report in place of chainReport
  const copy = path.join(s.dir, 'cuts-before.txt');
  const phase = (mode, status, timeline, { before = [], started = '', file = true, text = null } = {}) => {
    writeFileSync(s.report, text ?? chainReport(mode, status, timeline));
    writeFileSync(copy, before.map((l) => `${l}\n`).join(''));
    if (file) writeFileSync(s.handoff, '# Handoff\n'); else rmSync(s.handoff, { force: true });
    const r = pipelineBash(s.repo, ['report_status', 'report_mode', 'cut_lines', 'new_cut_line', 'phase_rank', 'next_fresh_phase'],
      `next_fresh_phase "${s.report}" "${s.handoff}" "${copy}" "${started}"; echo "|rc=$?"`);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  assert.equal(phase('pr', 'TESTED', [cut('Verify')]), 'verify\n|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Verify')], { started: 'verify' }), '|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Verify')], { started: 'document' }), '|rc=0');
  assert.equal(phase('commit', 'VERIFIED', [cut('Document')]), 'document\n|rc=0');
  assert.equal(phase('pr', 'VERIFIED', [cut('Document')], { started: 'verify' }), 'document\n|rc=0');
  assert.equal(phase('pr', 'VERIFIED', [cut('Document')], { started: 'verify document' }), '|rc=0');
  assert.equal(phase('verify', 'VERIFIED', [cut('Document')]), '|rc=0');
  assert.equal(phase('pr', 'VERIFIED — AWAITING REVIEW', [cut('Document')]), '|rc=0');
  assert.equal(phase('pr', 'BLOCKED: x', [cut('Verify')]), '|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Verify')], { before: [cut('Verify')] }), '|rc=0', 'no new cut line');
  assert.equal(phase('pr', 'TESTED', [cut('Verify')], { file: false }), '|rc=0', 'no handoff file');
  // the cuts of every step and the suite cut
  const suiteCut = (p, gate = 'final unit-suite run') => `- 09:40:00 — handoff: written; suite full runs between sessions; then ${p} continues (gate: ${gate})`;
  assert.equal(phase('pr', 'IMPLEMENTED', [cut('Test')]), 'test\n|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Test')]), '|rc=0', 'Test starts with status TESTED');
  assert.equal(phase('pr', 'PR OPEN — https://github.com/acme/acme-api/pull/812', [cut('Finish')], { started: 'test verify document' }), 'finish\n|rc=0');
  assert.equal(phase('commit', 'PR OPEN — x', [cut('Finish')]), '|rc=0', 'Finish starts in mode commit');
  assert.equal(phase('pr', 'RUNNING', [cut('Finish')]), '|rc=0', 'Finish starts with a status that is not PR OPEN');
  assert.equal(phase('verify', 'VERIFIED', [cut('Document')]), '|rc=0', 'Document starts in mode verify');
  assert.equal(phase('verify', 'RUNNING', [suiteCut('verify')], { started: 'test verify' }), 'suite:verify\n|rc=0');
  assert.equal(phase('pr', 'VERIFIED', [suiteCut('document')], { started: 'test verify document' }), 'suite:document\n|rc=0');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('document')], { started: 'document suite:document' }), '|rc=0', 'one suite cut per phase');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('finish', 'finish final run')], { started: 'test verify document suite:document finish' }), 'suite:finish\n|rc=0');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('finish', 'finish final run')], { started: 'test verify document suite:document finish suite:finish' }), '|rc=0');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('document')], { started: 'test verify document finish' }), '|rc=0');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('test')], { started: 'document' }), '|rc=0', 'a suite cut never goes back');
  for (const st of ['FAILED: test', 'BLOCKED: x', 'NEEDS DECISION — 1 questions', 'ENDED — session exited before finishing; Resume']) {
    assert.equal(phase('pr', st, [suiteCut('document')]), '|rc=0', st);
  }
  assert.equal(phase('pr', 'RUNNING', [suiteCut('document')], { before: [suiteCut('document')] }), '|rc=0', 'suite cut: no new cut line');
  assert.equal(phase('pr', 'RUNNING', [suiteCut('document')], { file: false }), '|rc=0', 'suite cut: no handoff file');
  // the newest cut line wins over an older line of another kind
  assert.equal(phase('pr', 'VERIFIED', [cut('Verify'), cut('Document')], { started: 'verify' }), 'document\n|rc=0');
  assert.equal(phase('pr', 'TESTED', [cut('Verify'), cut('Document')]), '|rc=0', 'the newest line is Document starts, the status is TESTED');
  assert.equal(phase('pr', 'VERIFIED', [cut('Document'), suiteCut('document')], { started: 'document' }), 'suite:document\n|rc=0');
  // a step after a suite re-entry of an earlier phase goes on forward
  assert.equal(phase('pr', 'PR OPEN — x', [cut('Finish')], { started: 'document suite:document' }), 'finish\n|rc=0');
  // (a) the web report shape: run-report.mjs timeline puts the suite cut inside ## Timeline, above the
  // older cut lines that a launcher or an Edit appended after ## Implementation
  const web = (status) => [chainReport('pr', status, [suiteCut('document')]).trimEnd(), '', '## Implementation', '', '- files: 2 changed',
    cut('Verify'), cut('Document'), ''].join('\n');
  const older = [cut('Verify'), cut('Document')];
  assert.equal(phase('pr', '', [], { text: web('DOCUMENTED'), before: older, started: 'test verify document' }), 'suite:document\n|rc=0', 'the cut line the session added');
  // (b) the same report with an empty copy: the last cut line of the file (Document starts) and DOCUMENTED → nothing
  assert.equal(phase('pr', '', [], { text: web('DOCUMENTED'), before: [], started: 'test verify document' }), '|rc=0');
  const newCut = (copyArg) => {
    const r = pipelineBash(s.repo, ['cut_lines', 'new_cut_line'], `new_cut_line "${s.report}" "${copyArg}"; echo "|rc=$?"`);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  // (d) a missing and an empty copy file: the last cut line of the file
  writeFileSync(s.report, web('DOCUMENTED'));
  assert.equal(newCut(path.join(s.dir, 'no-copy.txt')), `${cut('Document')}\n|rc=0`);
  writeFileSync(copy, '');
  assert.equal(newCut(copy), `${cut('Document')}\n|rc=0`);
  // (e) the same text twice (the same second), the copy holds it once: the second copy is new
  writeFileSync(s.report, chainReport('pr', 'TESTED', [cut('Verify'), cut('Verify')]));
  writeFileSync(copy, `${cut('Verify')}\n`);
  assert.equal(newCut(copy), `${cut('Verify')}\n|rc=0`);
  // (f) the copy holds every cut line: nothing
  writeFileSync(copy, `${cut('Verify')}\n${cut('Verify')}\n`);
  assert.equal(newCut(copy), '|rc=0');

  // an empty value counts as unset (${...:-1}), so the caller's environment cannot change the default
  const fresh = (args, env = {}) => {
    const r = pipelineBash(s.repo, ['fresh_flag', 'fresh_args'], `printf '[%s]' "$(fresh_args ${args})"`, { AUTO_PIPELINE_FRESH_SESSIONS: '', ...env });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  writeFileSync(s.handoff, '# Handoff\n');
  const gone = path.join(s.dir, 'none-handoff.md');
  const unset = { ...process.env };
  delete unset.AUTO_PIPELINE_FRESH_SESSIONS;
  assert.equal(fresh(`"${s.handoff}"`), '[ --fresh-sessions=all]');
  assert.equal(fresh(`"${s.handoff}" resume`), `[ --fresh-sessions=all --handoff=${s.handoff}]`);
  assert.equal(fresh(`"${gone}" resume`), '[ --fresh-sessions=all]');
  assert.equal(fresh(`"${s.handoff}" resume`, { AUTO_PIPELINE_FRESH_SESSIONS: '0' }), '[]');
  assert.equal(fresh(`"${s.handoff}"`, { AUTO_PIPELINE_FRESH_SESSIONS: '0' }), '[]');
  assert.equal(fresh(`"${s.handoff}"`, { AUTO_PIPELINE_FRESH_SESSIONS: 'yes' }), '[ --fresh-sessions=all]', 'any other value keeps the default');
  assert.equal(fresh(`"${s.handoff}"`, { AUTO_PIPELINE_FRESH_SESSIONS: '1' }), '[ --fresh-sessions=all]');
  assert.equal(fresh(`"${s.handoff}"`, { AUTO_PIPELINE_FRESH_SESSIONS: '3' }), '[ --fresh-sessions]', '3 = the three-session chain');
  assert.equal(fresh(`"${s.handoff}" resume`, { AUTO_PIPELINE_FRESH_SESSIONS: '3' }), `[ --fresh-sessions --handoff=${s.handoff}]`);
  // no old suite result on a resume: only the chain's next session gets --suite-result
  writeFileSync(s.result, 'exit: 1\n');
  assert.doesNotMatch(fresh(`"${s.handoff}" resume`), /--suite-result/);
  // the variable unset and one argument only: no unbound variable under set -u
  const src = readFileSync(path.join(s.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const fn = (name) => src.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^\\}`, 'm'))[0];
  const r = spawnSync('bash', ['-c', `set -euo pipefail\n${fn('fresh_flag')}\n${fn('fresh_args')}\nprintf '[%s]' "$(fresh_args "${s.handoff}")"`],
    { encoding: 'utf8', env: unset });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '[ --fresh-sessions=all]');
  const flag = (v) => {
    const f = pipelineBash(s.repo, ['fresh_flag'], `printf '[%s]' "$(fresh_flag)"; echo "|rc=$?"`, { AUTO_PIPELINE_FRESH_SESSIONS: v });
    assert.equal(f.status, 0, f.stderr);
    return f.stdout.trim();
  };
  assert.equal(flag(''), '[ --fresh-sessions=all]|rc=0');
  assert.equal(flag('1'), '[ --fresh-sessions=all]|rc=0');
  assert.equal(flag('3'), '[ --fresh-sessions]|rc=0');
  assert.equal(flag('0'), '[]|rc=0');

  const cuts = (timeline) => {
    writeFileSync(s.report, chainReport('pr', 'TESTED', timeline));
    const c = pipelineBash(s.repo, ['cut_lines'], `cut_lines "${s.report}"; echo "|rc=$?"`);
    assert.equal(c.status, 0, c.stderr);
    return c.stdout.trim();
  };
  assert.equal(cuts([]), '|rc=0');
  assert.equal(cuts([cut('Verify'), cut('Document')]), `${cut('Verify')}\n${cut('Document')}\n|rc=0`);
  // a Timeline line with other text before the cut text counts too
  const mixed = '- 09:30:00 — status TESTED; handoff: written; Verify starts in a new session';
  assert.equal(cuts([mixed]), `${mixed}\n|rc=0`);
  // (c) a missing report: nothing, exit 0
  const missing = pipelineBash(s.repo, ['cut_lines'], `cut_lines "${path.join(s.dir, 'no-report.md')}"; echo "|rc=$?"`);
  assert.equal(missing.stdout.trim(), '|rc=0', missing.stderr);
});

test('the launch and resume lines pass --fresh-sessions, the launch drops an old handoff file, and the script parses', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(f, 'utf8');
    const starts = src.split('\n').filter((l) => l.includes('start_session "$wt" "/skill-auto-pipeline $plan_base'));
    assert.equal(starts.length, 2, 'the two start_session prompt lines stay two');
    for (const l of starts) assert.ok(l.includes('$related_arg$fresh_arg$engine_arg'), l);
    const resume = src.slice(src.indexOf('# --- subcommand: resume'), src.indexOf('# --- launch'));
    const launch = src.slice(src.indexOf('# --- launch'));
    assert.ok(resume.includes('fresh_arg="$(fresh_args "$RUNS_DIR/$slug-handoff.md" resume)"'));
    assert.ok(launch.includes('fresh_arg="$(fresh_args "$RUNS_DIR/$slug-handoff.md")"'));
    assert.ok(launch.includes('  drop_suite_marks "$slug"\n  # a run never reads the handoff file of an earlier run\n  rm -f "$RUNS_DIR/$slug-handoff.md"\n'));
    assert.ok(launch.includes('  rm -f "$RUNS_DIR/$slug-handoff.md"\n  rm -f "$RUNS_DIR/$slug-suite-full.out" "$RUNS_DIR/$slug-suite-result.txt"\n'), 'the launch drops an old suite result');
    const cleanup = src.slice(src.indexOf('# --- subcommand: cleanup'), src.indexOf('# --- subcommand: resume'));
    assert.ok(cleanup.includes('rm -f "$RUNS_DIR/$slug-suite-full.out" "$RUNS_DIR/$slug-suite-result.txt"'));
    for (const part of [resume, launch]) assert.match(part, /"\$report" "\$log" "\$run_settings" "\$chain"/);
    // the launch chain prompt is the launch prompt itself, set only when fresh sessions are on
    assert.ok(launch.includes('  [ -z "$fresh_arg" ] || chain="/skill-auto-pipeline $plan_base --report=$report --stop-after=$STOP_AFTER --base=$run_base$related_arg$fresh_arg$engine_arg"\n'));
    assert.ok(resume.includes('--base=$run_base$related_arg$(fresh_flag)$engine_arg"'),'the resume chain prompt has no --resume and no --handoff');
    // the resume guard sees a live session and a live suite between two sessions
    assert.ok(resume.includes('pgrep -f "claude -p /skill-auto-pipeline $plan_base"'));
    assert.ok(resume.includes('pgrep -f "auto-pipeline suite: /skill-auto-pipeline $plan_base"'));
    assert.ok(resume.includes('A suite run between two sessions of $slug is still running.'));
    // the suite keeps sh (and its mark) in ps
    const suiteFn = src.match(/^run_suite_between\(\) \{[\s\S]*?^\}/m)[0];
    assert.ok(suiteFn.includes(`local tag="auto-pipeline suite: /skill-auto-pipeline $(basename "$2")"`));
    assert.ok(suiteFn.includes(`sh -c 'node .claude/scripts/check-slot.mjs full; exit $?' "$tag"`));
    // the rendered answers have a version file: the start line carries it, and no @@ is left
    assert.ok(suiteFn.includes('node .claude/scripts/suite-mark.mjs start full --report "$2" --base "origin/${RUN_BASE:-$BASE_BRANCH}" --version-file "package.json"'));
    assert.doesNotMatch(src, /@@/);
    const n = spawnSync('bash', ['-n', f], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without a version bump the suite-mark start line of run_suite_between has no --version-file', () => {
  const { dir, repo } = bootstrapRepo((p) => { delete p.changelog.versionFile; return p; });
  try {
    const f = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const src = readFileSync(f, 'utf8');
    const suiteFn = src.match(/^run_suite_between\(\) \{[\s\S]*?^\}/m)[0];
    assert.ok(suiteFn.includes('node .claude/scripts/suite-mark.mjs start full --report "$2" --base "origin/${RUN_BASE:-$BASE_BRANCH}" )'), suiteFn);
    assert.doesNotMatch(suiteFn, /--version-file/);
    assert.doesNotMatch(src, /@@/);
    const n = spawnSync('bash', ['-n', f], { encoding: 'utf8' });
    assert.equal(n.status, 0, n.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the pilot parts are gone: no pilot text in the rendered files, no pilot script, and the usage names AUTO_PIPELINE_FRESH_SESSIONS', () => {
  const on = bootstrapRepo(webUi), noLog = bootstrapRepo((p) => { p.modules.changelog = false; return p; });
  try {
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    const bad = [/\bpilot\b/i, /PILOT_GH_READONLY_TOKEN/, /before-verify/, /before-ship/, /ship-checked/, /ship: checks done/, /<sha>\.\.HEAD/, /pinned base/i];
    for (const r of [on.repo, noLog.repo]) {
      const files = walk(path.join(r, '.claude'));
      assert.ok(files.length > 20, 'positive control: the rendered files are read');
      for (const file of files) {
        const text = readFileSync(file, 'utf8');
        for (const re of bad) assert.doesNotMatch(text, re, `${file}: ${re}`);
      }
      // the base-merge search of the ship step stays
      const merged = between(skillOf(r, 'skill-5-ship'), '**After a merge that brought commits**', 'When a check changes a tracked file');
      for (const s of ['`git rev-list --merges origin/<base>..HEAD`', '`git merge-base --is-ancestor <m>^2 origin/<base>`']) assert.ok(merged.includes(s), s);
    }
    const root = path.resolve(SKILL, '../..');
    assert.doesNotMatch(readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /handoff-pilot/);
    assert.ok(!existsSync(path.join(root, 'scripts/handoff-pilot.mjs')));
    const usage = spawnSync('bash', [path.join(on.repo, '.claude/scripts/auto-pipeline.sh'), '--help'], { cwd: on.repo, encoding: 'utf8' });
    assert.match(usage.stdout, /AUTO_PIPELINE_FRESH_SESSIONS: unset or 1 \(default\) = every step starts in a fresh session/);
    assert.match(usage.stdout, /; 3 = three sessions \(verify and ship fresh, the suite in the session\);/);
    assert.match(usage.stdout, /^0 = one session for the whole run\.$/m);
    const last = usage.stdout.trimEnd().split('\n').pop();
    assert.equal(last, 'A failure stops the launch with the reason, before the headless session starts.', 'the sed range ends at the last header line');
  } finally { for (const d of [on.dir, noLog.dir]) rmSync(d, { recursive: true, force: true }); }
});

test('the rendered skill-auto-pipeline has the Fresh sessions section, its options and both cut lines', () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const sap = pipelineOf(repo);
    const hint = sap.match(/^argument-hint: .*$/m)[0];
    for (const o of ['[--fresh-sessions[=all]]', '[--start-at=test|verify|document|finish]', '[--handoff=<abs-path>]', '[--suite-result=<abs-path>]']) assert.ok(hint.includes(o), o);
    const step0 = between(sap, '## Step 0', '**Resume:**');
    for (const o of ['see **Fresh sessions** in this file', '`--fresh-sessions` or `--fresh-sessions=all`', '`--start-at=test|verify|document|finish`', '`--handoff=<path>`', '`--suite-result=<path>`', 'skipped with `--resume` and with `--start-at`']) assert.ok(step0.includes(o), o);
    assert.ok(sap.includes('nobody is there to say "continue". Only exception: the cuts of **Fresh sessions** (also the suite cut).'));
    assert.ok(sap.includes('`--suite-result` means a resume: apply these rules, then see **Fresh sessions** in this file and `unit-suite.md`, `## Suite cut entry (fresh sessions)`.'));
    assert.ok(sap.includes('With `--handoff`, read the handoff file first, then the report. Take `git diff --stat` and the state of the findings from the tree and the report, not from the handoff file'));
    assert.ok(sap.includes('a cut comes only after a phase that ran in this session'));
    // each cut rule is in the file of the phase where the cut happens
    const part = (f) => readF(repo, `.claude/skills/skill-auto-pipeline/${f}`);
    assert.ok(part('phase-implement-test.md').includes('`handoff: written; Verify starts in a new session`'));
    for (const s of ['`handoff: written; Document starts in a new session`', 'In `--stop-after=commit` or `pr`, after the Verify phase',
      'In `--stop-after=verify`, after the Verify phase: rewrite the handoff file']) assert.ok(part('phase-verify.md').includes(s), s);
    const fresh = between(sap, '## Fresh sessions', '## Report protocol');
    for (const s of [
      'the report wins', 'AUTO_PIPELINE_FRESH_SESSIONS=0', 'A stop state (`FAILED`, `BLOCKED`, `NEEDS DECISION`) is no cut',
      'An open owner question of the Implement phase in the handoff file counts as reported by `/skill-2-implement`', 'it sets `NEEDS DECISION`, not cut (b)', '<report dir>/<slug>-handoff.md', 'the browser-retest scope', 'each rewrite replaces the whole file']) assert.ok(fresh.includes(s), s);
    assert.ok(sap.includes('After the last session of the run, the launcher compacts it'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the rendered skill-auto-pipeline has the cuts of every step, the suite cut and the suite result', () => {
  const on = bootstrapRepo(), off = bootstrapRepo((p) => { p.modules['decision-sheet'] = false; return p; });
  try {
    const sap = pipelineOf(on.repo);
    const fresh = between(sap, '## Fresh sessions', '## Report protocol');
    for (const s of ['`--fresh-sessions=all`', 'AUTO_PIPELINE_FRESH_SESSIONS=3', '`- **Suite gate**: <gate>`',
      '`--start-at=test` skips the Implement phase', '`--start-at=finish` skips items 1–7 and starts at item 7.5',
      'With `--suite-result`, the entry point of cut (e) (`unit-suite.md`) wins over "run from that phase".',
      'A session with plain `--fresh-sessions` writes no cut (0), (d) or (e) line']) assert.ok(fresh.includes(s), s);
    // the cut lines are in the file of the phase where the cut happens; the suite cut entry is in unit-suite.md
    const part = (f) => readF(on.repo, `.claude/skills/skill-auto-pipeline/${f}`);
    for (const s of ['`handoff: written; Test starts in a new session`', '`handoff: written; Verify starts in a new session`']) assert.ok(part('phase-implement-test.md').includes(s), s);
    assert.ok(part('phase-verify.md').includes('`handoff: written; Document starts in a new session`'));
    assert.ok(part('phase-ship-finish.md').includes('`handoff: written; Finish starts in a new session`'));
    for (const want of ['With `--start-at=finish` and `--suite-result=<file>`, add `--suite-result <file>`', 'A finish that ends at its suite cut (status `RUNNING`, the suite cut line) ends the session: item 8 does not run']) assert.ok(part('phase-ship-finish.md').includes(want), want);
    assert.ok(fresh.includes('(with `--suite-result`: at item 7.6, see (e))'));

    const units = part('unit-suite.md');
    assert.ok(between(units, '- **Scoped gate**', '- **Final run**').includes('For the gate `finish part 1`, do not do the full run; the caller writes its "full run left to the finish final run" Timeline line.'));
    assert.ok(units.includes('\n## Suite cut entry (fresh sessions)\n'));
    const entry = units.slice(units.indexOf('\n## Suite cut entry (fresh sessions)\n'));
    for (const s of ['to the section **If `--stop-after=verify`** of `phase-verify.md`', 'to item 6 (Commit) of `phase-document-commit.md`', 'to item 5.2 (Which case) of `phase-document-commit.md`']) assert.ok(entry.includes(s), s);
    assert.ok(entry.includes('in `--stop-after=pr` with `--start-at=document`, to item 5.2'));
    assert.ok(entry.includes('in `--stop-after=pr` with `--start-at=finish` (a suite cut of `/skill-6-finish` Part 4): to item 7.6'));
    const final = between(sap, '- **Final run**', '- **Flaky rule**');
    const suiteResult = final.indexOf('**Suite result**'), suiteCut = final.indexOf('**Suite cut**'), before = final.indexOf('Right before it, run:');
    assert.ok(suiteResult > 0 && suiteCut > suiteResult && before > suiteCut, 'both paragraphs come before "Right before it, run:"');
    for (const s of ['`suite result read: exit 1`', 'its `exit:` is exactly 1', 'its `head:` equals `git rev-parse HEAD`',
      '`git status --porcelain` lists no file that ships (a clean tree', 'a result already read',
      'the suite is green only when that `record` exits 0',
      'the gate is `final unit-suite run`', 'the report has no line with `suite full runs between sessions; then <phase> continues` for this `<phase>` yet',
      'the command of the AGENTS.md "Test (full)" row is `node .claude/scripts/check-slot.mjs full`',
      'in `--stop-after=pr`, `git status --porcelain` lists no file that ships',
      'do not run `suite-mark.mjs start` or "Test (full)" yourself',
      '`handoff: written; suite full runs between sessions; then <phase> continues (gate: <gate>)`']) assert.ok(final.includes(s), s);
    assert.ok(final.includes('The gate `finish final run` (`/skill-6-finish` Part 4) gets the same Suite cut'));
    // without the decision-sheet module: no finish cut, and the pr entry point is the Ship item
    const sapOff = pipelineOf(off.repo);
    assert.doesNotMatch(sapOff, /Finish starts/);
    for (const s of ['--start-at=finish', 'finish final run', 'skill-6-finish']) assert.ok(!sapOff.includes(s), s);
    assert.ok(sapOff.includes('in `--stop-after=pr`, to item 7 (Ship)'));
    for (const t of [sap, sapOff]) assert.doesNotMatch(t, /@@/);
  } finally { for (const d of [on.dir, off.dir]) rmSync(d, { recursive: true, force: true }); }
});
