// Unit tests of apps/dashboard/core/blocked.mjs, the pure helpers that find and name a blocked pipeline run.
//
//   node --test apps/dashboard/test/blocked.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionPid, lastDenial, blockedOf, BLOCKED_NEXT, LOST_GRACE_MS, LOST_OLD_MS } from '../core/blocked.mjs';

const j = (o) => JSON.stringify(o);
const init = (sid) => j({ type: 'system', subtype: 'init', session_id: sid });
const result = (denials) => j({ type: 'result', is_error: false, permission_denials: denials });
const bash = (command) => ({ tool_name: 'Bash', tool_use_id: 't1', tool_input: { command } });
const tail = (...lines) => lines.join('\n') + '\n';
const oneDenial = (d) => tail(init('s1'), result([]), result([d]));

test('the constants: 60 s grace, 24 h old, one next step per kind', () => {
  assert.equal(LOST_GRACE_MS, 60 * 1000);
  assert.equal(LOST_OLD_MS, 24 * 60 * 60 * 1000);
  assert.deepEqual(Object.keys(BLOCKED_NEXT).sort(), ['blocked', 'ended', 'lost', 'permission']);
});

test('sessionPid: the last pipeline session line wins; no line gives null', () => {
  const content = ['## Timeline', '', '- 2026-12-16 10:00:00 — pipeline session started (pid 11)',
    '- 2026-12-16 10:05:00 — pipeline session started (pid 22)', '- 10:06:00 — Implement starts'].join('\n');
  assert.equal(sessionPid(content), 22);
  assert.equal(sessionPid('## Status: RUNNING\n\n## Timeline\n\n- 10:00:00 — preflight passed\n'), null);
  assert.equal(sessionPid(''), null);
  assert.equal(sessionPid(null), null);
});

test('lastDenial: a denied Bash command gives only its program name', () => {
  assert.equal(lastDenial(oneDenial(bash('git submodule update --init'))), 'Bash: git');
  assert.equal(lastDenial(oneDenial(bash('/usr/bin/git status'))), 'Bash: git');
});

test('lastDenial: no secret and no URL of the command reaches the text', () => {
  const curl = lastDenial(oneDenial(bash('curl -H "Authorization: Bearer sk-test-0000" https://example.test/a?token=x')));
  assert.equal(curl, 'Bash: curl');
  assert.equal(lastDenial(oneDenial(bash('echo sk-test-0000'))), 'Bash: echo');
  assert.equal(lastDenial(oneDenial(bash('"$X" run'))), 'Bash', 'a first word that is no plain name gives Bash alone');
});

test('lastDenial: another tool gives only its tool name', () => {
  assert.equal(lastDenial(oneDenial({ tool_name: 'Write', tool_use_id: 't2', tool_input: { file_path: '/x/y' } })), 'Write');
});

test('lastDenial: the /compact session after the last session does not count', () => {
  const t = tail(init('s1'), result([bash('git submodule update --init')]), '-> compacting session s1',
    init('s1'), result([]));
  assert.equal(lastDenial(t), 'Bash: git');
});

test('lastDenial: a denial of an earlier session is not used for a later session', () => {
  const t = tail(init('s1'), result([bash('git submodule update --init')]), init('s2'), result([]), result([]));
  assert.equal(lastDenial(t), null);
});

test('lastDenial: a denial of a session before a Codex step does not count', () => {
  const lines = [init('s1'), result([bash('git status')])];
  assert.equal(lastDenial(tail(...lines)), 'Bash: git');
  assert.equal(lastDenial(tail(...lines, '2026-12-23 10:00:00 codex test: started (output: x)')), null);
});

test('lastDenial: no denial, a bad line after a good one, and an empty tail', () => {
  assert.equal(lastDenial(tail(init('s1'), result([]), result([]))), null);
  assert.equal(lastDenial(tail(init('s1'), result([bash('git status')]), '{not json')), 'Bash: git');
  assert.equal(lastDenial(''), null);
  assert.equal(lastDenial(null), null);
});

test('blockedOf: a BLOCKED status that names a permission is kind permission, with the last denial', () => {
  const b = blockedOf({ status: 'BLOCKED: permission denied for git submodule update', outcome: 'failed', denial: 'Bash: git' });
  assert.equal(b.kind, 'permission');
  assert.equal(b.reason, 'permission denied for git submodule update; last denied: Bash: git');
  assert.match(b.next, /allow rule/);
  assert.equal(blockedOf({ status: 'BLOCKED: permission denied for x', outcome: 'failed' }).reason, 'permission denied for x');
});

test('blockedOf: another BLOCKED status is kind blocked; a part of a word is no permission word', () => {
  const b = blockedOf({ status: 'BLOCKED — browser test (no report page)', outcome: 'failed' });
  assert.deepEqual(b, { kind: 'blocked', reason: 'browser test (no report page)', next: BLOCKED_NEXT.blocked });
  assert.equal(blockedOf({ status: 'BLOCKED: shallow clone of the submodule', outcome: 'failed' }).kind, 'blocked');
});

test('blockedOf: ENDED is kind ended with the exit code; a usage limit stop gives null', () => {
  const content = '## Timeline\n\n- 2026-12-16 10:00:00 — headless session exited (exit code 1) while status was RUNNING\n';
  const status = 'ENDED — session exited before finishing; Resume';
  const b = blockedOf({ status, outcome: 'failed', content });
  assert.equal(b.kind, 'ended');
  assert.match(b.reason, /exit code 1/);
  assert.equal(b.next, 'Resume the run.');
  assert.equal(blockedOf({ status, outcome: 'failed', content: '' }).reason, 'the session exited before finishing');
  assert.equal(blockedOf({ status, outcome: 'failed', content,
    limitStop: { window: 'five_hour', resetsAt: 1, sessionId: 's1' } }), null);
});

test('blockedOf: a run whose process is gone while its outcome is running is kind lost', () => {
  const b = blockedOf({ status: 'RUNNING', outcome: 'running', gone: true, pid: 22 });
  assert.ok(b, 'a dead launcher produces a blocked run');
  assert.equal(b.kind, 'lost');
  assert.equal(b.pid, 22);
  assert.match(b.reason, /pid 22/);
  assert.equal(b.next, 'Resume the run.');
  assert.equal(blockedOf({ status: 'VERIFIED', outcome: 'running', gone: true, pid: 22 }).kind, 'lost', 'pr mode');
  const x = blockedOf({ status: 'BLOCKED: x', outcome: 'running', gone: true, pid: 22 });
  assert.equal(x.kind, 'lost');
  assert.match(x.reason, /the report said BLOCKED: x/);
});

test('blockedOf: null for a live run, a cleaned run, a failed run and a run that needs the owner', () => {
  assert.equal(blockedOf({ status: 'BLOCKED: x', outcome: 'running', gone: false, pid: 22 }), null);
  assert.equal(blockedOf({ status: 'RUNNING', outcome: 'running', gone: false, pid: 22 }), null);
  assert.equal(blockedOf({ status: 'CLEANED — worktree removed', outcome: 'running', gone: true, pid: 22 }), null);
  assert.equal(blockedOf({ status: 'FAILED: test', outcome: 'failed' }), null);
  assert.equal(blockedOf({ status: 'PR OPEN — x', outcome: 'needs-you', gone: true, pid: 22 }), null);
});

test('blockedOf: a done run whose Outcome line still says running is never lost (the chain stopped before its sync)', () => {
  for (const status of ['PR OPEN — https://github.com/example/acme-web/pull/9', 'COMMITTED — abc1234', 'NEEDS DECISION — 1 questions'])
    assert.equal(blockedOf({ status, outcome: 'running', gone: true, pid: 22 }), null, status);
});
