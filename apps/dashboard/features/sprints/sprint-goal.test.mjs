// Unit tests of sprintGoalHtml() of apps/dashboard/features/sprints/sprints.js: the goal line of a sprint card with clickable links.
//
//   node --test apps/dashboard/features/sprints/sprint-goal.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initSprints, sprintGoalHtml } from './sprints.js';
import { inline, mdState } from '../../page/js/markdown.js';

const state = [{ name: 'acme-web', issuesUrl: 'https://github.com/example/acme-web/issues/' }];
const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
initSprints({ inline, mdState, state, esc, escA: esc });
const sprint = (goal, projects = ['acme-web']) => ({ name: 'demo', goal, tickets: [{ ref: '#1', projects }] });

test('sprintGoalHtml: a bare address, a Markdown link and #123 become links; the rest stays escaped', () => {
  mdState.issues = 'keep-me'; mdState.prImg = null;
  const h = sprintGoalHtml(sprint('Review page: http://localhost:4898/x/review.html Ticket: https://github.com/example/acme-web/issues/12 <b>x</b> see #1202 and [the plan](https://example.test/plan)'));
  // a bare address gets a short name: the label before it, or <repo>#<n> for GitHub; the full address is the tooltip
  assert.ok(h.startsWith('<a href="http://localhost:4898/x/review.html" target="_blank" title="http://localhost:4898/x/review.html">Review page</a> '), h);
  assert.ok(h.includes('Ticket: <a href="https://github.com/example/acme-web/issues/12" target="_blank" title="https://github.com/example/acme-web/issues/12">acme-web#12</a>'));
  assert.ok(h.includes('<a href="https://github.com/example/acme-web/issues/1202" target="_blank">#1202</a>'), '#n goes to the repo of the first project');
  assert.ok(h.includes('<a href="https://example.test/plan" target="_blank">the plan</a>'));
  assert.ok(h.includes('&lt;b&gt;x&lt;/b&gt;') && !h.includes('<b>x</b>'));
  assert.equal(mdState.issues, 'keep-me', 'the old issues address is put back');
});

test('sprintGoalHtml: with no known project a bare #123 stays text', () => {
  mdState.issues = ''; mdState.prImg = null;
  assert.equal(sprintGoalHtml(sprint('Fix #7', [])), 'Fix #7');
  assert.equal(sprintGoalHtml(sprint('Fix #7', ['gone'])), 'Fix #7');
});

test('sprintGoalHtml: a bare address with no label shows its host and its last path part', () => {
  mdState.issues = ''; mdState.prImg = null;
  const h = sprintGoalHtml(sprint('See http://localhost:4898/acme-web/artifacts/2026-12-13-demo-sprint-review-database-api.html now'));
  assert.ok(h.includes('title="http://localhost:4898/acme-web/artifacts/2026-12-13-demo-sprint-review-database-api.html">localhost:4898/…/2026-12-13-demo-sprint-…</a> now'), h);
  assert.ok(sprintGoalHtml(sprint('Home https://example.test')).includes('>example.test</a>'));
});
