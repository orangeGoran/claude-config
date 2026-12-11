import { test } from 'node:test';
import { assert, execFileSync, readFileSync, mkdirSync, writeFileSync, existsSync, path, MESSAGE_MAX, at, merged, tmp, home, port, until, tick, settle, register, call, groupDir, world, leadOf, dash, REFRESH, dropHash, two } from './conductor-helpers.mjs';

test('e2e: a running conductor session gets the intro again when it changed, once per change', async () => {
  const w = await world('cd-intro');
  await w.send('hello');
  await w.idle();
  assert.match(String(w.ask().introHash), /^[0-9a-f]{12}$/, 'the new session saves the hash of its intro');
  dropHash(path.join(groupDir(w.g), 'ask', 'conductor.json'));
  await w.on(true);
  const acked = () => until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && !existsSync(w.sending()) && c; }, 'the ack');
  await w.merge(5);
  const u1 = await settle(() => w.users().length === 2 && w.users(), 'the first batch');
  assert.ok(u1[1].startsWith(REFRESH + 'You are the conductor of the project group cd-intro.'), u1[1].slice(0, 200));
  assert.match(u1[1], /\n\nEvents since \d\d:\d\d:\n- \d\d:\d\d cd-intro-api PR #5 merged/);
  await acked();
  await w.idle();
  await w.merge(6);
  const u2 = await settle(() => w.users().length === 3 && w.users(), 'the second batch');
  assert.ok(u2[2].startsWith('Events since '), 'the same intro is not sent again: ' + u2[2].slice(0, 80));
  await acked();
  await w.idle();
  // a project joins the group: the intro text changes
  const extra = path.join(tmp, 'repos', 'cd-intro-docs');
  mkdirSync(path.join(extra, '.plans'), { recursive: true });
  register([{ name: 'cd-intro-docs', root: extra, group: w.g }]);
  await w.merge(7);
  const u3 = await settle(() => w.users().length === 4 && w.users(), 'the third batch');
  assert.ok(u3[3].startsWith(REFRESH) && u3[3].includes('cd-intro-docs') && u3[3].includes('PR #7 merged'), u3[3].slice(0, 300));
  await acked();
});

test('e2e: after Fork, the next message of the forked session gets the intro again', async () => {
  const w = await world('cd-fork');
  await w.send('hello');
  await w.idle();
  await w.send('same');
  await until(() => w.users().length === 2, 'the second message');
  assert.equal(w.users()[1], 'same', 'no refresh while the intro is the same');
  await w.idle();
  assert.deepEqual((await call(port, '/api/chat/fork', { method: 'POST', body: { group: w.g, slug: 'conductor' } })).body, { ok: true });
  assert.equal(w.ask().introHash, undefined, 'Fork clears the hash');
  await w.send('after fork');
  await until(() => w.users().length === 3, 'the message of the forked session');
  assert.ok(w.users()[2].startsWith(REFRESH + 'You are the conductor of the project group cd-fork.') && w.users()[2].endsWith('\n\nafter fork'), w.users()[2].slice(0, 200));
  await w.idle();
});

test('e2e: a run that stays running is not queued for the conductor, and events.jsonl keeps it', async () => {
  const w = await world('cd-skip');
  const l = leadOf(w);
  await w.send('hello');
  await w.idle();
  await w.on(true);
  // two events that wait in the lead chat state: the next watcher tick adds them through addEvents()
  mkdirSync(path.dirname(l.file()), { recursive: true });
  writeFileSync(l.file(), JSON.stringify({ root: true, pending: [
    { at: new Date().toISOString(), type: 'run-outcome', slug: 'still', outcome: 'running', previous: 'running' },
    { at: new Date().toISOString(), type: 'lead-reply', ok: true, subtype: 'success', text: 'kept' },
  ] }));
  // one tick adds them (leadFlush()) and starts the delivery (conductorSoon())
  await tick();
  const batch = await until(() => w.users().find((u) => u.includes('lead chat done: kept')), 'the batch with the lead reply');
  assert.ok(!batch.includes('plan still: running'), 'the running → running event is not in the batch: ' + batch);
  const ev = readFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'state', w.api, 'events.jsonl'), 'utf8');
  assert.match(ev, /"type":"run-outcome","slug":"still","outcome":"running","previous":"running"/, 'events.jsonl keeps it');
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && c; }, 'the ack');
  assert.ok(!w.users().some((u) => u.includes('plan still: running')), 'no later batch holds it');
});

test('e2e: a batch with the intro refresh still fits in one message: the room counts the refresh', async () => {
  const w = await world('cd-room');
  const l = leadOf(w);
  await w.send('hello');
  await w.idle();
  dropHash(path.join(groupDir(w.g), 'ask', 'conductor.json'));
  await w.on(true);
  // 120 events of about 240 characters each: far more than one message holds
  mkdirSync(path.dirname(l.file()), { recursive: true });
  writeFileSync(l.file(), JSON.stringify({ root: true, pending: Array.from({ length: 120 }, (_, i) =>
    ({ at: new Date().toISOString(), type: 'lead-reply', ok: true, subtype: 'success', text: 'r' + i + ' ' + 'x'.repeat(300) })) }));
  // one tick adds them (leadFlush()) and starts the delivery (conductorSoon()); each result starts the next batch
  await tick();
  const first = await until(() => w.users().find((u) => u.startsWith(REFRESH)), 'the batch with the refresh');
  assert.ok(first.length <= MESSAGE_MAX, 'the message holds ' + first.length + ' characters');
  assert.match(first, /\n- … and \d+ more events wait for the next message$/);
  await until(async () => { const c = await w.cond(); return c.queued === 0 && c.sending === 0 && c; }, 'all batches acked');
});

test('e2e: a running lead session gets the lead intro again when it changed, also with a new GitHub repo in the group', async () => {
  const w = await world('cd-lintro', { github: true });
  const l = leadOf(w);
  let r = await dash('send', w.api, 'one');
  assert.equal(r.stdout.trim(), 'sent to lead', r.stderr);
  await l.idle();
  assert.match(String(l.state().introHash), /^[0-9a-f]{12}$/);
  dropHash(l.file());
  r = await dash('send', w.api, 'two');
  assert.equal(r.stdout.trim(), 'sent to lead', r.stderr);
  await until(() => l.users().length === 2, 'the second message');
  assert.ok(l.users()[1].startsWith(REFRESH + 'You are the lead chat of the project ' + w.api) && l.users()[1].endsWith('\n\ntwo'), l.users()[1].slice(0, 200));
  await l.idle();
  r = await dash('send', w.api, 'three');
  await until(() => l.users().length === 3, 'the third message');
  assert.equal(l.users()[2], 'three', 'the same intro is not sent again');
  await l.idle();
  // a repo with a GitHub origin joins the group: the lead intro names it
  const extra = path.join(tmp, 'repos', 'cd-lintro-docs');
  mkdirSync(path.join(extra, '.plans'), { recursive: true });
  execFileSync('git', ['init', '-q', extra]);
  execFileSync('git', ['-C', extra, 'remote', 'add', 'origin', 'https://github.com/example/cd-lintro-docs.git']);
  register([{ name: 'cd-lintro-docs', root: extra, group: w.g }]);
  r = await dash('send', w.api, 'four');
  assert.equal(r.stdout.trim(), 'sent to lead', r.stderr);
  await until(() => l.users().length === 4, 'the fourth message');
  const m = l.users()[3];
  assert.ok(m.startsWith(REFRESH) && m.includes('example/cd-lintro-docs (cd-lintro-docs)') && m.endsWith('\n\nfour'), m.slice(0, 300));
  await l.idle();
  await l.end();
});
