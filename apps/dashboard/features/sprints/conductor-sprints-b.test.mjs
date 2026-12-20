import { test } from 'node:test';
import { assert, execFileSync, readFileSync, writeFileSync, existsSync, readdirSync, unlinkSync, renameSync, utimesSync, path, at, freePort, tmp, home, port, envFor, startServer, stop, until, tick, ticks, settle, call, groupDir, readJson, world, dash, two, tomorrow, ago, sprintPlan, sprintFileText, sprintsOf, writeSprint, groupEvents, countId, ledgerSprint, setStatus } from '../conductor/conductor-helpers.mjs';

test('e2e: sprints: a missed checkpoint, then reached; a confirm again keeps the state', async () => {
  const w = await world('cd-spm', { plans: { 'pr-8': sprintPlan('demo', 41) } });
  const past = ago(1), id = past + ' #41';
  const text = sprintFileText({ checkpoints: [past + ' #41'] });
  writeSprint(w.g, 'demo', text);
  await settle(async () => countId(await groupEvents(port, w.g), 'sprint-checkpoint-missed', id) === 1, 'the missed event');
  await ticks(3);
  assert.equal(countId(await groupEvents(port, w.g), 'sprint-checkpoint-missed', id), 1, 'missed once');
  let cp = (await ledgerSprint(port, w.g, 'demo')).checkpoints.find((c) => c.id === id);
  assert.equal(cp.missed, true);
  assert.ok(cp.missedAt);
  assert.equal(cp.reachedAt, null);
  await w.merge(8);
  await settle(async () => countId(await groupEvents(port, w.g), 'sprint-checkpoint', id) === 1, 'the late reach');
  cp = (await ledgerSprint(port, w.g, 'demo')).checkpoints.find((c) => c.id === id);
  assert.equal(cp.reached, true);
  assert.equal(cp.missed, false);
  assert.ok(cp.reachedAt && cp.missedAt);
  assert.match((await dash('sprint', w.g, 'demo')).stdout, /\[✓\] by /);
  // back to proposed and active again by hand: the state stays, so no new event
  const f = path.join(sprintsOf(w.g), 'demo.md');
  writeFileSync(f, text.replace('Status**: active', 'Status**: proposed'));
  await ticks(1);
  writeFileSync(f, text);
  await ticks(3);
  const ev = await groupEvents(port, w.g);
  assert.equal(countId(ev, 'sprint-checkpoint', id), 1);
  assert.equal(countId(ev, 'sprint-checkpoint-missed', id), 1);
  // a deleted sprint file drops its saved state at the next check
  const stateFile = path.join(groupDir(w.g), 'sprint-state.json');
  assert.ok(readJson(stateFile)?.demo);
  unlinkSync(f);
  await settle(() => readJson(stateFile) && !readJson(stateFile).demo, 'the clean-up of a deleted sprint');
});

test('e2e: sprints: an interrupted replace, the priorities, 60 ended sprints, and a damaged file', async () => {
  const w = await world('cd-spl');
  const dir = sprintsOf(w.g);
  const dl = tomorrow(18);
  const propose = (name, ...more) => dash('propose-sprint', w.g, name, '--goal', 'G', '--deadline', dl, '--ticket', '#41 x', ...more);
  // a replace that never ended left demo.md.note-old and no demo.md
  assert.match((await propose('demo')).stdout, /^proposed: /);
  renameSync(path.join(dir, 'demo.md'), path.join(dir, 'demo.md.note-old'));
  assert.ok(await ledgerSprint(port, w.g, 'demo'));
  assert.ok(existsSync(path.join(dir, 'demo.md')) && !existsSync(path.join(dir, 'demo.md.note-old')));
  assert.match((await propose('demo')).stdout, /^replaced: /);
  assert.deepEqual(readdirSync(dir).filter((n) => n.startsWith('demo')), ['demo.md']);
  // priorities: the highest of the others plus 1, at most 99; a replaced proposal keeps its own
  assert.match((await propose('pa', '--priority', '3')).stdout, /\(priority 3\)/);
  assert.match((await propose('pb')).stdout, /\(priority 4\)/);
  assert.match((await propose('pa')).stdout, /^replaced: .*\(priority 3\)/);
  assert.match((await propose('p99', '--priority', '99')).stdout, /\(priority 99\)/);
  assert.match((await propose('pc')).stdout, /\(priority 99\)/);
  // 60 ended sprints and one active sprint with the oldest change time
  // each ended file one minute newer than the one before, in an order the names do not give (old-59 is the oldest)
  for (let i = 0; i < 60; i++) {
    writeSprint(w.g, 'old-' + two(i), sprintFileText({ status: 'ended' }));
    const t = new Date(2021, 0, 1, 0, 59 - i);
    utimesSync(path.join(dir, 'old-' + two(i) + '.md'), t, t);
  }
  const past = ago(1);
  writeSprint(w.g, 'aaa-live', sprintFileText({ checkpoints: [past + ' #41'] }));
  utimesSync(path.join(dir, 'aaa-live.md'), new Date(2020, 0, 1), new Date(2020, 0, 1));
  // a damaged file beside it
  writeSprint(w.g, 'big', 'x'.repeat(70 * 1024));
  await settle(async () => countId(await groupEvents(port, w.g), 'sprint-checkpoint-missed', past + ' #41') === 1, 'the event of the old active sprint');
  const list = (await call(port, '/api/ledger?group=' + w.g)).body.sprints;
  assert.equal(list[0].name, 'aaa-live');
  assert.deepEqual(list.filter((s) => s.status === 'ended').map((s) => s.name), ['old-00', 'old-01', 'old-02', 'old-03', 'old-04'], 'the 5 newest ended sprints, newest first');
  const big = list.find((s) => s.name === 'big');
  assert.deepEqual(big.errors, ['the sprint file is larger than 64 KB']);
  assert.equal(list.find((s) => s.name === 'aaa-live').tickets.length, 1);
});

test('e2e: sprints: the routes, the deadline rules, a sprint with errors, cross-site requests and a second dashboard', async () => {
  const w = await world('cd-spr', { origin: true });
  const dl = tomorrow(18);
  const body = (over = {}) => ({ group: w.g, name: 'demo', goal: 'G', deadline: dl, tickets: ['#41 x'], ...over });
  const post = (b, r = '/api/sprint') => call(port, r, { method: 'POST', body: b });
  assert.equal((await post(body({ group: 'CD-SPR' }))).status, 200, 'the group in any case');
  assert.deepEqual(await post(body({ group: 'nobody' })), { status: 400, body: { error: 'bad group' } });
  assert.deepEqual(await post(body({ name: 'Bad_Name' })), { status: 400, body: { error: 'bad name' } });
  assert.deepEqual(await post(body({ deadline: ago(5) })), { status: 400, body: { error: 'bad deadline' } });
  assert.deepEqual(await post(body({ tickets: [] })), { status: 400, body: { error: 'bad tickets' } });
  assert.deepEqual(await post(body({ goal: '## Tickets' })), { status: 400, body: { error: 'bad goal' } });
  assert.deepEqual(await post(body({ checkpoints: [ago(5) + ' #41'] })), { status: 400, body: { error: 'bad checkpoints' } });
  // a proposal that could never be confirmed is refused at once
  assert.deepEqual(await post(body({ tickets: ['#41 x @nobody'] })), { status: 400, body: { error: '@nobody is not a project of the group' } });
  const late = tomorrow(19) + ' #41';
  assert.deepEqual(await post(body({ checkpoints: [late] })), { status: 400, body: { error: 'checkpoint ' + late + ': the time is after the deadline' } });
  assert.deepEqual(await post({ group: w.g, name: 'demo', status: 'done' }, '/api/sprint/status'), { status: 400, body: { error: 'bad status' } });
  assert.deepEqual(await post({ group: w.g, name: 'nope', status: 'active' }, '/api/sprint/status'), { status: 404, body: { error: 'sprint not found' } });
  assert.equal((await call(port, '/api/sprint?group=nobody&name=demo')).status, 400);
  assert.equal((await call(port, '/api/sprint?group=' + w.g + '&name=nope')).status, 404);
  const one = (await call(port, '/api/sprint?group=' + w.g + '&name=demo')).body;
  assert.equal(one.sprint.status, 'proposed');
  assert.match(one.text, /^# Sprint: demo\n/);
  // the ✎ Edit dialog saves the text it loaded (POST /api/sprint/text)
  const edit = (b) => post({ group: w.g, name: 'demo', ...b }, '/api/sprint/text');
  assert.deepEqual(await post({ group: w.g, name: 'nope', text: one.text, base: one.text }, '/api/sprint/text'), { status: 404, body: { error: 'sprint not found' } });
  assert.deepEqual(await post({ group: 'nobody', name: 'demo', text: one.text, base: one.text }, '/api/sprint/text'), { status: 400, body: { error: 'bad group' } });
  const edited = one.text.replace(/\n## Goal\n\n/, '\n## Goal\n\nEdited in the page. ');
  assert.deepEqual(await edit({ text: edited, base: one.text }), { status: 200, body: { ok: true } });
  assert.equal(readFileSync(path.join(sprintsOf(w.g), 'demo.md'), 'utf8'), edited);
  assert.deepEqual(await edit({ text: one.text, base: one.text }), { status: 409, body: { error: 'sprint changed, try again' } });
  assert.equal((await edit({ text: edited.replace('Status**: proposed', 'Status**: active'), base: edited })).status, 409);
  assert.deepEqual(await edit({ text: one.text, base: edited }), { status: 200, body: { ok: true } });
  assert.equal((await call(port, '/api/events?group=' + w.g + '&project=' + w.api)).status, 400);
  // a full ref beside a bare #41 of another sprint: "may also be in" (D18)
  const may = await dash('propose-sprint', w.g, 'mayx', '--goal', 'G', '--deadline', dl, '--ticket', 'example/cd-spr-api#41 x');
  assert.equal(may.code, 0, may.stderr);
  assert.match(may.stdout, /\nnote: example\/cd-spr-api#41 may also be in sprint demo \(proposed\)\n$/);
  // a file with no good Status line is never replaced by a proposal
  writeSprint(w.g, 'nostat', sprintFileText().replace('- **Status**: active\n', ''));
  const before = readFileSync(path.join(sprintsOf(w.g), 'nostat.md'), 'utf8');
  assert.deepEqual(await post(body({ name: 'nostat' })), { status: 409, body: { error: 'sprint nostat has no good Status line: the owner edits it with ✎ Edit' } });
  assert.equal(readFileSync(path.join(sprintsOf(w.g), 'nostat.md'), 'utf8'), before);
  // a Sprint line of an active plan that names no sprint file: one "missing" entry with that plan
  writeFileSync(path.join(tmp, 'repos', w.api, '.plans', 'pg-1.md'), sprintPlan('ghost', 41));
  const ghost = await until(async () => ledgerSprint(port, w.g, 'ghost'), 'the missing entry');
  assert.equal(ghost.status, 'missing');
  assert.deepEqual(ghost.others.map(({ project, slug }) => ({ project, slug })), [{ project: w.api, slug: 'pg-1' }]);
  assert.equal(typeof ghost.others[0].title, 'string', 'the warning row has the plan title');
  // Confirm: the deadline rules, errors, @project of no repo of the group
  writeSprint(w.g, 'gone', sprintFileText({ status: 'proposed', deadline: ago(5) }));
  assert.deepEqual((await setStatus(port, w.g, 'gone', 'active')).body, { error: 'the deadline has passed: edit it first' });
  const gone = ago(5);
  writeSprint(w.g, 'cpgone', sprintFileText({ status: 'proposed', checkpoints: [gone + ' #41'] }));
  assert.deepEqual((await setStatus(port, w.g, 'cpgone', 'active')).body, { error: 'checkpoint by ' + gone + ': #41 has passed: edit it first' });
  writeSprint(w.g, 'bad', sprintFileText({ status: 'proposed', checkpoints: ['#99'] }));
  assert.deepEqual(await setStatus(port, w.g, 'bad', 'active'), { status: 409, body: { error: 'the sprint has errors: checkpoint #99: #99 is not a ticket of the sprint' } });
  writeSprint(w.g, 'who', sprintFileText({ status: 'proposed', tickets: ['#41 x @nobody'] }));
  assert.deepEqual(await setStatus(port, w.g, 'who', 'active'), { status: 409, body: { error: 'the sprint has errors: @nobody is not a project of the group' } });
  writeSprint(w.g, 'over', sprintFileText({ status: 'ended' }));
  assert.equal((await setStatus(port, w.g, 'over', 'active')).status, 409);
  const evil = { Origin: 'https://evil.example' };
  for (const [r, b] of [['/api/sprint', body()], ['/api/sprint/status', { group: w.g, name: 'demo', status: 'active' }], ['/api/sprint/text', { group: w.g, name: 'demo', text: 'x', base: 'x' }],
    ['/api/sprint/deadline', { group: w.g, name: 'demo', deadline: dl }], ['/api/sprint/discard', { group: w.g, name: 'demo' }],
    ['/api/sprint/note', { group: w.g, name: 'demo', ref: '#41', text: 'x' }], ['/api/sprint/ticket', { group: w.g, name: 'demo', ticket: '#73 x' }]])
    assert.equal((await call(port, r, { method: 'POST', body: b, headers: evil })).status, 403, r);
  // a second dashboard (not the conductor owner) cannot confirm: Confirm makes branches, only the owner does git work
  const origins = [w.api, w.web].map((name) => path.join(tmp, 'origins', name + '.git'));
  const onOrigin = (branch) => origins.map((o) => execFileSync('git', ['--git-dir', o, 'ls-remote', '--heads', o, branch], { encoding: 'utf8' }).includes('refs/heads/' + branch));
  const demoFile = path.join(sprintsOf(w.g), 'demo.md');
  const proposedText = readFileSync(demoFile, 'utf8');
  const p2 = await freePort();
  // the watcher is off, so it has no tick hook either
  const second = await startServer(envFor(home, p2, { DASH_WATCH_MS: '0', DASH_TEST_TICK: '' }));
  try {
    const before = (await groupEvents(port, w.g)).length;
    assert.deepEqual(await setStatus(p2, w.g, 'demo', 'active'), { status: 409, body: { error: 'The conductor runs in the dashboard that runs the watcher.' } });
    assert.equal(readFileSync(demoFile, 'utf8'), proposedText, 'the file stays proposed');
    assert.equal((await groupEvents(port, w.g)).length, before, 'no event from the second dashboard');
    assert.deepEqual(onOrigin('sprint/demo'), [false, false], 'no branch from the second dashboard');
  } finally { await stop(second); }
  // the owner's dashboard confirms: sprint/demo on both bare origins
  const ok = await setStatus(port, w.g, 'demo', 'active');
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.ok, true);
  assert.equal(ok.body.status, 'active');
  assert.deepEqual(ok.body.repos.map((x) => [x.project, x.result]).sort(), [[w.api, 'made'], [w.web, 'made']], JSON.stringify(ok.body));
  assert.deepEqual(onOrigin('sprint/demo'), [true, true]);
  assert.match(readFileSync(demoFile, 'utf8'), /- \*\*Status\*\*: active\n[^]*- \*\*Kind\*\*: branch\n/);
});
