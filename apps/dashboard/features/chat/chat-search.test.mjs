// Tests of the chat text search (features/chat/chat-search.mjs): hits, rank, the text cache and the line reader.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { makeChatSearch, readFileLines, CHAT_TEXT_MAX, CHAT_HITS_MAX } from './chat-search.mjs';

const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

/** One transcript line: a user or assistant record with text and an optional uuid. */
const rec = (type, text, uuid) => JSON.stringify({ type, ...(uuid ? { uuid } : {}), message: { role: type, content: type === 'user' ? text : [{ type: 'text', text }] } });
/** A slug of a project chat from a number. */
const slugOf = (n) => 'chat-202612' + String(10 + Math.floor(n / 100)).padStart(2, '0') + '-' + String(100000 + (n % 100)).padStart(6, '0');

/**
 * Makes a search over a throwaway folder with the projects acme and beta. `reads` lists each transcript that
 * readLines opened; `holdNext()` makes the next read wait until the returned function is called; `failOn` names
 * transcripts whose read throws EACCES.
 */
function setup({ defaultReader = false } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'chat-search-'));
  dirs.push(root);
  const mk = (name) => ({ name, root: path.join(root, 'repos', name), stateDir: path.join(root, 'state', name) });
  const projects = [mk('acme'), mk('beta')];
  let reg = projects.slice();
  const tdir = (r) => path.join(root, 'tr', path.basename(r));
  const reads = [];
  const failOn = new Set();
  let hold = null;
  const holdNext = () => { let open; const p = new Promise((r) => { open = r; }); hold = p; return open; };
  const readLines = async function* (file) {
    reads.push(path.basename(file, '.jsonl'));
    if (hold) { const h = hold; hold = null; await h; }
    if (failOn.has(path.basename(file, '.jsonl'))) throw Object.assign(new Error('EACCES: ' + file), { code: 'EACCES' });
    yield* readFileLines(file);
  };
  const loadChat = (p, slug) => { try { return JSON.parse(readFileSync(path.join(p.stateDir, 'ask', slug + '.json'), 'utf8')); } catch { return {}; } };
  const s = makeChatSearch({ chatNow: () => ({ loadChat }), transcriptDirFor: tdir, allProjects: () => reg, PROJECT_CHAT: /^chat-\d{8}-\d{6}$/,
    ...(defaultReader ? {} : { readLines }) });
  const chat = (proj, slug, data) => {
    mkdirSync(path.join(proj.stateDir, 'ask'), { recursive: true });
    writeFileSync(path.join(proj.stateDir, 'ask', slug + '.json'), JSON.stringify({ chat: 'ask', title: 'Example', createdAt: '2026-12-10T10:00:00Z', ...data }));
  };
  const tx = (proj, id, lines) => {
    mkdirSync(tdir(proj.root), { recursive: true });
    writeFileSync(path.join(tdir(proj.root), id + '.jsonl'), lines.join('\n') + '\n');
  };
  const txFile = (proj, id) => path.join(tdir(proj.root), id + '.jsonl');
  return { s, root, acme: projects[0], beta: projects[1], reads, failOn, holdNext, chat, tx, txFile, setReg: (r) => { reg = r; } };
}

test('every word in one message is a hit; words in two messages are not; the phrase ranks first; archived chats count', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('user', 'Why did it stop?'), rec('assistant', 'The second plan did not start because its Waits-for line names the old slug.')]);
  t.chat(t.acme, 'chat-20261211-101500', { own: ['s-2'] });
  t.tx(t.acme, 's-2', [rec('user', 'did it run?'), rec('assistant', 'no, start it again')]);
  t.chat(t.acme, 'chat-20261212-101500', { own: ['s-3'], archived: true });
  t.tx(t.acme, 's-3', [rec('assistant', 'start: did it run? not yet')]);
  // s-3 is written last: the newest word hit
  const hits = await t.s.search('did not start', ['acme']);
  assert.deepEqual(hits.map((h) => h.slug), ['chat-20261210-101500', 'chat-20261212-101500'], 'the phrase first, then the archived word hit; s-2 has the words in two messages');
  assert.deepEqual(hits[0], { project: 'acme', slug: 'chat-20261210-101500', snippet: 'The second plan did not start because its Waits-for line names the old slug.' });
});

test('newest chat first among word hits; only the picked projects; empty or unknown picks give nothing; a missing transcript is no error', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['old'] });
  t.tx(t.acme, 'old', [rec('assistant', 'alpha beta gamma')]);
  t.chat(t.acme, 'chat-20261209-101500', { own: ['new'] });
  await new Promise((r) => setTimeout(r, 20));
  t.tx(t.acme, 'new', [rec('assistant', 'gamma and alpha')]);
  t.chat(t.acme, 'chat-20261208-101500', { own: ['gone'] });
  t.chat(t.beta, 'chat-20261210-101500', { own: ['b-1'] });
  t.tx(t.beta, 'b-1', [rec('assistant', 'alpha gamma in beta')]);
  const a = await t.s.search('alpha gamma', ['acme']);
  assert.deepEqual(a.map((h) => h.slug), ['chat-20261209-101500', 'chat-20261210-101500'], 'the newest transcript first');
  assert.ok(!t.reads.includes('b-1'), 'a project not picked is not read');
  assert.deepEqual(await t.s.search('alpha gamma', []), []);
  assert.deepEqual(await t.s.search('alpha gamma', ['nobody']), []);
  assert.equal((await t.s.search('alpha gamma', null)).length, 3, 'no pick: every registered project');
  assert.deepEqual(await t.s.search('ab', null), []);
});

test('the 50 best hits are kept after phrase and activity ranking', async () => {
  const t = setup();
  for (let i = 0; i < 60; i++) {
    t.chat(t.acme, slugOf(i), { own: ['m-' + i] });
    t.tx(t.acme, 'm-' + i, [rec('assistant', i === 0 ? 'common words here' : 'words and common here')]);
    const time = new Date((1700000000 + i) * 1000);
    utimesSync(t.txFile(t.acme, 'm-' + i), time, time);
  }
  const hits = await t.s.search('common words', ['acme']);
  assert.equal(hits.length, 50);
  assert.deepEqual(hits.map((h) => h.slug), [slugOf(0), ...Array.from({ length: 49 }, (_, i) => slugOf(59 - i))]);
});

test('only ask and plan project chat files are searched, without title work', async () => {
  const t = setup();
  const chats = [
    ['chat-20261210-100000', 'ask', 'ask'],
    ['chat-20261210-100001', 'plan', 'plan'],
    ['chat-20261210-100002', 'other', 'other'],
    ['20261210-100003-plan', 'ask', 'nonproject'],
  ];
  for (const [slug, chat, session] of chats) {
    t.chat(t.acme, slug, { chat, own: [session] });
    t.tx(t.acme, session, [rec('user', 'zephyr search')]);
  }
  const hits = await t.s.search('zephyr search', ['acme']);
  assert.deepEqual(hits.map((h) => h.slug).sort(), ['chat-20261210-100000', 'chat-20261210-100001']);
  assert.deepEqual(t.reads.sort(), ['ask', 'plan']);
});

test('a lead session that was only opened to read is not searched and takes no place of the 50 hits', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261209-101500', { own: ['mine'] });
  t.tx(t.acme, 'mine', [rec('assistant', 'words that are common')]);
  for (let i = 0; i < CHAT_HITS_MAX; i++) {
    t.chat(t.acme, slugOf(i), { fromLead: { session: 'l-' + i }, current: { id: 'l-' + i } });
    t.tx(t.acme, 'l-' + i, [rec('assistant', 'common words here')]);
  }
  assert.deepEqual((await t.s.search('common words', ['acme'])).map((h) => h.slug), ['chat-20261209-101500']);
  assert.deepEqual(t.reads, ['mine']);
  // a lead chat with a message of the owner has a row, so it is searched
  t.chat(t.acme, slugOf(0), { fromLead: { session: 'l-0' }, own: ['l-0'] });
  assert.equal((await t.s.search('common words', ['acme'])).length, 2);
});

test('a chat with no own reads current.base and then current.id', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { current: { id: 'fork-1', base: 'base-1' } });
  t.tx(t.acme, 'base-1', [rec('assistant', 'base text alpha')]);
  t.tx(t.acme, 'fork-1', [rec('assistant', 'fork text alpha')]);
  assert.equal((await t.s.search('alpha', ['acme'])).length, 1);
  assert.deepEqual(t.reads, ['base-1', 'fork-1']);
  assert.equal(t.s.cacheEntry('acme/chat-20261210-101500').records.join('|'), 'base text alpha|fork text alpha');
});

test('a chat that goes on in a VS Code copy (current.id not in own) is searched there too; a current.id in own is read once', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'], current: { id: 'copy-1' } });
  t.tx(t.acme, 's-1', [rec('assistant', 'first text')]);
  t.tx(t.acme, 'copy-1', [rec('assistant', 'zephyr text')]);
  t.chat(t.acme, 'chat-20261211-101500', { own: ['s-2', 's-3'], current: { id: 's-2' } });
  assert.deepEqual((await t.s.search('zephyr', ['acme'])).map((h) => h.slug), ['chat-20261210-101500']);
  assert.deepEqual(t.reads.slice().sort(), ['copy-1', 's-1', 's-2', 's-3']);
});

test('the cache: same sig reads nothing;a write, a new session or a removed session builds again', async () => {
  const t = setup();
  const slug = 'chat-20261210-101500';
  t.chat(t.acme, slug, { own: ['s-1', 's-2'] });
  t.tx(t.acme, 's-1', [rec('assistant', 'alpha one')]);
  t.tx(t.acme, 's-2', [rec('assistant', 'alpha two')]);
  await t.s.search('alpha', ['acme']);
  assert.equal(t.reads.length, 2);
  await t.s.search('alpha', ['acme']);
  assert.equal(t.reads.length, 2, 'the same sig: no read');
  appendFileSync(t.txFile(t.acme, 's-1'), rec('assistant', 'zeta added') + '\n');
  assert.equal((await t.s.search('zeta', ['acme'])).length, 1, 'a write to the older session');
  assert.equal(t.reads.length, 4);
  t.chat(t.acme, slug, { own: ['s-1', 's-2', 's-3'] });
  t.tx(t.acme, 's-3', [rec('assistant', 'omega new')]);
  assert.equal((await t.s.search('omega', ['acme'])).length, 1, 'a new session');
  t.chat(t.acme, slug, { own: ['s-1', 's-2'] });
  assert.equal((await t.s.search('omega', ['acme'])).length, 0, 'a removed session');
  assert.equal(t.reads.length, 9);
});

test('a missing session file is in the sig and the entry is kept: the next search reads nothing', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1', 'gone'] });
  t.tx(t.acme, 's-1', [rec('assistant', 'alpha')]);
  await t.s.search('alpha', ['acme']);
  assert.match(t.s.cacheEntry('acme/chat-20261210-101500').sig, /gone:missing$/);
  const n = t.reads.length;
  await t.s.search('alpha', ['acme']);
  assert.equal(t.reads.length, n);
});

test('a sig that changes during the build is not kept: the next search reads again', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('assistant', 'alpha')]);
  const open = t.holdNext();
  const p = t.s.search('alpha', ['acme']);
  while (!t.reads.length) await new Promise((r) => setImmediate(r));
  appendFileSync(t.txFile(t.acme, 's-1'), rec('assistant', 'more text') + '\n');
  open();
  await p;
  assert.equal(t.s.cacheEntry('acme/chat-20261210-101500'), undefined);
  await t.s.search('alpha', ['acme']);
  assert.equal(t.reads.length, 2);
  assert.ok(t.s.cacheEntry('acme/chat-20261210-101500'));
});

test('a search with another sig while a build runs does its own build and keeps only its own sig', async () => {
  const t = setup();
  const key = 'acme/chat-20261210-101500';
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('assistant', 'alpha')]);
  const open = t.holdNext();
  const p1 = t.s.search('alpha', ['acme']);
  while (!t.reads.length) await new Promise((r) => setImmediate(r));
  appendFileSync(t.txFile(t.acme, 's-1'), rec('assistant', 'beta words') + '\n');
  assert.equal((await t.s.search('beta words', ['acme'])).length, 1, 'its own build sees the new text');
  const sigB = t.s.cacheEntry(key).sig;
  open();
  await p1;
  assert.equal(t.s.cacheEntry(key).sig, sigB, 'the old build does not replace the entry');
  const n = t.reads.length;
  await t.s.search('alpha', ['acme']);
  assert.equal(t.reads.length, n);
});

test('two searches at the same time with the same sig share one build', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('assistant', 'alpha')]);
  const [a, b] = await Promise.all([t.s.search('alpha', ['acme']), t.s.search('alpha', ['acme'])]);
  assert.equal(a.length + b.length, 2);
  assert.equal(t.reads.length, 1);
});

test('a transcript that cannot be read is not kept, and a later search with the same sig finds its text', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('assistant', 'alpha')]);
  t.failOn.add('s-1');
  assert.deepEqual(await t.s.search('alpha', ['acme']), []);
  assert.equal(t.s.cacheEntry('acme/chat-20261210-101500'), undefined);
  t.failOn.clear();
  assert.equal((await t.s.search('alpha', ['acme'])).length, 1);
});

test('the default reader: a missing file and a folder throw and give no lines; the search goes on', async () => {
  const t = setup({ defaultReader: true });
  await assert.rejects(async () => { for await (const l of readFileLines(path.join(t.root, 'none.jsonl'))) assert.fail(l); }, { code: 'ENOENT' });
  mkdirSync(path.join(t.root, 'x.jsonl'));
  await assert.rejects(async () => { for await (const l of readFileLines(path.join(t.root, 'x.jsonl'))) assert.fail(l); }, (e) => !!e.code);
  t.chat(t.acme, 'chat-20261210-101500', { own: ['dir', 's-1'] });
  mkdirSync(t.txFile(t.acme, 'dir'), { recursive: true });
  t.tx(t.acme, 's-1', [rec('assistant', 'alpha')]);
  t.chat(t.acme, 'chat-20261211-101500', { own: ['nope'] });
  assert.equal((await t.s.search('alpha', ['acme'])).length, 1);
  assert.equal(t.s.cacheEntry('acme/chat-20261210-101500'), undefined, 'a session that cannot be read is not kept');
  assert.ok(t.s.cacheEntry('acme/chat-20261211-101500'), 'a missing session is kept');
});

test('the default reader: only a line feed ends a line, so a record with a raw U+2028 or U+2029 is found', async () => {
  const t = setup({ defaultReader: true });
  const text = 'alpha\u2028beta\u2029gamma';
  const long = 'delta ' + 'é'.repeat(100000);
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('user', text), rec('assistant', long)]);
  appendFileSync(t.txFile(t.acme, 's-1'), rec('user', 'last line, no line feed'));
  assert.equal((await t.s.search('alpha gamma', ['acme'])).length, 1);
  assert.deepEqual(t.s.cacheEntry('acme/chat-20261210-101500').records, [text, long, 'last line, no line feed'], 'a line over several chunks is whole');
});

test('a question sent while the agent worked is found', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('user', 'first question'), JSON.stringify({ type: 'attachment', uuid: 'q-1', attachment: { type: 'queued_command', prompt: 'check the zephyr badge too' } })]);
  assert.deepEqual(await t.s.search('zephyr badge', ['acme']), [{ project: 'acme', slug: 'chat-20261210-101500', snippet: 'check the zephyr badge too' }]);
});

test('a line over 1 MB is skipped; a line that is not JSON is skipped; a compaction summary does not count', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('assistant', 'alpha ' + 'x'.repeat(1024 * 1024)), rec('assistant', 'alpha ' + 'é'.repeat(600000)), '{"type":"assistant", broken', JSON.stringify({ type: 'user', isCompactSummary: true, message: { content: 'alpha summary' } }), rec('user', 'other')]);
  assert.deepEqual(await t.s.search('alpha', ['acme']), []);
  assert.deepEqual(t.s.cacheEntry('acme/chat-20261210-101500').records, ['other']);
});

test('a 5 MB transcript keeps only the newest 400 000 characters and is read through readLines', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['big'] });
  const lines = [];
  for (let i = 0; i < 5000; i++) lines.push(rec('assistant', (i < 100 ? 'oldword ' : i >= 4900 ? 'newword ' : 'filler ') + 'y'.repeat(990)));
  t.tx(t.acme, 'big', lines);
  assert.deepEqual(await t.s.search('oldword', ['acme']), []);
  assert.equal((await t.s.search('newword', ['acme'])).length, 1);
  const total = t.s.cacheEntry('acme/chat-20261210-101500').records.reduce((n, r) => n + r.length, 0);
  assert.ok(total <= CHAT_TEXT_MAX && total > CHAT_TEXT_MAX - 1000, String(total));
  assert.deepEqual(t.reads, ['big']);
});

test('the message at the 400 000-character limit keeps its newest part', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['s-1'] });
  t.tx(t.acme, 's-1', [rec('user', 'oldword ' + '. '.repeat(124990) + 'midword end'), rec('assistant', 'b'.repeat(200000))]);
  assert.equal((await t.s.search('midword', ['acme'])).length, 1);
  assert.deepEqual(await t.s.search('oldword', ['acme']), []);
  assert.deepEqual(t.s.cacheEntry('acme/chat-20261210-101500').records.map((r) => r.length), [200000, 200000]);
});

test('a cut inside a word at the 400 000-character limit does not make a new word start', async () => {
  const t = setup();
  // one message over the limit: the cut is between can and not
  t.chat(t.acme, 'chat-20261210-101500', { own: ['one'] });
  t.tx(t.acme, 'one', [rec('assistant', 'cannot go ' + '.'.repeat(CHAT_TEXT_MAX - 7))]);
  // two messages: the second one pushes the cut between can and not of the first one
  t.chat(t.acme, 'chat-20261211-101500', { own: ['two'] });
  t.tx(t.acme, 'two', [rec('user', 'it cannot go'), rec('assistant', '.'.repeat(CHAT_TEXT_MAX - 6))]);
  assert.deepEqual(await t.s.search('not', ['acme']), []);
  assert.equal((await t.s.search('go .', ['acme'])).length, 2, 'the words after the cut stay');
  assert.equal(t.s.cacheEntry('acme/chat-20261211-101500').records[0], ' go');
  assert.match(t.s.cacheEntry('acme/chat-20261210-101500').records[0], /^ go \./);
});

test('a fork: a repeated uuid counts once, and an old copy that left the list comes back at the newest place', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['base', 'fork'] });
  const filler = [];
  for (let i = 0; i < 420; i++) filler.push(rec('assistant', 'filler ' + 'z'.repeat(993), 'f-' + i));
  t.tx(t.acme, 'base', [rec('user', 'alpha first question', 'u-1'), rec('assistant', 'beta once', 'u-2'), ...filler]);
  t.tx(t.acme, 'fork', [rec('user', 'alpha first question', 'u-1'), rec('assistant', 'beta once', 'u-2'), rec('assistant', 'no id'), rec('assistant', 'no id')]);
  assert.equal((await t.s.search('alpha first', ['acme'])).length, 1, 'the fork copy is in the list again');
  const recs = t.s.cacheEntry('acme/chat-20261210-101500').records;
  assert.equal(recs.filter((r) => r === 'beta once').length, 1);
  assert.equal(recs.filter((r) => r === 'no id').length, 2, 'a record with no uuid is never merged');
  assert.deepEqual(recs.slice(-4), ['alpha first question', 'beta once', 'no id', 'no id']);
  // both copies inside the list: the fork copy replaces the base copy
  t.chat(t.acme, 'chat-20261211-101500', { own: ['b2', 'f2'] });
  t.tx(t.acme, 'b2', [rec('user', 'gamma question', 'g-1'), rec('assistant', 'gamma answer', 'g-2')]);
  t.tx(t.acme, 'f2', [rec('user', 'gamma question', 'g-1'), rec('assistant', 'gamma fork answer', 'g-3')]);
  await t.s.search('gamma', ['acme']);
  assert.deepEqual(t.s.cacheEntry('acme/chat-20261211-101500').records, ['gamma answer', 'gamma question', 'gamma fork answer']);
});

test('the cache drops removed chats and unregistered projects, and keeps the entries of other projects', async () => {
  const t = setup();
  t.chat(t.acme, 'chat-20261210-101500', { own: ['a-1'] });
  t.tx(t.acme, 'a-1', [rec('assistant', 'alpha')]);
  t.chat(t.acme, 'chat-20261211-101500', { own: ['a-2'] });
  t.tx(t.acme, 'a-2', [rec('assistant', 'alpha')]);
  t.chat(t.beta, 'chat-20261210-101500', { own: ['b-1'] });
  t.tx(t.beta, 'b-1', [rec('assistant', 'alpha')]);
  await t.s.search('alpha', null);
  assert.equal(t.s.cacheKeys().length, 3);
  await t.s.search('alpha', ['acme']);
  assert.ok(t.s.cacheKeys().includes('beta/chat-20261210-101500'), 'a search of acme keeps the beta entries');
  rmSync(path.join(t.acme.stateDir, 'ask', 'chat-20261211-101500.json'));
  await t.s.search('alpha', ['acme']);
  assert.ok(!t.s.cacheKeys().includes('acme/chat-20261211-101500'), 'a removed chat drops its entry');
  t.setReg([t.acme]);
  await t.s.search('alpha', ['acme']);
  assert.deepEqual(t.s.cacheKeys(), ['acme/chat-20261210-101500'], 'an unregistered project drops its entries');
});
