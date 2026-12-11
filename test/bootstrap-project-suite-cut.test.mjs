// Tests for skills/bootstrap-project: fresh sessions (the suite cut between sessions, the chain pid file, cleanup).
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { bootstrapRepo, pipelineBash, NO_JQ, runLanes, sleepMs, CHAIN_SLUG, chainReport, chainSetup } from './bootstrap-project-helpers.mjs';

const STEP_FAKE = {
  FAKE_FIRST: 'IMPLEMENTED;1;Test', FAKE_TEST: 'TESTED;1;Verify', FAKE_VERIFY: 'VERIFIED;1;Document',
  FAKE_DOCUMENT: 'PR OPEN — https://github.com/acme/acme-api/pull/812;1;Finish', FAKE_FINISH: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;',
};
// the document session ends at the suite cut; the session after the suite opens the PR and cuts to finish
const SUITE_FAKE = { ...STEP_FAKE, FAKE_DOCUMENT: 'VERIFIED;1;;document', FAKE_AFTER_SUITE: 'PR OPEN — https://github.com/acme/acme-api/pull/812;1;Finish' };
const ALL = (s) => s.base.replace(/--fresh-sessions$/, '--fresh-sessions=all');

test('fresh sessions=all, mode pr: five sessions in order (test, verify, document, finish), and the run ends at PR OPEN', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const b = ALL(s);
  const r = s.run({ prompt: b, chain: b, env: STEP_FAKE });
  assert.deepEqual(r.prompts, [b, ...['test', 'verify', 'document', 'finish'].map((p) => `${b} --start-at=${p} --handoff=${s.handoff}`)]);
  assert.deepEqual(r.out.split('\n').filter((l) => / — fresh session for \w+ started$/.test(l)).map((l) => l.replace(/.* for (\w+) started$/, '$1')), ['test', 'verify', 'document', 'finish']);
  assert.match(r.out, /^## Status: PR OPEN — https:\/\/github\.com\/acme\/acme-api\/pull\/812$/m);
  assert.doesNotMatch(r.out, /ENDED/);
  assert.deepEqual(r.suite, [], 'no suite cut, no suite run');
});

test('suite cut, green: the launcher wraps check-slot.mjs full in suite-mark start and record, then re-enters document with --suite-result', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const answers = JSON.parse(readFileSync(path.join(s.repo, '.claude/bootstrap.json'), 'utf8'));
  const r = s.run({ env: SUITE_FAKE });
  const vf = answers.changelog?.versionFile ? ` --version-file ${answers.changelog.versionFile}` : '';
  assert.deepEqual(r.suite, [`MARK start full --report ${s.report} --base origin/${answers.git.base}${vf}`, 'SLOT full', `MARK record full --report ${s.report}`]);
  for (const l of ['suite full between sessions: started', 'suite mark: full recorded (recorded 3 files)', `suite full between sessions: exit 0 — ${s.result}`, 'fresh session for document started (suite result)']) {
    assert.ok(r.out.includes(l), l);
  }
  assert.match(r.result, /^exit: 0$/m);
  assert.ok(r.result.includes(`output: ${s.suiteOut}\n`));
  assert.match(r.result, /^mark: recorded 3 files$/m);
  assert.match(r.result, /^head: /m);
  assert.match(r.result, /^fake suite$/m, 'the last output lines');
  assert.equal(r.prompts.length, 6, r.prompts.join('\n'));
  assert.equal(r.prompts[4], `${s.base} --start-at=document --handoff=${s.handoff} --suite-result=${s.result}`);
  assert.equal(r.prompts[5], `${s.base} --start-at=finish --handoff=${s.handoff}`);
  assert.match(r.out, /^## Status: PR OPEN/m);
});

test('suite cut, red: no record call, the result says exit 1, and the next session still gets --suite-result', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_SUITE_EXIT: '1' } });
  assert.ok(!r.suite.some((l) => l.startsWith('MARK record')), r.suite.join('\n'));
  assert.ok(r.suite.includes('SLOT full'));
  assert.match(r.result, /^exit: 1$/m);
  assert.match(r.result, /^mark: none \(failed run\)$/m);
  assert.ok(r.out.includes(`suite full between sessions: exit 1 — ${s.result}`));
  assert.ok(r.prompts[4].endsWith(`--suite-result=${s.result}`));
});

test('suite cut: the result names the commit the suite started on, not a commit made while it ran', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Ana Example', '-c', 'user.email=ana@example.test', ...a], { cwd: s.wt, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'before the suite');
  const before = git('rev-parse', 'HEAD');
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_SUITE_EXIT: '1', FAKE_SUITE_COMMIT: '1' } });
  const after = git('rev-parse', 'HEAD');
  assert.notEqual(after, before, 'the fake suite made a commit');
  assert.ok(r.result.includes(`head: ${before}\n`), r.result);
});

test('suite cut: the suite between sessions runs under caffeinate -i, so the Mac stays awake', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const caff = path.join(s.dir, 'caff-rec');
  // a fake caffeinate first on PATH: it records its arguments and runs the command after -i
  writeFileSync(path.join(s.dir, 'bin', 'caffeinate'), `#!/bin/bash\necho "CAFF $*" >> "${caff}"\nshift\nexec "$@"\n`, { mode: 0o755 });
  const r = s.run({ env: SUITE_FAKE });
  assert.ok(r.suite.includes('SLOT full'), r.suite.join('\n'));
  const calls = readFileSync(caff, 'utf8').split('\n');
  assert.ok(calls.some((l) => l.startsWith('CAFF -i sh -c node .claude/scripts/check-slot.mjs full; exit $?')), calls.join('\n'));
});

test('suite cut: a failed suite-mark start runs no suite, and the chain goes on', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_START_EXIT: '2' } });
  assert.ok(!r.suite.some((l) => l.startsWith('SLOT')), r.suite.join('\n'));
  assert.match(r.result, /^exit: not run \(suite-mark start exit 2\)$/m);
  assert.match(r.result, /^mark: none \(start failed\)$/m);
  assert.ok(r.out.includes(`suite full between sessions: exit not run — ${s.result}`));
  assert.ok(r.prompts[4].endsWith(`--suite-result=${s.result}`));
  assert.ok(r.prompts[5].includes('--start-at=finish'), 'the background block did not stop under set -e');
  assert.match(r.out, /^## Status: PR OPEN/m);
});

test('suite cut: a failed record writes "not recorded", and the chain goes on', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_RECORD_EXIT: '2' } });
  assert.ok(r.out.includes('suite mark: full not recorded (recorded 3 files)'));
  assert.match(r.result, /^exit: 0$/m);
  assert.match(r.result, /^mark: none \(record exit 2\)$/m);
  assert.ok(r.prompts[5].includes('--start-at=finish'));
});

test('finish suite cut: a second suite runs between sessions and finish re-enters with --suite-result', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const b = ALL(s);
  const env = { ...SUITE_FAKE, FAKE_FINISH: 'RUNNING;1;;finish', FAKE_AFTER_FINISH_SUITE: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;' };
  let r = s.run({ prompt: b, chain: b, env });
  assert.equal(r.prompts.length, 7);
  assert.equal(r.prompts[6], `${b} --start-at=finish --handoff=${s.handoff} --suite-result=${s.result}`);
  assert.equal(r.suite.filter((l) => l === 'SLOT full').length, 2);
  assert.ok(r.out.includes('fresh session for finish started (suite result)'));
  assert.match(r.out, /^## Status: PR OPEN/m);
  assert.doesNotMatch(r.out, /ENDED/);
  r = s.run({ prompt: b, chain: b, env: { ...env, FAKE_AFTER_FINISH_SUITE: 'RUNNING;1;;finish' } });
  assert.equal(r.prompts.length, 7);
  assert.equal(r.suite.filter((l) => l === 'SLOT full').length, 2);
  assert.match(r.out, /^## Status: ENDED/m);
});

test('the suite between sessions is live for the dashboard: its parent sh carries the pipelineLive() mark', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const mark = `skill-auto-pipeline ${CHAIN_SLUG}.md`;
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_SUITE_MS: '500' } });
  assert.equal(r.parents.length, 1, r.suite.join('\n'));
  assert.match(r.parents[0], /^sh -c /);
  assert.ok(r.parents[0].includes(`auto-pipeline suite: /${mark}`), r.parents[0]);
  // suite-mark start and record run under the same mark, so no gap shows the run as stopped
  assert.equal(r.markParents.length, 2, r.suite.join('\n'));
  for (const p of r.markParents) assert.ok(p.includes(`auto-pipeline suite: /${mark}`), p);
  // negative control: without "; exit $?" sh replaces itself with node, and the mark is gone
  const src = readFileSync(path.join(s.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8');
  const fn = src.match(/^run_suite_between\(\) \{[\s\S]*?^\}/m)[0];
  const broken = fn.replace("check-slot.mjs full; exit $?'", "check-slot.mjs full'");
  assert.notEqual(broken, fn, 'the copy changed');
  const config = src.slice(src.indexOf('# ============================ CONFIG'), src.indexOf('usage() {'));
  const now = src.match(/^now\(\) \{.*\}$/m)[0];
  writeFileSync(s.report, chainReport('pr', 'RUNNING'));
  rmSync(s.suiteRec, { force: true });
  const n = spawnSync('bash', ['-c', `set -euo pipefail\n${config}\n${now}\n${broken}\nrun_suite_between "$CHAIN_WT" "$CHAIN_REPORT"`],
    { encoding: 'utf8', env: { ...process.env, CHAIN_WT: s.wt, CHAIN_REPORT: s.report } });
  assert.equal(n.status, 0, n.stderr);
  const parents = readFileSync(s.suiteRec, 'utf8').split('\n').filter((l) => l.startsWith('PARENT ')).map((l) => l.slice(7));
  assert.equal(parents.length, 1);
  assert.ok(!parents[0].includes(mark), parents[0]);
});

test('fresh sessions=all: one suite cut per phase, and the chain goes only forward', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  // the re-entry writes the suite line again: no second suite run, no further session
  let r = s.run({ env: { ...SUITE_FAKE, FAKE_AFTER_SUITE: 'VERIFIED;1;;document' } });
  assert.equal(r.suite.filter((l) => l === 'SLOT full').length, 1, r.suite.join('\n'));
  assert.equal(r.prompts.length, 5, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
  // Verify starts again after the verify session: no second verify session
  r = s.run({ env: { ...STEP_FAKE, FAKE_VERIFY: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
  // a suite line that names test after a document session: no session, no suite run
  r = s.run({ prompt: `${s.base} --resume — RESUME MODE`, env: { FAKE_FIRST: 'VERIFIED;1;Document', FAKE_DOCUMENT: 'VERIFIED;1;;test' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.deepEqual(r.suite, []);
});

test('fresh sessions=all: a stop state with a suite line runs no suite and starts no session', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  for (const act of ['FAILED: test;1;;test', 'BLOCKED: x;1;;document', 'NEEDS DECISION — 1 questions;1;;verify']) {
    const r = s.run({ env: { FAKE_FIRST: act } });
    assert.equal(r.prompts.length, 1, act);
    assert.deepEqual(r.suite, [], act);
    // the stop state stays: the unfollowed suite cut does not turn it into ENDED
    assert.ok(r.out.includes(`\n## Status: ${act.split(';')[0]}\n`), r.out);
    assert.doesNotMatch(r.out, /suite cut that no suite run followed/);
  }
});

test('the chain pid file: written while the chain runs (also during the suite between sessions), removed at its end', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const pidFile = path.join(s.runs, `${CHAIN_SLUG}-chain.pid`);
  const r = s.run({ env: { ...SUITE_FAKE, FAKE_PIDFILE: pidFile } });
  const started = r.out.match(/pipeline session started \(pid (\d+)\)/);
  assert.ok(started, r.out);
  // between two sessions no claude -p runs, but the pid file names the live background block
  assert.deepEqual(r.pidfile, [`${started[1]} alive`]);
  for (let i = 0; i < 50 && existsSync(pidFile); i++) sleepMs(100);
  assert.ok(!existsSync(pidFile), 'the block removes its pid file at its end');
});

test('the resume guard refuses a live chain: a live suite or a live chain pid; a dead pid passes', { skip: NO_JQ }, (t) => {
  const { dir, repo } = bootstrapRepo();
  // The guard looks for live processes of the slug on the whole machine (pgrep -f). A slug of its own
  // per test run, so a second run of this file at the same time (another worktree) cannot block this one.
  const slug = `${CHAIN_SLUG}-p${process.pid}-${Date.now()}`;
  const kids = [];
  const stop = (pid) => { try { process.kill(pid); } catch {} };
  t.after(() => { for (const pid of kids) stop(pid); rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const script = path.join(repo, '.claude/scripts/auto-pipeline.sh');
  const runs = path.join(repo, '.plans/auto-runs');
  mkdirSync(runs, { recursive: true });
  mkdirSync(path.join(dir, 'worktrees', 'acme-api', slug), { recursive: true });
  writeFileSync(path.join(runs, `${slug}.md`), chainReport('pr', 'ENDED — session exited before finishing; Resume').replaceAll(CHAIN_SLUG, slug));
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  // no mode flag and no terminal: a resume that passes the guard stops at the mode question
  const resume = () => spawnSync('bash', [script, '--resume', slug], { cwd: repo, encoding: 'utf8', timeout: 30000, input: '', env: { ...process.env, HOME: dir, PATH: `${bin}:${process.env.PATH}` } });
  // an orphan process, as the launcher's background block is after the launcher exits (no zombie
  // after a kill: launchd or init reaps it); its own pid is printed
  const live = (cmd) => {
    const pid = Number(spawnSync('sh', ['-c', `${cmd} >/dev/null 2>&1 & echo $!`], { encoding: 'utf8' }).stdout.trim());
    kids.push(pid);
    sleepMs(300);
    return pid;
  };
  const PASSED = /No terminal to ask for mode/;
  // positive control: nothing live → the guard passes
  let r = resume();
  assert.equal(r.status, 1);
  assert.match(r.stdout, PASSED, r.stdout + r.stderr);
  // a live suite between two sessions (its sh carries the mark)
  let pid = live(`sh -c 'sleep 30; exit $?' 'auto-pipeline suite: /skill-auto-pipeline ${slug}.md'`);
  r = resume();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /A suite run between two sessions of .* is still running\./, r.stdout + r.stderr);
  stop(pid);
  // a live chain between two sessions: no claude -p and no suite, only the pid file of the block
  pid = live('sleep 30');
  const pidFile = path.join(runs, `${slug}-chain.pid`);
  writeFileSync(pidFile, `${pid}\n`);
  r = resume();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /The session chain of .* is still running \(pid \d+/, r.stdout + r.stderr);
  // the chain ended: a pid file with a dead pid does not block the resume
  stop(pid);
  for (let i = 0; i < 50 && spawnSync('kill', ['-0', String(pid)]).status === 0; i++) sleepMs(100);
  r = resume();
  assert.match(r.stdout, PASSED, r.stdout + r.stderr);
});

test('stop at verify: a suite cut that no suite run follows ends ENDED, not VERIFIED; a followed one keeps VERIFIED', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  // no handoff file: the launcher does not follow the suite cut
  let r = s.run({ mode: 'verify', env: { FAKE_FIRST: 'VERIFIED — AWAITING REVIEW;0;;verify' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.deepEqual(r.suite, []);
  assert.ok(r.out.includes("no handoff file, a second suite cut of the same phase, the forward rule or the session cap"));
  assert.match(r.out, /^## Status: ENDED — session ended at a suite cut that no suite run followed; Resume$/m);
  assert.match(r.out, /^- \*\*Outcome\*\*: failed$/m);
  // the web report shape: the suite cut inside ## Timeline, an older cut line after ## Implementation
  const later = ['', '## Implementation', '', '- files: 2 changed', '- 09:20:00 — handoff: written; Document starts in a new session'];
  r = s.run({ mode: 'verify', timeline: later, env: { FAKE_FIRST: 'VERIFIED — AWAITING REVIEW;0;;verify', FAKE_INSERT_ABOVE: '## Implementation' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.deepEqual(r.suite, []);
  assert.match(r.out, /^## Status: ENDED — session ended at a suite cut that no suite run followed; Resume$/m, r.out);
  // positive control: the suite runs, the session after it ends at VERIFIED — AWAITING REVIEW
  r = s.run({ mode: 'verify', env: { FAKE_FIRST: 'VERIFIED — AWAITING REVIEW;1;;verify', FAKE_AFTER_SUITE: 'VERIFIED — AWAITING REVIEW;;' } });
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.suite.includes('SLOT full'));
  assert.match(r.out, /^## Status: VERIFIED — AWAITING REVIEW$/m);
  assert.doesNotMatch(r.out, /ENDED/);
});

test('fresh sessions: a suite cut above a later section still runs the suite', { skip: NO_JQ }, (t) => {
  // the web report shape: run-report.mjs timeline puts the suite cut inside ## Timeline, and an older
  // "Document starts" cut line stands after ## Implementation, so it is the last cut line of the file
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const later = ['', '## Implementation', '', '- files: 2 changed', '- 09:20:00 — handoff: written; Document starts in a new session'];
  const r = s.run({ timeline: later, env: { FAKE_FIRST: 'DOCUMENTED;1;;document', FAKE_INSERT_ABOVE: '## Implementation', FAKE_AFTER_SUITE: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;' } });
  const cutAt = r.out.indexOf('suite full runs between sessions; then document continues');
  assert.ok(cutAt > 0 && cutAt < r.out.indexOf('## Implementation'), r.out);
  assert.ok(r.suite.includes('SLOT full'), r.suite.join('\n'));
  assert.equal(r.prompts.length, 2, r.prompts.join('\n'));
  assert.ok(r.prompts[1].includes('--suite-result='), r.prompts[1]);
  assert.doesNotMatch(r.out, /headless session exited/);
  assert.match(r.out, /^## Status: PR OPEN/m);
});

test('suite_cut_unfollowed reads the cut lines of the Timeline, not a launcher line at the end of the file', { skip: NO_JQ }, (t) => {
  const { dir, repo } = bootstrapRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const report = path.join(dir, 'r.md');
  const cut = (time) => `- ${time} — handoff: written; suite full runs between sessions; then document continues (gate: final unit-suite run)`;
  // the real layout: the skill writes its cut lines in the Timeline; the launcher appends its lines at the end
  const layout = (timeline) => chainReport('pr', 'PR OPEN — https://github.com/acme/acme-api/pull/812', timeline)
    + '\n## Questions\n\n- none\n- 2026-12-10 10:05:00 — suite full between sessions: started\n';
  const check = (timeline, before) => {
    writeFileSync(report, layout(timeline));
    // the copy of the cut lines before the last session: the first <before> cut lines of the report
    const r = pipelineBash(repo, ['cut_lines', 'new_cut_line', 'suite_cut_unfollowed'], `cut_lines "$R" | head -n ${before} > "$C"; if suite_cut_unfollowed "$R" "$C"; then echo UNFOLLOWED; else echo OK; fi`, { R: report, C: path.join(dir, 'cuts-before.txt') });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  // the last session wrote a second suite cut (newer than the old started line at the file end): unfollowed
  assert.equal(check([cut('10:00:00'), '- 10:20:00 — Document done', cut('10:30:00')], 1), 'UNFOLLOWED');
  // the same report, but the last session wrote no cut line: the newest suite cut was followed
  assert.equal(check([cut('10:00:00'), '- 10:20:00 — Document done', cut('10:30:00')], 2), 'OK');
  // a later step cut after the followed suite cut: not a suite cut
  assert.equal(check([cut('10:00:00'), '- 10:40:00 — handoff: written; Finish starts in a new session'], 1), 'OK');
});

test('the session cap: a chain stops after 12 sessions, also when every cut would go on', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const count = path.join(s.dir, 'cap-count');
  // a stub that always asks for one more session (it gives up after 20, so a broken cap cannot loop forever)
  const pre = `next_fresh_phase() { echo x >> "$CAP_COUNT"; [ "$(wc -l < "$CAP_COUNT")" -le 20 ] && echo test; return 0; }`;
  const r = s.run({ pre, env: { CAP_COUNT: count } });
  assert.equal(r.prompts.length, 12, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
});

test('cleanup removes the handoff file and the suite output and result', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const script = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const runs = path.join(repo, '.plans/auto-runs');
    mkdirSync(runs, { recursive: true });
    writeFileSync(path.join(runs, `${CHAIN_SLUG}.md`), chainReport('pr', 'TESTED'));
    const gone = ['-handoff.md', '-suite-full.out', '-suite-result.txt', '-chain.pid'].map((e) => path.join(runs, `${CHAIN_SLUG}${e}`));
    for (const f of gone) writeFileSync(f, 'x\n');
    const r = spawnSync('bash', [script, '--cleanup', CHAIN_SLUG], { cwd: repo, encoding: 'utf8', env: { ...process.env, HOME: dir } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    for (const f of gone) assert.ok(!existsSync(f), f);
    assert.ok(existsSync(path.join(runs, `${CHAIN_SLUG}.md`)), 'positive control: the report stays');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the handoff file is not a run: --status without plan-lanes and plan-lanes skip <slug>-handoff.md', { skip: NO_JQ }, () => {
  const c = bootstrapRepo();
  try {
    const runs = path.join(c.repo, '.plans/auto-runs');
    mkdirSync(runs, { recursive: true });
    writeFileSync(path.join(runs, 'ana-run.md'), '# Auto-pipeline run: ana-run\n\n## Status: TESTED\n');
    writeFileSync(path.join(runs, 'ana-run-handoff.md'), '# Handoff\n\n## Status: none\n');
    const lanes = JSON.stringify(runLanes(c));
    assert.match(lanes, /"ana-run"/, 'positive control: the run report is read');
    assert.doesNotMatch(lanes, /ana-run-handoff/);
    rmSync(path.join(c.repo, '.claude/scripts/plan-lanes.mjs'));
    const st = spawnSync('bash', ['.claude/scripts/auto-pipeline.sh', '--status'], { cwd: c.repo, encoding: 'utf8', env: { ...process.env, HOME: c.dir } });
    assert.match(st.stdout, /ana-run +TESTED/);
    assert.doesNotMatch(st.stdout, /ana-run-handoff/);
    assert.match(readFileSync(path.join(c.repo, '.claude/scripts/auto-pipeline.sh'), 'utf8'), /\*-ticket-D\[0-9\]\*\.md\|\*-handoff\.md\) continue ;;/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});
