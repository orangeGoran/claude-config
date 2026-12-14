// Unit tests of sprintGoalHtml() of apps/dashboard/features/sprints/sprints.js: the goal line of a sprint card with clickable links.
//
//   node --test apps/dashboard/features/sprints/sprint-goal.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initSprints, sprintGoalHtml } from './sprints.js';
import { inline, mdState } from '../../page/js/markdown.js';

const state = [{ name: 'acme-web', issuesUrl: 'https://github.com/example/acme-web/issues/' }];
initSprints({ inline, mdState, state });
const sprint = (goal, projects = ['acme-web']) => ({ name: 'demo', goal, tickets: [{ ref: '#1', projects }] });

test('sprintGoalHtml: a bare address, a Markdown link and #123 become links; the rest stays escaped', () => {
  mdState.issues = 'keep-me'; mdState.prImg = null;
  const h = sprintGoalHtml(sprint('Review page: http://localhost:4898/x/review.html Ticket: https://github.com/example/acme-web/issues/12 <b>x</b> see #1202 and [the plan](https://example.test/plan)'));
  assert.ok(h.includes('<a href="http://localhost:4898/x/review.html" target="_blank">http://localhost:4898/x/review.html</a>'));
  assert.ok(h.includes('<a href="https://github.com/example/acme-web/issues/12" target="_blank">'));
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
