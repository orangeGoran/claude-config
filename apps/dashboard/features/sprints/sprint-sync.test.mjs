// Unit tests of sprintSyncHtml() and sprintSyncNote() of apps/dashboard/features/sprints/sprints.js: the sync line of a long
// sprint card, and the footer note of its calm states.
//
//   node --test apps/dashboard/features/sprints/sprint-sync.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initSprints, sprintSyncHtml, sprintSyncNote } from './sprints.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
initSprints({ esc, escA: esc });
const repo = (project, extra) => ({ project, base: 'develop', behind: 0, checkedAt: '2026-12-14T09:05:00.000Z', running: false, result: 'pushed', at: null, ...extra });
const text = (h) => h.replace(/<[^>]+>/g, '');

test('sprintSyncHtml: no sync gives nothing; a repo behind gives "Not up to date" with the counts and a primary Merge button', () => {
  assert.equal(sprintSyncHtml({ name: 'demo' }), '');
  const h = sprintSyncHtml({ name: 'demo', sync: [repo('acme-api'), repo('acme-web', { behind: 3 })] });
  assert.match(text(h), /Not up to date: sprint\/demo lacks 3 commits of develop in acme-web\./);
  assert.match(h, /<button class="mini primary" data-sprint-act="merge" data-sprint="demo"/);
  assert.match(text(h), /Merge develop now/);
});

test('sprintSyncHtml: up to date and not checked show no line, only a footer note; a running merge turns the button off', () => {
  const now = Date.parse('2026-12-14T10:00:00.000Z');
  const ok = { name: 'demo', sync: [repo('acme-api'), repo('acme-web')] };
  assert.equal(sprintSyncHtml(ok, now), '', 'up to date: no line');
  assert.match(sprintSyncNote(ok, now), /^ · up to date with develop \(\d\d:\d\d\)$/);
  const unknown = { name: 'demo', sync: [repo('acme-web', { behind: null })] };
  assert.equal(sprintSyncHtml(unknown, now), '', 'not checked yet: no line');
  assert.equal(sprintSyncNote(unknown, now), ' · develop: not checked yet');
  assert.equal(sprintSyncNote({ name: 'demo' }, now), '', 'no sync: no note');
  assert.equal(sprintSyncNote({ name: 'demo', sync: [repo('acme-web', { behind: 3 })] }, now), '', 'the line shows: no note');
  const run = sprintSyncHtml({ name: 'demo', sync: [repo('acme-api'), repo('acme-web', { behind: 3, running: true })] }, now);
  assert.match(text(run), /Merging develop into sprint\/demo in acme-web…/);
  assert.match(run, /data-sprint-act="merge" data-sprint="demo" disabled/);
});

test('sprintSyncHtml: a conflict shows only while the repo is still behind; one repo names no project', () => {
  const sync = [repo('acme-web', { behind: 1, result: 'conflicts', files: ['a.ts'] })];
  const h = sprintSyncHtml({ name: 'demo', sync });
  assert.match(text(h), /lacks 1 commit of develop\./);
  assert.doesNotMatch(text(h), /in acme-web/);
  assert.match(text(h), /the last merge had a conflict in a\.ts: run \/merge-parent develop in the sprint worktree/);
  // fixed by hand: behind 0 hides the old stop
  const fixed = sprintSyncHtml({ name: 'demo', sync: [repo('acme-web', { result: 'stopped', reason: 'the merge script stopped' })] });
  assert.doesNotMatch(fixed, /stopped/);
  // not checked yet after a stop: the line shows, with the stop and the Merge button
  const stopped = sprintSyncHtml({ name: 'demo', sync: [repo('acme-web', { behind: null, result: 'stopped', reason: 'the merge script stopped' })] });
  assert.match(text(stopped), /Not checked yet if sprint\/demo has all of develop\.Merge develop now/);
  assert.match(text(stopped), /the last merge stopped: the merge script stopped/);
});
