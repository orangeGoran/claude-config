// Tests of the "Do it" commit button of an agent answer (commit-offer.js) and its wiring in the chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codeBlocks, shellCommands, commitOffer, commitRequest, commitOfferKey, commitOfferSent, markCommitOfferSent, commitOfferHtml } from './commit-offer.js';

const ANSWER = 'Tests pass.\n\n```\ngit add apps/a.js apps/a.test.mjs\n```\n\n```\nfeat(chat): tick [you] steps in an answer\n\nBody line.\n```\n';

test('codeBlocks gives the fenced blocks without their fences', () => {
  assert.deepEqual(codeBlocks('x\n```bash\ngit add a\n```\ny\n```\nm\n```'), ['git add a', 'm']);
  assert.deepEqual(codeBlocks('no blocks'), []);
});

test('an answer with a git add block and a commit message block gives the offer, word for word', () => {
  assert.deepEqual(commitOffer(ANSWER), { add: 'git add apps/a.js apps/a.test.mjs', msg: 'feat(chat): tick [you] steps in an answer\n\nBody line.' });
});

test('the request asks the agent to run the commit script once, with no paths and no message in it', () => {
  const r = commitRequest('/x/commit-push.mjs');
  assert.match(r, /Run this one command, unchanged, in this folder: `node \/x\/commit-push\.mjs`/);
  assert.match(r, /never force-pushes/);
  assert.match(r, /Run no other git command/);
  assert.doesNotMatch(r, /git add|git push/);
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
  assert.match(panel, /closest\('button\.cdoit'\)[\s\S]{0,500}chatSendMsg\(c, commitRequest\('commit-push\.mjs'\), offer\.add, offer\.msg\)/, 'the click sends the add line and the message for the owner grant');
  assert.match(index, /'commit-offer\.js'/);
});

test('shellCommands splits commands as a shell reads them and refuses other shell characters', () => {
  assert.deepEqual(shellCommands('git add -- \\\n  a.js \\\n  b.js'), [['git', 'add', '--', 'a.js', 'b.js']]);
  assert.deepEqual(shellCommands('git add a.js && git commit -m "fix: say \\"hi\\"\n\nbody; && x"'),
    [['git', 'add', 'a.js'], ['git', 'commit', '-m', 'fix: say "hi"\n\nbody; && x']]);
  assert.deepEqual(shellCommands("git commit -m 'fix: a'"), [['git', 'commit', '-m', 'fix: a']]);
  for (const bad of ['git add a | x', 'git add a &', 'git add $(x)', 'git add *.js', 'git add a > f', 'git commit -m "open'])
    assert.equal(shellCommands(bad), null, bad);
});

test('a multi-line git add -- block with a message block gives the offer as one plain add line', () => {
  const src = '```\ngit add -- \\\n  apps/a.js \\\n  docs/b.md\n```\n\n```\nfeat(chat): x\n\nBody.\n```';
  assert.deepEqual(commitOffer(src), { add: 'git add apps/a.js docs/b.md', msg: 'feat(chat): x\n\nBody.' });
});

test('one block with git add and git commit -m gives the offer, on two lines or with &&', () => {
  assert.deepEqual(commitOffer('```\ngit add a.js b.js\ngit commit -m "docs(agents): x\n\nBody line."\n```'),
    { add: 'git add a.js b.js', msg: 'docs(agents): x\n\nBody line.' });
  assert.deepEqual(commitOffer('```bash\ngit add a.js && git commit -m "fix: x" -m "Body."\n```'), { add: 'git add a.js', msg: 'fix: x\n\nBody.' });
});

test('no offer for a block that also pushes or pulls, a glob, a quoted path, git add -p, or a commit with other flags', () => {
  for (const s of [
    '```\ngit add a.js\ngit commit -m "fix: x"\ngit push origin main\n```',
    '```\ngit add a.js && git commit -m "fix: x" && git pull --no-rebase origin main &\n```',
    "```\ngit add -- a.js '.plans/.validations/x-*'\n```\n```\nfix: x\n```",
    "```\ngit add 'a b.js'\n```\n```\nfix: x\n```",
    '```\ngit add -p a.js\n```\n```\nfix: x\n```',
    '```\ngit add a.js\ngit commit --no-verify -m "fix: x"\n```',
    '```\ngit add ../x.js\ngit commit -m "fix: x"\n```',
  ]) assert.equal(commitOffer(s), null, s);
});
