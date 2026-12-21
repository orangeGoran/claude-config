import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import os from 'node:os';
import { afterVerdict, stackPick, launcherStacks, stackLaunchOf, goAfterCheck, PARENT_PR_JQ } from './go-after.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = path.join(HERE, '..', '..', '..', '..', 'skills', 'bootstrap-project', 'templates', 'core', 'dot-claude', 'scripts', 'auto-pipeline.sh');

// an open PR #400 of auto/a to main, from this repo
const open400 = (extra = {}) => ({ number: 400, merged_at: null, state: 'open', base: 'main', head: 'auto/a', headRepo: 'example/web', baseRepo: 'Example/Web', ...extra });
const good = (extra = {}) => ({ after: 'a', base: 'main', project: 'web', pr: open400(), parentLive: false, stacks: true, planOnParent: true, ...extra });

test('afterVerdict: an open parent PR on the base with a finished run, a stacking launcher and the plan on the branch stacks', () => {
  assert.deepEqual(afterVerdict(good()), { start: 'stack', branch: 'auto/a', number: 400 });
});

test('afterVerdict: a parent PR merged into the base starts plain, also with a live run or an old launcher', () => {
  const merged = open400({ merged_at: '2026-12-16T10:00:00Z', state: 'closed' });
  assert.deepEqual(afterVerdict(good({ pr: merged, parentLive: true, stacks: false, planOnParent: null })), { start: 'plain' });
});

test('afterVerdict: each reason to wait names itself', () => {
  const cases = [
    [{ pr: null }, 'waits for the PR of auto/a'],
    [{ pr: open400({ head: 'auto/b' }) }, 'the PR #400 of auto/a is not a branch of this repo'],
    [{ pr: open400({ headRepo: 'mallory/web' }) }, 'the PR #400 of auto/a is not a branch of this repo'],
    [{ pr: open400({ headRepo: null }) }, 'the PR #400 of auto/a is not a branch of this repo'],
    [{ pr: open400({ merged_at: '2026-12-16T10:00:00Z', state: 'closed', base: 'auto/z' }) }, 'the parent PR #400 merged into auto/z, not into main: launch the plan again with no --after'],
    [{ pr: open400({ state: 'closed' }) }, 'the parent PR #400 was closed with no merge: launch the plan again with no --after'],
    [{ pr: open400({ base: 'auto/z' }) }, 'the parent PR #400 goes to auto/z, not to main: starts after that changes'],
    [{ base: 'sprint/demo' }, 'the parent PR #400 goes to main, not to sprint/demo: starts after that changes'],
    [{ parentLive: true }, 'the run of a still works: starts on #400 when it ends'],
    [{ stacks: false }, 'the launcher has no --stack-on (run /bootstrap-project --upgrade): starts after #400 merges'],
    [{ planOnParent: false }, 'the plan is not on auto/a: run dash merge-parent web a'],
    [{ planOnParent: null }, 'cannot read the plan on auto/a'],
  ];
  for (const [o, wait] of cases) assert.deepEqual(afterVerdict(good(o)), { wait }, JSON.stringify(o));
});

test('stackPick: only the last open line, with no error, that names a plan of the own repo can stack', () => {
  const api = { name: 'api', short: 'a' }, web = { name: 'web', short: 'w' };
  const projects = [api, web];
  const plan = (project, slug = 'p1') => ({ kind: 'plan', project, slug, text: project + ' plan ' + slug + ' merged' });
  const pr = { kind: 'pr', project: 'api', number: 7, text: 'api PR #7 merged' };
  const no = { met: false, error: null }, yes = { met: true, error: null };
  assert.equal(stackPick([plan('api')], [no], api, projects), 0);
  assert.equal(stackPick([pr, plan('api')], [yes, no], api, projects), 1, 'the other lines are met');
  assert.equal(stackPick([plan('a')], [no], api, projects), 0, 'a short name that only this project has');
  assert.equal(stackPick([plan('api')], [no], web, projects), -1, 'a plan of another repo: no stack (no shared branch)');
  assert.equal(stackPick([pr], [no], api, projects), -1, 'a PR line: no stack');
  assert.equal(stackPick([plan('api'), plan('api', 'p2')], [no, no], api, projects), -1, 'two open lines: one branch cannot hold both');
  assert.equal(stackPick([plan('api'), pr], [no, no], api, projects), -1);
  assert.equal(stackPick([plan('api')], [{ met: false, error: 'unknown plan' }], api, projects), -1, 'a line with an error');
  assert.equal(stackPick([plan('api')], [yes], api, projects), -1, 'nothing open');
  assert.equal(stackPick([plan('a')], [no], api, [api, web, { name: 'api2', short: 'a' }]), -1, 'a short name of two projects');
});

test('launcherStacks: the launcher template has --stack-on; a launcher with --fast only does not', () => {
  assert.equal(launcherStacks(readFileSync(TEMPLATE, 'utf8')), true);
  assert.equal(launcherStacks('case "$1" in\n  --fast) FAST=1 ;;\n  --stack-on) exit 1 ;;\nesac\n'), false);
  assert.equal(launcherStacks(''), false);
  assert.equal(launcherStacks(null), false);
});

test('stackLaunchOf: reads the file again after a change, and a missing file is false', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'go-after-'));
  try {
    const f = path.join(dir, 'auto-pipeline.sh');
    assert.equal(stackLaunchOf(f), false);
    writeFileSync(f, 'case "$1" in\n  --fast) ;;\nesac\n');
    assert.equal(stackLaunchOf(f), false);
    writeFileSync(f, 'case "$1" in\n    --stack-on=*)\n      STACK_ON=x ;;\nesac\n# a longer file\n');
    assert.equal(stackLaunchOf(f), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// a fake io for goAfterCheck(): gh answers per PR number, git answers per argument line
const fakeIo = ({ pr, live = false, blobs = {}, fetchFails = [] }) => {
  const calls = [];
  const cache = new Map();
  return {
    calls, cache,
    io: {
      once: (c, k, fn) => { if (!c.has(k)) c.set(k, fn()); return c.get(k); },
      gh: async (proj, args) => { calls.push('gh ' + args.join(' ')); return pr === undefined ? { ok: false, output: 'HTTP 502' } : { ok: true, out: JSON.stringify(pr) }; },
      pipelineLive: async () => live,
      rel: (f) => '.plans/' + f,
      gitRaw: async (root, args) => {
        calls.push('git ' + args.join(' '));
        if (args[0] === 'fetch') return fetchFails.some((b) => args[3].endsWith(':refs/remotes/origin/' + b)) ? { ok: false, code: 1, out: '' } : { ok: true, code: 0, out: '' };
        const ref = args[3];
        return ref in blobs ? { ok: true, code: 0, out: blobs[ref] + '\n' } : { ok: false, code: 1, out: '' };
      },
    },
  };
};

test('goAfterCheck: reads the parent PR again from GitHub and compares the plan blob on both branches', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'go-after-'));
  try {
    const script = path.join(dir, 'auto-pipeline.sh');
    writeFileSync(script, '  --stack-on=*)\n');
    const proj = { name: 'web', root: dir, launcherScript: script };
    const list = { allByBranch: { 'auto/a': { number: 400, state: 'OPEN' } } };
    // the cached list says OPEN, GitHub says open: the blobs decide
    const same = fakeIo({ pr: open400(), blobs: { 'origin/auto/a:.plans/b.md': 'abc', 'origin/main:.plans/b.md': 'abc' } });
    assert.deepEqual(await goAfterCheck(same.io, proj, 'a', 'b.md', 'main', list, same.cache), { start: 'stack', branch: 'auto/a', number: 400 });
    assert.ok(same.calls.includes('gh api repos/{owner}/{repo}/pulls/400 --jq ' + PARENT_PR_JQ));
    assert.ok(same.calls.includes('git fetch -q origin +refs/heads/auto/a:refs/remotes/origin/auto/a'));
    assert.ok(same.calls.includes('git fetch -q origin +refs/heads/main:refs/remotes/origin/main'));
    const differ = fakeIo({ pr: open400(), blobs: { 'origin/auto/a:.plans/b.md': 'old', 'origin/main:.plans/b.md': 'abc' } });
    assert.deepEqual(await goAfterCheck(differ.io, proj, 'a', 'b.md', 'main', list, differ.cache), { wait: 'the plan is not on auto/a: run dash merge-parent web a' });
    const missing = fakeIo({ pr: open400(), blobs: { 'origin/main:.plans/b.md': 'abc' } });
    assert.deepEqual(await goAfterCheck(missing.io, proj, 'a', 'b.md', 'main', list, missing.cache), { wait: 'the plan is not on auto/a: run dash merge-parent web a' });
    const noFetch = fakeIo({ pr: open400(), fetchFails: ['auto/a'], blobs: { 'origin/auto/a:.plans/b.md': 'abc', 'origin/main:.plans/b.md': 'abc' } });
    assert.deepEqual(await goAfterCheck(noFetch.io, proj, 'a', 'b.md', 'main', list, noFetch.cache), { wait: 'cannot read the plan on auto/a' });
    // the cached list still says OPEN, GitHub says merged: plain, with no git call
    const merged = fakeIo({ pr: open400({ merged_at: '2026-12-16T10:00:00Z', state: 'closed' }) });
    assert.deepEqual(await goAfterCheck(merged.io, proj, 'a', 'b.md', 'main', list, merged.cache), { start: 'plain' });
    assert.equal(merged.calls.filter((c) => c.startsWith('git ')).length, 0);
    // a live parent run: no git call
    const live = fakeIo({ pr: open400(), live: true });
    assert.deepEqual(await goAfterCheck(live.io, proj, 'a', 'b.md', 'main', list, live.cache), { wait: 'the run of a still works: starts on #400 when it ends' });
    assert.equal(live.calls.filter((c) => c.startsWith('git ')).length, 0);
    // a failed gh read, a branch with no PR, and a list that could not be read wait
    const down = fakeIo({ pr: undefined });
    assert.deepEqual(await goAfterCheck(down.io, proj, 'a', 'b.md', 'main', list, down.cache), { wait: 'cannot read the parent PR #400' });
    const none = fakeIo({ pr: open400() });
    assert.deepEqual(await goAfterCheck(none.io, proj, 'a', 'b.md', 'main', { allByBranch: {} }, none.cache), { wait: 'waits for the PR of auto/a' });
    assert.deepEqual(await goAfterCheck(none.io, proj, 'a', 'b.md', 'main', { error: 'gh not logged in' }, none.cache), { wait: 'cannot read the PRs: gh not logged in' });
    assert.equal(none.calls.length, 0);
    // a launcher with no --stack-on: no git call
    writeFileSync(script, 'case "$1" in\n  --fast) ;;\nesac\n# changed\n');
    const old = fakeIo({ pr: open400() });
    assert.deepEqual(await goAfterCheck(old.io, proj, 'a', 'b.md', 'main', list, old.cache), { wait: 'the launcher has no --stack-on (run /bootstrap-project --upgrade): starts after #400 merges' });
    assert.equal(old.calls.filter((c) => c.startsWith('git ')).length, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
