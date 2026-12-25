import { test, beforeEach } from 'node:test';
import { MESSAGE_MAX, assert, mkdirSync, writeFileSync, existsSync, path, leadIntroText, PARENT_LINE, at, DASH_RULE, sleep, freePort, tmp, home, port, envFor, startServer, stop, until, tick, ticks, settle, restartMain, register, call, relaySocks, world, leadOf, dash, two, server as sharedServer } from './conductor-helpers.mjs';

let server;
beforeEach(() => { server = sharedServer; });

test('e2e: dash send starts the lead chat in the repo root with the lead intro; --new starts a new session; a plan named lead.md stays apart', async () => {
  const w = await world('cd-lead', { plans: { lead: '# Plan: lead\n\n## Goal\n\nx\n' } });
  const l = leadOf(w);
  const intro = leadIntroText({ project: w.api, group: w.g, lead: 'lead' });
  // the repo's own allow rules (D7): a made-up rule in the repo's settings
  mkdirSync(path.join(l.root, '.claude'), { recursive: true });
  writeFileSync(path.join(l.root, '.claude', 'settings.json'), JSON.stringify({ permissions: { allow: ['Bash(npm test)'] } }));
  let r = await dash('send', w.api, '/skill-1-plan #41 --max-rounds 2');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'sent to lead');
  await l.idle();
  const [first] = l.starts();
  assert.equal(l.starts().length, 1);
  assert.equal(first.cwd, l.root, 'a lead chat runs in the repo root');
  // a lead chat keeps its skills and tools: only the conductor gets the small start (CONDUCTOR_TRIM_ARGS)
  assert.ok(!first.start.includes('--strict-mcp-config') && !first.start.includes('--tools'), 'no conductor flags');
  assert.equal(first.start[first.start.indexOf('--permission-mode') + 1], 'default');
  assert.ok(first.start.indexOf('--allowedTools') >= 0 && first.start.slice(first.start.indexOf('--allowedTools')).includes('Bash(npm test)'),
    'a lead chat gets the allow rules of its repo: ' + JSON.stringify(first.start));
  assert.ok(!first.start.includes(DASH_RULE), 'a lead chat gets no dash rule');
  assert.ok(!first.start.includes('--resume'));
  assert.deepEqual(l.users(), [intro + '\n\n/skill-1-plan #41 --max-rounds 2'], 'the intro comes first, also before a slash command');
  r = await dash('send', w.api, 'second');
  assert.equal(r.stdout.trim(), 'sent to lead', r.stderr);
  await until(() => l.users().length === 2, 'the second message');
  assert.equal(l.users()[1], 'second', 'the same session gets no second intro');
  await l.idle();
  // the reply of slot lead is read first: else --new takes lead-2 (plan 3f D2)
  assert.equal((await dash('lead', w.api)).code, 0);
  r = await dash('send', w.api, '--new', 'next');
  assert.equal(r.stdout.trim(), 'sent to lead', r.stderr);
  await until(() => l.users().length === 3, 'the message of the new session');
  assert.equal(l.starts().length, 2);
  assert.ok(!l.starts()[1].start.includes('--resume'), '--new starts a new session');
  assert.equal(l.users()[2], intro + '\n\nnext');
  await l.idle();
  // the dashboard changed the lead rules since the session started: the next message carries them once
  writeFileSync(l.file(), JSON.stringify({ ...l.state(), introHash: 'old-rules' }));
  r = await dash('send', w.api, 'after update');
  assert.equal(r.stdout.trim(), 'sent to lead', r.stderr);
  await until(() => l.users().length === 4, 'the message after the rules changed');
  assert.match(l.users()[3], /^The dashboard changed your rules\. /);
  assert.ok(l.users()[3].endsWith(intro + '\n\nafter update'));
  await l.idle();
  r = await dash('send', w.api, 'again');
  await until(() => l.users().length === 5, 'the next message');
  assert.equal(l.users()[4], 'again', 'the new lead rules are sent once');
  await l.idle();
  const st = l.state();
  assert.equal(st.root, true);
  assert.ok(st.own.includes('ses-1') && st.own.includes('ses-2'), JSON.stringify(st.own));
  assert.equal(existsSync(path.join(home, '.claude', 'pipeline-dashboard', 'state', w.api, 'ask', 'lead.json')), false, 'the plan chat state of lead.md is not written');
  // a --new while the reply of slot lead is not read goes to lead-2, in the repo root, with its own intro
  r = await dash('send', w.api, '--new', 'other ticket');
  assert.equal(r.stdout.trim(), 'sent to lead-2', r.stderr);
  const l2 = leadOf(w, { slug: 'lead-2' });
  await until(() => l.users().length === 6, 'the message of lead-2');
  assert.equal(l.users()[5], leadIntroText({ project: w.api, group: w.g, lead: 'lead-2' }) + '\n\nother ticket');
  assert.equal(l.starts()[2].cwd, l.root);
  await l2.idle();
  await l.end();
  await l2.end();
});

test('e2e: a lead chat gets the .plans/ guard and the ticket rules of the group repos; its created tickets reach the conductor with their project', async () => {
  const w = await world('cd-ltk', { github: true });
  const l = leadOf(w);
  await w.on(true);
  // the report lines come after 1200 characters: the event text keeps only the first 1000 (#75)
  writeFileSync(path.join(l.cdir, 'reply.txt'), 'Plan: none\n' + 'x'.repeat(1200) + '\nTickets created: example/' + w.web + '#12, other/lib#3\n'
    + PARENT_LINE + ' .plans/20261129-172836-big-parent.md');
  assert.equal((await l.send('Plan #41')).body.ok, true);
  const [ev] = await until(async () => { const e = await l.events('lead-reply'); return e.length && e; }, 'the lead-reply event');
  assert.deepEqual(ev.tickets, [{ ref: 'example/' + w.web + '#12', project: w.web }, { ref: 'other/lib#3', project: null }]);
  assert.deepEqual(ev.parents, ['.plans/20261129-172836-big-parent.md'], 'the parent plan line past the cut');
  // the lead result adds the event and starts the delivery (leadFlushOne(), conductorSoon()): no tick needed
  await until(() => w.users().some((u) => u.includes(w.api + ' lead chat done (tickets created: example/' + w.web + '#12 for ' + w.web
    + ', other/lib#3 for no project of the group; from example/' + w.api + '#41) (parent plans changed: .plans/20261129-172836-big-parent.md): ')),
    'the conductor gets the tickets and the parent plan');
  const [first] = l.starts();
  const si = first.start.indexOf('--settings');
  assert.ok(si >= 0, 'a lead chat gets the hook settings: ' + JSON.stringify(first.start));
  const hook = JSON.parse(first.start[si + 1]).hooks.PreToolUse[0];
  assert.equal(hook.matcher, 'Edit|Write|MultiEdit|NotebookEdit');
  assert.ok(hook.hooks[0].command.includes('lead-guard.mjs') && hook.hooks[0].command.endsWith("'" + l.root + "'"), hook.hooks[0].command);
  const allow = first.start.slice(first.start.indexOf('--allowedTools'));
  for (const name of [w.api, w.web]) assert.ok(allow.includes('Bash(gh issue create --repo example/' + name + ' *)'), name);
  assert.ok(l.users()[0].includes('example/' + w.web + ' (' + w.web + ')'), 'the intro names the group repos');
  // the conductor chat gets no guard and no ticket rule
  const cs = w.starts()[0].start;
  assert.ok(!cs.includes('--settings') && !cs.some((x) => String(x).includes('gh issue create')), JSON.stringify(cs));
  await l.idle();
  await l.end();
  await w.on(false);
  await w.idle();
  await w.end();
});

test('e2e: Auto mode for lead chats, and Allow / Deny of a lead ask on its card', async () => {
  const w = await world('cd-lauto');
  const l = leadOf(w);
  const set = (body) => call(port, '/api/conductor', { method: 'POST', body: { group: w.g, ...body } });
  const bad = await set({ leadAuto: 'yes' });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body, { error: 'bad leadAuto' });
  assert.equal((await w.cond()).leadAuto, false);
  const on = await set({ leadAuto: true });
  assert.equal(on.body.conductor.leadAuto, true);
  // a Bash ask: the lead starts in Auto, the card gets the whole command with buttons, the event names the command
  l.mark('ask-tool');
  l.mark('ask-bash');
  assert.equal((await l.send('Check #373')).body.ok, true);
  const st = (await until(() => l.starts()[0], 'the lead chat starts')).start;
  assert.equal(st[st.indexOf('--permission-mode') + 1], 'auto');
  const lead = await until(async () => (await w.cond()).leads.find((x) => x.project === w.api && x.lead === 'lead' && x.waits.length), 'the lead ask on its card');
  assert.equal(lead.waits.length, 1);
  assert.deepEqual({ ...lead.waits[0], id: 'x' }, { id: 'x', tool: 'Bash', what: 'gh issue view 373', description: '', buttons: true });
  const [ev] = await until(async () => { const e = await l.events('lead-asks'); return e.length && e; }, 'the lead-asks event');
  assert.equal(ev.what, 'gh issue view 373');
  const id = lead.waits[0].id;
  assert.equal((await call(port, '/api/chat/answer', { method: 'POST', body: { lead: w.api, slug: 'lead', id, allow: true } })).body.ok, true);
  await until(() => l.log().some((x) => x.answer === id), 'the answer reaches the lead');
  await l.idle();
  // a file tool shows its path with no buttons: Allow would approve content that the card does not show
  l.mark('ask-bash', false);
  assert.equal((await l.send('Write it')).body.ok, true);
  const w2 = await until(async () => (await w.cond()).leads.find((x) => x.project === w.api && x.lead === 'lead' && x.waits.length), 'the Write ask on its card');
  assert.equal(w2.waits[0].tool, 'Write');
  assert.equal(w2.waits[0].buttons, false);
  assert.equal((await call(port, '/api/chat/answer', { method: 'POST', body: { lead: w.api, slug: 'lead', id: w2.waits[0].id, allow: false } })).body.ok, true);
  l.mark('ask-tool', false);
  await l.idle();
  // the switch off: the open lead chat goes back to Ask before edits now
  await set({ leadAuto: false });
  await until(() => l.log().some((x) => x.control === 'set_permission_mode' && x.mode === 'default'), 'the lead chat leaves Auto');
  assert.equal((await l.chat()).mode, 'default');
  await l.end();
});

test('e2e: the lead reply comes back as an event to the conductor, and dash lead prints it', async () => {
  const w = await world('cd-lreply');
  const l = leadOf(w);
  await w.on(true);
  assert.equal((await l.send('Plan #41')).body.ok, true);
  const [ev] = await until(async () => { const e = await l.events('lead-reply'); return e.length && e; }, 'the lead-reply event');
  assert.equal(ev.ok, true);
  assert.equal(ev.subtype, 'success');
  assert.equal(ev.text, 'ok 1');
  assert.equal('parents' in ev, false, 'no Parent plan changed line: no parents key (#75)');
  // the lead result adds the event and starts the delivery (leadFlushOne(), conductorSoon()): no tick needed
  await until(() => w.users().some((u) => u.includes(w.api + ' lead chat done: ok 1')), 'the conductor gets the reply');
  await l.idle();
  const r = await dash('lead', w.api);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, new RegExp('^lead ' + w.api + ': idle\n'));
  assert.match(r.stdout, /\(done\):\nok 1\n$/);
  assert.deepEqual(l.state().lastReply.text, 'ok 1');
  assert.equal((await l.events('lead-reply')).length, 1, 'one event per result');
  // a permission card of the lead reaches the conductor too
  l.mark('ask-tool');
  assert.equal((await l.send('write it')).body.ok, true);
  await until(() => w.users().some((u) => u.includes(w.api + ' lead chat asks you: Write')), 'the conductor gets the lead-asks event');
  await call(port, '/api/chat/stop', { method: 'POST', body: { lead: w.api, slug: 'lead' } });
  l.mark('ask-tool', false);
  await l.idle();
  await l.end();
  assert.match((await dash('lead', w.api)).stdout, /: closed\n/);
  await w.on(false);
  await w.idle();
  await w.end();
});

// the conductor texts of one lead chat: each delivered lead-reply is one `<project> lead chat done…` part
const doneLines = (w) => w.users().filter((u) => u.includes(w.api + ' lead chat done'));

test('e2e: a lead reply while background tasks run stays in the events and is held; the final reply reaches the conductor', async () => {
  const w = await world('cd-lbg');
  const l = leadOf(w);
  await w.on(true);
  l.mark('bg-task');
  assert.equal((await l.send('Plan #41')).body.ok, true);
  const [ev] = await until(async () => { const e = await l.events('lead-reply'); return e.length && e; }, 'the in-between lead-reply event');
  assert.equal(ev.between, true);
  assert.equal(ev.text, 'ok 1');
  const held = l.state().heldReply;
  assert.ok(held && held.between === true && Number.isFinite(Date.parse(held.heldAt)), JSON.stringify(held));
  // the background tasks end: the fake sends task_notification and a turn of its own, with the final reply
  l.mark('bg-task', false);
  l.mark('bg-done');
  await until(async () => (await l.events('lead-reply')).length === 2, 'the final lead-reply event');
  const final = (await l.events('lead-reply'))[1];
  assert.equal('between' in final, false);
  await until(() => doneLines(w).length, 'the conductor gets the final reply');
  // the queue keeps the order of the events: the held reply would come first, so the one line is the final reply
  assert.deepEqual(doneLines(w).map((u) => u.includes(w.api + ' lead chat done: ok 2')), [true], JSON.stringify(doneLines(w)));
  assert.equal('heldReply' in l.state(), false, 'the next result clears the held reply');
  await l.idle();
  await l.end();
  await w.on(false);
  await w.idle();
  await w.end();
});

test('e2e: a held reply goes to the conductor late when the background work ends with no final reply', async () => {
  const w = await world('cd-llate');
  const l = leadOf(w);
  await w.on(true);
  l.mark('bg-task');
  l.mark('bg-quiet');
  assert.equal((await l.send('Plan #41')).body.ok, true);
  await until(async () => (await l.events('lead-reply')).length === 1, 'the in-between lead-reply event');
  // one tick: the pending list is empty, the reply is still held
  await tick();
  assert.deepEqual(l.state().pending || [], []);
  assert.ok(l.state().heldReply);
  // the turn ended, but its background task runs: the lead row and dash lead say working, not idle (#381)
  assert.equal((await l.chat()).busy, false, 'no turn runs');
  const row = async () => (await w.cond()).leads.find((x) => x.project === w.api && x.lead === 'lead');
  assert.equal((await row()).busy, true, 'the lead row of GET /api/ledger counts the background task');
  assert.match((await dash('lead', w.api)).stdout, new RegExp('^lead ' + w.api + ': working\n'));
  l.mark('bg-done');
  await until(() => !existsSync(path.join(l.cdir, 'bg-done')), 'the background task ends');
  await until(async () => (await l.chat()).bg === 0, 'the chat sees the task end');
  assert.equal((await row()).busy, false, 'the task ended: the lead row is idle again');
  // the task_notification line is new: a tick right away holds the reply (the chat was not quiet for DASH_LEAD_LATE_MS)
  await tick();
  assert.equal((await l.events('lead-reply')).filter((x) => x.late).length, 0, 'no late reply before the quiet time');
  assert.ok(l.state().heldReply, 'the reply is still held before the quiet time');
  // DASH_LEAD_LATE_MS is 1500 (envFor()): wait past it after the last fake line, then ask for one tick
  await sleep(1800);
  await tick();
  const late = await until(async () => { const e = (await l.events('lead-reply')).filter((x) => x.late); return e.length && e; }, 'the late lead-reply event');
  assert.equal(late.length, 1);
  assert.equal('between' in late[0], false);
  assert.equal('heldAt' in late[0], false);
  await until(() => doneLines(w).some((u) => u.includes(w.api + ' lead chat done (late: its background work ended with no final reply): ok 1')),
    'the conductor gets the late reply');
  await tick();
  assert.equal((await l.events('lead-reply')).filter((x) => x.late).length, 1, 'one more tick adds no second late reply');
  assert.equal('heldReply' in l.state(), false);
  l.mark('bg-task', false);
  l.mark('bg-quiet', false);
  await l.end();
  await w.on(false);
  await w.idle();
  await w.end();
});

test('e2e: a held reply waits while a background task stays open, and goes out late at DASH_LEAD_HOLD_MAX_MS', async () => {
  const w = await world('cd-lhold');
  const l = leadOf(w);
  await w.on(true);
  l.mark('bg-task');
  l.mark('bg-quiet');
  assert.equal((await l.send('Plan #41')).body.ok, true);
  await until(async () => (await l.events('lead-reply')).length === 1, 'the in-between lead-reply event');
  const heldAt = Date.parse(l.state().heldReply.heldAt);
  // past DASH_LEAD_LATE_MS (1500) and before DASH_LEAD_HOLD_MAX_MS (4000): the open task keeps the reply held
  await sleep(Math.max(0, heldAt + 2500 - Date.now()));
  await tick();
  assert.equal((await l.events('lead-reply')).filter((x) => x.late).length, 0, 'no late reply while the task is open');
  assert.ok(l.state().heldReply);
  await sleep(Math.max(0, heldAt + 4500 - Date.now()));
  await tick();
  const late = await until(async () => { const e = (await l.events('lead-reply')).filter((x) => x.late); return e.length && e; }, 'the late lead-reply at the hold limit');
  assert.equal(late.length, 1);
  l.mark('bg-task', false);
  l.mark('bg-quiet', false);
  await l.end();
  await w.on(false);
  await w.idle();
  await w.end();
});

test('e2e: a lead reply that names created tickets goes to the conductor at once, with the origin of the plan request', async () => {
  const w = await world('cd-lbgtk', { github: true });
  const l = leadOf(w);
  await w.on(true);
  l.mark('bg-task');
  writeFileSync(path.join(l.cdir, 'reply.txt'), 'Plan: none\nTickets created: example/' + w.web + '#12');
  assert.equal((await l.send('/skill-1-plan #202 --max-rounds 2')).body.ok, true);
  const [ev] = await until(async () => { const e = await l.events('lead-reply'); return e.length && e; }, 'the lead-reply event');
  assert.equal('between' in ev, false, 'a reply with tickets is no in-between reply');
  assert.equal(ev.tickets.length, 1);
  assert.deepEqual(ev.origin, ['example/' + w.api + '#202'], 'a bare origin gets the repo of the lead project');
  await until(() => doneLines(w).some((u) => u.includes('example/' + w.web + '#12') && u.includes('; from example/' + w.api + '#202)')), 'the conductor gets the tickets with the origin');
  assert.equal('heldReply' in l.state(), false);
  l.mark('bg-task', false);
  await l.end();
  await w.on(false);
  await w.idle();
  await w.end();
});

test('e2e: a replan request with no /skill-1-plan gives the created tickets the origin and the sprint of the named plan (#242)', async () => {
  const w = await world('cd-lrepl', { github: true });
  const l = leadOf(w);
  await w.on(true);
  writeFileSync(path.join(l.root, '.plans', '20261211-232739-check-1152.md'), '# Plan: check\n\n- **Tickets**: #1152\n- **Sprint**: demo-1\n\n## Goal\n');
  writeFileSync(path.join(l.cdir, 'reply.txt'), 'Plan: replanned\nTickets created: example/' + w.web + '#14');
  assert.equal((await l.send('Replan for .plans/20261211-232739-check-1152.md: its run failed in step 0. Note: #1151 is PR #1252.')).body.ok, true);
  const [ev] = await until(async () => { const e = await l.events('lead-reply'); return e.length && e; }, 'the lead-reply event');
  assert.deepEqual(ev.origin, ['example/' + w.api + '#1152'], 'the origin is the Tickets line of the named plan');
  assert.equal(ev.sprint, 'demo-1', 'the sprint is the Sprint line of the named plan');
  await until(() => doneLines(w).some((u) => u.includes('example/' + w.web + '#14') && u.includes('; from example/' + w.api + '#1152, sprint demo-1)')), 'the conductor gets the tickets with the origin and the sprint');
  await l.idle();
  await l.end();
  await w.on(false);
  await w.idle();
  await w.end();
});

test('e2e: a busy lead chat refuses dash send; a permission card gives one lead-asks event and shows in the checklist', async () => {
  const w = await world('cd-lbusy');
  const l = leadOf(w);
  l.mark('hold');
  assert.equal((await l.send('first')).body.ok, true);
  await until(async () => (await l.chat()).busy, 'the busy lead chat');
  const busy = await l.send('second');
  assert.equal(busy.status, 200);
  assert.deepEqual(busy.body, { ok: false, output: 'The lead chat of ' + w.api + ' is working. Wait for its lead-reply event.' });
  const r = await dash('send', w.api, 'third');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /dash: The lead chat of cd-lbusy-api is working/);
  l.mark('hold', false);
  await l.idle();
  assert.equal(l.users().length, 1, 'the refused texts were not sent');

  l.mark('ask-tool');
  assert.equal((await l.send('write it')).body.ok, true);
  await until(async () => ((await w.cond()).leads.find((x) => x.project === w.api) || {}).asks, 'the lead asks in the checklist');
  const asks = await until(async () => { const e = await l.events('lead-asks'); return e.length && e; }, 'the lead-asks event');
  assert.deepEqual(asks.map((e) => e.tool), ['Write']);
  assert.match((await dash('ledger', w.g)).stdout, new RegExp('lead ' + w.api + ': asks you\n'));
  assert.equal((await call(port, '/api/chat/stop', { method: 'POST', body: { lead: w.api, slug: 'lead' } })).body.ok, true);
  await l.idle();
  assert.equal((await l.events('lead-asks')).length, 1);

  // a second card in the same turn gives no second event (D10: the first card of a turn); the next turn gives one
  l.mark('ask-twice');
  assert.equal((await l.send('write two files')).body.ok, true);
  const firstCard = await until(async () => { const c = await l.chat(); return c.waits.length === 1 && c.waits[0].tool === 'Write' && c.waits[0]; }, 'the first card');
  assert.equal((await call(port, '/api/chat/answer', { method: 'POST', body: { lead: w.api, slug: 'lead', id: firstCard.id, allow: true } })).body.ok, true);
  await until(async () => { const c = await l.chat(); return c.waits.length === 1 && c.waits[0].tool === 'Edit'; }, 'the second card');
  // real time: a late second event of the second card would show here
  await sleep(1000);
  assert.deepEqual((await l.events('lead-asks')).map((e) => e.tool), ['Write', 'Write'], 'one event for this turn, at its first card');
  l.mark('ask-tool', false);
  l.mark('ask-twice', false);
  await call(port, '/api/chat/stop', { method: 'POST', body: { lead: w.api, slug: 'lead' } });
  await l.idle();
  await l.end();
});

test('e2e: a restart keeps the lead chat, with no second lead-asks or lead-reply event', async () => {
  const w = await world('cd-lrestart');
  const l = leadOf(w);
  await l.send('first');
  await l.idle();
  await until(async () => (await l.events('lead-reply')).length === 1, 'the first lead-reply');
  l.mark('ask-tool');
  await l.send('write it');
  await until(async () => (await l.events('lead-asks')).length === 1, 'the lead-asks event');
  await restartMain(() => until(async () => { const c = await l.chat(); return c.live && c.busy; }, 'the reattached lead chat (lead: meta)'));
  // real time: the relay replays the turn after the restart
  await sleep(2500);
  assert.equal((await l.events('lead-asks')).length, 1, 'the replay of the turn adds no lead-asks');
  assert.equal((await l.events('lead-reply')).length, 1, 'the replayed result adds no lead-reply');
  await call(port, '/api/chat/stop', { method: 'POST', body: { lead: w.api, slug: 'lead' } });
  l.mark('ask-tool', false);
  await until(async () => !(await l.chat()).busy, 'the stopped turn');
  const replies = (await l.events('lead-reply')).length;
  await restartMain(() => until(async () => (await l.chat()).live, 'the reattached lead chat'));
  // real time: the relay replays the last result after the restart
  await sleep(2500);
  assert.equal((await l.events('lead-reply')).length, replies, 'a restart after a turn adds no second lead-reply');
  await l.end();
});

test('e2e: a restart keeps the background tasks of a lead chat: the lead stays working until they end (#381)', async () => {
  const w = await world('cd-lbgrestart');
  const l = leadOf(w);
  l.mark('bg-task');
  l.mark('bg-quiet');
  assert.equal((await l.send('Plan #41')).body.ok, true);
  await until(async () => (await l.events('lead-reply')).length === 1, 'the in-between lead-reply event');
  await until(async () => (await l.chat()).bg === 1, 'the chat sees the background task');
  const row = async () => (await w.cond()).leads.find((x) => x.project === w.api && x.lead === 'lead');
  await restartMain(() => until(async () => (await l.chat()).live, 'the reattached lead chat'));
  // real time: the relay replays the lines after the last result
  await sleep(1500);
  const c = await l.chat();
  assert.equal(c.busy, false, 'no turn runs');
  assert.equal(c.bg, 1, 'the reattached chat knows the background task from its meta file');
  assert.equal((await row()).busy, true, 'the lead row says working after the restart');
  l.mark('bg-done');
  await until(async () => (await l.chat()).bg === 0, 'the chat sees the task end');
  assert.equal((await row()).busy, false);
  l.mark('bg-task', false);
  l.mark('bg-quiet', false);
  await l.end();
});

test('e2e: a lead turn that ends while the dashboard is down gives its lead-reply after the restart', async () => {
  const w = await world('cd-ldown');
  const l = leadOf(w);
  l.mark('hold');
  assert.equal((await l.send('first')).body.ok, true);
  await until(async () => l.users().length === 1 && (await l.chat()).session, 'the lead turn runs');
  await stop(server);
  // the turn ends with no dashboard: the relay keeps its result and sends it at the reconnect, before the watcher lock
  l.mark('hold', false);
  // real time: the turn ends while the dashboard is down
  await sleep(500);
  server = await startServer(envFor(home, port));
  // the reattach first, then the ticks: the result that waits in the lead chat state is added by a tick
  await until(async () => (await l.chat()).live, 'the reattached lead chat');
  const ev = await settle(async () => { const e = await l.events('lead-reply'); return e.length && e; }, 'the lead-reply after the restart');
  assert.deepEqual(ev.map((e) => e.text), ['ok 1']);
  // real time: the relay replays the last result after the restart
  await sleep(2500);
  assert.equal((await l.events('lead-reply')).length, 1, 'one event for the result');
  await l.end();
});

test('e2e: a lead event that waits in the lead chat state survives a restart and is added once at the next tick', async () => {
  const w = await world('cd-lwait');
  const l = leadOf(w);
  await stop(server);
  // a reply whose key was saved, but whose event was not written yet when the dashboard stopped
  mkdirSync(path.dirname(l.file()), { recursive: true });
  writeFileSync(l.file(), JSON.stringify({ root: true, lastResultKey: 'r-x-1',
    pending: [{ at: new Date().toISOString(), type: 'lead-reply', ok: true, subtype: 'success', text: 'waited' }] }));
  server = await startServer(envFor(home, port));
  const [ev] = await settle(async () => { const e = await l.events('lead-reply'); return e.length && e; }, 'the waiting lead-reply');
  assert.equal(ev.text, 'waited');
  await until(() => (l.state().pending || []).length === 0, 'the empty waiting list');
  await ticks(2);
  assert.equal((await l.events('lead-reply')).length, 1, 'added once');
  assert.equal(l.state().lastResultKey, 'r-x-1');
});

test('e2e: the lead and conductor action routes: bad input, cross-site requests, and a second dashboard', async () => {
  const w = await world('cd-lroutes');
  const soloRoot = path.join(tmp, 'repos', 'cd-lroutes-solo');
  mkdirSync(soloRoot, { recursive: true });
  register([{ name: 'cd-lroutes-solo', root: soloRoot }]);
  const send = (body) => call(port, '/api/lead/send', { method: 'POST', body });
  assert.deepEqual(await send({ project: 'nobody', text: 'x' }), { status: 400, body: { error: 'bad project' } });
  assert.deepEqual(await send({ project: 'cd-lroutes-solo', text: 'x' }), { status: 400, body: { error: 'bad project' } }, 'a project with no group');
  assert.deepEqual(await send({ project: w.api, text: '  ' }), { status: 400, body: { error: 'bad text' } });
  assert.deepEqual(await send({ project: w.api, text: 'x'.repeat(MESSAGE_MAX + 1) }), { status: 400, body: { error: 'bad text' } });
  assert.equal((await call(port, '/api/chat?lead=' + w.api + '&slug=other')).status, 400);
  assert.equal((await call(port, '/api/chat?lead=nobody&slug=lead')).status, 400);
  assert.equal((await call(port, '/api/chat?lead=cd-lroutes-solo&slug=lead')).status, 400);
  assert.equal((await call(port, '/api/chat?group=' + w.g + '&lead=' + w.api + '&slug=lead')).status, 400);
  assert.equal((await call(port, '/api/chat?lead=' + w.api + '&slug=lead')).status, 200);
  assert.equal((await call(port, '/api/chat/send', { method: 'POST', body: { lead: w.api, slug: 'conductor', text: 'x' } })).status, 400);
  assert.deepEqual(await call(port, '/api/lead?project=nobody'), { status: 400, body: { error: 'bad project' } });
  assert.deepEqual((await call(port, '/api/lead?project=' + w.api)).body, { project: w.api, lead: 'lead', live: false, busy: false, asks: false, lastReply: null });
  // plan 3f D2, D5: a bad slot
  assert.deepEqual(await send({ project: w.api, text: 'x', lead: 'x' }), { status: 400, body: { error: 'bad lead' } });
  assert.deepEqual(await send({ project: w.api, text: 'x', lead: 'lead-4', fresh: true }), { status: 400, body: { error: 'bad lead' } });
  assert.deepEqual(await call(port, '/api/lead?project=' + w.api + '&lead=lead-9'), { status: 400, body: { error: 'bad lead' } });
  assert.equal((await call(port, '/api/chat?lead=' + w.api + '&slug=lead-2')).status, 200);
  assert.equal((await call(port, '/api/chat?lead=' + w.api + '&slug=lead-4')).status, 400);
  assert.deepEqual(await call(port, '/api/conductor/ask', { method: 'POST', body: { group: 'nobody', text: 'x' } }), { status: 400, body: { error: 'bad group' } });
  const evil = { Origin: 'https://evil.example' };
  for (const [r, body] of [['/api/lead/send', { project: w.api, text: 'x' }], ['/api/lead/send', { project: w.api, text: 'x', lead: 'lead-2' }], ['/api/conductor/ask', { group: w.g, text: 'x' }],
    ['/api/conductor/launch', { project: w.api, slug: 'x' }]])
    assert.equal((await call(port, r, { method: 'POST', body, headers: evil })).status, 403, r);
  const p2 = await freePort();
  const second = await startServer(envFor(home, p2));
  try {
    const no = { ok: false, output: 'The conductor runs in the dashboard that runs the watcher.' };
    assert.deepEqual((await call(p2, '/api/lead/send', { method: 'POST', body: { project: w.api, text: 'x' } })).body, no);
    assert.deepEqual((await call(p2, '/api/lead/send', { method: 'POST', body: { project: w.api, text: 'x', lead: 'lead-2', fresh: true } })).body, no);
    assert.deepEqual((await call(p2, '/api/chat/send', { method: 'POST', body: { lead: w.api, slug: 'lead-2', text: 'x' } })).body, no);
    assert.deepEqual((await call(p2, '/api/conductor/ask', { method: 'POST', body: { group: w.g, text: 'x' } })).body, no);
    assert.deepEqual((await call(p2, '/api/chat/send', { method: 'POST', body: { lead: w.api, slug: 'lead', text: 'x' } })).body, no);
    const rounds = await call(p2, '/api/conductor', { method: 'POST', body: { group: w.g, maxRounds: 2 } });
    assert.equal(rounds.status, 200);
    assert.equal(rounds.body.conductor.maxRounds, 2);
    assert.deepEqual(relaySocks(home, p2), [], 'the second server started no chat');
  } finally { await stop(second); }
  assert.deepEqual(leadOf(w).log(), [], 'no lead chat started');
});
