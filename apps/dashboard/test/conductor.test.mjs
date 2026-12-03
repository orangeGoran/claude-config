// Tests of the conductor: the pure helpers of apps/dashboard/conductor.mjs, and the server delivery,
// the routes and dash.mjs against a real server with a fake claude and a fake gh.
//
//   node --test apps/dashboard/test/conductor.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import {
  readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, realpathSync, readdirSync, unlinkSync, watch,
} from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONDUCTOR_SLUG, FRESH_AT_DEFAULT, MESSAGE_MAX, SAVE_NOTES_TEXT,
  conductorSettings, needsFresh, eventLine, batchText, introText, readLines, moveLines, noteEdit, writeIfUnchanged, addNote, noteRecover,
} from '../conductor.mjs';

// ---------- pure helpers ----------

test('conductor.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('../conductor.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
  assert.equal(CONDUCTOR_SLUG, 'conductor');
  assert.match(SAVE_NOTES_TEXT, /dash note/);
});

test('conductorSettings: defaults, kept values and bad values', () => {
  const off = { on: false, freshAtTokens: FRESH_AT_DEFAULT, gen: 0 };
  for (const raw of [undefined, null, {}, { on: 'yes' }, 'x']) assert.deepEqual(conductorSettings(raw), off, JSON.stringify(raw));
  assert.equal(conductorSettings({ gen: 3 }).gen, 3);
  assert.equal(conductorSettings({ gen: -1 }).gen, 0);
  assert.equal(conductorSettings({ gen: 1.5 }).gen, 0);
  assert.deepEqual(conductorSettings({ on: true, freshAtTokens: 300000 }), { on: true, freshAtTokens: 300000, gen: 0 });
  for (const f of [49999, 1000001, 2.5, '200000']) assert.equal(conductorSettings({ freshAtTokens: f }).freshAtTokens, 200000, String(f));
  assert.equal(conductorSettings({ freshAtTokens: 50000 }).freshAtTokens, 50000);
  assert.equal(conductorSettings({ freshAtTokens: 1000000 }).freshAtTokens, 1000000);
});

test('needsFresh: the limit and the growth rule', () => {
  assert.equal(needsFresh(200000, 200000, 150000), true);
  assert.equal(needsFresh(199999, 200000, 0), false);
  assert.equal(needsFresh(210000, 200000, 195000), false);
  assert.equal(needsFresh(215000, 200000, 195000), true);
  assert.equal(needsFresh(undefined, 200000, 0), false);
  assert.equal(needsFresh(NaN, 200000, 0), false);
  assert.equal(needsFresh(200000, 200000, undefined), true);
  assert.equal(needsFresh(200000, 200000, null), true);
});

// a local time, so the HH:MM of the line is known in any time zone
const at = (h, m) => new Date(2026, 10, 29, h, m).toISOString();

test('eventLine: one line per event type', () => {
  const base = { at: at(14, 0), project: 'acme-api' };
  const cases = [
    [{ type: 'pr-opened', number: 7, title: 'Invoice export' }, '14:00 acme-api PR #7 opened: Invoice export'],
    [{ type: 'pr-closed', number: 7, title: 'Invoice export' }, '14:00 acme-api PR #7 closed: Invoice export'],
    [{ type: 'pr-merged', number: 7, title: 'Invoice export' }, '14:00 acme-api PR #7 merged: Invoice export'],
    [{ type: 'pr-merged', number: 7, title: 'Invoice export', pull: 'pulled main' }, '14:00 acme-api PR #7 merged: Invoice export (pull: pulled main)'],
    [{ type: 'run-outcome', slug: 'a-b', outcome: 'needs-you', previous: 'running' }, '14:00 acme-api plan a-b: needs-you (was running)'],
    [{ type: 'wait-met', slug: 'a-b' }, '14:00 acme-api plan a-b: Waits for met'],
    [{ type: 'wait-reset', slug: 'alpha', was: ['x'], conditions: ['y'] }, '14:00 acme-api plan alpha: Waits for changed, checked again'],
    [{ type: 'wait-error', slug: 'a-b', reason: 'unknown plan' }, '14:00 acme-api plan a-b: Waits for error: unknown plan'],
    [{ type: 'auto-launch', slug: 'a-b', mode: 'pr' }, '14:00 acme-api plan a-b started by itself (pr)'],
    [{ type: 'auto-launch-failed', slug: 'a-b', output: 'SKIP: busy' }, '14:00 acme-api plan a-b did not start: SKIP: busy'],
    [{ type: 'submodule-behind', path: 'contracts', pin: 'aaa1111', tip: 'bbb2222' }, '14:00 acme-api submodule contracts is behind: pin aaa1111, upstream tip bbb2222'],
    [{ type: 'submodule-error', path: 'contracts', reason: 'not initialized' }, '14:00 acme-api submodule contracts: not initialized'],
    [{ type: 'upgrade-stale', number: 333, prHash: 'fd64aab7de8d5137', hash: 'c17f8d6bae708870' },
      '14:00 acme-api upgrade PR #333 is stale: the templates or the answers changed (fd64aab7 → c17f8d6b), start the upgrade again'],
    [{ type: 'triage-ticket', number: 3 }, '14:00 acme-api triage-ticket'],
  ];
  for (const [e, want] of cases) assert.equal(eventLine({ ...base, ...e }), want, e.type);
});

test('eventLine: values are cut to 200 characters and have no line ends', () => {
  const l = eventLine({ at: at(9, 5), project: 'acme-api', type: 'pr-merged', number: 1, title: 'a\nb\r\nc' });
  assert.equal(l, '09:05 acme-api PR #1 merged: a b c');
  const long = eventLine({ at: at(9, 5), project: 'acme-api', type: 'pr-opened', number: 1, title: 'x'.repeat(300) });
  assert.ok(long.endsWith(': ' + 'x'.repeat(200)));
  const big = 'y'.repeat(300);
  for (const type of ['pr-merged', 'run-outcome', 'wait-error', 'auto-launch-failed', 'submodule-behind', 'submodule-error', 'upgrade-stale', big]) {
    const e = { at: at(9, 5), type, project: big, number: big, title: big, pull: big, slug: big, outcome: big, previous: big,
      reason: big, mode: big, output: big, path: big, pin: big, tip: big, prHash: big, hash: big };
    const line = eventLine(e);
    assert.ok(line.length <= 1200, type.slice(0, 20) + ': ' + line.length);
    assert.doesNotMatch(line, /\n/);
  }
});

const merged = (n, title = 'Title ' + n) => ({ at: at(14, 0), project: 'acme-api', type: 'pr-merged', number: n, title });

test('batchText: a small batch, no events, and the room', () => {
  const two = batchText([merged(7), merged(8)]);
  assert.equal(two.sent, 2);
  assert.equal(two.text, 'Events since 14:00:\n- 14:00 acme-api PR #7 merged: Title 7\n- 14:00 acme-api PR #8 merged: Title 8');
  assert.deepEqual(batchText([]), { text: '', sent: 0 });
  assert.deepEqual(batchText(undefined), { text: '', sent: 0 });

  const many = Array.from({ length: 200 }, (_, i) => merged(i + 1, 't'.repeat(200)));
  const r = batchText(many, { room: MESSAGE_MAX });
  assert.ok(r.text.length <= MESSAGE_MAX, String(r.text.length));
  assert.ok(r.sent > 0 && r.sent < 200);
  const lines = r.text.split('\n');
  const eventLines = lines.slice(1, -1);
  assert.equal(eventLines.length, r.sent);
  eventLines.forEach((l, i) => assert.equal(l, '- ' + eventLine(many[i])));
  assert.equal(lines.at(-1), '- … and ' + (200 - r.sent) + ' more events wait for the next message');

  const one = batchText([merged(1, 'z'.repeat(300))], { room: 100 });
  assert.equal(one.sent, 1);
  assert.ok(one.text.length <= 100, String(one.text.length));
  assert.ok(one.text.endsWith('…'));
});

test('batchText: a first line that is too long is cut, and the rest is counted', () => {
  const r = batchText([merged(1, 'z'.repeat(300)), merged(2)], { room: 150 });
  assert.equal(r.sent, 1);
  assert.ok(r.text.length <= 150, String(r.text.length));
  assert.match(r.text, /…\n- … and 1 more events wait for the next message$/);
});

test('introText: names the group, the projects and the commands', () => {
  const dashCmd = 'node /x/apps/dashboard/dash.mjs --port 4911';
  const t = introText({ group: 'acme', projects: ['acme-api', 'acme-web'], dashCmd });
  for (const s of ['acme', 'acme-api', 'acme-web', dashCmd, 'ledger acme', 'events acme', 'plan <project> <slug>', 'note acme',
    'dash note', 'do not launch', 'not a new event'])
    assert.ok(t.includes(s), s);
  const projects = Array.from({ length: 30 }, (_, i) => String(i).padStart(2, '0') + 'p'.repeat(38));
  const longCmd = 'node /' + 'd'.repeat(200) + '/apps/dashboard/dash.mjs --port 4911';
  const big = introText({ group: 'acme', projects, dashCmd: longCmd });
  for (const p of projects.slice(0, 20)) assert.ok(big.includes(p));
  for (const p of projects.slice(20)) assert.ok(!big.includes(p));
  assert.ok(big.includes('and 10 more'));
  assert.ok(big.length < 2000, String(big.length));
});

test('noteEdit: append, insert before the next heading, fences, and a missing heading', () => {
  const line = '- 2026-11-29 14:00 Ticket 41 waits';
  assert.deepEqual(noteEdit('# Ledger: acme\n\n## Goals\n\n## Holds\n\n## Notes\n', line), { append: true });
  const mid = noteEdit('# L\n\n## Notes\n\n- old\n\n## Later\n\nx\n', line);
  assert.equal(mid.append, false);
  assert.equal(mid.text, '# L\n\n## Notes\n\n- old\n' + line + '\n\n## Later\n\nx\n');
  const empty = noteEdit('## Notes\n## Later\n', line);
  assert.equal(empty.text, '## Notes\n\n' + line + '\n\n## Later\n');
  assert.deepEqual(noteEdit('## Notes\n\n```\n## Later\n```\n', line), { append: true });
  const none = noteEdit('# L\n\n## Goals\n\nx', line);
  assert.equal(none.text, '# L\n\n## Goals\n\nx\n\n## Notes\n\n' + line + '\n');
});

// an in-memory file API; `failAt` makes the n-th write throw (a crash between two writes)
const memIo = (files = {}, failAt = 0) => {
  let writes = 0;
  return {
    files,
    read: (f) => files[f] ?? '',
    write: (f, t) => { if (++writes === failAt) throw new Error('crash'); files[f] = t; },
    remove: (f) => { delete files[f]; },
    rename: (from, to) => { files[to] = files[from]; delete files[from]; },
    append: (f, t) => { files[f] = (files[f] ?? '') + t; },
    // a hard link fails when the target exists (EEXIST), as link(2) does
    link: (from, to) => { if (to in files) throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' }); files[to] = files[from]; },
    stat: (f) => (f in files ? { size: files[f].length, mtimeMs: 1 } : null),
  };
};
const jl = (...xs) => xs.map((x) => JSON.stringify(x) + '\n').join('');

test('writeIfUnchanged: writes only with the same stamp', () => {
  const io = memIo({ f: 'old' });
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1 }, 'new'), true);
  assert.equal(io.files.f, 'new');
  assert.equal(writeIfUnchanged(io, 'f', { size: 9, mtimeMs: 1 }, 'other'), false);
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 2 }, 'other'), false);
  assert.equal(io.files.f, 'new');
  assert.deepEqual(Object.keys(io.files), ['f'], 'no temporary file is left');
});

test('writeIfUnchanged: an edit made while the temporary file is written is kept', () => {
  const io = memIo({ f: 'old' });
  const write = io.write;
  // another writer changes f right after the temporary file is written, before the rename
  io.write = (file, t) => { write(file, t); if (file !== 'f') io.files.f = 'edited by the owner'; };
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1 }, 'with the note'), false);
  assert.equal(io.files.f, 'edited by the owner');
  assert.deepEqual(Object.keys(io.files), ['f'], 'the temporary file is removed');
});

test('addNote: appends under a last Notes heading, inserts before the next heading, and gives 409 for an edit made at the same time', () => {
  const io = memIo({ f: '# Ledger\n\n## Notes\n' });
  assert.deepEqual(addNote(io, 'f', '- one'), { code: 200 });
  assert.equal(io.files.f, '# Ledger\n\n## Notes\n- one\n');
  io.files.f = '## Notes\n\n- one\n\n## Rules\n\n- r\n';
  assert.deepEqual(addNote(io, 'f', '- two'), { code: 200 });
  assert.equal(io.files.f, '## Notes\n\n- one\n- two\n\n## Rules\n\n- r\n');
  // the owner saves the ledger while the note is written: the route answers 409, and the owner's edit stays
  const write = io.write;
  io.write = (file, t) => { write(file, t); if (file !== 'f') io.files.f = 'saved by the owner'; };
  assert.deepEqual(addNote(io, 'f', '- three'), { code: 409, error: 'ledger changed, try again' });
  assert.equal(io.files.f, 'saved by the owner');
  assert.deepEqual(Object.keys(io.files), ['f']);
});

test('writeIfUnchanged: a new file that an editor saves while the old one is moved aside stays', () => {
  const io = memIo({ f: 'old' });
  const rename = io.rename;
  // the editor saves (a new f) right after the old file is moved aside
  io.rename = (from, to) => { rename(from, to); if (from === 'f') io.files.f = 'saved by the editor'; };
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1 }, 'with the note'), false);
  assert.equal(io.files.f, 'saved by the editor');
  assert.deepEqual(Object.keys(io.files), ['f'], 'no temporary or moved file is left');
});

test('writeIfUnchanged: a write into the moved file after the first check wins over the note', () => {
  const io = memIo({ f: 'old' });
  const link = io.link;
  // an editor that keeps the file open writes into it while the new file is put in place
  io.link = (from, to) => { link(from, to); if (from === 'f.note-tmp') io.files['f.note-old'] = 'kept open, saved'; };
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1 }, 'with the note'), false);
  assert.equal(io.files.f, 'kept open, saved');
  assert.deepEqual(Object.keys(io.files), ['f']);
});

test('writeIfUnchanged: an inode change with the same size and time counts as a change', () => {
  const io = memIo({ f: 'old' });
  io.stat = (f) => (f in io.files ? { size: io.files[f].length, mtimeMs: 1, ino: 2 } : null);
  assert.equal(writeIfUnchanged(io, 'f', { size: 3, mtimeMs: 1, ino: 1 }, 'new'), false);
  assert.equal(io.files.f, 'old');
});

test('noteRecover: a ledger moved aside by a write that never ended comes back', () => {
  const io = memIo({ 'f.note-old': 'the ledger' });
  noteRecover(io, 'f');
  assert.deepEqual(io.files, { f: 'the ledger' });
  const io2 = memIo({ f: 'newer', 'f.note-old': 'older' });
  noteRecover(io2, 'f');
  assert.equal(io2.files.f, 'newer', 'an existing ledger is never replaced');
});

test('readLines and moveLines: moves, front, all, bad lines', () => {
  const io = memIo({ q: jl({ n: 1 }, { n: 2 }, { n: 3 }) });
  assert.equal(moveLines(io, 'q', 's', 2), 2);
  assert.deepEqual(readLines(io, 's'), [{ n: 1 }, { n: 2 }]);
  assert.deepEqual(readLines(io, 'q'), [{ n: 3 }]);
  assert.equal(moveLines(io, 's', 'q', Infinity, { front: true }), 2);
  assert.deepEqual(readLines(io, 'q'), [{ n: 1 }, { n: 2 }, { n: 3 }]);
  assert.equal('s' in io.files, false);
  assert.equal(moveLines(io, 's', 'q', Infinity), 0);
  io.files.b = '{"n":1}\nnot json\n\n{"n":2}\n';
  assert.deepEqual(readLines(io, 'b'), [{ n: 1 }, { n: 2 }]);
  assert.deepEqual(readLines(io, 'missing'), []);
});

test('moveLines: a crash between the two writes repeats lines and never loses one', () => {
  const second = memIo({ q: jl({ n: 1 }, { n: 2 }, { n: 3 }) }, 2);
  assert.throws(() => moveLines(second, 'q', 's', 2), /crash/);
  assert.deepEqual(readLines(second, 's'), [{ n: 1 }, { n: 2 }]);
  assert.deepEqual(readLines(second, 'q'), [{ n: 1 }, { n: 2 }, { n: 3 }]);
  const first = memIo({ q: jl({ n: 1 }), s: jl({ n: 0 }) }, 1);
  assert.throws(() => moveLines(first, 'q', 's', 1), /crash/);
  assert.deepEqual(readLines(first, 's'), [{ n: 0 }]);
  assert.deepEqual(readLines(first, 'q'), [{ n: 1 }]);
});

// ---------- end to end: a real server, a fake gh and a fake claude ----------
// Every server runs with a throwaway HOME, throwaway repos and made-up groups (cd-*), so GitHub, the real
// registry and a real claude are never touched. Each test has its own group, so the tests do not share a chat.

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(APP, 'server.mjs'), DASH = path.join(APP, 'dash.mjs');
const DASH_REPO = path.resolve(APP, '..', '..');
const DASH_RULE = 'Bash(node ' + DASH_REPO + '/apps/dashboard/dash.mjs:*)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the most a test waits for a server or a state: a busy machine (several runs of npm test at once) can take
// more than 15 s; a wait ends as soon as its condition is true, so a passing test does not wait longer
const WAIT_MS = 60000;
const TICK = 1000;
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// a stand-in for gh: the PR list of a repo (the folder name of its cwd) from FAKE_GH_DIR/<repo>/list.json
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2);
const dir = path.join(process.env.FAKE_GH_DIR, path.basename(process.cwd()));
fs.mkdirSync(dir, { recursive: true });
const read = (n, d) => fs.existsSync(path.join(dir, n)) ? fs.readFileSync(path.join(dir, n), 'utf8') : d;
if (a[0] === 'api' && /\\/pulls\\?/.test(a[1])) {
  const rows = JSON.parse(read('list.json', '[]'));
  const page = +((a[1].match(/[?&]page=(\\d+)/) || [])[1] || 1);
  process.stdout.write(JSON.stringify(rows.slice((page - 1) * 100, page * 100)));
} else if (a[0] === 'api' && /\\/pulls\\/\\d+$/.test(a[1])) {
  const n = a[1].match(/(\\d+)$/)[1];
  process.stdout.write(read('pr-' + n + '.json', JSON.stringify({ merged_at: null, baseRefName: 'main', headRefName: 'auto/x' })));
} else if (a[0] === 'api' && /\\/issues\\?/.test(a[1])) process.stdout.write('{"full":false,"items":[]}');
else process.stdout.write('{}');
`;
// a stand-in for claude in stream-json mode. Its folder is FAKE_CLAUDE_DIR/<the folder name of its cwd> (the group).
// It logs its argv and cwd at start, each user text and each control request to log.jsonl. Each start has its own
// session id (ses-<n>, or the --resume id). Marker files in its folder change what it does:
//   hold           a turn ends only when the file is removed, or on an interrupt; a message in the turn joins it
//   hold-own       the same, and a message that came during the turn gets a turn of its own 500 ms after the result
//   fail-next      the next result is error_during_execution (the file is removed)
//   good-on-stop   an interrupt ends the turn with a good result
//   deaf-stop      an interrupt is answered, but the turn goes on
//   late-init      a turn says its session id (and starts) only 1.5 s after its first message
//   exit-at-start  claude exits at once
//   slow-context   get_context_usage answers after 2 s
//   ctx.txt        the totalTokens of get_context_usage (default 1000)
const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const dir = path.join(process.env.FAKE_CLAUDE_DIR, path.basename(process.cwd()));
fs.mkdirSync(dir, { recursive: true });
const f = (n) => path.join(dir, n), has = (n) => fs.existsSync(f(n));
const log = (o) => fs.appendFileSync(f('log.jsonl'), JSON.stringify(o) + '\\n');
const a = process.argv.slice(2);
log({ start: a, cwd: process.cwd() });
if (has('exit-at-start')) process.exit(3);
const ri = a.indexOf('--resume');
let sid;
if (ri >= 0 && !a.includes('--fork-session')) sid = a[ri + 1];
else { const n = (has('count') ? +fs.readFileSync(f('count'), 'utf8') : 0) + 1; fs.writeFileSync(f('count'), String(n)); sid = 'ses-' + n; }
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
const ctx = () => +(has('ctx.txt') ? fs.readFileSync(f('ctx.txt'), 'utf8').trim() : '1000') || 1000;
let turn = null, seq = 0;
const endTurn = (ok) => {
  const t = turn;
  if (!t) return;
  clearInterval(t.timer);
  turn = null;
  let sub = ok ? 'success' : 'error_during_execution';
  if (has('fail-next')) { try { fs.unlinkSync(f('fail-next')); } catch {} sub = 'error_during_execution'; }
  out({ type: 'result', subtype: sub, is_error: sub !== 'success', session_id: sid, total_cost_usd: 0 });
  if (t.own && t.later) setTimeout(() => { if (!turn) startTurn(); }, 500);
};
const startTurn = () => {
  turn = { own: has('hold-own'), later: false, timer: null };
  if (has('late-init')) return setTimeout(turnLines, 1500);
  turnLines();
};
const turnLines = () => {
  out({ type: 'system', subtype: 'init', session_id: sid, permissionMode: 'default' });
  out({ type: 'stream_event', session_id: sid, parent_tool_use_id: null, event: { type: 'message_start' } });
  out({ type: 'assistant', session_id: sid, parent_tool_use_id: null, message: { id: 'm' + (++seq), role: 'assistant', content: [{ type: 'text', text: 'ok ' + seq }] } });
  if (!has('hold') && !has('hold-own')) return endTurn(true);
  turn.timer = setInterval(() => { if (!has('hold') && !has('hold-own')) endTurn(true); }, 100);
};
const handle = (j) => {
  if (j.type === 'control_request') {
    const r = j.request || {};
    log({ control: r.subtype, mode: r.mode, model: r.model });
    const answer = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: j.request_id, response } });
    if (r.subtype === 'get_context_usage') {
      const go = () => answer({ totalTokens: ctx(), maxTokens: 1000000 });
      return has('slow-context') ? setTimeout(go, 2000) : go();
    }
    if (r.subtype === 'interrupt') { answer({}); return has('deaf-stop') ? undefined : endTurn(has('good-on-stop')); }
    return answer(r.subtype === 'initialize' ? { commands: [], models: [] } : {});
  }
  if (j.type === 'user') {
    log({ user: (j.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\\n') });
    if (turn) { if (turn.own) turn.later = true; return; }
    startTurn();
  }
};
let buf = '';
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) handle(JSON.parse(l)); } });
process.stdin.on('end', () => process.exit(0));
`;

let tmp, bin, ghDir, claudeDir, home, port, server;
const servers = [];   // every server this file started, for after()
const homes = [];     // every HOME this file used, for after(): the relays of its chats

const envFor = (h, p, extra = {}) => ({
  ...process.env, HOME: h, DASH_PORT: String(p), QA_REPORTS_PORT: '0', QA_HOME: '',
  CLAUDE_TMP: path.join(tmp, 'claude-tmp'), DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', SCOUT_NO_NOTIFY: '1',
  PATH: bin + ':' + process.env.PATH, FAKE_GH_DIR: ghDir, FAKE_CLAUDE_DIR: claudeDir, DASH_WATCH_MS: String(TICK),
  DASH_NO_NOTIFY: '1', DASH_NOTIFIER: '', DASH_STATE_CACHE_MS: '0', ...extra,
});
// starts a server and waits until it answers; out() is what it printed
const startServer = async (env) => {
  const child = spawn(process.execPath, [SCRIPT], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  child.stdout.on('data', (c) => (text += c));
  child.stderr.on('data', (c) => (text += c));
  child.out = () => text;
  servers.push(child);
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode != null) throw new Error('server exited: ' + text);
    try { if ((await fetch(`http://127.0.0.1:${env.DASH_PORT}/api/state`)).ok) return child; } catch {}
    await sleep(100);
  }
  child.kill('SIGKILL');
  throw new Error('server never came up: ' + text);
};
const stop = async (child) => {
  // a killed child has a signalCode and no exitCode: it is stopped already
  if (!child || child.exitCode != null || child.signalCode != null) return;
  child.kill('SIGKILL');
  await new Promise((r) => child.once('exit', r));
};
const until = async (fn, what, ms = WAIT_MS) => {
  const deadline = Date.now() + ms;
  let last;
  while (Date.now() < deadline) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(150);
  }
  throw new Error('timed out waiting for ' + what + (last instanceof Error ? ': ' + last.message : ''));
};
const newHome = (name) => {
  const h = path.join(tmp, name);
  mkdirSync(path.join(h, '.claude'), { recursive: true });
  writeFileSync(path.join(h, '.claude', 'pipeline-projects.json'), JSON.stringify({ projects: [] }));
  homes.push(h);
  return h;
};
const register = (entries, h = home) => {
  const f = path.join(h, '.claude', 'pipeline-projects.json');
  const old = JSON.parse(readFileSync(f, 'utf8')).projects;
  writeFileSync(f, JSON.stringify({ projects: [...old, ...entries] }));
};
const prRow = (n, state) => ({
  number: n, state, isDraft: false, title: 'Change ' + n, url: 'https://example.test/pull/' + n,
  headRefName: 'auto/pr-' + n, headRefOid: 'a'.repeat(40), baseRefName: 'main', baseRefOid: 'b'.repeat(40),
  mergedAt: state === 'MERGED' ? new Date().toISOString() : null, createdAt: new Date(Date.now() - 86400000).toISOString(),
  updatedAt: new Date().toISOString(),
});
const setPrs = (name, rows) => {
  const d = path.join(ghDir, name);
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, 'list.json'), JSON.stringify(rows));
  for (const r of rows) writeFileSync(path.join(d, 'pr-' + r.number + '.json'),
    JSON.stringify({ merged_at: r.mergedAt, baseRefName: r.baseRefName, headRefName: r.headRefName }));
};
const call = async (p, pathname, { method = 'GET', body, headers = {} } = {}) => {
  const r = await fetch(`http://127.0.0.1:${p}${pathname}`, method === 'GET' ? { headers }
    : { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const t = await r.text();
  let j = t;
  try { j = JSON.parse(t); } catch {}
  return { status: r.status, body: j };
};
const groupDir = (g, h = home) => path.join(h, '.claude', 'pipeline-dashboard', 'groups', g);
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const lineCount = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).length : 0);
// the relays of the chats of a group (or of every chat) of a server: their socket paths, from the chat meta files
const relaySocks = (h, p, g = null) => {
  const d = path.join(h, '.claude', 'pipeline-dashboard', 'chats', String(p));
  const out = [];
  for (const f of existsSync(d) ? readdirSync(d) : []) {
    const m = readJson(path.join(d, f));
    if (m && m.sock && (!g || m.project === 'group:' + g)) out.push(m.sock);
  }
  return out;
};
// ends a relay as the dashboard does: {"relay":"kill"} to its socket (never a process name)
const killRelay = (sock) => new Promise((resolve) => {
  const s = net.connect(sock);
  s.on('connect', () => { s.write('{"relay":"kill"}\n'); setTimeout(() => { s.destroy(); resolve(); }, 300); });
  s.on('error', () => resolve());
});

/**
 * A made-up group `g` with two repos `<g>-api` and `<g>-web` in the HOME `h` of the server on port `p`.
 * `<g>-api` has the open PRs 1 to 30. merge(n, …) merges them in one write and waits for the events.
 */
const world = async (g, { h = home, p = port, plans = {} } = {}) => {
  const api = g + '-api', web = g + '-web';
  const rows = Array.from({ length: 30 }, (_, i) => prRow(i + 1, 'OPEN'));
  for (const name of [api, web]) {
    const root = path.join(tmp, 'repos', name);
    mkdirSync(path.join(root, '.plans'), { recursive: true });
    if (name === api) for (const [slug, text] of Object.entries(plans)) writeFileSync(path.join(root, '.plans', slug + '.md'), text);
    setPrs(name, name === api ? rows : []);
  }
  register([{ name: api, root: path.join(tmp, 'repos', api), group: g }, { name: web, root: path.join(tmp, 'repos', web), group: g }], h);
  const watch = path.join(h, '.claude', 'pipeline-dashboard', 'state', api, 'watch.json');
  await until(() => readJson(watch)?.prs, 'the first tick of ' + api);
  const cdir = path.join(claudeDir, g);
  mkdirSync(cdir, { recursive: true });
  const log = () => (existsSync(path.join(cdir, 'log.jsonl')) ? readFileSync(path.join(cdir, 'log.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const w = {
    g, api, web, cdir, log,
    starts: () => log().filter((x) => x.start),
    users: () => log().filter((x) => x.user != null).map((x) => x.user),
    mark: (name, on = true, text = '') => { if (on) writeFileSync(path.join(cdir, name), text); else rmSync(path.join(cdir, name), { force: true }); },
    merge: async (...ns) => {
      for (const n of ns) rows[n - 1] = prRow(n, 'MERGED');
      setPrs(api, rows);
      await until(async () => {
        const ev = (await call(p, '/api/events?project=' + api + '&limit=1000')).body.events;
        return ns.every((n) => ev.some((e) => e.type === 'pr-merged' && e.number === n));
      }, 'the pr-merged events of ' + ns.join(', '), 40000);
    },
    cond: async () => (await call(p, '/api/ledger?group=' + g)).body.conductor,
    chat: async () => (await call(p, '/api/chat?group=' + g + '&slug=conductor')).body,
    ask: () => readJson(path.join(groupDir(g, h), 'ask', 'conductor.json')) || {},
    send: (text, extra = {}) => call(p, '/api/chat/send', { method: 'POST', body: { group: g, slug: 'conductor', text, ...extra } }),
    on: (on, extra = {}) => call(p, '/api/conductor', { method: 'POST', body: { group: g, on, ...extra } }),
    queue: () => path.join(groupDir(g, h), 'conductor-queue.jsonl'),
    sending: () => path.join(groupDir(g, h), 'conductor-sending.jsonl'),
    idle: async () => until(async () => { const c = await w.chat(); return c.live && !c.busy; }, 'an idle open chat of ' + g),
    end: async () => {
      for (const s of relaySocks(h, p, g)) await killRelay(s);
      await until(async () => !(await w.chat()).live, 'the end of the chat of ' + g);
    },
    batches: (n) => w.users().filter((u) => u.includes('PR #' + n + ' merged')),
  };
  return w;
};

before(async () => {
  tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'conductor-test-')));
  bin = path.join(tmp, 'bin');
  ghDir = path.join(tmp, 'gh');
  claudeDir = path.join(tmp, 'claude');
  mkdirSync(bin, { recursive: true });
  writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  writeFileSync(path.join(bin, 'claude'), FAKE_CLAUDE, { mode: 0o755 });
  writeFileSync(path.join(bin, 'code'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  home = newHome('home');
  port = await freePort();
  server = await startServer(envFor(home, port));
});

after(async () => {
  for (const c of servers) await stop(c);
  // chats outlive the server on purpose (chat-relay.mjs): end the relays this file left, through their sockets
  for (const h of homes) {
    const d = path.join(h, '.claude', 'pipeline-dashboard', 'chats');
    for (const p of existsSync(d) ? readdirSync(d) : []) for (const s of relaySocks(h, p)) await killRelay(s);
  }
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

test('e2e: the conductor is off by default: no queue, no chat', async () => {
  const w = await world('cd-off');
  // the end of each tick removes a queue of a conductor that is off: watch the folder, so a queue file that lived
  // only for a moment is seen too
  mkdirSync(groupDir(w.g), { recursive: true });
  const seenFiles = new Set();
  const watcher = watch(groupDir(w.g), (ev, name) => { if (name) seenFiles.add(String(name)); });
  try {
    await w.merge(7);
    await sleep(3 * TICK + 500);
  } finally { watcher.close(); }
  const ev = readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'state', w.api, 'events.jsonl'), 'utf8');
  assert.match(ev, /"type":"pr-merged"/);
  assert.equal(existsSync(w.queue()), false);
  assert.ok(![...seenFiles].some((n) => n.startsWith('conductor-queue')), 'no queue file was written: ' + [...seenFiles].join(', '));
  assert.deepEqual(w.log(), []);
  const c = await w.cond();
  assert.deepEqual({ on: c.on, freshAtTokens: c.freshAtTokens, queued: c.queued, sending: c.sending, paused: c.paused, live: c.live },
    { on: false, freshAtTokens: 200000, queued: 0, sending: 0, paused: false, live: false });
});

test('e2e: an owner message first starts the conductor in the group folder, with the intro', async () => {
  const w = await world('cd-first');
  const r = await w.send('hello');
  assert.deepEqual(r.body, { ok: true });
  await w.idle();
  const starts = w.starts();
  assert.equal(starts.length, 1);
  assert.equal(starts[0].cwd, realpathSync(groupDir(w.g)));
  assert.ok(!starts[0].start.includes('--resume'), 'a new session');
  assert.deepEqual(starts[0].start.slice(starts[0].start.indexOf('--allowedTools') + 1), [DASH_RULE]);
  const [msg] = w.users();
  assert.match(msg, /^You are the conductor of the project group cd-first\./);
  assert.ok(msg.endsWith('\n\nhello'));
  assert.ok(msg.includes('--port ' + port));
  assert.equal(w.ask().root, true);
  assert.equal(w.ask().current.id, 'ses-1');
});

test('e2e: on, the wake-up of a stopped chat, and one batch for two events', async () => {
  const w = await world('cd-wake');
  await w.send('hello');
  await w.idle();
  const r = await w.on(true);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, conductor: { on: true, freshAtTokens: 200000 } });
  await w.end();
  await w.merge(3, 4);
  const users = await until(() => w.users().length === 2 && w.users(), 'the batch');
  // the repos are no git repos, so each merge line ends with the pull note of the watcher
  assert.match(users[1], /^Events since \d\d:\d\d:\n- \d\d:\d\d cd-wake-api PR #3 merged: Change 3 \(pull: [^\n]*\)\n- \d\d:\d\d cd-wake-api PR #4 merged: Change 4 \(pull: [^\n]*\)$/);
  const starts = w.starts();
  assert.equal(starts.length, 2);
  const a = starts[1].start;
  assert.equal(a[a.indexOf('--resume') + 1], 'ses-1');
  assert.equal(a[a.indexOf('--permission-mode') + 1], 'default');
  assert.deepEqual(a.slice(a.indexOf('--allowedTools') + 1), [DASH_RULE]);
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && !existsSync(w.sending()) && c; }, 'the ack');
  const c = await w.cond();
  assert.equal(c.on, true);
  assert.equal(c.paused, false);
});

test('e2e: a busy chat gets the batch only after its turn, also with two messages in one turn', async () => {
  const w = await world('cd-busy');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.send('first');
  await w.send('second');
  await w.merge(8);
  await sleep(2 * TICK + 500);
  assert.equal(w.batches(8).length, 0, 'no batch while the turn runs');
  assert.equal((await w.cond()).queued, 1);
  w.mark('hold', false);
  await until(() => w.batches(8).length === 1, 'the batch after the turn', 8000);
  await until(async () => (await w.cond()).sending === 0, 'the ack of the batch');
});

test('e2e: a message with a turn of its own: the batch waits for the quiet time, and its own result acks it', async () => {
  const w = await world('cd-own');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold-own');
  await w.send('first');
  await w.send('second');
  await w.merge(16);
  w.mark('hold-own', false);
  await until(() => w.batches(16).length === 1, 'the batch', 10000);
  // the batch came after the second turn (the queued message's own turn)
  const users = w.users();
  assert.ok(users.indexOf('second') < users.findIndex((u) => u.includes('PR #16')));
  await until(async () => (await w.cond()).sending === 0, 'the ack');
});

test('e2e: an idle open chat gets the batch within a tick (the context answer is no conversation line)', async () => {
  const w = await world('cd-ctx');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await sleep(3500);
  const t0 = Date.now();
  await w.merge(17);
  await until(() => w.batches(17).length === 1, 'the batch', TICK + 5000);
  assert.ok(Date.now() - t0 < TICK + 5000);
});

test('e2e: a failed turn puts the batch back; it goes out again and is acked', async () => {
  const w = await world('cd-fail');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('fail-next');
  await w.merge(9);
  await until(async () => { const c = await w.cond(); return w.batches(9).length === 1 && !existsSync(path.join(w.cdir, 'fail-next')) && c.queued === 1 && c.sending === 0; },
    'the batch back in the queue');
  assert.equal(w.ask().fails, 1);
  await until(() => w.batches(9).length === 2, 'the second send', 10000);
  await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
  assert.equal(w.ask().fails, 0);
  assert.match(server.out(), /conductor cd-fail: delivery failed \(error_during_execution\)/);
});

test('e2e: 3 failed deliveries pause the conductor until the owner sends a message', async () => {
  const w = await world('cd-pause');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  for (let i = 1; i <= 3; i++) {
    w.mark('fail-next');
    if (i === 1) await w.merge(9);
    await until(() => w.ask().fails === i, 'failure ' + i, WAIT_MS);
  }
  assert.equal(w.ask().paused, true);
  assert.equal((await w.cond()).paused, true);
  await w.merge(10);
  const before = w.users().length;
  await sleep(2 * TICK + 3500);
  assert.equal(w.users().length, before, 'nothing is sent while paused');
  assert.equal((await w.cond()).queued, 2);
  await w.send('go on');
  await until(() => w.users().some((u) => u.includes('PR #9') && u.includes('PR #10') && w.users().indexOf(u) > before), 'the queued batch', 10000);
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && !c.paused; }, 'the ack');
});

test('e2e: Stop during a delivered turn puts the batch back and pauses, also when the turn ends well', async () => {
  const w = await world('cd-stop');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(5);
  await until(async () => (await w.cond()).sending === 1, 'the carried batch');
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await until(async () => { const c = await w.cond(); return c.queued === 1 && c.sending === 0 && c.paused; }, 'the batch back and paused');
  w.mark('hold', false);
  await sleep(2 * TICK + 3500);
  assert.equal(w.batches(5).length, 1, 'no new batch while paused');

  // a stop answered with a good result still pauses
  w.mark('good-on-stop');
  await w.send('go on');
  await until(async () => { const c = await w.chat(); return w.users().includes('go on') && !c.busy; }, 'the owner turn');
  w.mark('hold');
  await until(async () => (await w.cond()).sending === 1, 'the carried batch again', 10000);
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await until(async () => { const c = await w.cond(); return c.queued === 1 && c.sending === 0 && c.paused; }, 'paused after a good stop');
  w.mark('hold', false);
  w.mark('good-on-stop', false);
  await w.send('again');
  await until(async () => { const c = await w.cond(); return w.batches(5).length === 3 && c.queued === 0 && c.sending === 0 && !c.paused; }, 'a good delivery', 10000);
});

test('e2e: the switch off and on during a carried batch: the old result acks nothing', async () => {
  const w = await world('cd-gen');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(6);
  await until(async () => (await w.cond()).sending === 1, 'the carried batch');
  await w.on(false);
  await w.on(true);
  assert.equal(readJson(path.join(groupDir(w.g), 'conductor.json')).gen, 3);
  w.mark('hold', false);
  // the old result did not ack the batch: it stays in the sending file and goes out again in a new message
  await until(() => w.batches(6).length === 2, 'the batch sent again (the old result acked nothing)', 10000);
  assert.equal(w.ask().fails || 0, 0);
  assert.equal(w.ask().paused || false, false);
  await w.merge(19);
  await until(() => w.batches(19).length === 1, 'a new event at the next tick', 10000);
});

test('e2e: a Stop of a batch that the switch off dropped does not pause the next batch', async () => {
  const w = await world('cd-stopoff');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  w.mark('deaf-stop');
  await w.merge(11);
  await until(async () => (await w.cond()).sending === 1, 'the carried batch');
  // Stop marks the carried batch; the turn goes on, and the switch off drops the batch before the turn ends
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await w.on(false);
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0; }, 'the off tick');
  w.mark('hold', false);
  w.mark('deaf-stop', false);
  await w.idle();
  await w.on(true);
  await w.merge(12);
  await until(async () => { const c = await w.cond(); return w.batches(12).length === 1 && c.queued === 0 && c.sending === 0; }, 'the ack of the next batch', 10000);
  assert.equal(w.ask().paused || false, false, 'the old Stop does not pause the new batch');
  assert.equal(w.ask().fails || 0, 0);
});

test('e2e: a second message before claude says its session id does not get the intro again', async () => {
  const w = await world('cd-intro2');
  w.mark('late-init');
  await w.send('first');
  await w.send('second');
  await until(() => w.users().length === 2, 'the two messages');
  const [one, two] = w.users();
  assert.match(one, /^You are the conductor of the project group cd-intro2\./);
  assert.equal(two, 'second');
  w.mark('late-init', false);
  await w.idle();
});

test('e2e: a slash command as the first message goes alone; the next message carries the intro', async () => {
  const w = await world('cd-slash');
  await w.send('/compact');
  await w.idle();
  assert.equal(w.ask().introOwed, true);
  await w.send('hello');
  await until(() => w.users().length === 2, 'the second message');
  const [one, two] = w.users();
  assert.equal(one, '/compact', 'the slash command is the start of its message');
  assert.match(two, /^You are the conductor of the project group cd-slash\./);
  assert.ok(two.endsWith('\n\nhello'));
  await w.idle();
  assert.equal(w.ask().introOwed, false);
  await w.send('third');
  await until(() => w.users().length === 3, 'the third message');
  assert.equal(w.users()[2], 'third', 'the intro is sent once');
  await w.idle();
});

test('e2e: a throw in the chat start during a delivery counts as a failed delivery, and the batch stays queued', async () => {
  const h = newHome('home-nostart');
  const p = await freePort();
  // a file in place of the chats folder of this dashboard: chatRelayStart() throws (EEXIST) before any send
  const chatsDir = path.join(h, '.claude', 'pipeline-dashboard', 'chats');
  mkdirSync(chatsDir, { recursive: true });
  writeFileSync(path.join(chatsDir, String(p)), 'not a folder');
  const alone = await startServer(envFor(h, p));
  try {
    const w = await world('cd-nostart', { h, p });
    await w.on(true);
    await w.merge(9);
    await until(() => w.ask().fails === 1, 'one failed delivery', WAIT_MS);
    const c = await w.cond();
    assert.deepEqual({ queued: c.queued, sending: c.sending }, { queued: 1, sending: 0 });
    assert.match(alone.out(), /conductor cd-nostart: cannot send \(.*EEXIST/);
    await until(() => w.ask().paused === true, 'the pause after 3 failed deliveries', WAIT_MS);
    assert.equal(w.log().length, 0, 'no claude started');
  } finally { await stop(alone); rmSync(path.join(chatsDir, String(p)), { force: true }); }
});

test('e2e: New chat waits for the carried batch; after Stop it starts a new session with the intro', async () => {
  const w = await world('cd-new');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(20);
  await until(async () => (await w.cond()).sending === 1, 'the carried batch');
  const sendingText = readFileSync(w.sending(), 'utf8');
  let r = await call(port, '/api/chat/new', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  assert.equal(r.body.ok, false);
  assert.match(r.body.output, /still working/);
  assert.equal(readFileSync(w.sending(), 'utf8'), sendingText);
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await until(async () => (await w.cond()).paused, 'paused');
  w.mark('hold', false);
  await until(async () => !(await w.chat()).busy, 'the stop');
  r = await call(port, '/api/chat/new', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  assert.equal(r.body.ok, true);
  assert.equal(w.ask().baseUsed, null);
  const startsBefore = w.starts().length;
  await w.send('go on');
  await until(() => w.batches(20).length === 2, 'the batch in the new session', 10000);
  const s = w.starts().slice(startsBefore);
  assert.equal(s.length, 1);
  assert.ok(!s[0].start.includes('--resume'), 'a new session');
  assert.match(w.users().find((u) => u.endsWith('go on')), /^You are the conductor/);
});

test('e2e: the switch off and on during the context refresh: that delivery sends nothing', async () => {
  const w = await world('cd-slow');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await sleep(3500);
  w.mark('slow-context');
  const n0 = w.log().length;
  const refreshes = () => w.log().slice(n0).filter((x) => x.control === 'get_context_usage').length;
  await w.merge(18);
  await until(() => refreshes() >= 1, 'the refresh of the delivery', 8000);
  // during the 2 s of the answer: off and on (the running delivery holds the group, so no tick clears the queue)
  await w.on(false);
  await w.on(true);
  await until(() => w.batches(18).length === 1, 'the batch of the next delivery', WAIT_MS);
  // the delivery whose gen changed sent nothing: the batch came after a second refresh
  const log = w.log().slice(n0), at = log.findIndex((x) => x.user && x.user.includes('PR #18'));
  assert.ok(log.slice(0, at).filter((x) => x.control === 'get_context_usage').length >= 2, 'the batch came from a later delivery');
  w.mark('slow-context', false);
});

test('e2e: the delivery fields of a body are not read: an owner message stays an owner message', async () => {
  const w = await world('cd-forge');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // a paused conductor (as after 3 failures): the owner message resets it, whatever the body says
  const a = w.ask();
  writeFileSync(path.join(groupDir(w.g), 'ask', 'conductor.json'), JSON.stringify({ ...a, paused: true, fails: 3, gen: 1 }));
  const r = await w.send('x', { carry: 'batch', fromConductor: true, gen: 1 });
  assert.equal(r.body.ok, true);
  assert.equal(w.ask().paused, false);
  assert.equal(w.ask().fails, 0);
  await w.idle();
  assert.equal(w.users().at(-1), 'x');
});

test('e2e: a claude that ends at start puts the batch back, and the next tick delivers it', async () => {
  const w = await world('cd-exit');
  await w.on(true);
  w.mark('exit-at-start');
  await w.merge(11);
  await until(() => w.starts().length === 1, 'the failed start');
  w.mark('exit-at-start', false);
  await until(() => server.out().includes('conductor cd-exit: delivery failed (claude ended)'), 'the log line', 10000);
  await until(() => w.batches(11).length === 1, 'the delivery after the failed start', WAIT_MS);
  await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
});

test('e2e: a fresh session: a notes turn at the limit, then a new session with the intro and the batch', async () => {
  const w = await world('cd-fresh');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await w.merge(22);
  await until(() => w.batches(22).length === 1 && w.ask().baseUsed === 1000, 'the first measure');
  const first = w.ask().current.id;
  w.mark('ctx.txt', true, '250000');
  await sleep(3500);
  await w.merge(12);
  await until(() => w.users().includes(SAVE_NOTES_TEXT), 'the notes turn', 10000);
  await until(() => w.batches(12).length === 1, 'the batch in the new session', WAIT_MS);
  const batch = w.batches(12)[0];
  assert.match(batch, /^You are the conductor/);
  const last = w.starts().at(-1).start;
  assert.ok(!last.includes('--resume'), 'a new session');
  await until(() => w.ask().current && w.ask().current.id !== first, 'the new session id');
  assert.deepEqual(w.ask().own, [w.ask().current.id]);
  assert.equal(w.ask().notes ?? null, null);
  assert.ok(w.users().indexOf(SAVE_NOTES_TEXT) < w.users().indexOf(batch));
  w.mark('ctx.txt', true, '1000');
});

test('e2e: Stop during the notes turn pauses the delivery; it is no failed notes turn and starts no fresh session', async () => {
  const w = await world('cd-notesstop');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await w.merge(13);
  await until(() => w.batches(13).length === 1 && w.ask().baseUsed === 1000, 'the first measure');
  const first = w.ask().current.id;
  w.mark('ctx.txt', true, '250000');
  await sleep(3500);
  w.mark('hold');
  await w.merge(14);
  await until(() => w.users().includes(SAVE_NOTES_TEXT), 'the notes turn', 10000);
  await call(port, '/api/chat/stop', { method: 'POST', body: { group: w.g, slug: 'conductor' } });
  await until(() => w.ask().paused === true, 'the pause after the Stop');
  w.mark('hold', false);
  await sleep(2 * TICK + 3500);
  assert.equal(w.users().filter((u) => u === SAVE_NOTES_TEXT).length, 1, 'no second notes turn while paused');
  assert.equal(w.batches(14).length, 0, 'no batch while paused');
  assert.equal(w.ask().notesFails || 0, 0);
  assert.equal(w.ask().current.id, first, 'no fresh session');
  // the owner goes on; the context is small again, so the batch goes to the same session
  w.mark('ctx.txt', true, '1000');
  await w.send('go on');
  await until(() => w.batches(14).length === 1, 'the batch after the owner message', WAIT_MS);
  assert.equal(w.ask().current.id, first);
});

test('e2e: a queue that cannot be written keeps the event log and the checklist working', async () => {
  const w = await world('cd-noqueue');
  await w.on(true);
  mkdirSync(w.queue(), { recursive: true });   // a folder in place of the queue file: the append fails
  try {
    await w.merge(15);   // waits for the pr-merged event in events.jsonl
    await until(() => /conductor cd-noqueue: cannot queue 1 events/.test(server.out()), 'the log line');
    const r = await call(port, '/api/ledger?group=' + w.g);
    assert.equal(r.status, 200);
    assert.equal(r.body.conductor.queued, 0);
  } finally {
    rmSync(w.queue(), { recursive: true, force: true });
    await w.on(false);
  }
});

test('e2e: the first measure of a session is taken when it starts, so a session that grew before any delivery is renewed', async () => {
  const w = await world('cd-base');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await until(() => w.ask().baseUsed === 1000, 'the first measure at the start of the session');
  // the session grows with no delivery in between (the owner chats), then an event comes
  w.mark('ctx.txt', true, '250000');
  await w.send('more');
  await w.idle();
  await sleep(3500);
  await w.merge(28);
  await until(() => w.users().includes(SAVE_NOTES_TEXT), 'the notes turn', 10000);
  await until(() => w.batches(28).length === 1, 'the batch in a fresh session', WAIT_MS);
  assert.match(w.batches(28)[0], /^You are the conductor/);
  w.mark('ctx.txt', true, '1000');
});

test('e2e: a notes turn that fails twice: the fresh session starts anyway, with one log line', async () => {
  const w = await world('cd-notesfail');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await w.merge(26);
  await until(() => w.batches(26).length === 1 && w.ask().baseUsed === 1000, 'the first measure');
  w.mark('ctx.txt', true, '250000');
  w.mark('fail-next');
  await sleep(3500);
  await w.merge(27);
  await until(() => w.ask().notesFails === 1, 'the first failed notes turn', 10000);
  w.mark('fail-next');
  await until(() => w.ask().notesFails === 0 && w.users().filter((u) => u === SAVE_NOTES_TEXT).length === 2, 'the second notes turn and the reset', WAIT_MS);
  await until(() => w.batches(27).length === 1, 'the batch in a fresh session', WAIT_MS);
  assert.match(w.batches(27)[0], /^You are the conductor/);
  assert.ok(!w.starts().at(-1).start.includes('--resume'), 'a new session');
  assert.equal(server.out().split('conductor cd-notesfail: the notes turn failed twice').length - 1, 1);
  w.mark('ctx.txt', true, '1000');
});

test('e2e: a failed turn is not sent again at once: it waits for the next watcher tick (15 s)', async () => {
  const h = newHome('home-slowtick');
  const p = await freePort();
  const slow = await startServer(envFor(h, p, { DASH_WATCH_MS: '15000' }));
  try {
    const w = await world('cd-slowtick', { h, p });
    await w.on(true);
    await w.send('warm');
    await w.idle();
    w.mark('fail-next');
    await w.merge(9);
    await until(async () => { const c = await w.cond(); return w.batches(9).length === 1 && c.queued === 1 && c.sending === 0 && w.ask().fails === 1; },
      'the failed batch back in the queue', 10000);
    // a 3.5 s retry after a failed result would show here
    await sleep(10000);
    assert.equal(w.batches(9).length, 1, 'no second copy before the next tick');
    await until(() => w.batches(9).length === 2, 'the resend at the next tick', 25000);
    await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
  } finally { await stop(slow); }
});

test('e2e: the growth rule: a limit below the size of a new session gives no notes turn, and one log line', async () => {
  const w = await world('cd-grow');
  await w.on(true, { freshAtTokens: 50000 });
  w.mark('ctx.txt', true, '60000');
  await w.send('warm');
  await w.idle();
  await sleep(3500);
  await w.merge(13);
  await until(() => w.batches(13).length === 1, 'the batch', 10000);
  assert.ok(!w.users().includes(SAVE_NOTES_TEXT));
  await until(() => server.out().includes('conductor cd-grow: the limit is below the size of a new session'), 'the log line');
  assert.equal(server.out().split('conductor cd-grow: the limit is below').length - 1, 1);
});

test('e2e: a batch to an open chat keeps its mode and model', async () => {
  const w = await world('cd-mode');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await call(port, '/api/chat/mode', { method: 'POST', body: { group: w.g, slug: 'conductor', mode: 'default', model: 'opus' } });
  await until(() => w.log().some((x) => x.control === 'set_model'), 'the model change');
  await sleep(3500);
  await w.merge(14);
  await until(() => w.batches(14).length === 1, 'the batch', 10000);
  const log = w.log(), at = log.findIndex((x) => x.user && x.user.includes('PR #14'));
  assert.ok(!log.slice(at).some((x) => x.control === 'set_model' || x.control === 'set_permission_mode'));
});

test('e2e: the routes: bad groups and slugs, cross-site requests, and a plan chat still works', async () => {
  const w = await world('cd-routes');
  for (const r of ['/api/chat', '/api/chat/history', '/api/chat/meta', '/api/chat/image', '/api/chat/events']) {
    assert.equal((await call(port, r + '?group=nobody&slug=conductor')).status, 400, r);
    assert.equal((await call(port, r + '?group=' + w.g + '&slug=other')).status, 400, r);
  }
  for (const r of ['send', 'answer', 'stop', 'mode', 'fork', 'new', 'switch']) {
    assert.equal((await call(port, '/api/chat/' + r, { method: 'POST', body: { group: 'nobody', slug: 'conductor' } })).status, 400, r);
    assert.equal((await call(port, '/api/chat/' + r, { method: 'POST', body: { group: w.g, slug: 'other' } })).status, 400, r);
  }
  assert.equal((await call(port, '/api/chat?group=CD-Routes&slug=conductor')).status, 200);
  assert.equal((await call(port, '/api/chat/image?group=' + w.g + '&slug=conductor&uuid=' + 'a'.repeat(8) + '-aaaa-aaaa-aaaa-' + 'a'.repeat(12) + '&n=0')).status, 404);
  assert.deepEqual((await call(port, '/api/conductor', { method: 'POST', body: { group: 'nobody', on: true } })).body, { error: 'bad group' });
  await w.on(true);
  const before = readFileSync(path.join(groupDir(w.g), 'conductor.json'), 'utf8');
  const bad = await w.on(false, { freshAtTokens: 5 });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body, { error: 'bad freshAtTokens' });
  assert.equal(readFileSync(path.join(groupDir(w.g), 'conductor.json'), 'utf8'), before);
  const evil = { Origin: 'https://evil.example' };
  assert.equal((await call(port, '/api/conductor', { method: 'POST', body: { group: w.g, on: false }, headers: evil })).status, 403);
  assert.equal((await call(port, '/api/chat/send', { method: 'POST', body: { group: w.g, slug: 'conductor', text: 'x' }, headers: evil })).status, 403);
  // a plan chat (project + slug) still goes through the old route lines
  const plan = await call(port, '/api/chat/send', { method: 'POST', body: { project: w.api, slug: 'no-such-plan', text: 'x' } });
  assert.equal(plan.status, 200);
  assert.equal(plan.body.ok, false);
  assert.equal((await call(port, '/api/chat?project=' + w.api + '&slug=no-such-plan')).status, 200);
});

test('e2e: a second dashboard with the same HOME refuses the conductor chat routes, and its switch reaches the owner', async () => {
  const w = await world('cd-two');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // the owner's own tick writes its gen reset once; the snapshot comes after it
  await until(() => w.ask().gen === 1, 'the gen reset of the owner dashboard');
  await sleep(TICK);
  const askBefore = JSON.stringify(w.ask());
  const p2 = await freePort();
  const second = await startServer(envFor(home, p2));
  try {
  for (const r of ['send', 'answer', 'stop', 'mode', 'fork', 'new', 'switch']) {
    const x = await call(p2, '/api/chat/' + r, { method: 'POST', body: { group: w.g, slug: 'conductor', text: 'x', id: 'y' } });
    assert.deepEqual(x.body, { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' }, r);
  }
  assert.equal(JSON.stringify(w.ask()), askBefore);
  assert.equal((await call(p2, '/api/conductor', { method: 'POST', body: { group: w.g, on: false } })).status, 200);
  const users = w.users().length;
  await w.merge(15);
  await sleep(2 * TICK + 3500);
  assert.equal(existsSync(w.queue()), false);
  assert.equal(existsSync(w.sending()), false);
  assert.equal(w.users().length, users, 'no message while off');
  assert.deepEqual(relaySocks(home, p2), [], 'the second server started no chat');
  } finally { await stop(second); }   // it must not take the watcher lock when the main server restarts later
});

test('e2e: a dashboard with no watcher and no other lock holder lets the owner chat, and never delivers', async () => {
  const h = newHome('home-nowatch');
  const p = await freePort();
  const alone = await startServer(envFor(h, p, { DASH_WATCH_MS: '0' }));
  const g = 'cd-nowatch';
  const root = path.join(tmp, 'repos', g + '-api');
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  register([{ name: g + '-api', root, group: g }], h);
  assert.equal((await call(p, '/api/conductor', { method: 'POST', body: { group: g, on: true } })).status, 200);
  const q = path.join(groupDir(g, h), 'conductor-queue.jsonl');
  writeFileSync(q, JSON.stringify({ at: new Date().toISOString(), project: g + '-api', type: 'pr-merged', number: 1, title: 'x' }) + '\n');
  const r = await call(p, '/api/chat/send', { method: 'POST', body: { group: g, slug: 'conductor', text: 'hello' } });
  assert.equal(r.body.ok, true);
  await sleep(5500);
  assert.equal(lineCount(q), 1);
  const log = readFileSync(path.join(claudeDir, g, 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.user != null);
  assert.equal(log.length, 1);
  assert.ok(log[0].user.endsWith('hello'));
  // the delivery stops at its lock check, not later at fence() with a "lost the watcher lock" error
  assert.doesNotMatch(alone.out(), /conductor cd-nowatch:/);
  await stop(alone);
});

test('e2e: turning the switch off and on ends a pause, and the next event is delivered', async () => {
  const w = await world('cd-unpause');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  await until(() => w.ask().gen === 1, 'the gen of the owner dashboard');
  await sleep(1500);   // the context save after the turn is done
  // a paused conductor, as after 3 failed deliveries
  writeFileSync(path.join(groupDir(w.g), 'ask', 'conductor.json'), JSON.stringify({ ...w.ask(), paused: true, fails: 3 }));
  await w.merge(29);
  await sleep(2 * TICK + 3500);
  assert.equal(w.batches(29).length, 0, 'nothing is sent while paused');
  await w.on(false);
  await w.on(true);
  await until(() => w.ask().gen === 3 && w.ask().paused === false && w.ask().fails === 0, 'the reset of the owner dashboard', 10000);
  await w.merge(30);
  await until(() => w.batches(30).length === 1, 'the next event delivered', 10000);
});

test('e2e: the server drops the selected lines of a conductor message', async () => {
  const w = await world('cd-sel');
  await w.send('warm');
  await w.idle();
  await w.send('x', { selection: { file: 'a.md', side: 'new', start: 1, end: 1, text: 'secret line' } });
  await w.idle();
  assert.equal(w.users().at(-1), 'x');
});

test('e2e: of two relays of one conductor chat, a restart keeps the newer one and ends the older one', async () => {
  const w = await world('cd-tworelays');
  await stop(server);
  // two relays of the same chat key, as a restart during a fresh-session kill can leave them
  const chats = path.join(home, '.claude', 'pipeline-dashboard', 'chats', String(port));
  mkdirSync(chats, { recursive: true });
  mkdirSync(groupDir(w.g), { recursive: true });
  const relay = path.join(APP, 'chat-relay.mjs');
  const env = envFor(home, port);
  const make = (start) => {
    const sock = path.join(os.tmpdir(), 'cd-relay-' + process.pid + '-' + start.toString(36) + '.sock');
    spawn(process.execPath, [relay, sock, 'claude', '-p'], { cwd: groupDir(w.g), env, detached: true, stdio: 'ignore' }).unref();
    writeFileSync(path.join(chats, 'cdtwo-' + start.toString(36) + '.json'),
      JSON.stringify({ project: 'group:' + w.g, slug: 'conductor', session: null, fork: false, mode: 'default', model: 'default', sock }));
    return sock;
  };
  const older = make(Date.now() - 60000), newer = make(Date.now());
  await until(() => existsSync(older) && existsSync(newer), 'both relays listen');
  server = await startServer(envFor(home, port));
  await until(() => !existsSync(older), 'the older relay ended', 10000);
  assert.equal(existsSync(newer), true, 'the newer relay stays');
  assert.equal((await w.chat()).live, true);
  await w.end();
});

test('e2e: a restart with a carried batch: the relay comes back, the batch goes back to the queue, and is sent again', async () => {
  const w = await world('cd-restart');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(23);
  await until(async () => (await w.cond()).sending === 1, 'the carried batch');
  await stop(server);
  server = await startServer(envFor(home, port));
  await until(async () => { const c = await w.chat(); return c.live && c.busy; }, 'the reconnected busy chat');
  await until(async () => { const c = await w.cond(); return c.queued === 1 && c.sending === 0; }, 'the batch back in the queue');
  w.mark('hold', false);
  await until(() => w.batches(23).length === 2, 'the second send', WAIT_MS);
  await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
});

test('e2e: a restart with no relay: the batch goes back and is sent in a resumed session', async () => {
  const w = await world('cd-norelay');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  w.mark('hold');
  await w.merge(24);
  await until(async () => (await w.cond()).sending === 1, 'the carried batch');
  await stop(server);
  for (const s of relaySocks(home, port, w.g)) await killRelay(s);
  w.mark('hold', false);
  server = await startServer(envFor(home, port));
  await until(() => w.batches(24).length === 2, 'the second send', WAIT_MS);
  const last = w.starts().at(-1).start;
  assert.equal(last[last.indexOf('--resume') + 1], 'ses-1');
  await until(async () => (await w.cond()).queued === 0 && (await w.cond()).sending === 0, 'the ack');
});

const dash = (...args) => new Promise((resolve) => {
  execFile(process.execPath, [DASH, '--port', String(port), ...args], { env: { ...process.env, DASH_PORT: '' } },
    (e, stdout, stderr) => resolve({ code: e ? e.code : 0, stdout, stderr }));
});

test('e2e: dash.mjs reads the checklist, the events and a plan, and adds a note', async () => {
  const slug = '20261129-100000-invoice-export';
  const w = await world('cd-dash', { plans: { [slug]: '# Plan: Invoice export\n\n- **Base**: main\n- **Tickets**: #41\n\n## Goal\n\nx\n' } });
  await w.on(true);
  await w.merge(25);
  let r = await dash('ledger', w.g);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.includes(w.api) && r.stdout.includes(w.web));
  assert.match(r.stdout, /ticket cd-dash-api#41/);
  assert.match(r.stdout, /conductor: on/);
  r = await dash('ledger', w.g, '--json');
  assert.equal(JSON.parse(r.stdout).group, w.g);
  r = await dash('events', w.g, '--limit', '1');
  assert.equal(r.stdout.trim().split('\n').length, 1);
  assert.match(r.stdout, /PR #25 merged/);
  r = await dash('plan', w.api, slug);
  assert.match(r.stdout, /^# Plan: Invoice export/);
  r = await dash('plan', w.api, 'nope');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /dash: plan not found/);
  r = await dash('ledger', 'nobody');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /dash: 400 bad group/);
  r = await dash('note', w.g, 'Ticket', '41', 'waits', 'for', 'the', 'API');
  assert.equal(r.stdout.trim(), 'noted');
  assert.match(readFileSync(path.join(groupDir(w.g), 'ledger.md'), 'utf8'), /## Notes\n- \d{4}-\d\d-\d\d \d\d:\d\d Ticket 41 waits for the API\n$/);
  // a --port after the command is a word of the note, not the port
  r = await dash('note', w.g, 'use', '--port', '1', 'here');
  assert.equal(r.stdout.trim(), 'noted', r.stderr);
  assert.match(readFileSync(path.join(groupDir(w.g), 'ledger.md'), 'utf8'), / use --port 1 here\n$/);
  r = await dash();
  assert.equal(r.code, 2);
  assert.match(r.stderr, /usage:/);
  // a name of Object.prototype is no command
  for (const cmd of ['toString', '__proto__', 'constructor']) {
    r = await dash(cmd);
    assert.equal(r.code, 2, cmd);
    assert.match(r.stderr, /usage:/);
  }
});

test('e2e: POST /api/ledger/note: the template, the Notes section, a missing heading, two at once, and bad input', async () => {
  const w = await world('cd-note');
  const note = (text, extra = {}) => call(port, '/api/ledger/note', { method: 'POST', body: { group: w.g, text }, ...extra });
  const f = path.join(groupDir(w.g), 'ledger.md');
  assert.equal(existsSync(f), false);
  let r = await note('first');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.match(readFileSync(f, 'utf8'), /^# Ledger: cd-note\n[\s\S]*## Notes\n- \S+ \S+ first\n$/);
  writeFileSync(f, readFileSync(f, 'utf8') + '\n## Later\n\ny\n');
  r = await note('second\nline');
  assert.equal(r.status, 200);
  assert.match(readFileSync(f, 'utf8'), /- \S+ \S+ first\n- \S+ \S+ second line\n\n## Later\n/);
  writeFileSync(f, '# L\n\n## Goals\n\nz\n');
  await note('third');
  assert.match(readFileSync(f, 'utf8'), /## Goals\n\nz\n\n## Notes\n\n- \S+ \S+ third\n$/);
  writeFileSync(f, '# L\n\n## Notes\n');
  await Promise.all([note('a1'), note('a2')]);
  const t = readFileSync(f, 'utf8');
  assert.ok(t.includes(' a1\n') && t.includes(' a2\n'), 'both notes are in the file');
  assert.deepEqual((await note('')).body, { error: 'bad text' });
  assert.deepEqual((await note('x'.repeat(4001))).body, { error: 'bad text' });
  assert.deepEqual((await call(port, '/api/ledger/note', { method: 'POST', body: { group: 'nobody', text: 'x' } })).body, { error: 'bad group' });
  assert.equal((await call(port, '/api/ledger/note', { method: 'POST', body: { group: w.g, text: 'x' }, headers: { Origin: 'https://evil.example' } })).status, 403);
  unlinkSync(f);
});
