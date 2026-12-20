import { test } from 'node:test';
import { assert, execFileSync, readFileSync,mkdirSync, writeFileSync, existsSync, unlinkSync, renameSync, statSync, path, at, merged, WAIT_MS, freePort, tmp, bin, home, port, envFor, startServer, stop, until, tick, ticks, settle, quiet, newHome, call, groupDir, readJson, relaySocks, killRelay, world, dashAt, dash, two, tomorrow, ago, sprintPlan, sprintFileText, sprintsOf, writeSprint, groupEvents, countId, ledgerSprint, setStatus } from '../conductor/conductor-helpers.mjs';

test('e2e: sprints: propose, confirm, checkpoint reached once with one notification each, dash, overlap note, end and a new sprint of the same name', async () => {
  const h = newHome('home-sprint');
  const p = await freePort();
  const notifyLog = path.join(tmp, 'sprint-notify.log');
  const notifier = path.join(tmp, 'sprint-notifier');
  writeFileSync(notifier, '#!/bin/sh\necho "$*" >> "$NOTIFY_LOG"\n', { mode: 0o755 });
  const srv = await startServer(envFor(h, p, { DASH_NO_NOTIFY: '', DASH_NOTIFIER: notifier, NOTIFY_LOG: notifyLog }));
  try {
    // origin: two pipeline repos with a local bare origin, so Confirm pushes sprint/<name> there
    const w = await world('cd-sp', { h, p, origin: true, plans: { 'pr-7': sprintPlan('demo', 41, 'sprint/demo') } });
    await w.on(true);
    const origins = [w.api, w.web].map((name) => path.join(tmp, 'origins', name + '.git'));
    const onOrigin = (branch) => origins.map((o) => execFileSync('git', ['--git-dir', o, 'ls-remote', '--heads', o, branch], { encoding: 'utf8' }).includes('refs/heads/' + branch));
    // the Confirm answer: ok, active, and one result per pipeline repo
    const confirmed = (body, result) => {
      assert.equal(body.ok, true, JSON.stringify(body));
      assert.equal(body.status, 'active');
      assert.deepEqual(body.repos.map((x) => [x.project, x.result]).sort(), [[w.api, result], [w.web, result]], JSON.stringify(body));
    };
    const cp = tomorrow(14), dl = tomorrow(18);
    const cpId = cp + ' #41', dlId = 'deadline ' + dl;
    const propose = (...more) => dashAt(p, 'propose-sprint', w.g, 'demo', '--goal', 'Demo', '--deadline', dl, '--ticket', '#41 Language', '--checkpoint', cp + ' #41', ...more);
    let r = await propose();
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /^proposed: \S+demo\.md \(priority 1\)\n$/);
    const f = path.join(sprintsOf(w.g, h), 'demo.md');
    assert.match(readFileSync(f, 'utf8'), /- \*\*Status\*\*: proposed\n/);
    assert.match(readFileSync(f, 'utf8'), /- \*\*Kind\*\*: branch\n/, 'every proposal is a branch sprint');
    assert.equal((await ledgerSprint(p, w.g, 'demo')).status, 'proposed');
    r = await propose('--hold', 'Keep it small');
    assert.match(r.stdout, /^replaced: \S+demo\.md \(priority 1\)\n$/, r.stderr);
    assert.match(readFileSync(f, 'utf8'), /- Keep it small\n/);
    assert.deepEqual(onOrigin('sprint/demo'), [false, false], 'a proposal makes no branch');
    // the owner's Confirm makes sprint/demo in each repo, then starts the sprint
    confirmed((await setStatus(p, w.g, 'demo', 'active')).body, 'made');
    assert.deepEqual(onOrigin('sprint/demo'), [true, true], 'sprint/demo is on both origins');
    assert.match(readFileSync(f, 'utf8'), /- \*\*Status\*\*: active\n/);
    assert.match(readFileSync(f, 'utf8'), /- \*\*Kind\*\*: branch\n/);
    assert.equal((await groupEvents(p, w.g)).filter((e) => e.type === 'sprint-confirmed' && e.sprint === 'demo' && e.project === 'group:cd-sp').length, 1);
    // the Confirm route adds the event and starts the delivery (conductorSoon()): no tick needed
    await until(() => w.users().some((u) => u.includes('group:cd-sp sprint demo confirmed by the owner')), 'the confirm line in the conductor chat');
    // a proposal never changes an active sprint
    const activeText = readFileSync(f, 'utf8');
    r = await propose();
    assert.equal(r.code, 1);
    assert.match(r.stderr, /^dash: 409 sprint demo is active: the owner edits it with ✎ Edit/);
    assert.equal(readFileSync(f, 'utf8'), activeText, 'the confirmed text stays byte for byte');
    // the merge of PR 7 reaches the checkpoint and the deadline, once each
    await w.merge(7);
    await settle(async () => { const ev = await groupEvents(p, w.g); return countId(ev, 'sprint-checkpoint', cpId) && countId(ev, 'sprint-checkpoint', dlId); },
      'the two sprint-checkpoint events', WAIT_MS, p);
    await ticks(3, p);
    await quiet();
    let ev = await groupEvents(p, w.g);
    assert.equal(countId(ev, 'sprint-checkpoint', cpId), 1);
    assert.equal(countId(ev, 'sprint-checkpoint', dlId), 1);
    assert.equal(ev.filter((e) => e.type === 'sprint-checkpoint-missed').length, 0);
    const state = readJson(path.join(groupDir(w.g, h), 'sprint-state.json'));
    assert.ok(state.demo.reached[cpId] && state.demo.reached[dlId], JSON.stringify(state));
    // only the checkpoint notes count: the daily sprint merge of a tick can send its own sprint note
    const calls = readFileSync(notifyLog, 'utf8').trim().split('\n').filter((x) => x.includes('sprint demo') && x.includes('Checkpoint'));
    assert.equal(calls.length, 2, calls.join('\n'));
    assert.ok(calls.every((c) => /-title cd-sp · sprint demo -subtitle .* -message Checkpoint reached\. -open \S+\/\?checklist=cd-sp&sprint=demo&cp=/.test(c)), calls.join('\n'));
    // a missed checkpoint gives one notification that names the cut rule
    const past = ago(1);
    writeSprint(w.g, 'late', sprintFileText({ tickets: ['#44 Late'], checkpoints: [past + ' #44'] }), h);
    await settle(async () => countId(await groupEvents(p, w.g), 'sprint-checkpoint-missed', past + ' #44') === 1, 'the missed event of late', WAIT_MS, p);
    await ticks(2, p);
    await quiet();
    const missed = readFileSync(notifyLog, 'utf8').trim().split('\n').filter((x) => x.includes('sprint late') && x.includes('Checkpoint'));
    assert.equal(missed.length, 1, missed.join('\n'));
    assert.match(missed[0], /-title cd-sp · sprint late -subtitle by \S+ \S+: #44 -message Checkpoint missed: the conductor applies the cut rule\. -open \S+\/\?checklist=cd-sp&sprint=late&cp=/);
    assert.equal((await setStatus(p, w.g, 'late', 'ended')).body.ok, true);
    // a group whose repos are all muted (the group's 🔔): the event still comes, the notification does not
    const regF = path.join(h, '.claude', 'pipeline-projects.json');
    const reg = JSON.parse(readFileSync(regF, 'utf8'));
    const setMute = (on) => writeFileSync(regF, JSON.stringify({ projects: reg.projects.map((e) => (e.group === w.g ? { ...e, mute: on } : e)) }));
    setMute(true);
    const past2 = ago(1);
    writeSprint(w.g, 'quiet', sprintFileText({ tickets: ['#45 Quiet'], checkpoints: [past2 + ' #45'] }), h);
    await settle(async () => countId(await groupEvents(p, w.g), 'sprint-checkpoint-missed', past2 + ' #45') === 1, 'the missed event of quiet', WAIT_MS, p);
    await ticks(2, p);
    await quiet();
    assert.equal(readFileSync(notifyLog, 'utf8').split('\n').filter((x) => x.includes('sprint quiet')).length, 0, 'a muted group rings no sprint notification');
    setMute(false);
    assert.equal((await setStatus(p, w.g, 'quiet', 'ended')).body.ok, true);
    // dash: one sprint, the ledger line, the group events
    r = await dashAt(p, 'sprint', w.g, 'demo');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /^demo: active, priority 1, deadline \S+ \S+, branch sprint\/demo\n/);
    assert.match(r.stdout, /\n {2}#41 Language — done\n/);
    assert.match(r.stdout, /\n {2}\[✓\] by \S+ \S+: #41\n/);
    assert.match((await dashAt(p, 'ledger', w.g)).stdout, /\nsprint demo: active, priority 1, deadline \S+ \S+, branch sprint\/demo, 1\/1 tickets done\n/);
    assert.match((await dashAt(p, 'events', w.g)).stdout, /group:cd-sp sprint demo confirmed by the owner/);
    r = await dashAt(p, 'propose-sprint', w.g, 'x', '--goal');
    assert.equal(r.code, 2);
    // --kind is gone: it is the usage (with no --kind in it), and no sprint file
    r = await dashAt(p, 'propose-sprint', w.g, 'odd', '--goal', 'Odd', '--deadline', dl, '--ticket', '#41 Language', '--kind', 'long');
    assert.equal(r.code, 2);
    assert.match(r.stderr + r.stdout, /propose-sprint <group> <name> --goal/);
    assert.ok(!(r.stderr + r.stdout).includes('--kind'));
    assert.ok(!existsSync(path.join(sprintsOf(w.g, h), 'odd.md')));
    // a ticket in two sprints is noted, never refused (D18)
    r = await dashAt(p, 'propose-sprint', w.g, 'next', '--goal', 'Next', '--deadline', dl, '--ticket', '#41 Language', '--ticket', '#43 Export');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /^proposed: \S+next\.md \(priority 2\)\nnote: #41 is also in sprint demo \(active\)\n$/);
    assert.ok(existsSync(path.join(sprintsOf(w.g, h), 'next.md')));
    const next = await ledgerSprint(p, w.g, 'next');
    assert.deepEqual(next.tickets.map((t) => t.alsoIn), [[{ name: 'demo', status: 'active' }], []]);
    // a sprint names its branch in dash sprint and dash ledger: the conductor reads it there
    assert.match(readFileSync(path.join(sprintsOf(w.g, h), 'next.md'), 'utf8'), /- \*\*Kind\*\*: branch\n/);
    assert.match((await dashAt(p, 'sprint', w.g, 'next')).stdout, /^next: proposed, priority 2, deadline \S+ \S+, branch sprint\/next\n/);
    assert.match((await dashAt(p, 'ledger', w.g)).stdout, /\nsprint next: proposed, priority 2, deadline \S+ \S+, branch sprint\/next, \d\/2 tickets done/);
    confirmed((await setStatus(p, w.g, 'next', 'active')).body, 'made');
    assert.deepEqual(onOrigin('sprint/next'), [true, true]);
    assert.equal((await setStatus(p, w.g, 'next', 'ended')).body.ok, true);
    // End: the state entry of the sprint goes, also with no active sprint left
    assert.deepEqual((await setStatus(p, w.g, 'demo', 'ended')).body, { ok: true, status: 'ended' });
    assert.equal((await groupEvents(p, w.g)).filter((e) => e.type === 'sprint-ended' && e.sprint === 'demo').length, 1);
    // the merged (done) plan of the ended sprint is history, not a "names a sprint that is not active" warning
    const endedDemo = await ledgerSprint(p, w.g, 'demo');
    assert.deepEqual(endedDemo.others, []);
    assert.ok(Math.abs(Date.parse(endedDemo.endedAt) - statSync(f).mtimeMs) < 1000, 'endedAt is the time of the End: ' + endedDemo.endedAt);
    await settle(() => !readJson(path.join(groupDir(w.g, h), 'sprint-state.json'))?.demo, 'the clean-up of the demo state', WAIT_MS, p);
    assert.equal((await setStatus(p, w.g, 'demo', 'active')).status, 409, 'ended → active is refused');
    // a new sprint of the same name starts with no state: its reach gives a new event
    unlinkSync(f);
    r = await propose();
    assert.match(r.stdout, /^proposed: /, r.stderr);
    // the old sprint/demo has no commit of its own: Confirm uses it (exists)
    confirmed((await setStatus(p, w.g, 'demo', 'active')).body, 'exists');
    await settle(async () => countId(await groupEvents(p, w.g), 'sprint-checkpoint', cpId) === 2, 'a second sprint-checkpoint for the new sprint', WAIT_MS, p);
    for (const s of relaySocks(h, p, w.g)) await killRelay(s);
  } finally { await stop(srv); }
});

test('e2e: sprints: a merged plan that moved to done/ still reaches the checkpoint', async () => {
  const w = await world('cd-spd', { plans: { 'pr-7': sprintPlan('demo', 41) } });
  const cp = tomorrow(14);
  writeSprint(w.g, 'demo', sprintFileText({ checkpoints: [cp + ' #41'] }));
  await w.merge(7);
  const root = path.join(tmp, 'repos', w.api, '.plans');
  mkdirSync(path.join(root, 'done'), { recursive: true });
  renameSync(path.join(root, 'pr-7.md'), path.join(root, 'done', 'pr-7.md'));
  await settle(async () => countId(await groupEvents(port, w.g), 'sprint-checkpoint', cp + ' #41') === 1, 'the checkpoint of the archived plan');
  assert.equal((await groupEvents(port, w.g)).filter((e) => e.type === 'sprint-checkpoint-missed').length, 0);
});

test('e2e: sprints: a plan with no Sprint line counts for its ticket; dash sprint-note sets the Waits for note', async () => {
  const w = await world('cd-spn', { plans: { 'pr-9': sprintPlan(null, 41) } });
  writeSprint(w.g, 'demo', sprintFileText({ tickets: ['#41 Language @' + w.api, '#42 Other'] }));
  let s = await ledgerSprint(port, w.g, 'demo');
  assert.deepEqual(s.tickets[0].plans.map((x) => x.slug), ['pr-9'], 'the plan names #41 and is in its repo');
  assert.equal(s.tickets[0].note, null);
  let r = await dash('sprint-note', w.g, 'demo', '#41', 'merge', 'after', '#42');
  assert.equal(r.stdout.trim(), 'noted', r.stderr);
  s = await ledgerSprint(port, w.g, 'demo');
  assert.equal(s.tickets[0].note.text, 'merge after #42');
  assert.ok(Date.parse(s.tickets[0].note.at) > 0);
  assert.equal(s.tickets[1].note, null);
  assert.match((await dash('sprint', w.g, 'demo')).stdout, /#41 Language @\S+ — .* — waits for: merge after #42\n/);
  r = await dash('sprint-note', w.g, 'demo', '#41', '--clear');
  assert.equal(r.stdout.trim(), 'cleared', r.stderr);
  assert.equal((await ledgerSprint(port, w.g, 'demo')).tickets[0].note, null);
  // the refusals
  const post = async (body) => (await call(port, '/api/sprint/note', { method: 'POST', body: { group: w.g, name: 'demo', ref: '#41', text: 'x', ...body } })).body.error;
  assert.equal(await post({ ref: '#99' }), '#99 is not a ticket of sprint demo');
  assert.equal(await post({ ref: 'x' }), 'bad ref');
  assert.equal(await post({ name: 'nope' }), 'sprint not found');
  assert.equal(await post({ text: 'a\nb' }), 'bad text: one line of at most 300 characters');
  assert.equal(await post({ text: 'x'.repeat(301) }), 'bad text: one line of at most 300 characters');
  r = await dash('sprint-note', w.g, 'demo', '#41');
  assert.equal(r.code, 2, 'no text: the usage');
});

test('e2e: sprints: dash sprint-deadline moves a missed deadline, and Discard removes a proposal', async () => {
  const w = await world('cd-sdl');
  const past = ago(1), later = tomorrow(20);
  // an active sprint whose deadline passed: the deadline is missed once
  writeSprint(w.g, 'demo', sprintFileText({ deadline: past }));
  const oldId = 'deadline ' + past;
  const missed = await settle(async () => (await ledgerSprint(port, w.g, 'demo'))?.checkpoints.find((c) => c.id === oldId), 'the sprint in the ledger');
  assert.equal(missed.missed, true, 'the old deadline is missed');
  const moved = await dash('sprint-deadline', w.g, 'demo', later);
  assert.equal(moved.code, 0, moved.stderr);
  assert.equal(moved.stdout, 'deadline: ' + past + ' → ' + later + '\n');
  const s = await ledgerSprint(port, w.g, 'demo');
  assert.equal(s.deadlineText, later);
  assert.equal(s.status, 'active', 'the status stays');
  const cp = s.checkpoints.find((c) => c.id.startsWith('deadline '));
  assert.equal(cp.id, 'deadline ' + later);
  assert.equal(cp.missed, false, 'the new deadline is not missed');
  const ev = (await groupEvents(port, w.g)).filter((e) => e.type === 'sprint-deadline');
  assert.deepEqual(ev.map(({ sprint, from, to }) => ({ sprint, from, to })), [{ sprint: 'demo', from: past, to: later }]);
  // the refusals: a bad or past time, a deadline before a checkpoint, an ended sprint, a missing one, cross-site
  const post = (b, r = '/api/sprint/deadline') => call(port, r, { method: 'POST', body: { group: w.g, name: 'demo', ...b } });
  assert.deepEqual(await post({ deadline: 'tomorrow' }), { status: 400, body: { error: 'bad deadline: YYYY-MM-DD HH:MM' } });
  assert.deepEqual(await post({ deadline: ago(5) }), { status: 400, body: { error: 'bad deadline: the time has passed' } });
  assert.equal((await post({ deadline: later, name: 'nope' })).status, 404);
  writeSprint(w.g, 'cps', sprintFileText({ deadline: tomorrow(22), checkpoints: [tomorrow(19) + ' #41'] }));
  assert.deepEqual(await post({ name: 'cps', deadline: tomorrow(18) }),
    { status: 409, body: { error: 'the sprint has errors: checkpoint ' + tomorrow(19) + ' #41: the time is after the deadline' } });
  writeSprint(w.g, 'over', sprintFileText({ status: 'ended' }));
  assert.equal((await post({ name: 'over', deadline: later })).status, 409);
  assert.equal((await call(port, '/api/sprint/deadline', { method: 'POST', body: { group: w.g, name: 'demo', deadline: later }, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await dash('sprint-deadline', w.g, 'demo')).code, 2, 'no time: the usage');
  // Discard: a proposed sprint goes with its notes; an active one stays
  const prop = await dash('propose-sprint', w.g, 'idea', '--goal', 'G', '--deadline', later, '--ticket', '#41 x');
  assert.equal(prop.code, 0, prop.stderr);
  assert.equal((await dash('sprint-note', w.g, 'idea', '#41', 'after #40')).code, 0);
  assert.equal((await dash('sprint-deadline', w.g, 'idea', tomorrow(21))).code, 0, 'a proposal gets a new deadline too');
  assert.deepEqual(await post({ name: 'demo' }, '/api/sprint/discard'), { status: 409, body: { error: 'sprint demo is active: only a proposed sprint can be discarded' } });
  assert.deepEqual(await post({ name: 'nope' }, '/api/sprint/discard'), { status: 404, body: { error: 'sprint not found' } });
  assert.deepEqual(await post({ name: 'idea' }, '/api/sprint/discard'), { status: 200, body: { ok: true } });
  assert.equal(existsSync(path.join(sprintsOf(w.g), 'idea.md')), false);
  assert.equal(await ledgerSprint(port, w.g, 'idea'), undefined);
  assert.equal((readJson(path.join(groupDir(w.g), 'sprint-notes.json')) || {}).idea, undefined, 'its notes go too');
  assert.equal((await groupEvents(port, w.g)).filter((e) => e.type === 'sprint-discarded' && e.sprint === 'idea').length, 1);
  assert.equal((await groupEvents(port, w.g)).filter((e) => e.type === 'sprint-deadline' && e.sprint === 'idea').length, 0, 'no deadline event for a proposal');
});

test('e2e: sprints: dash sprint-add puts a ticket into an active sprint; an ended sprint and a duplicate are refused', async () => {
  const w = await world('cd-sad');
  writeSprint(w.g, 'demo', sprintFileText({ tickets: ['#41 Language', '#58 Slots'] }));
  const r = await dash('sprint-add', w.g, 'demo', '#73 Hold', '--after', '#41');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'added #73 at 2\n');
  const s = await ledgerSprint(port, w.g, 'demo');
  assert.deepEqual(s.tickets.map((x) => x.ref), ['#41', '#73', '#58']);
  assert.equal(s.status, 'active', 'the status stays');
  assert.deepEqual((await groupEvents(port, w.g)).filter((e) => e.type === 'sprint-ticket').map(({ sprint, ref, position }) => ({ sprint, ref, position })),
    [{ sprint: 'demo', ref: '#73', position: 2 }]);
  const post = (b) => call(port, '/api/sprint/ticket', { method: 'POST', body: { group: w.g, name: 'demo', ...b } });
  assert.deepEqual(await post({ ticket: '#73 again' }), { status: 409, body: { error: 'already in the sprint' } });
  assert.deepEqual(await post({ ticket: '#80 x', after: '#99' }), { status: 409, body: { error: 'after: #99 is not a ticket of the sprint' } });
  assert.deepEqual(await post({ ticket: '#80 x @nobody' }), { status: 409, body: { error: 'the sprint has errors: @nobody is not a project of the group' } });
  assert.deepEqual(await post({ ticket: 'x' }), { status: 400, body: { error: 'bad ticket' } });
  assert.equal((await post({ name: 'nope', ticket: '#80 x' })).status, 404);
  writeSprint(w.g, 'over', sprintFileText({ status: 'ended' }));
  assert.deepEqual(await post({ name: 'over', ticket: '#80 x' }), { status: 409, body: { error: 'sprint over is ended: only a proposed, active or paused sprint gets a new ticket' } });
  assert.equal((await call(port, '/api/sprint/ticket', { method: 'POST', body: { group: w.g, name: 'demo', ticket: '#80 x' }, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await dash('sprint-add', w.g, 'demo')).code, 2, 'no ticket: the usage');
  assert.equal((await dash('sprint-add', w.g, 'demo', '#80 x', '--after')).code, 2, '--after with no ref: the usage');
  assert.deepEqual((await ledgerSprint(port, w.g, 'demo')).tickets.map((x) => x.ref), ['#41', '#73', '#58'], 'the refusals change nothing');
});
