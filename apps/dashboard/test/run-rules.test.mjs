// Unit tests of apps/dashboard/core/run-rules.mjs, the permission rules that the dashboard passes on.
//
//   node --test apps/dashboard/test/run-rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatRules, localRepos, permissionArgs, prOpenForGrant, CHAT_RULES_RE } from '../core/run-rules.mjs';

const slug = '20261201-090000-invoice-filter';
const lines = ['Bash(git commit*)', `Bash(git push -u origin auto/${slug})`, `Bash(git push origin auto/${slug})`, ''];

test('chatRules gives the rules of an open "to PR" run to a chat in its worktree', () => {
  assert.deepEqual(chatRules({ slug, inWorktree: true, prOpen: true, lines }), lines.slice(0, 3));
});

test('chatRules gives nothing in every other case (fail closed)', () => {
  const base = { slug, inWorktree: true, prOpen: true, lines };
  assert.deepEqual(chatRules({ ...base, inWorktree: false }), [], 'a root chat');
  assert.deepEqual(chatRules({ ...base, prOpen: false }), [], 'a merged or closed PR, or a PR list not loaded');
  assert.deepEqual(chatRules({ ...base, lines: [] }), [], 'an older script or an error');
  assert.deepEqual(chatRules({ ...base, lines: ['Bash(git commit*)', 'Bash(git add*)'] }), [], 'a verify run: no push rule');
  assert.deepEqual(chatRules({ ...base, lines: ['Bash(git commit*)', 'Bash(git push -u origin auto/20261201-091000-export-csv)'] }), [],
    'the push rule of another slug');
});

test('prOpenForGrant: only a fresh, good PR list with an OPEN PR of auto/<slug> (fail closed)', () => {
  const now = 1_000_000, ttl = 60000;
  const list = (state, extra = {}) => ({ at: now - 1000, error: '', byBranch: { ['auto/' + slug]: { state } }, ...extra });
  assert.equal(prOpenForGrant(list('OPEN'), slug, now, ttl), true);
  assert.equal(prOpenForGrant(list('MERGED'), slug, now, ttl), false, 'a merged PR');
  assert.equal(prOpenForGrant(list('OPEN', { error: 'gh is not logged in' }), slug, now, ttl), false, 'a failed read keeps the old OPEN');
  assert.equal(prOpenForGrant(list('OPEN', { at: now - ttl - 1 }), slug, now, ttl), false, 'an old list');
  assert.equal(prOpenForGrant(list('OPEN', { at: 0 }), slug, now, ttl), false, 'a list never read');
  assert.equal(prOpenForGrant(undefined, slug, now, ttl), false, 'no list');
  assert.equal(prOpenForGrant(list('OPEN'), '20261201-091000-export-csv', now, ttl), false, 'another slug');
});

test('localRepos gives the roots of the other projects of the same group', () => {
  const projects = [
    { name: 'acme-web', group: 'acme', root: '/home/ana/work/acme-web' },
    { name: 'acme-api', group: 'acme', root: '/home/ana/work/acme-api/' },
    { name: 'acme-api', group: 'acme', root: '/home/ana/work/acme-api' },
    { name: 'beta-web', group: 'beta', root: '/home/ana/work/beta-web' },
    { name: 'solo', root: '/home/ana/work/solo' },
  ];
  assert.deepEqual(localRepos(projects[0], projects), ['/home/ana/work/acme-api']);
  assert.deepEqual(localRepos(projects[4], projects), []);
});

test('permissionArgs puts the deny rules first, without duplicates, and leaves out empty lists', () => {
  assert.deepEqual(permissionArgs({ allow: ['A', 'A', 'B'], deny: ['D'] }), ['--disallowedTools', 'D', '--allowedTools', 'A', 'B']);
  assert.deepEqual(permissionArgs({ allow: [], deny: [] }), []);
  assert.deepEqual(permissionArgs({ allow: ['A'], deny: [] }), ['--allowedTools', 'A']);
});

test('CHAT_RULES_RE finds the case arm, not a mention in a comment', () => {
  assert.ok(CHAT_RULES_RE.test('case "$1" in\n  --chat-rules)\n    exit 0 ;;\nesac'));
  assert.ok(!CHAT_RULES_RE.test('#   --chat-rules <slug>  print the rules'));
});
