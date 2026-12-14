// Tests for skills/bootstrap-project: fresh sessions (the chain of step cuts, the chain pid file, cleanup).
// The tests moved from test/bootstrap-project.test.mjs; the shared helpers are in bootstrap-project-helpers.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { bootstrapRepo, NO_JQ, runLanes, sleepMs, CHAIN_SLUG, chainReport, chainSetup } from './bootstrap-project-helpers.mjs';

const STEP_FAKE = {
  FAKE_FIRST: 'IMPLEMENTED;1;Test', FAKE_TEST: 'TESTED;1;Verify', FAKE_VERIFY: 'VERIFIED;1;Document',
  FAKE_DOCUMENT: 'PR OPEN — https://github.com/acme/acme-api/pull/812;1;Finish', FAKE_FINISH: 'PR OPEN — https://github.com/acme/acme-api/pull/812;;',
};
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
  assert.deepEqual(r.suite, [], 'no suite run');
});

test('fresh sessions=all: the chain goes only forward', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  // Verify starts again after the verify session: no second verify session
  const r = s.run({ env: { ...STEP_FAKE, FAKE_VERIFY: 'TESTED;1;Verify' } });
  assert.equal(r.prompts.length, 3, r.prompts.join('\n'));
  assert.match(r.out, /^## Status: ENDED/m);
});

test('an old suite cut line (an old skill copy): no suite runs, no session follows, no --suite-result', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const ENDED = 'ENDED — session exited before finishing; Resume';
  // (a) mode pr: a suite cut line of document, test or finish ends the chain
  for (const [act, status] of [['RUNNING;1;;document', ENDED], ['VERIFIED;1;;document', ENDED], ['FAILED: test;1;;test', 'FAILED: test'], ['RUNNING;1;;finish', ENDED]]) {
    const r = s.run({ env: { FAKE_FIRST: act } });
    assert.equal(r.prompts.length, 1, `${act}\n${r.prompts.join('\n')}`);
    assert.deepEqual(r.suite, [], act);
    assert.ok(!r.prompts.some((p) => p.includes('--suite-result')), act);
    assert.ok(r.out.includes(`\n## Status: ${status}\n`), `${act}\n${r.out}`);
  }
  // (b) mode verify: the status of the stop point stays, with no ENDED
  let r = s.run({ mode: 'verify', env: { FAKE_FIRST: 'VERIFIED — AWAITING REVIEW;1;;verify' } });
  assert.equal(r.prompts.length, 1, r.prompts.join('\n'));
  assert.deepEqual(r.suite, []);
  assert.match(r.out, /^## Status: VERIFIED — AWAITING REVIEW$/m);
  assert.doesNotMatch(r.out, /ENDED/);
  // (c) positive control: the step cuts still start sessions
  r = s.run({ env: STEP_FAKE });
  assert.equal(r.prompts.length, 5, r.prompts.join('\n'));
});

test('the chain pid file: written while the chain runs, removed at its end', { skip: NO_JQ }, (t) => {
  const s = chainSetup();
  t.after(() => rmSync(s.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const pidFile = path.join(s.runs, `${CHAIN_SLUG}-chain.pid`);
  const r = s.run({ env: { ...STEP_FAKE, FAKE_PIDFILE: pidFile } });
  const started = r.out.match(/pipeline session started \(pid (\d+)\)/);
  assert.ok(started, r.out);
  assert.equal(r.pidfile.length, 5, r.pidfile.join('\n'));
  // the first session can start before the launcher writes the pid file; the sessions after the first cut see the live block
  assert.deepEqual(r.pidfile.slice(1), Array(4).fill(`${started[1]} alive`));
  for (let i = 0; i < 50 && existsSync(pidFile); i++) sleepMs(100);
  assert.ok(!existsSync(pidFile), 'the block removes its pid file at its end');
});

test('the resume guard refuses a live chain pid; a dead pid passes', { skip: NO_JQ }, (t) => {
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
  // a live chain between two sessions: no claude -p, only the pid file of the block
  const pid = live('sleep 30');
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

test('cleanup removes the handoff file and the chain pid file', { skip: NO_JQ }, () => {
  const { dir, repo } = bootstrapRepo();
  try {
    const script = path.join(repo, '.claude/scripts/auto-pipeline.sh');
    const runs = path.join(repo, '.plans/auto-runs');
    mkdirSync(runs, { recursive: true });
    writeFileSync(path.join(runs, `${CHAIN_SLUG}.md`), chainReport('pr', 'TESTED'));
    const gone = ['-handoff.md', '-chain.pid'].map((e) => path.join(runs, `${CHAIN_SLUG}${e}`));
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
