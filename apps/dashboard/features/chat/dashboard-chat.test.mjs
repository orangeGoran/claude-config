import { pageCss } from '../../page/styles.mjs';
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

test("counts only the plan's own sessions, not every session in the repo", async () => {
  // claude writes transcripts to one dir per working directory, shared by every plan
  // in a generic project — the plan's own captured log is what tells them apart
  const transcripts = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(transcripts, { recursive: true });
  writeFileSync(path.join(transcripts, 'ses-unrelated.jsonl'), '{}\n');
  writeFileSync(path.join(transcripts, 'ses-mine.jsonl'), '{}\n');

  assert.deepEqual(await post('/api/launchers', {
    project: 'demo',
    launchers: [{ label: 'emits a session id', cmd: `echo '{"type":"system","session_id":"ses-mine"}'` }],
  }), { ok: true });
  assert.deepEqual(await post('/api/launch-generic', { project: 'demo', slug: 'demo-plan', launcher: 0 }), { ok: true });

  const deadline = Date.now() + 20000;
  let p;
  do { await sleep(200); p = await onlyPlan(); } while (Date.now() < deadline && (!p.run || p.live));
  assert.deepEqual(p.sessions.map((x) => x.id), ['ses-mine'], 'the unrelated session is not attributed to this plan');
});

test('the chat follows its session to the VS Code copy once the copy is continued', async () => {
  const q = 'project=demo&slug=demo-plan';
  const transcripts = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', 'demo-plan.json');
  const index = path.join(transcripts, '.vscode-copies.json');
  const copy = path.join(transcripts, 'ses-copy.jsonl');
  mkdirSync(path.dirname(askFile), { recursive: true });
  const pinned = { current: { id: 'ses-mine', base: 'ses-mine', copy: false } };
  writeFileSync(askFile, JSON.stringify(pinned));
  writeFileSync(index, JSON.stringify({ 'ses-mine': 'ses-copy' }));
  try {
    // a copy older than the pinned session was not continued: the pin stays
    writeFileSync(copy, '{}\n');
    const old = new Date(Date.now() - 60000);
    utimesSync(copy, old, old);
    assert.equal((await (await get('/api/chat?' + q)).json()).session, 'ses-mine');
    // a new copy as vscode-session-copy.mjs writes it, just after the run: newer, but nobody
    // continued it (its last record is the script's title), so the pin stays
    const title = JSON.stringify({ type: 'ai-title', aiTitle: 'Auto-pipeline: demo-plan (2026-11-29 22:00)', sessionId: 'ses-copy' }) + '\n';
    writeFileSync(copy, '{}\n' + title);
    utimesSync(copy, new Date(), new Date(Date.now() + 60000));
    assert.equal((await (await get('/api/chat?' + q)).json()).session, 'ses-mine', 'a new copy is not followed');
    // continued in VS Code: a message after the title, the copy is newer, and the panel and the pin move to it
    // (a record with no chat text: a later test reads a new ses-copy and must not see a message from here)
    writeFileSync(copy, '{}\n' + title + '{"type":"system"}\n');
    utimesSync(copy, new Date(), new Date(Date.now() + 60000));
    const st = await (await get('/api/chat?' + q)).json();
    assert.equal(st.session, 'ses-copy');
    assert.deepEqual(st.current, { id: 'ses-copy', base: 'ses-mine', copy: false });
    assert.equal((await (await get('/api/chat/history?' + q)).json()).session, 'ses-copy');
    assert.equal(JSON.parse(readFileSync(askFile, 'utf8')).current.id, 'ses-copy');
    // the VS Code copy keeps its tab after a switch away (the old chat file has no bases)
    const tabs = async () => (await (await get('/api/chat?' + q)).json()).tabs.map((t) => [t.id, t.kind]);
    assert.deepEqual(await tabs(), [['ses-mine', 'run'], ['ses-copy', 'copy']]);
    assert.deepEqual(await post('/api/chat/switch', { project: 'demo', slug: 'demo-plan', id: 'ses-mine' }), { ok: true });
    const saved = JSON.parse(readFileSync(askFile, 'utf8'));
    assert.deepEqual([saved.copies, saved.bases], [['ses-copy'], { 'ses-copy': 'ses-mine' }]);
    assert.deepEqual(await tabs(), [['ses-mine', 'run'], ['ses-copy', 'copy']]);
  } finally {
    for (const f of [askFile, index, copy]) rmSync(f, { force: true });
  }
});

test("the chat continues the plan's session live: history, permission prompts, selected lines, fork", async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const calls = () => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8').trim().split('\n');
  const spawns = () => calls().filter((l) => l.startsWith('-p ') && l.includes('--resume'));
  const send = (data) => post('/api/chat/send', { ...who, ...data });

  // the / menu and the model picker come from the protocol's first answer; pages asking at
  // the same time share one lookup
  const [meta, meta2] = await Promise.all([1, 2].map(async () => (await get('/api/chat/meta?' + q)).json()));
  assert.deepEqual(meta2, meta);
  assert.equal(calls().filter((l) => l.startsWith('-p ') && !l.includes('--resume')).length, 1, 'one lookup for both pages');
  assert.deepEqual(meta.commands, [{ name: 'code-review', description: 'Review the diff', hint: '[level]' }]);
  assert.deepEqual(meta.models.map((m) => m.value), ['default', 'haiku']);
  assert.equal(meta.contextMax, 200000, 'the window size is known before the first message');
  const ev = await get('/api/chat/events?' + q);
  const reader = ev.body.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /^event: state\ndata: \{"live":false/);
  await reader.cancel();

  assert.deepEqual(await send({ text: 'why the service?',
    selection: { file: 'src/a.ts', side: 'new', start: 3, end: 4, text: 'x\ny' } }), { ok: true });
  let h = await until(async () => { const r = await history(); return r.items.some((i) => i.k === 'agent') && r; }, 'the answer');
  assert.equal(h.session, 'ses-mine');
  assert.deepEqual(h.items.map((i) => i.k + ':' + i.text), ['you:why the service?', 'agent:answer: why the service?']);
  assert.deepEqual(h.items[0].sel, ['a.ts:3-4']);
  assert.deepEqual(h.items[0].selText, ['x\ny'], 'the chip can show the text that went with the message');
  assert.equal((await chat()).startedAt, h.items[0].at, 'the header shows when the session started');
  assert.match(readFileSync(path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), 'ses-mine.jsonl'), 'utf8'),
    /<ide_selection>The user selected the lines 3 to 4 from [^:]*\/src\/a\.ts:\\nx\\ny/);
  assert.equal(spawns().length, 1);
  assert.match(spawns()[0], /--setting-sources user,project,local --permission-prompt-tool stdio --permission-mode default --resume ses-mine$/);

  // the same claude answers the next message, and asks before the merge
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.equal((await chat()).live, true, 'the session stays open between messages');
  // the open session reports its own context size
  // wait for the live answer (max set too), not the transcript fallback of chatContext() ({ used, max: 0 }) (issue #322)
  await until(async () => { const c = (await chat()).context; return c?.used === 150000 && c.max === 200000; }, 'the live context size');
  assert.deepEqual((await chat()).context, { used: 150000, max: 200000 });
  // a finished answer stays in the live area until the log has it, and the log's copy comes by itself
  const events = [];
  const stream = (await get('/api/chat/events?' + q)).body.getReader();
  (async () => { for (;;) { const { value, done } = await stream.read(); if (done) return;
    for (const m of new TextDecoder().decode(value).matchAll(/^event: (\w+)\ndata: (.*)$/gm)) events.push([m[1], JSON.parse(m[2]), Date.now()]); } })().catch(() => {});
  // the live area drops a landed block at its next look, so under load the first answer can still be there (issue #387)
  await until(async () => !(await chat()).landing.length, 'the first answer to leave the live area');
  assert.deepEqual(await send({ text: 'late answer' }), { ok: true });
  const waiting = await until(async () => { const s = await chat(); return s.landing.length && s; }, 'the finished answer');
  const sentAt = Date.now(), lateItem = (r) => r.items.find((i) => i.text === 'answer: late answer');
  assert.deepEqual([waiting.partial, waiting.landing[0].text], ['', 'answer: late answer']);
  const early = await history();
  assert.ok(!lateItem(early) && early.landed < waiting.landing[0].id, 'not in the log yet');
  assert.ok(events.some(([e, d]) => e === 'delta' && d.reset && d.landing?.[0]?.text === 'answer: late answer'));
  await until(async () => events.some(([e, , at]) => e === 'history' && at - sentAt > 1200), 'a look at the log once it has the answer');
  const landed = await history();
  assert.ok(lateItem(landed) && landed.landed >= waiting.landing[0].id, 'in the log, out of the live area');
  assert.ok((await chat()).busy, 'the log told the page before the turn ended');
  assert.deepEqual((await chat()).landing, []);
  await until(async () => !(await chat()).busy, 'the end of the turn');
  await stream.cancel();
  assert.deepEqual(await send({ text: 'merge main please', mode: 'acceptEdits' }), { ok: true });
  let st = await until(async () => { const s = await chat(); return s.waits.length && s; }, 'the permission card');
  assert.deepEqual(st.waits.map((w) => [w.tool, w.what, w.always]), [['Bash', 'git merge main', true]]);
  assert.equal((await onlyPlan()).chatWaits, 1);
  assert.deepEqual(await post('/api/chat/answer', { ...who, id: st.waits[0].id, allow: true, always: true }), { ok: true });
  h = await until(async () => { const r = await history(); return r.items.some((i) => i.text === 'answer: merge main please (merged)') && r; }, 'the merge');
  assert.deepEqual(h.items.filter((i) => i.k === 'tool').map((i) => [i.name, i.sum, i.done, i.out]), [['Bash', 'git merge main', true, 'merged']]);
  assert.equal(spawns().length, 1, 'one claude for the whole chat');
  assert.ok(calls().includes('control set_permission_mode acceptEdits'));
  // "for this chat" keeps the rule in the session, never in the repo's settings
  assert.ok(calls().some((l) => l.startsWith('answer allow') && l.includes('"destination":"session"')));
  assert.equal((await post('/api/chat/answer', { ...who, id: 'perm-1', allow: true })).ok, false);

  // an edit can be allowed for the whole chat: the session switches to acceptEdits
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.deepEqual(await send({ text: 'edit a.txt', mode: 'default' }), { ok: true });
  st = await until(async () => { const s = await chat(); return s.waits.length && s; }, 'the edit card');
  assert.deepEqual(st.waits.map((w) => [w.tool, w.edits, w.always]), [['Edit', true, false]]);
  assert.deepEqual(await post('/api/chat/answer', { ...who, id: st.waits[0].id, allow: true, edits: true }), { ok: true });
  assert.equal((await chat()).mode, 'acceptEdits');
  await until(async () => calls().some((l) => l === 'answer allow [{"type":"setMode","mode":"acceptEdits","destination":"session"}]'), 'the setMode answer');
  await until(async () => !(await chat()).busy, 'the end of the turn');

  // a message sent while the agent works can share its turn and its one result; the chat
  // must still end up idle
  assert.deepEqual(await send({ text: 'slow one', mode: 'acceptEdits' }), { ok: true });
  assert.deepEqual(await send({ text: 'and two', mode: 'acceptEdits' }), { ok: true });
  await until(async () => (await history()).items.some((i) => i.text === 'answer: slow one + and two'), 'the shared answer');
  await until(async () => !(await chat()).busy, 'idle after one result for two messages');
  assert.equal((await onlyPlan()).chatting, false);

  // an approved plan ends Plan mode; picking Plan mode again is sent again
  assert.deepEqual(await send({ text: 'plan it', mode: 'plan' }), { ok: true });
  st = await until(async () => { const s = await chat(); return s.waits.length && s; }, 'the plan card');
  assert.deepEqual(st.waits.map((w) => [w.plan, w.detail]), [[true, '# Plan\n1. edit a.txt']]);
  assert.deepEqual(await post('/api/chat/answer', { ...who, id: st.waits[0].id, allow: true }), { ok: true });
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.equal((await chat()).mode, 'default');
  const sets = () => calls().filter((l) => l === 'control set_permission_mode plan').length;
  const before = sets();
  assert.deepEqual(await post('/api/chat/mode', { ...who, mode: 'plan', model: 'default' }), { ok: true });
  await until(async () => sets() === before + 1, 'Plan mode sent again');
  // the next turn reports the mode claude is in, and the page follows it
  assert.deepEqual(await send({ text: 'what now?', mode: 'plan' }), { ok: true });
  await until(async () => !(await chat()).busy && (await history()).items.some((i) => i.text === 'answer: what now?'), 'the answer');
  assert.equal((await chat()).mode, 'plan');

  // Closed, the size comes from the transcript's last answer; a compact makes that out of date,
  // so the size claude reported after the compact is what stays
  await until(async () => !(await chat()).busy, 'the end of the turn');
  await post('/api/chat/fork', who);
  await post('/api/chat/new', who);
  assert.deepEqual((await chat()).context, { used: 150000, max: 200000 });
  assert.deepEqual(await send({ text: '/compact' }), { ok: true });
  await until(async () => (await chat()).context?.used === 30000, 'the size after the compact');
  await post('/api/chat/new', who);
  st = await chat();
  assert.deepEqual([st.live, st.context], [false, { used: 30000, max: 200000 }]);
  assert.ok((await history()).items.some((i) => i.text === 'The earlier conversation was compacted'));

  // Fork: the next message goes on in a copy, which is not one of the plan's sessions
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
  assert.equal((await chat()).live, false);
  assert.deepEqual(await send({ text: 'and in a copy?' }), { ok: true });
  h = await until(async () => { const r = await history(); return r.session === 'ses-copy' && r.items.some((i) => i.text === 'answer: and in a copy?') && r; }, 'the copy');
  assert.match(spawns().at(-1), /--resume ses-mine --fork-session$/);
  st = await chat();
  assert.deepEqual([st.current, st.fork], [{ id: 'ses-copy', base: 'ses-mine', copy: true }, false]);
  assert.deepEqual((await onlyPlan()).sessions.map((s) => s.id), ['ses-mine']);

  // New chat: back to the run's latest session
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
  st = await chat();
  assert.deepEqual([st.live, st.session], [false, 'ses-mine']);
  assert.equal((await onlyPlan()).asked, true);
  assert.equal((await send({ text: '  ' })).ok, false);

  // Session tabs: the run's latest session and the copy, each one a click away
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', 'demo-plan.json');
  const ask = () => JSON.parse(readFileSync(askFile, 'utf8'));
  assert.deepEqual((await chat()).tabs.map((t) => [t.id, t.kind]), [['ses-mine', 'run'], ['ses-copy', 'copy']]);
  assert.deepEqual(ask().bases, { 'ses-copy': 'ses-mine' }, 'the base of the copy is recorded');
  // a click on the open tab cancels a pending Fork
  assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
  assert.equal((await chat()).fork, true);
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  st = await chat();
  assert.deepEqual([st.fork, st.session], [false, 'ses-mine']);
  // switch to the copy: the panel shows it, and the next message continues it, not a new fork
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-copy' }), { ok: true });
  // the pin keeps the time of the click (at): a VS Code copy older than the click is not followed
  const pin = (c) => c && { id: c.id, base: c.base, copy: c.copy };
  st = await chat();
  assert.deepEqual(pin(st.current), { id: 'ses-copy', base: 'ses-mine', copy: true });
  assert.ok(Math.abs(st.current.at - Date.now()) < 10000, 'at is the time of the click');
  assert.equal((await history()).session, 'ses-copy');
  assert.deepEqual(await send({ text: 'back in the copy' }), { ok: true });
  await until(async () => (await history()).items.some((i) => i.text === 'answer: back in the copy'), 'the answer in the copy');
  assert.match(spawns().at(-1), /--resume ses-copy$/);
  assert.equal((await chat()).tabs.find((t) => t.id === 'ses-copy').last, 'back in the copy');
  // a click on the open tab keeps the open claude
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.equal((await chat()).live, true);
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-copy' }), { ok: true });
  assert.equal((await chat()).live, true, 'the open tab does not close claude');
  // a switch while the agent works: the copy's claude goes on in its tab, and the run tab gets a claude of its own
  assert.deepEqual(await send({ text: 'step one' }), { ok: true });
  await until(async () => (await chat()).busy, 'the agent at work');
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  st = await chat();
  assert.deepEqual([st.session, st.live, st.busy], ['ses-mine', false, false], 'the run tab is open, with no claude yet');
  assert.deepEqual(st.tabs.map((t) => [t.id, t.working]), [['ses-mine', false], ['ses-copy', true]], 'the copy tab still works');
  assert.equal((await onlyPlan()).chatting, true, 'the plan shows working while a tab that is not open works');
  const spawned = spawns().length;
  assert.deepEqual(await send({ text: 'while the copy works' }), { ok: true });
  await until(async () => (await history()).items.some((i) => i.text === 'answer: while the copy works'), 'the answer in the run tab');
  assert.equal(spawns().length, spawned + 1, 'the run tab has its own claude');
  assert.match(spawns().at(-1), /--resume ses-mine$/);
  await until(async () => !(await chat()).tabs.find((t) => t.id === 'ses-copy').working, 'the end of the step in the copy tab');
  assert.equal((await history()).items.some((i) => /step one/.test(i.text || '')), false, 'the copy tab never wrote into the run tab');
  await until(async () => !(await chat()).busy, 'the end of the turn in the run tab');
  // back to the run tab (open already): the copy is still not a run session
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  st = await chat();
  assert.deepEqual([st.session, pin(st.current)], ['ses-mine', { id: 'ses-mine', base: 'ses-mine', copy: false }]);
  assert.deepEqual((await onlyPlan()).sessions.map((s) => s.id), ['ses-mine']);
  // a switch to another tab cancels a pending Fork, and the copy's base comes from bases
  writeFileSync(askFile, JSON.stringify({ ...ask(), bases: { 'ses-copy': 'ses-other' } }));
  assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-copy' }), { ok: true });
  st = await chat();
  assert.deepEqual([st.fork, pin(st.current)], [false, { id: 'ses-copy', base: 'ses-other', copy: true }]);
  writeFileSync(askFile, JSON.stringify({ ...ask(), bases: { 'ses-copy': 'ses-mine' } }));
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  // a copy with no transcript gets no tab, and an id that is not a tab is refused
  writeFileSync(askFile, JSON.stringify({ ...ask(), copies: [...ask().copies, 'ses-gone'] }));
  assert.deepEqual((await chat()).tabs.map((t) => t.id), ['ses-mine', 'ses-copy']);
  for (const id of ['ses-gone', 'ses-nope'])
    assert.equal((await post('/api/chat/switch', { ...who, id })).ok, false, id);
  assert.equal((await chat()).session, 'ses-mine');
  // an open copy whose transcript is gone can still go back to the run
  writeFileSync(askFile, JSON.stringify({ ...ask(), current: { id: 'ses-gone', base: 'ses-mine', copy: true } }));
  assert.deepEqual((await chat()).tabs.map((t) => t.id), ['ses-mine', 'ses-copy']);
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-mine' }), { ok: true });
  assert.deepEqual(pin((await chat()).current), { id: 'ses-mine', base: 'ses-mine', copy: false });
  writeFileSync(askFile, JSON.stringify({ ...ask(), copies: ask().copies.filter((id) => id !== 'ses-gone') }));
  // × closes a copy tab: the run tab cannot be closed; an open copy goes back to the run tab first
  assert.deepEqual(await post('/api/chat/close-tab', { ...who, id: 'ses-mine' }), { ok: false, output: 'The run tab cannot be closed.' });
  assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-copy' }), { ok: true });
  const kept = { copies: ask().copies, bases: ask().bases };
  assert.deepEqual(await post('/api/chat/close-tab', { ...who, id: 'ses-copy' }), { ok: true });
  st = await chat();
  assert.deepEqual(st.tabs.map((t) => t.id), ['ses-mine'], 'the copy tab is gone');
  assert.deepEqual([st.session, pin(st.current)], ['ses-mine', { id: 'ses-mine', base: 'ses-mine', copy: false }]);
  assert.equal(ask().copies.includes('ses-copy'), false);
  assert.equal((await post('/api/chat/close-tab', { ...who, id: 'ses-copy' })).ok, false, 'a closed tab is no tab any more');
  writeFileSync(askFile, JSON.stringify({ ...ask(), ...kept }));
});

test('Stop ends the running turn only: the turn its queued messages start stays alive', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };

  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'hold this turn' }), { ok: true });
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'queued note' }), { ok: true });
  assert.deepEqual(await post('/api/chat/stop', who), { ok: true });
  await sleep(8500);   // past the wait for a turn that does not end on the interrupt
  const st = await chat();
  assert.deepEqual([st.live, st.busy, st.error], [true, true, ''], 'the new turn is still working');
  await until(async () => (await history()).items.some((i) => i.text === 'answer: queued note'), 'the answer to the queued message');
  await until(async () => !(await chat()).busy, 'the end of the turn');

  // a turn that ignores the interrupt still ends with the process
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'hang here' }), { ok: true });
  assert.deepEqual(await post('/api/chat/stop', who), { ok: true });
  await until(async () => !(await chat()).live, 'the process to be closed');
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
});

test('Run in background moves a running call of the chat to the background', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const calls = () => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8');
  const until = async (fn, what) => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };

  assert.deepEqual(await post('/api/chat/background', { ...who, id: 'tl1' }),
    { ok: false, output: 'Nothing runs in this chat now.' }, 'an idle chat has nothing to move');
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'longbash please' }), { ok: true });
  const tool = await until(async () => (await history()).items.find((i) => i.k === 'tool' && /sleep 600/.test((i.sum || '') + (i.input || ''))), 'the running Bash row');
  assert.deepEqual([tool.id, tool.done], ['tl1', false], 'the row carries its tool call id for the button');
  assert.equal((await chat()).busy, true);
  assert.equal((await post('/api/chat/background', { ...who, id: 'a b' })).output, 'bad tool call');
  assert.deepEqual(await post('/api/chat/background', { ...who, id: 'tl1' }), { ok: true });
  assert.match(calls(), /control background_tasks tl1/, 'claude got the control request with the tool call id');
  const gone = await post('/api/chat/background', { ...who, id: 'tl-gone' });
  assert.equal(gone.ok, false, 'a call claude did not move is reported');
  assert.match(gone.output, /may have just finished/);

  assert.deepEqual(await post('/api/chat/stop', who), { ok: true });
  await until(async () => !(await chat()).live, 'the process to be closed');
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
});

test('a chat with a background task still running counts as working, not as your turn', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'background check' }), { ok: true });
  const mid = await until(async () => { const st = await chat(); return !st.busy && st.bg === 1 && st; }, 'the end of the first turn');
  assert.equal(mid.bg, 1, 'the turn ended, the background task runs');
  assert.equal((await onlyPlan()).chatting, true, 'the plan shows working while the task runs');
  await until(async () => { const st = await chat(); return !st.busy && st.bg === 0; }, 'the end of the background task');
  assert.equal((await onlyPlan()).chatting, false, 'done: the plan is idle again');
  // a Fork while a background task runs: the claude goes on in its tab with the task, it is not closed
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'background again' }), { ok: true });
  const open = await until(async () => { const st = await chat(); return !st.busy && st.bg === 1 && st; }, 'the second background task');
  assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
  let st = await chat();
  assert.deepEqual([st.live, st.fork], [false, true], 'the next message forks');
  assert.equal(st.tabs.find((t) => t.id === open.session)?.working, true, 'the tab of the task still works');
  assert.equal((await onlyPlan()).chatting, true, 'the plan shows working while the task runs');
  await until(async () => (await onlyPlan()).chatting === false, 'the end of the task in its tab');
  st = await chat();
  assert.equal(st.tabs.some((t) => t.working), false, 'no tab works any more');
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
});

test('the header usage shows the Claude limit from a chat and the Codex limit from its newest session file', async () => {
  const who = { project: 'demo', slug: 'demo-plan' };
  const day = path.join(home, '.codex', 'sessions', '2026', '11', '20');
  mkdirSync(day, { recursive: true });
  const resets = Math.floor(Date.now() / 1000) + 3600;
  const tc = (primary, limitId = 'codex') => JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: {
    limit_id: limitId, primary, secondary: { used_percent: 9, window_minutes: 10080, resets_at: resets }, plan_type: 'prolite' } } });
  writeFileSync(path.join(day, 'rollout-a.jsonl'), [
    tc({ used_percent: 10, window_minutes: 300, resets_at: resets }),
    tc({ used_percent: 31.6, window_minutes: 300, resets_at: resets }),
    tc({ used_percent: 99, window_minutes: 300, resets_at: resets }, 'other-model'),   // another limit: skipped
    '{"type":"event_msg","payload":{"type":"agent_message"}}',
  ].join('\n') + '\n');
  try {
    let u = await (await get('/api/usage')).json();
    assert.deepEqual(u.codex.windows.map((w) => [w.name, w.pct]), [['five_hour', 32], ['seven_day', 9]]);
    assert.equal(u.codex.plan, 'prolite');

    assert.deepEqual(await post('/api/chat/send', { ...who, text: 'usage check' }), { ok: true });
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !(u = await (await get('/api/usage')).json()).claude.windows.length) await sleep(100);
    assert.deepEqual(u.claude.windows.map((w) => [w.name, w.pct]), [['seven_day', 42]]);
    assert.ok(u.claude.windows[0].resetsAt > Date.now());
  } finally {
    rmSync(path.join(home, '.codex'), { recursive: true, force: true });
    // let the turn end before the next test, like the other chat tests
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && (await (await get('/api/chat?project=demo&slug=demo-plan')).json()).busy) await sleep(100);
    await sleep(1500);
    await post('/api/chat/new', who);
  }
});

test('the header usage reads the Claude limits from the usage API with the login token, and keeps the last reading when it fails', async () => {
  const creds = path.join(home, '.claude', '.credentials.json');
  const usageFile = path.join(home, '.claude', 'pipeline-dashboard', 'usage-claude.json');
  const login = (expiresAt) => writeFileSync(creds, JSON.stringify({ claudeAiOauth: { accessToken: 'sk-test-0000', expiresAt } }));
  const resets = new Date(Date.now() + 3600 * 1000).toISOString();
  rmSync(usageFile, { force: true });
  usageApi.calls.length = 0;
  try {
    // no login: no call, no reading
    let u = await (await get('/api/usage')).json();
    assert.deepEqual(usageApi.calls, []);
    assert.deepEqual(u.claude.windows, []);

    // the API gives utilization in percent
    login(Date.now() + 3600 * 1000);
    usageApi.body = { five_hour: { utilization: 46.0, resets_at: resets }, seven_day: { utilization: 61.0, resets_at: resets }, seven_day_opus: null };
    u = await (await get('/api/usage')).json();
    assert.deepEqual(usageApi.calls, ['Bearer sk-test-0000']);
    assert.deepEqual(u.claude.windows.map((w) => [w.name, w.pct]), [['five_hour', 46], ['seven_day', 61]]);
    assert.equal(u.claude.windows[0].resetsAt, Date.parse(resets));

    // a failure keeps the last reading
    usageApi.status = 500;
    u = await (await get('/api/usage')).json();
    assert.equal(usageApi.calls.length, 2);
    assert.deepEqual(u.claude.windows.map((w) => [w.name, w.pct]), [['five_hour', 46], ['seven_day', 61]]);

    // an expired token is not sent (Claude Code renews it, not the dashboard)
    login(Date.now() - 1000);
    await get('/api/usage');
    assert.equal(usageApi.calls.length, 2);
  } finally {
    Object.assign(usageApi, { status: 200, body: {} });
    rmSync(creds, { force: true });
    rmSync(usageFile, { force: true });
  }
});

test('an account switch: an idle chat goes on in the same session with the new account at its next message', async () => {
  const who = { project: 'demo', slug: 'demo-plan' }, log = path.join(ghDir, 'claude-calls.log');
  const main = path.join(home, '.claude.json'), dir = path.join(home, '.claude-accounts', 'a2');
  const person = (email) => JSON.stringify({ oauthAccount: { accountUuid: 'id-' + email, emailAddress: email } });
  const calls = () => readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('-p ') && l.includes('--resume') || l.startsWith('account '));
  const chat = async () => (await get('/api/chat?project=demo&slug=demo-plan')).json();
  const idle = () => waitFor(async () => !(await chat()).busy);
  writeFileSync(main, person('ana@example.test'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, '.claude.json'), person('ben@example.test'));
  try {
    assert.deepEqual(await post('/api/chat/send', { ...who, text: 'first account' }), { ok: true });
    await idle();
    const session = (await chat()).session, before = calls().length;
    assert.deepEqual(await post('/api/chat/send', { ...who, text: 'same account' }), { ok: true });
    await idle();
    assert.equal(calls().length, before, 'no switch: the same claude takes the message');
    assert.deepEqual(await post('/api/usage/account', { key: 'a2' }), { ok: true });
    assert.deepEqual(await post('/api/chat/send', { ...who, text: 'second account' }), { ok: true });
    await waitFor(() => calls().length === before + 2);
    await idle();
    const [start, account] = calls().slice(before);
    assert.match(start, new RegExp('--resume ' + session + '( |$)'));
    assert.equal(account, 'account a2');
    const u = (await (await get('/api/usage')).json()).claude;
    assert.equal(u.account.email, 'ben@example.test');
    assert.deepEqual(u.windows.map((w) => w.pct), [42]);
  } finally {
    await post('/api/usage/account', { key: 'main' });
    await post('/api/chat/new', who);
    rmSync(main, { force: true });
    rmSync(path.join(home, '.claude-accounts'), { recursive: true, force: true });
  }
});

test('a chat outlives a server restart: the new server shows its question and the same claude answers', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const spawns = () => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8').trim().split('\n')
    .filter((l) => l.startsWith('-p ') && l.includes('--resume')).length;

  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'merge main after the restart' }), { ok: true });
  await until(async () => (await chat()).waits.length, 'the permission card');
  const before = spawns();

  // launchctl kickstart -k ends the server at once, as SIGKILL does here
  await stop(server);
  server = await start();
  const st = await until(async () => { const s = await chat(); return s.waits.length && s; }, 'the question after the restart');
  assert.deepEqual([st.live, st.busy, st.waits.map((w) => w.what)], [true, true, ['git merge main']]);
  assert.equal((await onlyPlan()).chatWaits, 1);

  assert.deepEqual(await post('/api/chat/answer', { ...who, id: st.waits[0].id, allow: true }), { ok: true });
  await until(async () => (await history()).items.some((i) => i.text === 'answer: merge main after the restart (merged)'), 'the answer');
  await until(async () => !(await chat()).busy, 'the end of the turn');
  assert.equal(spawns(), before, 'the same claude went on: none was started again');

  // a second restart after the answer: the question does not come back
  await stop(server);
  server = await start();
  await until(async () => (await chat()).live, 'the chat after the second restart');
  assert.deepEqual([(await chat()).busy, (await chat()).waits], [false, []]);
  assert.deepEqual(await post('/api/chat/new', who), { ok: true });
});

test("a root chat's run tab resumes its own session", async () => {
  const slug = '20261127-000000-root-plan', q = 'project=demo&slug=' + slug, who = { project: 'demo', slug };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const history = async () => (await get('/api/chat/history?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const spawns = () => readFileSync(path.join(ghDir, 'claude-calls.log'), 'utf8').trim().split('\n')
    .filter((l) => l.startsWith('-p ') && l.includes('--resume'));
  const transcripts = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', slug + '.json');
  const files = [path.join(plansDir, slug + '.md'), path.join(transcripts, 'ses-root.jsonl'), path.join(transcripts, 'ses-rootcopy.jsonl'), askFile];
  writeFileSync(files[0], '# Root plan\n');
  writeFileSync(files[1], '{}\n');
  writeFileSync(files[2], '{}\n');
  mkdirSync(path.dirname(askFile), { recursive: true });
  writeFileSync(askFile, JSON.stringify({ root: true, own: ['ses-root'], current: { id: 'ses-rootcopy', base: 'ses-root', copy: true },
    copies: ['ses-rootcopy'], bases: { 'ses-rootcopy': 'ses-root' } }));
  try {
    assert.deepEqual((await chat()).tabs.map((t) => [t.id, t.kind]), [['ses-root', 'run'], ['ses-rootcopy', 'copy']]);
    assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-root' }), { ok: true });
    assert.deepEqual({ ...(await chat()).current, at: 0 }, { id: 'ses-root', base: 'ses-root', copy: false, at: 0 }, 'pinned, so the next message resumes it');
    assert.deepEqual(await post('/api/chat/send', { ...who, text: 'home again' }), { ok: true });
    await until(async () => (await history()).items.some((i) => i.text === 'answer: home again'), 'the answer');
    await until(async () => !(await chat()).busy, 'the end of the turn');
    assert.match(spawns().at(-1), /--resume ses-root$/);
  } finally {
    // a failed assertion can leave the fake claude busy, and New chat refuses a busy chat
    await post('/api/chat/stop', who);
    for (let i = 0; i < 100 && (await chat()).busy; i++) await sleep(100);
    await post('/api/chat/new', who);
    for (const f of files) rmSync(f, { force: true });
  }
});

test('a fork of a VS Code copy keeps the copy it came from as a tab', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  const chat = async () => (await get('/api/chat?' + q)).json();
  const until = async (fn, what) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { const v = await fn(); if (v) return v; await sleep(100); }
    assert.fail('timed out waiting for ' + what);
  };
  const transcripts = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'demo', 'ask', 'demo-plan.json');
  const vsc = path.join(transcripts, 'ses-vsc.jsonl'), saved = readFileSync(askFile, 'utf8');
  writeFileSync(vsc, '{}\n');
  // the chat followed a VS Code copy: pinned to it, but the copy is not in copies
  writeFileSync(askFile, JSON.stringify({ ...JSON.parse(saved), current: { id: 'ses-vsc', base: 'ses-mine', copy: false }, copies: [], bases: {}, fork: false }));
  try {
    assert.deepEqual(await post('/api/chat/fork', who), { ok: true });
    // a long message: the tab's last text is cut to 120 characters
    const text = 'fork the vs code copy ' + 'a'.repeat(130);
    assert.deepEqual(await post('/api/chat/send', { ...who, text }), { ok: true });
    await until(async () => (await chat()).current?.id === 'ses-copy', 'the new copy');
    await until(async () => !(await chat()).busy, 'the end of the turn');
    const st = await chat();
    assert.deepEqual(st.tabs.map((t) => [t.id, t.kind]), [['ses-mine', 'run'], ['ses-vsc', 'copy'], ['ses-copy', 'copy']]);
    assert.equal(JSON.parse(readFileSync(askFile, 'utf8')).bases['ses-vsc'], 'ses-mine');
    const tab = st.tabs.find((t) => t.id === 'ses-copy');
    assert.equal(tab.last, text.slice(0, 120));
    assert.equal(tab.at, statSync(path.join(transcripts, 'ses-copy.jsonl')).mtimeMs, 'at is the transcript mtime');
  } finally {
    await post('/api/chat/stop', who);
    for (let i = 0; i < 100 && (await chat()).busy; i++) await sleep(100);
    await post('/api/chat/new', who);
    writeFileSync(askFile, saved);
    rmSync(vsc, { force: true });
  }
});

test('a pipeline run continued in VS Code: the run tab is the run session, and a click on it stays there', async () => {
  const root = path.join(tmp, 'vscpipe'), slug = '20261129-000000-vsc-pipe', q = 'project=vscpipe&slug=' + slug;
  const who = { project: 'vscpipe', slug };
  const wt = path.join(tmp, 'worktrees', 'vscpipe', slug);
  const dir = path.join(home, '.claude', 'projects', wt.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(path.join(root, '.claude', 'scripts'), { recursive: true });
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  mkdirSync(wt, { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(root, '.claude', 'scripts', 'auto-pipeline.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(path.join(root, '.plans', slug + '.md'), '# VS Code pipe\n');
  const you = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text }, timestamp: '2026-11-29T10:00:00Z' }) + '\n';
  const run = path.join(dir, 'ses-run.jsonl'), vsc = path.join(dir, 'ses-vsc.jsonl');
  writeFileSync(run, you('run the plan'));
  // a long copy: its last message is far before the end, so the tab text reads more than the end
  const filler = (JSON.stringify({ type: 'progress', data: 'x'.repeat(1000) }) + '\n').repeat(300);
  writeFileSync(vsc, you('go on in vs code') + filler);
  const old = new Date(Date.now() - 120000), mid = new Date(Date.now() - 60000);
  utimesSync(run, old, old);
  utimesSync(vsc, mid, mid);
  writeFileSync(path.join(dir, '.vscode-copies.json'), JSON.stringify({ 'ses-run': 'ses-vsc' }));
  const reg = path.join(home, '.claude', 'pipeline-projects.json'), was = readFileSync(reg, 'utf8');
  writeFileSync(reg, JSON.stringify({ projects: [...JSON.parse(was).projects,
    { name: 'vscpipe', client: 'Test', root, plansDir: path.join(root, '.plans'), launchers: [] }] }));
  const askFile = path.join(home, '.claude', 'pipeline-dashboard', 'state', 'vscpipe', 'ask', slug + '.json');
  const chat = async () => (await get('/api/chat?' + q)).json();
  try {
    let st = await chat();
    // no tab picked: the chat opens the VS Code copy, as before, and the run session has the run tab
    assert.equal(st.latest, 'ses-vsc');
    assert.equal(st.session, 'ses-vsc');
    assert.deepEqual(st.tabs.map((t) => [t.id, t.kind]), [['ses-run', 'run'], ['ses-vsc', 'copy']]);
    assert.equal(st.tabs[1].last, 'go on in vs code', 'found before the last 256 KB');
    assert.equal(st.tabs[0].last, 'run the plan');
    // a click on the run tab stays on the run session, though its VS Code copy is newer
    assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-run' }), { ok: true });
    st = await chat();
    assert.equal(st.current.id, 'ses-run');
    assert.equal(st.session, 'ses-run');
    assert.deepEqual(st.tabs.map((t) => [t.id, t.kind]), [['ses-run', 'run'], ['ses-vsc', 'copy']], 'the copy keeps its tab');
    assert.equal(JSON.parse(readFileSync(askFile, 'utf8')).bases['ses-vsc'], 'ses-run');
    // back to the copy, then to the run again: the run tab still wins
    assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-vsc' }), { ok: true });
    assert.equal((await chat()).current.id, 'ses-vsc');
    assert.deepEqual(await post('/api/chat/switch', { ...who, id: 'ses-run' }), { ok: true });
    assert.equal((await chat()).current.id, 'ses-run');
    // you go on in the VS Code copy after the click: the chat follows it again
    const later = new Date(Date.now() + 60000);
    utimesSync(vsc, later, later);
    assert.equal((await chat()).current.id, 'ses-vsc');
  } finally {
    writeFileSync(reg, was);
    rmSync(askFile, { force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a new step refreshes the log, so a queued message the agent has read moves above the step', async () => {
  const q = 'project=demo&slug=demo-plan', who = { project: 'demo', slug: 'demo-plan' };
  await sleep(1500);   // the last turn's own late history events are over
  const ctl = new AbortController();
  const ev = await fetch(`http://127.0.0.1:${port}/api/chat/events?${q}`, { signal: ctl.signal });
  let text = '';
  const read = (async () => { for await (const c of ev.body) text += Buffer.from(c).toString(); })().catch(() => {});
  assert.deepEqual(await post('/api/chat/send', { ...who, text: 'step only' }), { ok: true });
  const afterStep = () => { const at = text.indexOf('"reset":true'); return at < 0 ? '' : text.slice(at); };
  const deadline = Date.now() + 1500;
  while (Date.now() < deadline && !afterStep().includes('event: history')) await sleep(50);
  ctl.abort();
  await read;
  assert.match(afterStep(), /event: history/);
  const until = Date.now() + 5000;
  while (Date.now() < until && (await (await get('/api/chat?' + q)).json()).busy) await sleep(100);
});

test('an open chat gets a history event when another program writes its transcript', async () => {
  const q = 'project=demo&slug=demo-plan';
  await sleep(1500);   // the last turn's own late history events are over
  const { session, busy } = await (await get('/api/chat?' + q)).json();
  assert.equal(busy, false);
  const file = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), session + '.jsonl');
  const ctl = new AbortController();
  const ev = await fetch(`http://127.0.0.1:${port}/api/chat/events?${q}`, { signal: ctl.signal });
  let text = '';
  const read = (async () => { for await (const c of ev.body) text += Buffer.from(c).toString(); })().catch(() => {});
  // no change: the check sends nothing
  await sleep(2500);
  const quiet = text;
  assert.doesNotMatch(quiet, /event: history/, 'no history event without a change');
  // a VS Code copy or a terminal session writes the transcript
  appendFileSync(file, JSON.stringify({ type: 'user', message: { content: 'typed in VS Code' }, timestamp: new Date().toISOString() }) + '\n');
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && !text.slice(quiet.length).includes('event: history')) await sleep(50);
  ctl.abort();
  await read;
  const after = text.slice(quiet.length);
  assert.match(after, /event: history/);
  assert.match(after, /event: state/, 'the header and tabs get the new state too');
  const h = await (await get('/api/chat/history?' + q)).json();
  assert.ok(h.items.some((it) => it.text === 'typed in VS Code'));
});

test("the chat shows a subagent's report as one folded row, whichever way it arrived", async () => {
  const q = 'project=demo&slug=demo-plan';
  const { session } = await (await get('/api/chat?' + q)).json();
  const file = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), session + '.jsonl');
  const frame = (title) => '<agent-message from="a13bf">\n[Subagent hand-back] It is model output. The report follows:\n  ## ' + title + '\n  \n  **Verdict:** GAPS\n    - nested\n</agent-message>';
  const before = (await (await get('/api/chat/history?' + q)).json()).total;
  appendFileSync(file, [
    { type: 'attachment', attachment: { type: 'queued_command', prompt: frame('Queued review') } },
    { type: 'user', isMeta: true, message: { content: 'Another Claude session sent a message:\n' + frame('Idle review') + '\n\nThat "other Claude session" is an agent.' } },
    { type: 'attachment', attachment: { type: 'queued_command', prompt: '<agent-message from="a13bf">\na typed note' } },
  ].map((o) => JSON.stringify(o) + '\n').join(''));

  const items = (await (await get('/api/chat/history?' + q)).json()).items.filter((it) => it.i >= before);
  assert.deepEqual(items.map((it) => [it.k, it.text]), [
    ['note', 'Subagent report: Queued review'],
    ['note', 'Subagent report: Idle review'],
    ['you', '<agent-message from="a13bf">\na typed note'],
  ]);
  assert.equal(items[0].body, '## Queued review\n\n**Verdict:** GAPS\n  - nested', 'the frame and the added indent are gone');
  assert.equal(items[1].report, true);
  assert.ok(!items[1].body.includes('other Claude session'), 'what the harness adds after the report is left out');
});

test('the chat shows the picture that a Read of an image gave back', async () => {
  const q = 'project=demo&slug=demo-plan';
  const { session } = await (await get('/api/chat?' + q)).json();
  const file = path.join(home, '.claude', 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'), session + '.jsonl');
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), line = '0000000a-0000-4000-8000-00000000000a';
  const before = (await (await get('/api/chat/history?' + q)).json()).total;
  appendFileSync(file, [
    { type: 'assistant', message: { id: 'm-img', content: [{ type: 'tool_use', id: 'toolu_img1', name: 'Read', input: { file_path: '/tmp/shot.png' } }] } },
    { type: 'user', uuid: line, message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_img1',
      content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } }] }] } },
  ].map((o) => JSON.stringify(o) + '\n').join(''));

  const [tool] = (await (await get('/api/chat/history?' + q)).json()).items.filter((it) => it.i >= before);
  assert.deepEqual([tool.k, tool.out, tool.img, tool.imgs, tool.imgTool], ['tool', '[image]', line, 1, 'toolu_img1']);
  const res = await get('/api/chat/image?' + q + '&uuid=' + line + '&tool=toolu_img1&n=0');
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), png);
  assert.equal((await get('/api/chat/image?' + q + '&uuid=' + line + '&tool=toolu_other&n=0')).status, 404, 'only the named call');
  assert.equal((await get('/api/chat/image?' + q + '&uuid=' + line + '&n=0')).status, 404, 'not a picture of the message itself');
});

test('POST /api/chat/switch refuses another site and a bad request', async () => {
  assert.equal(await raw('POST', '/api/chat/switch', { Host: `127.0.0.1:${port}`, Origin: 'https://evil.example',
    'Content-Type': 'text/plain' }, JSON.stringify({ project: 'demo', slug: 'demo-plan', id: 'ses-mine' })), 403);
  for (const body of [{ project: 'no-such-project', slug: 'demo-plan', id: 'x' }, { project: 'demo', slug: '../../x', id: 'x' }]) {
    const r = await fetch(`http://127.0.0.1:${port}/api/chat/switch`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(r.status, 400, JSON.stringify(body));
  }
});


test('the page: the chat is always open for a plan with a session, with no button to open or close it', () => {
  const src = readFileSync(path.join(path.dirname(SCRIPT), 'page', 'js', 'main.js'), 'utf8') + '\n' + readFileSync(new URL('./panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('./stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  assert.match(src, /function syncChat\(p, pn = null\) \{\n[\s\S]*?const show = hasChat\(p\);\n\s*C\.hidden = S\.hidden = !show;/, 'shown whenever the plan has a session');
  assert.ok(!/id="cclose"|data-chat=|dash-chat-open|chatBtn\(/.test(src), 'no Chat button, no close button, no saved on/off');
});


test('the page: the chat pins the last message that scrolled above the view', () => {
  const src = readFileSync(new URL('../../page/js/shell/list-helpers.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('./panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('./stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function pinnedAsk\(boxes, viewTop\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has pinnedAsk');
  const pinnedAsk = new Function(m[0] + '\nreturn pinnedAsk;')();
  const asks = [{ top: -400, bottom: -350 }, { top: -120, bottom: -60 }, { top: 300, bottom: 340 }];
  assert.equal(pinnedAsk(asks, 0), 1, 'the newest message above the view, not the one still on screen');
  assert.equal(pinnedAsk(asks, -380), -1, 'nothing pinned while every message is in or below the view');
  assert.equal(pinnedAsk([{ top: -40, bottom: 20 }], 0), -1, 'a message cut at the top is still in view');
  assert.equal(pinnedAsk([], 0), -1);
  // the chat panel calls it on its log
  assert.match(src, /jumpToBottom\(L\);\n\s*pinLastAsk\(L\);/);
  // a newer message hidden under the pin counts as scrolled out, and the pin stays two lines high
  assert.match(src, /L\.getBoundingClientRect\(\)\.top \+ \(b\.hidden \? 0 : b\.offsetHeight\) \+ 4\)/);
  const css = pageCss();
  assert.match(css, /\.pinask \{[^}]*max-height:/);
  assert.match(css, /\.pinask > span \{[^}]*-webkit-line-clamp:2/);
});


test('the page: the chat keeps the line you read when its box changes size', () => {
  const src = readFileSync(new URL('../../page/js/shell/list-helpers.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('./panel.js', import.meta.url), 'utf8').replaceAll('ctx.', '') + '\n' + readFileSync(new URL('./stream.js', import.meta.url), 'utf8').replaceAll('ctx.', '');
  const m = src.match(/^function firstInView\(items, viewTop, rect\) \{[\s\S]*?\n\}$/m);
  assert.ok(m, 'main.js has firstInView');
  const firstInView = new Function(m[0] + '\nreturn firstInView;')();
  const id = (b) => b;
  const items = [{ top: -400, bottom: -350 }, { top: -340, bottom: 20 }, { top: 30, bottom: 90 }];
  assert.equal(firstInView(items, 0, id), 1, 'a message cut at the top of the view is the one being read');
  assert.equal(firstInView(items, 25, id), 2);
  assert.equal(firstInView(items, 100, id), -1, 'nothing when every item is above the view');
  assert.equal(firstInView([], 0, id), -1);
  // the chat panel calls it on its log, and a resize scrolls back to the remembered place (or to the end)
  assert.match(src, /pinLastAsk\(L\);\n\s*keepReadingPlace\(L\);/);
  const keep = src.match(/^function keepReadingPlace\(L\) \{[\s\S]*?\n\}$/m);
  assert.ok(keep, 'main.js has keepReadingPlace');
  assert.match(keep[0], /new ResizeObserver\([\s\S]*?if \(place\.end\) L\.scrollTop = L\.scrollHeight;/);
  assert.match(keep[0], /L\.scrollTop \+= rect\(place\.el\)\.top - rect\(L\)\.top - place\.off;/);
});

