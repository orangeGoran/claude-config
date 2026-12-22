// Smoke tests for apps/dashboard/server.mjs. Every run happens against a throwaway HOME
// and a throwaway repo, so the real registry and the real ~/.claude are never touched.
//
//   npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import { readdirSync, mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync, realpathSync, utimesSync, statSync, renameSync, linkSync, unlinkSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sameNameIn, writeVersioned } from '../../../../scripts/page-versions.mjs';
import { QA_ICON, QA_ICON_URI } from '../../../../skills/browser-usability-test/scripts/qa-icon.mjs';

import { SCRIPT, sleep, freePort, tmp, home, repo, plansDir, port, qaPort, server as sharedServer, ghDir, usageApi, FAKE_GH, FAKE_CLAUDE, start, FAKE_BUILD, stop, get, pageText, post, state, onlyPlan, setup, cleanup, pageBlock, TEXT_SRC, raw, rtSend, rtAnswer, PLANS_MAC, appBuildFile, appState, buildPost, buildMode, buildCalls, waitFor, buildEnd, clearBuildFiles } from '../../test/dashboard-helpers.mjs';
import { planStamp, LEAD_SLUG, EVENTS_HEAD, batchText, SCOUT_NEEDS, FLEET_NEEDS, SPRINTS_NEEDS, taskLines, GITHUB_NEEDS, LAUNCH_NEEDS, FAST_LANE_NEEDS, insM, textM, mdM, slotWaiting } from '../../test/dashboard-helpers.mjs';

let server;
before(async () => { await setup(); server = sharedServer; });
after(async () => { await cleanup(server); });

const pcUntil = async (fn, what, ms = 12000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
  assert.fail('timed out waiting for ' + what);
};
const pcAskDir = () => path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask');
const pcChatFiles = () => existsSync(pcAskDir()) ? readdirSync(pcAskDir()).filter((f) => /^chat-/.test(f)).sort() : [];
const pcCalls = () => { const f = path.join(ghDir, 'claude-calls.log'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : []; };
const pcChat = async (slug) => (await get('/api/chat?project=demo&slug=' + slug)).json();
const pcHistory = async (slug) => (await (await get('/api/chat/history?project=demo&slug=' + slug)).json()).items || [];
const pcDemo = async () => (await state()).find((p) => p.name === 'demo');
// a live chat saves its file late: close each chat a test started (the open claude ends in chatRestart), then remove its file
const pcClose = async (slug) => {
  await post('/api/chat/stop', { project: 'demo', slug });
  await pcUntil(async () => { const c = await pcChat(slug); return !c.busy && !c.bg; }, 'the chat to stop', 15000);
  assert.deepEqual(await post('/api/chat/new', { project: 'demo', slug }), { ok: true });
};


test('a project chat: Ask starts a chat in the repo root, the chat routes work for it, and it is no plan', async () => {
  const before = pcCalls().length, filesBefore = pcChatFiles();
  const transcript = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), 'ses-probe.jsonl');
  const linesBefore = existsSync(transcript) ? readFileSync(transcript, 'utf8') : '';
  const plansBefore = (await pcDemo()).plans.map((p) => p.slug);
  const r = await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'Where does the invoice PDF get its fonts?\nsecond line' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.slug, /^chat-\d{8}-\d{6}$/);
  const slug = r.slug;
  try {
    const startLine = await pcUntil(() => pcCalls().slice(before).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the chat to start');
    assert.doesNotMatch(startLine, /--resume/, 'a new session');
    const chat = await pcUntil(async () => { const c = await pcChat(slug); return c.current && c; }, 'the session id');
    assert.equal(chat.current.id, 'ses-probe');
    const file = JSON.parse(readFileSync(path.join(pcAskDir(), slug + '.json'), 'utf8'));
    assert.equal(file.root, true);
    assert.equal(file.chat, 'ask');
    assert.equal(file.title, 'Where does the invoice PDF get its fonts?');
    assert.deepEqual(file.own, ['ses-probe']);
    assert.ok(!Number.isNaN(Date.parse(file.createdAt)), 'createdAt is a date');
    // claude ran in the repo root: the new answer is in the transcript folder of the root
    await pcUntil(() => existsSync(transcript) && readFileSync(transcript, 'utf8').slice(linesBefore.length)
      .includes('answer: Where does the invoice PDF get its fonts?'), 'the answer in the transcript of the repo root');
    await pcUntil(async () => (await pcHistory(slug)).some((i) => String(i.text).startsWith('answer: Where does the invoice PDF get its fonts?')), 'the answer in the history');
    const demo = await pcDemo();
    const entry = demo.chats.find((c) => c.slug === slug);
    assert.deepEqual({ ...entry, chatting: undefined, createdAt: undefined, lastActive: undefined },
      { slug, type: 'ask', title: 'Where does the invoice PDF get its fonts?', asked: 'Where does the invoice PDF get its fonts?', archived: false, pinned: false, ids: ['ses-probe'],
        fromLead: false, leadRead: false, chatting: undefined, chatWaits: 0, createdAt: undefined, lastActive: undefined });
    // lastActive is the last write of the session's transcript, so it is not before the start
    assert.ok(Date.parse(entry.lastActive) >= Date.parse(entry.createdAt) - 1000, 'lastActive comes from the transcript');
    assert.deepEqual(demo.plans.map((p) => p.slug), plansBefore, 'a project chat is no plan');

    // the other chat routes take the chat's slug as they are
    await pcUntil(async () => !(await pcChat(slug)).busy, 'the end of the first turn');
    assert.deepEqual(await post('/api/chat/send', { project: 'demo', slug, text: 'and the logo?' }), { ok: true });
    await pcUntil(async () => (await pcHistory(slug)).some((i) => i.text === 'answer: and the logo?'), 'the second answer');
    assert.deepEqual(await post('/api/chat/stop', { project: 'demo', slug }), { ok: true });
    await pcUntil(async () => !(await pcChat(slug)).busy, 'the stop');
    assert.deepEqual(await post('/api/chat/new', { project: 'demo', slug }), { ok: true });
    const n = pcCalls().length;
    assert.deepEqual(await post('/api/chat/send', { project: 'demo', slug, text: 'a new start' }), { ok: true });
    const again = await pcUntil(() => pcCalls().slice(n).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the new session');
    assert.doesNotMatch(again, /--resume/, 'New chat starts a new session in the root');
    await pcUntil(async () => !(await pcChat(slug)).busy, 'the last answer');
  } finally {
    await pcClose(slug);
    rmSync(path.join(pcAskDir(), slug + '.json'), { force: true });
  }
  assert.deepEqual(pcChatFiles(), filesBefore);
  // a plan chat still works as before
  assert.equal((await get('/api/chat?project=demo&slug=demo-plan')).status, 200);
  assert.deepEqual((await pcDemo()).plans.map((p) => p.slug), plansBefore);
});

test('a project chat: New plan sends /skill-1-plan once, starts in the picked mode, and needs the skill', async () => {
  const skill = path.join(repo, '.claude', 'skills', 'skill-1-plan', 'SKILL.md');
  // without the skill: refused, and no chat file
  assert.equal((await pcDemo()).hasPlanSkill, false);
  const filesBefore = pcChatFiles();
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'plan', text: 'Add a CSV export' }),
    { ok: false, output: 'This project has no /skill-1-plan. Set it up with /bootstrap-project first.' });
  assert.deepEqual(pcChatFiles(), filesBefore);

  mkdirSync(path.dirname(skill), { recursive: true });
  writeFileSync(skill, '# skill-1-plan\n');
  let slug = null;
  try {
    assert.equal((await pcDemo()).hasPlanSkill, true);
    const before = pcCalls().length;
    // the owner typed the command out of habit (it is sent once), and the page's last mode was acceptEdits (the chat starts in it)
    const r = await post('/api/project-chat', { project: 'demo', type: 'plan', text: '/skill-1-plan Add a CSV export', mode: 'acceptEdits' });
    assert.equal(r.ok, true, JSON.stringify(r));
    slug = r.slug;
    const startLine = await pcUntil(() => pcCalls().slice(before).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the chat to start');
    assert.match(startLine, /--permission-mode acceptEdits( |$)/, 'a project chat starts in the mode the page last used');
    const st = await pcUntil(async () => { const c = await pcChat(slug); return c.waits && c.waits.length && c; }, 'the plan card');
    assert.equal(st.waits[0].id, 'perm-3');
    // the state tells the page that the chat asks (the sidebar 🔐, the tab dot and the alert read it)
    assert.equal((await pcDemo()).chats.find((c) => c.slug === slug).chatWaits, 1);
    assert.deepEqual(await post('/api/chat/answer', { project: 'demo', slug, id: 'perm-3', allow: true }), { ok: true });
    const items = await pcUntil(async () => { const h = await pcHistory(slug); return h.some((i) => i.text === 'answer: /skill-1-plan Add a CSV export (approved)') && h; }, 'the answer');
    assert.ok(!items.some((i) => String(i.text).includes('/skill-1-plan /skill-1-plan')), 'the command is sent once');
    const file = JSON.parse(readFileSync(path.join(pcAskDir(), slug + '.json'), 'utf8'));
    assert.equal(file.chat, 'plan');
    assert.equal(file.title, 'Add a CSV export');
    assert.equal((await pcDemo()).chats.find((c) => c.slug === slug).type, 'plan');
  } finally {
    if (slug) { await pcClose(slug); rmSync(path.join(pcAskDir(), slug + '.json'), { force: true }); }
  }
  // only the whole command is taken out (/skill-1-planner stays), and the title is cut to 80 characters
  let slug2 = null;
  try {
    await sleep(1100);   // the next second: a new name
    const text = '/skill-1-planner ' + 'A'.repeat(100);
    const before = pcCalls().length;
    // an unknown mode gives "Ask before edits"
    const r = await post('/api/project-chat', { project: 'demo', type: 'plan', text, mode: 'bypassPermissions' });
    assert.equal(r.ok, true, JSON.stringify(r));
    slug2 = r.slug;
    const startLine = await pcUntil(() => pcCalls().slice(before).find((l) => l.startsWith('-p ') && l.includes('--input-format')), 'the chat to start');
    assert.match(startLine, /--permission-mode default( |$)/, 'an unknown mode starts in "Ask before edits"');
    // the server can still be writing the ask file: wait until it parses
    const file = await pcUntil(() => { try { return JSON.parse(readFileSync(path.join(pcAskDir(), slug2 + '.json'), 'utf8')); } catch { return null; } }, 'the ask file');
    assert.equal(file.title, text.slice(0, 80));
    assert.equal(file.title.length, 80);
    await pcUntil(async () => { const c = await pcChat(slug2); return c.waits && c.waits.length; }, 'the plan card');
    assert.deepEqual(await post('/api/chat/answer', { project: 'demo', slug: slug2, id: 'perm-3', allow: false }), { ok: true });
    await pcUntil(async () => (await pcHistory(slug2)).some((i) => i.text === 'answer: /skill-1-plan ' + text), 'the answer to the whole text');
  } finally {
    if (slug2) { await pcClose(slug2); rmSync(path.join(pcAskDir(), slug2 + '.json'), { force: true }); }
    rmSync(path.dirname(skill), { recursive: true, force: true });
  }
});

test('a project chat: a pasted image goes with the first message; a question can be only an image, a new plan cannot', async () => {
  const transcript = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), 'ses-probe.jsonl');
  const linesBefore = existsSync(transcript) ? readFileSync(transcript, 'utf8') : '';
  const filesBefore = pcChatFiles();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  // a new plan needs words; a bad image is refused; neither leaves a chat file
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'plan', text: ' ', images: [{ media_type: 'image/png', data: png }] }),
    { ok: false, output: 'Type a message first.' });
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'x', images: [{ media_type: 'text/html', data: png }] }),
    { ok: false, output: 'An image is not a PNG, JPEG, GIF or WebP picture.' });
  assert.deepEqual(pcChatFiles(), filesBefore);
  const r = await post('/api/project-chat', { project: 'demo', type: 'ask', text: '', images: [{ media_type: 'image/png', data: png }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  try {
    assert.equal(JSON.parse(readFileSync(path.join(pcAskDir(), r.slug + '.json'), 'utf8')).title, 'Question about an image');
    // the image block reached claude in the first message
    await pcUntil(() => existsSync(transcript) && readFileSync(transcript, 'utf8').slice(linesBefore.length).includes(png), 'the image in the transcript');
    await pcUntil(async () => !(await pcChat(r.slug)).busy, 'the end of the turn');
  } finally {
    await pcClose(r.slug);
    rmSync(path.join(pcAskDir(), r.slug + '.json'), { force: true });
  }
});

test('a project chat: bad requests, another site, an empty text and a name taken in the same second', async () => {
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/project-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: 'nobody', type: 'ask', text: 'x' }) })).status, 400);
  assert.deepEqual(await post('/api/project-chat', { project: 'nobody', type: 'ask', text: 'x' }), { error: 'bad project' });
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'other', text: 'x' }), { error: 'bad type' });
  const filesBefore = pcChatFiles();
  assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'ask', text: '  ' }), { ok: false, output: 'Type a message first.' });
  assert.deepEqual(pcChatFiles(), filesBefore);
  const self = `127.0.0.1:${port}`;
  for (const p of ['/api/project-chat', '/api/project-chat/archive'])
    assert.equal(await raw('POST', p, { Host: self, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      JSON.stringify({ project: 'demo', type: 'ask', text: 'x', slug: 'chat-20261130-141502', archived: true })), 403, p);
  assert.deepEqual(pcChatFiles(), filesBefore, 'another site starts no chat');

  // the names of now and the next seconds are taken: the start is refused and the old file stays
  mkdirSync(pcAskDir(), { recursive: true });
  const now = Date.now(), taken = [0, 1000, 2000].map((d) => 'chat-' + planStamp(new Date(now + d)));
  const old = JSON.stringify({ root: true, chat: 'ask', title: 'Old question' });
  for (const s of taken) writeFileSync(path.join(pcAskDir(), s + '.json'), old);
  try {
    assert.deepEqual(await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'Where does the invoice PDF get its fonts?' }),
      { ok: false, output: 'A chat with this name exists. Try again in one second.' });
    for (const s of taken) assert.equal(readFileSync(path.join(pcAskDir(), s + '.json'), 'utf8'), old);
  } finally { for (const s of taken) rmSync(path.join(pcAskDir(), s + '.json'), { force: true }); }
});

test('a project chat whose send fails leaves no chat file', async () => {
  const root = path.join(tmp, 'gone-repo');
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'gone-demo', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  try {
    rmSync(root, { recursive: true, force: true });
    const r = await post('/api/project-chat', { project: 'gone-demo', type: 'ask', text: 'Where does the invoice PDF get its fonts?' });
    assert.equal(r.ok, false);
    assert.match(r.output, /is gone/);
    const dir = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'gone-demo', 'ask');
    assert.deepEqual(existsSync(dir) ? readdirSync(dir).filter((f) => /^chat-/.test(f)) : [], []);
  } finally { writeFileSync(reg, was); }
});

test('a project chat: Archive waits for the agent (a turn or a background task), and every archived chat is listed', async () => {
  // bad requests
  assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: 'demo-plan', archived: true }), { error: 'bad request' });
  // Copy image of a sprint table: a body that is not a PNG never reaches the clipboard
  for (const png of [undefined, 42, '', Buffer.from('not a png at all').toString('base64')])
    assert.deepEqual(await post('/api/clipboard-image', { png }), { error: 'bad png' });
  assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: 'chat-20990101-000000', archived: 'yes' }), { error: 'bad request' });
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/project-chat/archive`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: 'demo', slug: 'chat-20990101-000000', archived: true }) })).status, 404);
  assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: 'chat-20990101-000000', archived: true }), { error: 'not a project chat' });

  const busyText = 'The agent is still working. Stop it or wait for the answer first.';
  const made = [];
  try {
    // a turn that runs
    const r = await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'hold on' });
    assert.equal(r.ok, true, JSON.stringify(r));
    made.push(r.slug);
    await pcUntil(async () => (await pcChat(r.slug)).busy, 'the turn');
    assert.equal((await pcDemo()).chats.find((c) => c.slug === r.slug).chatting, true, 'the state shows the chat working');
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: r.slug, archived: true }), { ok: false, output: busyText });
    await post('/api/chat/stop', { project: 'demo', slug: r.slug });
    await pcUntil(async () => { const c = await pcChat(r.slug); return !c.busy && !c.bg; }, 'the end of the turn', 15000);
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: r.slug, archived: true }), { ok: true });
    assert.equal((await pcDemo()).chats.find((c) => c.slug === r.slug).archived, true);
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: r.slug, archived: false }), { ok: true });
    assert.equal((await pcDemo()).chats.find((c) => c.slug === r.slug).archived, false);
    await pcClose(r.slug);

    // a background task that runs after the turn ended
    await sleep(1100);   // the next second: a new name
    const b = await post('/api/project-chat', { project: 'demo', type: 'ask', text: 'background job' });
    assert.equal(b.ok, true, JSON.stringify(b));
    made.push(b.slug);
    await pcUntil(async () => { const c = await pcChat(b.slug); return !c.busy && c.bg === 1; }, 'the background task');
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: b.slug, archived: true }), { ok: false, output: busyText });
    await pcClose(b.slug);
  } finally {
    for (const s of made) rmSync(path.join(pcAskDir(), s + '.json'), { force: true });
  }

  // every archived chat is in the state, with no cap
  const old = ['chat-20200101-000000', 'chat-20200101-000001', 'chat-20200101-000002'];
  for (const s of old) writeFileSync(path.join(pcAskDir(), s + '.json'), JSON.stringify({ root: true, chat: 'ask', title: 'Old question', archived: true }));
  // a chat file with a chat- name but no `chat` kind is not a project chat: not listed, and its archive gives 404
  const noKind = 'chat-20200101-000003';
  writeFileSync(path.join(pcAskDir(), noKind + '.json'), JSON.stringify({ root: true }));
  try {
    const chats = (await pcDemo()).chats.filter((c) => old.includes(c.slug));
    assert.deepEqual(chats.map((c) => [c.slug, c.archived, c.title]), old.slice().reverse().map((s) => [s, true, 'Old question']));
    assert.equal((await pcDemo()).chats.some((c) => c.slug === noKind), false);
    assert.deepEqual(await post('/api/project-chat/archive', { project: 'demo', slug: noKind, archived: true }), { error: 'not a project chat' });
    assert.deepEqual(JSON.parse(readFileSync(path.join(pcAskDir(), noKind + '.json'), 'utf8')), { root: true }, 'not archived');
  } finally { for (const s of [...old, noKind]) rmSync(path.join(pcAskDir(), s + '.json'), { force: true }); }
});

test('GET /api/chat-search: finds a project chat by the text of one answer, in the picked projects only', async () => {
  // a made-up chat whose title does not hold the words; only its answer does
  const slug = 'chat-20990102-000000', ses = 'ses-text-search-probe';
  const chatFile = path.join(pcAskDir(), slug + '.json');
  const tDir = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  const transcript = path.join(tDir, ses + '.jsonl');
  mkdirSync(pcAskDir(), { recursive: true });
  mkdirSync(tDir, { recursive: true });
  writeFileSync(chatFile, JSON.stringify({ root: true, chat: 'ask', title: 'Zephyr question', own: [ses], createdAt: '2099-01-02T00:00:00Z' }));
  const rec = (type, uuid, text) => JSON.stringify({ type, uuid, message: { role: type, content: [{ type: 'text', text }] } });
  writeFileSync(transcript, [rec('user', 'u-1', 'Why is the zephyr build red?'), rec('assistant', 'u-2', 'The zephyr build did not start: the runner was offline.')].join('\n') + '\n');
  const hitsOf = async (qs) => {
    const res = await get('/api/chat-search' + qs);
    assert.equal(res.status, 200, qs);
    return (await res.json()).hits;
  };
  const ours = (hits) => hits.filter((h) => h.project === 'demo' && h.slug === slug);
  try {
    assert.deepEqual(ours(await hitsOf('?q=did%20not%20start&projects=demo')),
      [{ project: 'demo', slug, snippet: 'The zephyr build did not start: the runner was offline.' }]);
    assert.deepEqual(await hitsOf('?q=ab&projects=demo'), [], 'under 3 characters: no hits');
    assert.deepEqual(await hitsOf('?projects=demo'), [], 'no q: no hits');
    assert.deepEqual(await hitsOf('?q=did%20not%20start&projects=unknown'), [], 'an unknown project');
    assert.deepEqual(await hitsOf('?q=did%20not%20start&projects='), [], 'an empty pick');
    assert.equal(ours(await hitsOf('?q=did%20not%20start')).length, 1, 'no projects parameter: every project');
    await hitsOf('?q=fix(chat)');
    assert.equal(await raw('GET', '/api/chat-search?q=did%20not%20start', { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'cross-site' }), 403, 'another site');
  } finally {
    rmSync(chatFile, { force: true });
    rmSync(transcript, { force: true });
  }
});

test('the server: a project chat start that throws answers with the error code only and logs through redact()', async () => {
  const src = readFileSync(new URL('./project-chat.mjs', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('const projectChatStart = '), src.indexOf('const projectChatArchive = '));
  const c = fn.slice(fn.indexOf('} catch (e) {', fn.indexOf('await ctx.chatMessage(')));
  const body = c.slice(0, c.indexOf('\n    }\n'));
  assert.match(body, /redact\(String\(e\.message \|\| e\)\)/);
  assert.match(body, /output: 'The chat could not start \(' \+ \(\(e && e\.code\) \|\| 'error'\) \+ '\)\. The server log has the details\.'/);
  assert.doesNotMatch(body.replace(/console\.log\([^\n]*\n/g, ''), /e\.message/, 'no message text goes to the page');
  assert.match(body, /rmSync\(file, \{ force: true \}\)/, 'the chat file goes');
});

