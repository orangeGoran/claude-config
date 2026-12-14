// Tests of the "Do it" commit button of an agent answer (commit-offer.js) and its wiring in the chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codeBlocks, commitOffer, commitRequest, commitOfferKey, commitOfferSent, markCommitOfferSent, commitOfferHtml } from './commit-offer.js';

const ANSWER = 'Tests pass.\n\n```\ngit add apps/a.js apps/a.test.mjs\n```\n\n```\nfeat(chat): tick [you] steps in an answer\n\nBody line.\n```\n';

test('codeBlocks gives the fenced blocks without their fences', () => {
  assert.deepEqual(codeBlocks('x\n```bash\ngit add a\n```\ny\n```\nm\n```'), ['git add a', 'm']);
  assert.deepEqual(codeBlocks('no blocks'), []);
});

test('an answer with a git add block and a commit message block gives the offer, word for word', () => {
  assert.deepEqual(commitOffer(ANSWER), { add: 'git add apps/a.js apps/a.test.mjs', msg: 'feat(chat): tick [you] steps in an answer\n\nBody line.' });
  const r = commitRequest(commitOffer(ANSWER));
  assert.match(r, /Run exactly `git add apps\/a\.js apps\/a\.test\.mjs`/);
  assert.match(r, /```\nfeat\(chat\): tick \[you\] steps in an answer\n\nBody line\.\n```/);
  assert.match(r, /Do not push/);
});

test('no offer without both blocks, for a broad git add, or for a block that is not a commit head', () => {
  for (const s of [
    'plain text',
    '```\ngit add a.js\n```',
    '```\nfeat: x\n```\n```\ngit add a.js\n```',
    '```\ngit add -A\n```\n```\nfix: x\n```',
    '```\ngit add .\n```\n```\nfix: x\n```',
    '```\ngit add a.js\ngit commit -m x\n```\n```\nfix: x\n```',
    '```\ngit add a.js\n```\n```\nnot a commit\n```',
  ]) assert.equal(commitOffer(s), null, s);
  assert.deepEqual(commitOffer('```\ngit add a.js\n```\n```\nfix(x)!: y\n```'), { add: 'git add a.js', msg: 'fix(x)!: y' });
});

test('the button: shown only with an offer, done after a send, off in a read-only session', () => {
  globalThis.localStorage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); } };
  assert.equal(commitOfferHtml('plain', 3, false, false), '');
  assert.match(commitOfferHtml(ANSWER, 3, false, false), /class="cdoit" data-doit="3" title=/);
  const key = commitOfferKey('p:x', 's1', 3);
  assert.equal(commitOfferSent(key), false);
  markCommitOfferSent(key);
  assert.equal(commitOfferSent(key), true);
  assert.match(commitOfferHtml(ANSWER, 3, true, false), /disabled[^>]*>Commit asked</);
  assert.match(commitOfferHtml(ANSWER, 3, false, true), /disabled[^>]*>Do it: commit</);
  delete globalThis.localStorage;
});

test('the chat draws the button and sends the request on a click', () => {
  const stream = readFileSync(new URL('./stream.js', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('./panel.js', import.meta.url), 'utf8');
  const index = readFileSync(new URL('../index.mjs', import.meta.url), 'utf8');
  assert.match(stream, /commitOfferHtml\(it\.text, it\.i, commitOfferSent\(commitOfferKey\(c\.key, c\.view \|\| c\.session, it\.i\)\), !!c\.view\)/);
  assert.match(panel, /closest\('button\.cdoit'\)[\s\S]{0,500}chatSendMsg\(c, commitRequest\(offer\), offer\.add\)/, 'the click sends the add line for the owner grant');
  assert.match(index, /'commit-offer\.js'/);
});
