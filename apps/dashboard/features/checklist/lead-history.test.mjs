// Lead history (lead-history.mjs, lead-history.js): the past lead sessions of a group, read from the slot files and the
// transcripts, and a row that opens a session as a project chat with a fork.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { leadRequest, sessionFacts, transcriptFacts, makeLeadHistory, isSessionId, LH_HEAD } from './lead-history.mjs';
import { lhRowsHtml, lhMatch, lhWhen } from './lead-history.js';

const dirs = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'lead-history-')); dirs.push(d); return d; };

const S1 = '11111111-1111-4111-8111-111111111111', S2 = '22222222-2222-4222-8222-222222222222', S3 = '33333333-3333-4333-8333-333333333333';
const INTRO = 'You are the lead chat of the project acme-web in the project group acme. The conductor of the group sends you work.\nYou are the lead chat lead-2 of acme-web.';
const user = (text, at) => ({ type: 'user', timestamp: at, message: { role: 'user', content: [{ type: 'text', text }] } });
const said = (text, at) => ({ type: 'assistant', timestamp: at, message: { role: 'assistant', content: [{ type: 'text', text }] } });
const jsonl = (items) => items.map((x) => JSON.stringify(x)).join('\n') + '\n';

test('leadRequest takes the lead intro out of a first lead message; other text stays', () => {
  assert.equal(leadRequest(INTRO + '\n\nRun /skill-1-plan for: #41\n\nmore'), 'Run /skill-1-plan for: #41\n\nmore');
  assert.equal(leadRequest('  Plan #41  '), 'Plan #41');
  assert.equal(leadRequest(INTRO), '', 'an intro with no request gives no request');
});

test('sessionFacts gives the start time, the request after the intro and the first line of the last reply', () => {
  const head = [{ type: 'mode', timestamp: '2026-12-18T19:49:36.000Z' }, user('<task-notification>\n<task-id>b1</task-id>', '2026-12-18T19:50:00.000Z'),
    user(INTRO + '\n\nPlan #41 for Ana Example\nsecond line', '2026-12-18T19:50:01.000Z'), user('Answer: B', '2026-12-18T20:00:00.000Z')];
  const tail = [said('first reply', 'x'), said('\nREADY: .plans/x.md\nmore', 'y'), { type: 'user', message: { content: [{ type: 'tool_result', content: 'z' }] } }];
  assert.deepEqual(sessionFacts(head, tail), { startedAt: '2026-12-18T19:49:36.000Z', request: 'Plan #41 for Ana Example', reply: 'READY: .plans/x.md' });
  assert.deepEqual(sessionFacts([], []), { startedAt: null, request: '', reply: '' });
});

test('transcriptFacts reads the start and the end of a big transcript, keeps the result, and reads a changed file again', () => {
  const d = temp(), f = path.join(d, S1 + '.jsonl');
  // a middle bigger than both read windows: the request and the reply are only in the parts that are read
  const pad = Array.from({ length: Math.ceil((LH_HEAD * 2) / 1000) }, (_, i) => said('x'.repeat(1000), 'p' + i));
  writeFileSync(f, jsonl([user(INTRO + '\n\nPlan #41', '2026-12-18T10:00:00.000Z'), ...pad, said('Done: plan written', 'e')]));
  const a = transcriptFacts(f);
  assert.equal(a.request, 'Plan #41');
  assert.equal(a.reply, 'Done: plan written');
  assert.equal(a.startedAt, '2026-12-18T10:00:00.000Z');
  assert.ok(Number.isFinite(Date.parse(a.endedAt)));
  assert.equal(transcriptFacts(f), a, 'an unchanged file gives the kept result');
  writeFileSync(f, jsonl([user('Plan #42', '2026-12-18T11:00:00.000Z'), said('Second', 'e')]));
  utimesSync(f, new Date(), new Date(Date.now() + 5000));
  assert.equal(transcriptFacts(f).request, 'Plan #42', 'a changed file is read again');
  assert.equal(transcriptFacts(path.join(d, S2 + '.jsonl')), null, 'a missing file gives null');
});

/** A fake group: project acme-web with the lead slots of `own`, its transcripts and a project chat folder. */
function world(own) {
  const d = temp(), root = path.join(d, 'repo'), tdir = path.join(d, 'transcripts'), state = path.join(d, 'state', 'acme-web');
  mkdirSync(tdir, { recursive: true });
  const proj = { name: 'acme-web', group: 'acme', root, stateDir: state };
  const lp = { name: 'lead:acme-web', isLead: true, stateDir: path.join(state, 'lead') };
  const chatFile = (p, slug) => path.join(p.stateDir, 'ask', slug + '.json');
  const loadChat = (p, slug) => { try { return JSON.parse(readFileSync(chatFile(p, slug), 'utf8')); } catch { return {}; } };
  for (const [slot, ids] of Object.entries(own)) { mkdirSync(path.join(lp.stateDir, 'ask'), { recursive: true }); writeFileSync(chatFile(lp, slot), JSON.stringify({ own: ids })); }
  const h = makeLeadHistory({ LEAD_SLUGS: ['lead', 'lead-2', 'lead-3'], allProjects: () => [proj, { name: 'other', group: 'shop', root, stateDir: d }], leadChatProj: (n) => (n === 'acme-web' ? lp : null),
    projByName: (n) => (n === 'acme-web' ? proj : null), loadChat, chatFile, transcriptDirFor: () => tdir, PROJECT_CHAT: /^chat-\d{8}-\d{6}$/ });
  const write = (id, req, reply, at) => {
    const f = path.join(tdir, id + '.jsonl');
    writeFileSync(f, jsonl([user(INTRO + '\n\n' + req, at), said(reply, at)]));
    utimesSync(f, new Date(at), new Date(at));
  };
  return { h, proj, write, loadChat, chats: () => readdirSync(path.join(state, 'ask')).filter((n) => n.startsWith('chat-')) };
}

test('list gives every session of every lead slot of the group, newest first, and marks a session whose transcript is gone', () => {
  const w = world({ lead: [S1, 'not-a-session'], 'lead-2': [S2, S3] });
  w.write(S1, 'Plan #41', 'READY #41', '2026-12-17T09:00:00.000Z');
  w.write(S2, 'Plan #43', 'READY #43', '2026-12-19T09:00:00.000Z');
  const rows = w.h.list('acme');
  assert.deepEqual(rows.map((r) => [r.lead, r.session, r.request, r.reply, r.missing]),
    [['lead-2', S2, 'Plan #43', 'READY #43', false], ['lead', S1, 'Plan #41', 'READY #41', false], ['lead-2', S3, '', '', true]]);
  assert.equal(rows[0].project, 'acme-web');
  assert.deepEqual(w.h.list('shop'), [], 'a project with no lead chat project gives no rows');
});

test('open makes one project chat on the lead session with a fork, and a second open gives the same chat', () => {
  const w = world({ 'lead-2': [S2] });
  w.write(S2, 'Plan #43 for the invoice export', 'READY', '2026-12-19T09:00:00.000Z');
  const r = w.h.open('acme-web', S2);
  assert.equal(r.code, 200);
  assert.equal(r.body.ok, true);
  assert.match(r.body.slug, /^chat-\d{8}-\d{6}$/);
  const a = w.loadChat(w.proj, r.body.slug);
  assert.deepEqual(a.current, { id: S2, base: S2, copy: false }, 'the chat shows the lead session');
  assert.equal(a.fork, true, 'the first message continues a copy: the lead session stays as it was');
  assert.equal(a.root, true);
  assert.equal(a.chat, 'ask');
  assert.equal(a.title, 'lead-2: Plan #43 for the invoice export');
  assert.equal(a.aiTitle, a.title, 'no summary model call for the title');
  assert.deepEqual(a.fromLead, { lead: 'lead-2', session: S2 });
  assert.deepEqual(w.h.open('acme-web', S2).body, { ok: true, slug: r.body.slug });
  assert.equal(w.chats().length, 1, 'a second open makes no second chat');
});

test('open refuses a bad request, a session of no lead slot and a session whose transcript is gone', () => {
  const w = world({ lead: [S1, S3] });
  w.write(S1, 'Plan #41', 'READY', '2026-12-17T09:00:00.000Z');
  assert.equal(w.h.open('nope', S1).code, 400);
  assert.equal(w.h.open('acme-web', '../etc/passwd').code, 400);
  assert.equal(w.h.open('acme-web', S2).code, 404, 'not a session of a lead slot');
  assert.equal(w.h.open('acme-web', S3).code, 404, 'the transcript is gone');
  assert.ok(isSessionId(S1) && !isSessionId('x'));
});

const t = { esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), escA: (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'), projPill: (p) => '<span class="pp">' + p + '</span>' };
const ROWS = [{ project: 'acme-web', lead: 'lead-2', session: S2, endedAt: '2026-12-19T12:57:00', request: 'Plan <#43>', reply: 'READY', missing: false },
  { project: 'acme-api', lead: 'lead', session: S3, endedAt: null, startedAt: null, request: '', reply: '', missing: true }];

test('lhRowsHtml gives one escaped button per row, a disabled row for a gone transcript, and filters by the search words', () => {
  const now = new Date('2026-12-19T15:00:00');
  const h = lhRowsHtml(ROWS, '', t, now);
  assert.equal((h.match(/class="lhrow"/g) || []).length, 2);
  assert.match(h, /data-lh-project="acme-web" data-lh-session="2222/);
  assert.match(h, /<span class="lhwhen">12:57<\/span>/);
  assert.match(h, /Plan &lt;#43>/);
  assert.match(h, /data-lh-session="3333[^>]* disabled/);
  assert.match(h, /transcript gone/);
  assert.equal((lhRowsHtml(ROWS, 'web ready', t, now).match(/class="lhrow"/g) || []).length, 1);
  assert.match(lhRowsHtml(ROWS, 'zzz', t, now), /No lead session matches/);
  assert.match(lhRowsHtml([], '', t, now), /No lead sessions yet/);
  assert.equal(lhMatch(ROWS[0], 'LEAD-2 #43'), true);
});

test('lhWhen gives the time today and the day and time before today', () => {
  const now = new Date('2026-12-19T15:00:00');
  assert.equal(lhWhen('2026-12-19T09:05:00', now), '09:05');
  assert.equal(lhWhen('2026-12-03T18:30:00', now), '3 Dec 18:30');
  assert.equal(lhWhen(null, now), '');
});
