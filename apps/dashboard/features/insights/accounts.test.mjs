// Unit tests of the account timeline, the run split and the session cache (features/insights/accounts.mjs).
// All ids, emails and sessions are made up.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, rmSync, existsSync, renameSync, statSync, lstatSync, readdirSync,
  symlinkSync, chmodSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  sessionTimeline, accountAt, chatAccount, sessionIndex, sessionFiles, runAccounts, readSessionAccounts, syncSessionAccounts,
} from './accounts.mjs';

const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'ins-accounts-')); dirs.push(d); return d; };

const A = 'acct-demo-1', B = 'acct-demo-2', C = 'acct-demo-3';
const owner = (acc) => JSON.stringify({ type: 'session-owner', accountUuid: acc, organizationUuid: 'org-demo', sessionId: 'x' }) + '\n';
const at = (iso, type = 'user') => JSON.stringify({ type, timestamp: iso }) + '\n';
const msg = (id, iso, usage = { output_tokens: 100 }) => JSON.stringify({ type: 'assistant', timestamp: iso, message: { id, usage } }) + '\n';
const T = (iso) => Date.parse(iso);
const filler = (n) => JSON.stringify({ type: 'progress', data: 'x'.repeat(n) }) + '\n';
const bigText = (bytes) => { const l = filler(990); return l.repeat(Math.ceil(bytes / l.length)); };

// ---------- the timeline ----------
test('one account: one segment from the session start', () => {
  const st = sessionTimeline(owner(A) + at('2026-12-21T09:00:00Z') + at('2026-12-21T09:05:00Z'));
  assert.deepEqual(st.segs, [{ account: A, from: null }]);
  assert.equal(st.current, A);
  assert.equal(st.pending, null);
  assert.equal(accountAt(st.segs, T('2026-12-21T08:00:00Z')), A);
});

test('a switch in the middle starts a new segment at the next time stamp', () => {
  const st = sessionTimeline(owner(A) + at('2026-12-21T10:00:00Z') + owner(A) + owner(B) + at('2026-12-21T10:30:00Z') + at('2026-12-21T11:00:00Z'));
  assert.deepEqual(st.segs, [{ account: A, from: null }, { account: B, from: T('2026-12-21T10:30:00Z') }]);
  assert.equal(accountAt(st.segs, T('2026-12-21T10:29:59Z')), A);
  assert.equal(accountAt(st.segs, T('2026-12-21T10:30:00Z')), B);
  assert.equal(st.lastTs, T('2026-12-21T11:00:00Z'));
});

test('a session-owner line at the end of one read and its time stamp in the next read', () => {
  const one = sessionTimeline(owner(A) + at('2026-12-21T10:00:00Z') + owner(B));
  assert.equal(one.pending, B);
  assert.equal(one.segs.length, 1);
  const two = sessionTimeline(at('2026-12-21T10:45:00Z'), one);
  assert.equal(two.pending, null);
  assert.deepEqual(two.segs.at(-1), { account: B, from: T('2026-12-21T10:45:00Z') });
  // the state of the first read is not changed
  assert.equal(one.segs.length, 1);
});

test('no session-owner line gives the account null', () => {
  const st = sessionTimeline(at('2026-12-21T10:00:00Z') + msg('m1', '2026-12-21T10:01:00Z'));
  assert.deepEqual(st.segs, [{ account: null, from: null }]);
  assert.equal(accountAt(st.segs, T('2026-12-21T10:01:00Z')), null);
  assert.equal(accountAt([], 0), null);
});

test('a time stamped line before the first session-owner line counts as null', () => {
  const st = sessionTimeline(at('2026-12-21T09:00:00Z') + owner(A) + at('2026-12-21T09:10:00Z'));
  assert.deepEqual(st.segs, [{ account: null, from: null }, { account: A, from: T('2026-12-21T09:10:00Z') }]);
  assert.equal(accountAt(st.segs, T('2026-12-21T09:05:00Z')), null);
  assert.equal(accountAt(st.segs, T('2026-12-21T09:10:00Z')), A);
});

// ---------- the chat account rule ----------
const entryOf = (text, covered) => ({ state: sessionTimeline(text), covered });

test('chatAccount of a turn: the account at its time, null after covered or with no entry', () => {
  const e = entryOf(owner(A) + at('2026-12-21T10:00:00Z') + owner(B) + at('2026-12-21T10:30:00Z'), T('2026-12-21T11:00:00Z'));
  assert.equal(chatAccount(e, { at: '2026-12-21T10:10:00Z' }), A);
  assert.equal(chatAccount(e, { at: '2026-12-21T10:50:00Z' }), B);
  assert.equal(chatAccount(e, { at: '2026-12-21T11:00:01Z' }), null);
  assert.equal(chatAccount(undefined, { at: '2026-12-21T10:10:00Z' }), null);
  assert.equal(chatAccount({ state: e.state, covered: null }, { at: '2026-12-21T10:10:00Z' }), null);
});

test('chatAccount of a backfill line: the account of a day with no switch, null on a day with a switch', () => {
  const old = process.env.TZ;
  process.env.TZ = 'UTC';
  try {
    const e = entryOf(owner(A) + at('2026-12-20T10:00:00Z') + owner(B) + at('2026-12-21T10:30:00Z'), T('2026-12-23T00:00:00Z'));
    assert.equal(chatAccount(e, { at: '2026-12-20T09:00:00Z', backfill: true }), A);
    assert.equal(chatAccount(e, { at: '2026-12-21T08:00:00Z', backfill: true }), null);
    assert.equal(chatAccount(e, { at: '2026-12-22T08:00:00Z', backfill: true }), B);
    // the end of the day (the next 00:00) after covered: null
    const short = { ...e, covered: T('2026-12-20T23:59:59Z') };
    assert.equal(chatAccount(short, { at: '2026-12-20T09:00:00Z', backfill: true }), null);
  } finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; }
});

test('chatAccount of a backfill line on a daylight-saving day: the day ends at the next local 00:00', () => {
  const old = process.env.TZ;
  process.env.TZ = 'Europe/Ljubljana';
  try {
    // 29 Mar 2026 has 23 hours there: it ends at 22:00 UTC
    const e = entryOf(owner(A) + at('2026-03-29T08:00:00Z'), T('2026-03-29T22:00:00Z'));
    assert.equal(chatAccount(e, { at: '2026-03-29T10:00:00Z', backfill: true }), A);
    assert.equal(chatAccount({ ...e, covered: T('2026-03-29T21:59:59Z') }, { at: '2026-03-29T10:00:00Z', backfill: true }), null);
  } finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; }
});

// ---------- the index ----------
test('sessionIndex lists each folder once; sessionFiles takes the larger file of two folders', () => {
  const root = tmp(), p1 = path.join(root, 'p1'), p2 = path.join(root, 'p2');
  mkdirSync(p1); mkdirSync(p2);
  writeFileSync(path.join(p1, 's1.jsonl'), 'a\n');
  writeFileSync(path.join(p2, 's1.jsonl'), 'a longer file\n');
  writeFileSync(path.join(p2, 's2.jsonl'), 'b\n');
  writeFileSync(path.join(p2, 'notes.txt'), 'x');
  const index = sessionIndex(root);
  assert.deepEqual([...index.keys()].sort(), ['s1', 's2']);
  const files = sessionFiles(['s1', 's2', 's3'], index);
  assert.equal(files.get('s1'), path.join(p2, 's1.jsonl'));
  assert.equal(files.get('s2'), path.join(p2, 's2.jsonl'));
  assert.equal(files.has('s3'), false);
  assert.equal(sessionIndex(path.join(root, 'none')).size, 0);
});

// ---------- the run split ----------
const ev = (sid, msgId, usage) => ({ kind: 'line', type: 'assistant', sid, msgId, ts: null,
  usage: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, ...usage } });
const projects = (files) => {
  const root = tmp(), dir = path.join(root, 'proj');
  mkdirSync(dir);
  for (const [sid, text] of Object.entries(files)) writeFileSync(path.join(dir, sid + '.jsonl'), text);
  return { root, dir, index: sessionIndex(root) };
};
const unitSum = (accs, k) => accs.reduce((a, x) => a + Math.round(x[k] * 10000), 0);

test('runAccounts splits two sessions with a switch by cost weight and by tokens', async () => {
  const { index } = projects({
    s1: owner(A) + msg('m1', '2026-12-21T10:00:00Z') + owner(B) + msg('m2', '2026-12-21T10:30:00Z')
      + msg('m9', '2026-12-21T12:00:00Z'),   // a later plan chat: not in the run log
    s2: owner(A) + msg('m3', '2026-12-21T11:00:00Z'),
  });
  const parsed = { events: [
    ev('s1', 'm1', { output: 50 }), ev('s1', 'm1', { output: 100 }),   // a repeated id: the last event counts, once
    ev('s1', 'm2', { output: 100 }), ev('s2', 'm3', { input: 1000 }),
  ] };
  const r = await runAccounts(parsed, index);
  // weights: A 500 + 1000, B 500 → 0.75 / 0.25; tokens: A 1100, B 100 → 0.9167 / 0.0833
  assert.deepEqual(r.accounts, [{ account: A, share: 0.75, tokenShare: 0.9167 }, { account: B, share: 0.25, tokenShare: 0.0833 }]);
  assert.ok(r.bytes > 0);
  assert.equal(unitSum(r.accounts, 'share'), 10000);
  assert.equal(unitSum(r.accounts, 'tokenShare'), 10000);
});

test('runAccounts: a session with no transcript and a missing projectsDir count as Unknown', async () => {
  const { index } = projects({ s1: owner(A) + msg('m1', '2026-12-21T10:00:00Z') });
  const parsed = { events: [ev('s1', 'm1', { output: 100 }), ev('s2', 'm2', { output: 300 })] };
  const r = await runAccounts(parsed, index);
  assert.deepEqual(r.accounts, [{ account: null, share: 0.75, tokenShare: 0.75 }, { account: A, share: 0.25, tokenShare: 0.25 }]);
  const none = await runAccounts(parsed, sessionIndex('/no/such/dir/for/this/test'));
  assert.deepEqual(none.accounts, [{ account: null, share: 1, tokenShare: 1 }]);
  assert.equal(none.bytes, 0);
  assert.deepEqual((await runAccounts({ events: [] }, index)).accounts, [{ account: null, share: 1, tokenShare: 1 }]);
});

test('runAccounts: a message that the transcript does not have counts as Unknown', async () => {
  const { index } = projects({ s1: owner(A) + msg('m1', '2026-12-21T10:00:00Z') });
  const r = await runAccounts({ events: [ev('s1', 'm1', { output: 300 }), ev('s1', 'm2', { output: 100 })] }, index);
  assert.deepEqual(r.accounts, [{ account: A, share: 0.75, tokenShare: 0.75 }, { account: null, share: 0.25, tokenShare: 0.25 }]);
});

test('runAccounts: three equal accounts get units that add up to 10000', async () => {
  const { index } = projects({ s1: owner(A) + msg('m1', '2026-12-21T10:00:00Z') + owner(B) + msg('m2', '2026-12-21T10:10:00Z')
    + owner(C) + msg('m3', '2026-12-21T10:20:00Z') });
  const r = await runAccounts({ events: [ev('s1', 'm1', { output: 7 }), ev('s1', 'm2', { output: 7 }), ev('s1', 'm3', { output: 7 })] }, index);
  assert.deepEqual(r.accounts.map((a) => [a.account, a.share]), [[A, 0.3334], [B, 0.3333], [C, 0.3333]]);
  assert.equal(unitSum(r.accounts, 'share'), 10000);
  assert.equal(unitSum(r.accounts, 'tokenShare'), 10000);
});

test('runAccounts: share and tokenShare differ, and an account with 0 share units but tokenShare units is kept', async () => {
  const { index } = projects({ s1: owner(A) + msg('m1', '2026-12-21T10:00:00Z') + owner(B) + msg('m2', '2026-12-21T10:10:00Z') });
  const r = await runAccounts({ events: [ev('s1', 'm1', { output: 1000000 }), ev('s1', 'm2', { cacheRead: 1000 })] }, index);
  assert.deepEqual(r.accounts, [{ account: A, share: 1, tokenShare: 0.9991 }, { account: B, share: 0, tokenShare: 0.0009 }]);
  assert.equal(unitSum(r.accounts, 'share'), 10000);
  assert.equal(unitSum(r.accounts, 'tokenShare'), 10000);
});

test('runAccounts: a transcript that cannot be read gives retry, a missing one gives Unknown', async () => {
  const { dir, index } = projects({ s1: owner(A) + msg('m1', '2026-12-21T10:00:00Z') });
  // a folder in place of the file
  rmSync(path.join(dir, 's1.jsonl'));
  mkdirSync(path.join(dir, 's1.jsonl'));
  const parsed = { events: [ev('s1', 'm1', { output: 100 })] };
  const r = await runAccounts(parsed, index);
  assert.equal(r.retry, true);
  assert.equal(r.accounts, undefined);
  const gone = await runAccounts(parsed, index, { readFile: () => { const e = new Error('gone'); e.code = 'ENOENT'; throw e; } });
  assert.deepEqual(gone.accounts, [{ account: null, share: 1, tokenShare: 1 }]);
});

test('a projects folder or a transcript that cannot be read is not a missing one', async () => {
  const root = tmp(), notDir = path.join(root, 'projects');
  writeFileSync(notDir, 'x');   // a file in place of the folder: ENOTDIR
  assert.throws(() => sessionIndex(notDir), { code: 'ENOTDIR' });
  // a transcript whose stat fails (a link to itself: ELOOP): the run waits, it is not Unknown
  const { dir, index } = projects({ s1: owner(A) });
  const file = path.join(dir, 's1.jsonl');
  rmSync(file);
  symlinkSync(file, file);
  assert.equal(sessionFiles(['s1'], index).get('s1'), file);
  const r = await runAccounts({ events: [ev('s1', 'm1', { output: 100 })] }, index);
  assert.equal(r.retry, true);
  // a transcript that is gone after the listing is still a missing one
  rmSync(file);
  assert.equal(sessionFiles(['s1'], index).has('s1'), false);
});

// root reads every folder, so the case has no meaning for it
test('one project folder that cannot be read: a run with a transcript not found waits, the other runs go on', { skip: process.getuid?.() === 0 }, async () => {
  const { root, dir } = projects({ s1: owner(A) + msg('m1', '2026-12-21T10:00:00Z') });
  const other = path.join(root, 'other');
  mkdirSync(other);
  writeFileSync(path.join(other, 's2.jsonl'), owner(B) + msg('m2', '2026-12-21T10:00:00Z'));
  const run1 = { events: [ev('s1', 'm1', { output: 100 })] }, run2 = { events: [ev('s2', 'm2', { output: 100 })] };
  chmodSync(dir, 0o000);
  try {
    const index = sessionIndex(root);
    const r1 = await runAccounts(run1, index);
    assert.equal(r1.retry, true);
    assert.equal(r1.accounts, undefined);
    assert.deepEqual((await runAccounts(run2, index)).accounts, [{ account: B, share: 1, tokenShare: 1 }]);
  } finally { chmodSync(dir, 0o755); }
  assert.deepEqual((await runAccounts(run1, sessionIndex(root))).accounts, [{ account: A, share: 1, tokenShare: 1 }]);
});

// ---------- the session cache ----------
const NOW = T('2026-12-21T12:00:00Z');
const cacheSetup = (sessions) => {
  const root = tmp(), projectsDir = path.join(root, 'projects'), dir = path.join(projectsDir, 'proj');
  mkdirSync(dir, { recursive: true });
  const chatFile = path.join(root, 'insights-chats.jsonl'), file = path.join(root, 'session-accounts.json');
  writeFileSync(chatFile, sessions.map((s) => JSON.stringify({ v: 1, at: '2026-12-21T10:00:00Z', kind: 'project', session: s, tokens: {} })).join('\n') + '\n');
  const sync = (o = {}) => syncSessionAccounts({ chatFile, file, projectsDir, maxBytes: 0, now: NOW, ...o });
  return { root, projectsDir, dir, chatFile, file, sync, read: () => readSessionAccounts(file), tx: (sid) => path.join(dir, sid + '.jsonl') };
};

test('syncSessionAccounts reads only the new bytes on the second call', async () => {
  const s = cacheSetup(['s1']);
  const first = owner(A) + at('2026-12-21T10:00:00Z');
  writeFileSync(s.tx('s1'), first);
  const r1 = await s.sync();
  assert.equal(r1.read, Buffer.byteLength(first));
  const more = owner(B) + at('2026-12-21T10:30:00Z');
  appendFileSync(s.tx('s1'), more);
  const r2 = await s.sync({ now: NOW + 1000 });
  assert.equal(r2.read, Buffer.byteLength(more));
  const e = s.read().sessions.s1;
  assert.equal(e.offset, Buffer.byteLength(first + more));
  assert.deepEqual(e.state.segs, [{ account: A, from: null }, { account: B, from: T('2026-12-21T10:30:00Z') }]);
  assert.equal(e.covered, NOW + 1000);
});

test('a half-written last line is read on the next call', async () => {
  const s = cacheSetup(['s1']);
  const done = owner(A) + at('2026-12-21T10:00:00Z');
  const half = owner(B).slice(0, 20);
  writeFileSync(s.tx('s1'), done + half);
  await s.sync();
  let e = s.read().sessions.s1;
  assert.equal(e.offset, Buffer.byteLength(done));
  assert.equal(e.covered, T('2026-12-21T10:00:00Z'), 'not fully read: covered is the last time stamp');
  appendFileSync(s.tx('s1'), owner(B).slice(20) + at('2026-12-21T10:40:00Z'));
  await s.sync({ now: NOW + 1 });
  e = s.read().sessions.s1;
  assert.deepEqual(e.state.segs.at(-1), { account: B, from: T('2026-12-21T10:40:00Z') });
  assert.equal(e.covered, NOW + 1);
});

test('a shorter file is read again from 0 with a new state', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z') + owner(B) + at('2026-12-21T10:30:00Z') + at('2026-12-21T10:31:00Z'));
  await s.sync();
  const short = owner(C) + at('2026-12-21T11:00:00Z');
  writeFileSync(s.tx('s1'), short);
  await s.sync({ now: NOW + 1 });
  const e = s.read().sessions.s1;
  assert.equal(e.offset, Buffer.byteLength(short));
  assert.deepEqual(e.state.segs, [{ account: C, from: null }]);
});

test('a gone file keeps its segments; a missing session is not looked up again within 10 minutes', async () => {
  const s = cacheSetup(['s1', 's2']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  await s.sync();
  rmSync(s.tx('s1'));
  await s.sync({ now: NOW + 1000 });
  let c = s.read();
  assert.deepEqual(c.sessions.s1.state.segs, [{ account: A, from: null }]);
  assert.equal(c.missing.s1, NOW + 1000);
  assert.equal(c.missing.s2, NOW);
  // s2 comes now, but its missing time is younger than 10 minutes: no lookup
  writeFileSync(s.tx('s2'), owner(B) + at('2026-12-21T10:00:00Z'));
  await s.sync({ now: NOW + 5 * 60000 });
  assert.equal(s.read().sessions.s2, undefined);
  await s.sync({ now: NOW + 11 * 60000 });
  c = s.read();
  assert.deepEqual(c.sessions.s2.state.segs, [{ account: B, from: null }]);
  assert.equal(c.missing.s2, undefined);
});

test('a cached session whose file moved to another folder is found again after 10 minutes', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  await s.sync();
  const other = path.join(s.projectsDir, 'moved');
  mkdirSync(other);
  renameSync(s.tx('s1'), path.join(other, 's1.jsonl'));
  appendFileSync(path.join(other, 's1.jsonl'), owner(B) + at('2026-12-21T11:00:00Z'));
  await s.sync({ now: NOW + 1000 });
  assert.equal(s.read().missing.s1, NOW + 1000);
  await s.sync({ now: NOW + 1000 + 11 * 60000 });
  const c = s.read();
  assert.equal(c.sessions.s1.file, path.join(other, 's1.jsonl'));
  assert.equal(c.missing.s1, undefined);
  assert.deepEqual(c.sessions.s1.state.segs.at(-1), { account: B, from: T('2026-12-21T11:00:00Z') });
});

test('a moved transcript with other content is read again from the start', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  await s.sync();
  rmSync(s.tx('s1'));
  const other = path.join(s.projectsDir, 'moved');
  mkdirSync(other);
  // longer than the first file: a read from the old offset misses the new session-owner line
  const text = owner(C) + at('2026-12-21T11:00:00Z') + at('2026-12-21T11:01:00Z');
  writeFileSync(path.join(other, 's1.jsonl'), text);
  await s.sync({ now: NOW + 1000 });
  await s.sync({ now: NOW + 1000 + 11 * 60000 });
  const e = s.read().sessions.s1;
  assert.deepEqual(e.state.segs, [{ account: C, from: null }]);
  assert.equal(e.offset, Buffer.byteLength(text));
});

test('maxBytes 0 still reads 8 MB per call, and a large file finishes over several calls', async () => {
  const s = cacheSetup(['s1']);
  const text = owner(A) + at('2026-12-21T10:00:00Z') + bigText(12e6) + owner(B) + at('2026-12-21T11:00:00Z');
  writeFileSync(s.tx('s1'), text);
  const r1 = await s.sync();
  assert.ok(r1.read >= 8e6 && r1.read < 8e6 + 2000, 'about 8 MB: ' + r1.read);
  assert.equal(r1.deferred, 1);
  assert.equal(s.read().sessions.s1.covered, T('2026-12-21T10:00:00Z'));
  const r2 = await s.sync({ now: NOW + 1 });
  assert.equal(r2.deferred, 0);
  assert.equal(r1.read + r2.read, Buffer.byteLength(text));
  const e = s.read().sessions.s1;
  assert.deepEqual(e.state.segs.at(-1), { account: B, from: T('2026-12-21T11:00:00Z') });
  assert.equal(e.covered, NOW + 1);
});

test('a larger maxBytes reads more, and the next call goes on', async () => {
  const s = cacheSetup(['s1']);
  const text = owner(A) + at('2026-12-21T10:00:00Z') + bigText(14e6);
  writeFileSync(s.tx('s1'), text);
  const r1 = await s.sync({ maxBytes: 10e6 });
  assert.ok(r1.read >= 10e6 && r1.read < 10e6 + 2000, 'about 10 MB: ' + r1.read);
  const r2 = await s.sync({ maxBytes: 10e6, now: NOW + 1 });
  assert.equal(r1.read + r2.read, Buffer.byteLength(text));
});

test('a line longer than the budget still gets read', async () => {
  const s = cacheSetup(['s1']);
  const text = owner(A) + filler(9e6) + at('2026-12-21T10:00:00Z');
  writeFileSync(s.tx('s1'), text);
  const r = await s.sync();
  assert.ok(r.read > 9e6);
  assert.equal(s.read().sessions.s1.offset, Buffer.byteLength(owner(A) + filler(9e6)));
  await s.sync({ now: NOW + 1 });
  assert.equal(s.read().sessions.s1.offset, Buffer.byteLength(text));
});

test('the server gets turns while a line of many pieces is read', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), filler(6e6) + owner(A) + at('2026-12-21T10:00:00Z'));
  let turns = 0, on = true;
  const tick = () => { turns++; if (on) setImmediate(tick); };
  setImmediate(tick);
  await s.sync();
  on = false;
  assert.ok(turns >= 6, 'one turn for each piece of the long line, got ' + turns);
  assert.deepEqual(s.read().sessions.s1.state.segs, [{ account: A, from: null }]);
});

test('a file that keeps growing does not stop a second session from being read', async () => {
  const s = cacheSetup(['s1', 's2']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z') + bigText(9e6));
  writeFileSync(s.tx('s2'), owner(B) + at('2026-12-21T10:00:00Z'));
  await s.sync();
  assert.equal(s.read().sessions.s2.offset, 0, 's2 waits: s1 took the budget');
  appendFileSync(s.tx('s1'), bigText(9e6));
  await s.sync({ now: NOW + 1 });
  const e = s.read().sessions.s2;
  assert.deepEqual(e.state.segs, [{ account: B, from: null }]);
  assert.equal(e.covered, NOW + 1);
});

test('a dry run writes nothing', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  const r = await s.sync({ dryRun: true });
  assert.ok(r.read > 0);
  assert.equal(existsSync(s.file), false);
});

test('a beforeWrite that throws leaves the cache file unchanged, and the error goes up', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  await s.sync();
  const before = readFileSync(s.file, 'utf8');
  appendFileSync(s.tx('s1'), owner(B) + at('2026-12-21T11:00:00Z'));
  const lost = new Error('lost lock');
  await assert.rejects(s.sync({ now: NOW + 1, beforeWrite: () => { throw lost; } }), (e) => e === lost);
  assert.equal(readFileSync(s.file, 'utf8'), before);
  assert.deepEqual(readdirSync(path.dirname(s.file)).filter((n) => n.endsWith('.tmp')), []);
});

test('a cache file that exists but cannot be read is not replaced by an empty cache', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  symlinkSync(s.file, s.file);   // a link to itself: each read fails with ELOOP, and a rename would replace it
  await assert.rejects(s.sync(), { code: 'ELOOP' });
  assert.ok(lstatSync(s.file).isSymbolicLink(), 'the file is not replaced');
  assert.deepEqual(s.read().sessions, {}, 'a reader gets an empty cache');
});

test('a projects folder that cannot be read marks no session as missing', async () => {
  const s = cacheSetup(['s1']);
  rmSync(s.projectsDir, { recursive: true });
  writeFileSync(s.projectsDir, 'x');
  await assert.rejects(s.sync(), { code: 'ENOTDIR' });
  assert.equal(existsSync(s.file), false);
});

test('the cache file is not written when nothing changed', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  await s.sync();
  const m = statSync(s.file).mtimeMs, text = readFileSync(s.file, 'utf8');
  await new Promise((r) => setTimeout(r, 20));
  await s.sync();
  assert.equal(statSync(s.file).mtimeMs, m);
  assert.equal(readFileSync(s.file, 'utf8'), text);
});

test('covered: a turn after covered is null until a later read covers it, also with a switch not read yet', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  await s.sync({ now: T('2026-12-21T10:05:00Z') });
  const turn = { at: '2026-12-21T10:20:00Z' };
  assert.equal(chatAccount(s.read().sessions.s1, turn), null);
  appendFileSync(s.tx('s1'), owner(B) + at('2026-12-21T10:10:00Z') + at('2026-12-21T10:19:00Z'));
  await s.sync({ now: T('2026-12-21T10:25:00Z') });
  assert.equal(chatAccount(s.read().sessions.s1, turn), B);
});

test('covered: a file that ends with a switch keeps covered at the last time stamp until its time stamp line comes', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z') + owner(B));
  await s.sync({ now: T('2026-12-21T10:05:00Z') });
  let e = s.read().sessions.s1;
  assert.equal(e.covered, T('2026-12-21T10:00:00Z'));
  assert.equal(e.state.pending, B);
  // an unchanged file with a pending switch: covered stays
  await s.sync({ now: T('2026-12-21T10:06:00Z') });
  assert.equal(s.read().sessions.s1.covered, T('2026-12-21T10:00:00Z'));
  appendFileSync(s.tx('s1'), at('2026-12-21T10:07:00Z'));
  await s.sync({ now: T('2026-12-21T10:08:00Z') });
  e = s.read().sessions.s1;
  assert.equal(e.covered, T('2026-12-21T10:08:00Z'));
  assert.equal(chatAccount(e, { at: '2026-12-21T10:07:30Z' }), B);
});

test('covered: an unchanged, fully read file moves covered to the next call', async () => {
  const s = cacheSetup(['s1']);
  writeFileSync(s.tx('s1'), owner(A) + at('2026-12-21T10:00:00Z'));
  await s.sync({ now: T('2026-12-21T10:00:01Z') });
  // the turn ends a moment after the last transcript write
  const turn = { at: '2026-12-21T10:00:02Z' };
  assert.equal(chatAccount(s.read().sessions.s1, turn), null);
  await s.sync({ now: T('2026-12-21T10:00:30Z') });
  assert.equal(s.read().sessions.s1.covered, T('2026-12-21T10:00:30Z'));
  assert.equal(chatAccount(s.read().sessions.s1, turn), A);
});
