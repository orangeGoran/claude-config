// Unit tests of rules.mjs, the pure rules of "Finish and merge".
//
//   node --test apps/dashboard/features/merge-handover/rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerSheet, nextStep, changelogOnly, sinceApproval, summaryLines, allStill, CONFLICT_TRIES, SETTLE_MS } from './rules.mjs';

const NOW = 1e12, HEAD = 'a'.repeat(40);
const e = (over = {}) => ({ state: 'on', project: 'web', number: 7, ...over });
const row = (status, over = {}) => ({ status, why: 'why', head: HEAD, red: [], after: null, ...over });
const step = (entry, x, opts = {}) => nextStep(entry, x, { now: NOW, ...opts });

test('a conflict: one request, a wait while the chat works, then back to the owner when the commit did not change', () => {
  assert.equal(step(e(), row('conflict')).do, 'merge-parent');
  assert.equal(step(e({ asked: 'merge-parent', askedAt: NOW - 1000, askedHead: HEAD, tries: 1 }), row('conflict')).do, 'wait');
  const old = { asked: 'merge-parent', askedAt: NOW - SETTLE_MS, askedHead: HEAD, tries: 1 };
  assert.equal(step(e(old), row('conflict')).do, 'return');
  // the chat pushed, and a later merge made a new conflict: it asks again, at most CONFLICT_TRIES times
  assert.equal(step(e(old), row('conflict', { head: 'b'.repeat(40) })).do, 'merge-parent');
  assert.equal(step(e({ ...old, tries: CONFLICT_TRIES }), row('conflict', { head: 'b'.repeat(40) })).do, 'return');
  assert.equal(step(e(), row('conflict'), { settling: true }).do, 'wait', 'the PR update after a merge comes first');
});

test('red checks: only a red changelog check goes to the chat, one time; other red checks go back to the owner', () => {
  assert.equal(step(e(), row('failed', { red: ['Changelog Gate'] })).do, 'changelog');
  assert.equal(step(e({ changelogAsked: true }), row('failed', { red: ['Changelog Gate'] })).do, 'return');
  const r = step(e(), row('failed', { red: ['Changelog Gate', 'Unit tests'] }));
  assert.deepEqual([r.do, r.why], ['return', 'red checks need you: Changelog Gate, Unit tests']);
  // an earlier handed-over PR merges first: its merge can repair the check
  const entries = { 'web#5': e({ number: 5 }) };
  assert.equal(step(e(), row('failed', { red: ['Unit tests'] }), { before: [5], entries }).do, 'wait');
  assert.equal(step(e(), row('failed', { red: ['Unit tests'] }), { before: [5], entries: { 'web#5': e({ number: 5, owner: true }) } }).do, 'return', 'an earlier PR that waits for the owner holds nothing');
});

test('ready merges; a PR that needs the owner or another PR waits, and tells who must act', () => {
  assert.equal(step(e(), row('ready')).do, 'merge');
  assert.equal(step(e(), row('ready'), { settling: true }).do, 'wait');
  assert.deepEqual(step(e(), row('answer')), { do: 'wait', why: 'why', owner: true });
  const after = row('after', { after: { project: 'web', number: 5 } });
  assert.equal(step(e(), after, { entries: { 'web#5': e({ number: 5 }) } }).owner, undefined);
  assert.deepEqual(step(e(), after), { do: 'wait', owner: true, why: '#5 must merge first, and you did not hand it over' });
  assert.equal(step(e(), after, { entries: { 'web#5': e({ number: 5, state: 'returned' }) } }).why, '#5 must merge first, and it needs you');
  for (const s of ['working', 'updating', 'testing', 'checking']) assert.deepEqual(step(e(), row(s)), { do: 'wait', why: 'why' }, s);
  for (const s of ['fork', 'closed']) assert.equal(step(e(), row(s)).do, 'return', s);
  assert.equal(step(e(), null).do, 'wait');
});

test('an open decision sheet is answered, then its check gets time; another question waits for the owner', () => {
  assert.equal(step(e(), row('answer', { sheet: true })).do, 'answer');
  const r = step(e({ sheetAt: NOW - 1000 }), row('answer', { sheet: true }));
  assert.deepEqual([r.do, r.owner], ['wait', undefined]);
  assert.equal(step(e({ sheetAt: NOW - SETTLE_MS }), row('answer', { sheet: true })).do, 'answer');
});

test('answerSheet ticks only the open questions under "Needs you" of the sheet', () => {
  const body = (q, policy) => ['- [ ] a box before', '<!-- decision-sheet:start v1 -->', '## Needs you', '- [' + q + '] 1. Keep it?\r', '```', '- [ ] in code', '```', '- [x] 2. Done?', '<!-- decision-sheet:end -->',
    '## After merge', '- [ ] a step', '<!-- decision-sheet:start v1 part=2 -->', '## Decided by policy', '- [' + policy + '] 3. Rule.', '<!-- decision-sheet:end -->'].join('\n');
  // what taskLines() gives: each box outside the code block
  const boxes = [0, 3, 7, 10, 13].map((line) => ({ line, at: 2 }));
  const r = answerSheet(body(' ', ' '), boxes);
  assert.deepEqual(r, { body: body('x', ' '), count: 1 });
  assert.equal(answerSheet(r.body, boxes).count, 0);
});

test('sinceApproval walks the first parents: merges and own commits; a rebase gives null', () => {
  const commits = [{ sha: 'M', parents: ['A', 'D'] }, { sha: 'C', parents: ['M'] }, { sha: 'A', parents: ['0'] }];
  assert.deepEqual(sinceApproval(commits, 'A', 'C'), { merged: ['D'], own: ['C'] });
  assert.deepEqual(sinceApproval(commits, 'A', 'A'), { merged: [], own: [] });
  assert.equal(sinceApproval([{ sha: 'X', parents: ['0'] }], 'A', 'X'), null);
});

test('changelogOnly: changelog files and version lines only', () => {
  const entry = { filename: 'changelog.d/x.yaml', patch: '+kind: fix' };
  assert.equal(changelogOnly([entry, { filename: 'package.json', patch: '@@ -1 +1 @@\n-  "version": "1.0.0",\n+  "version": "1.0.1",' }]), true);
  assert.equal(changelogOnly([entry, { filename: 'package.json', patch: '+  "left-pad": "1.0.0",' }]), false);
  assert.equal(changelogOnly([{ filename: 'package.json' }]), false, 'a patch that GitHub leaves out');
  assert.equal(changelogOnly([entry, { filename: 'src/a.ts', patch: '+x' }]), false);
  assert.equal(changelogOnly([]), false);
});

test('the summary comes when no PR can go on', () => {
  const list = [e({ state: 'merged' }), e({ number: 8, owner: true, why: 'a box' }), e({ number: 9, state: 'returned', why: 'red' })];
  assert.equal(allStill(list), true);
  assert.equal(allStill([...list, e({ number: 10 })]), false);
  assert.equal(allStill([]), false);
  assert.deepEqual(summaryLines(list), ['Merged: web #7', 'Needs you: web #8: a box', 'Needs you: web #9: red']);
});
