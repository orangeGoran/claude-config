// e2e: the shadow conductor with a fake claude and a fake codex. An owner message and an event batch each get a record
// with both sides; an owner message sent while the conductor works goes to the shadow with no compare; an owner message
// carries the conductor's last answer to the shadow; the switch off sends nothing.
import { test } from 'node:test';
import { assert, readFileSync, writeFileSync, existsSync, path, bin, port, call, world, until, settle, groupDir, WAIT_MS } from './conductor-helpers.mjs';

// a fake codex on the PATH of the test server: it logs its arguments and stdin to calls.jsonl in its folder (the
// group's shadow-view folder) and answers with one send in a dash block
const FAKE_CODEX = `#!/usr/bin/env node
const fs = require('fs');
let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  fs.appendFileSync('calls.jsonl', JSON.stringify({ args: process.argv.slice(2), input }) + '\\n');
  const out = (j) => process.stdout.write(JSON.stringify(j) + '\\n');
  out({ type: 'thread.started', thread_id: 'thread-1' });
  out({ type: 'item.completed', item: { type: 'agent_message', text: 'I would plan it.\\n\`\`\`dash\\nsend sh-x-web --new "plan #41"\\n\`\`\`' } });
  out({ type: 'turn.completed', usage: {} });
});
`;
const codex = () => { if (!existsSync(path.join(bin, 'codex'))) writeFileSync(path.join(bin, 'codex'), FAKE_CODEX, { mode: 0o755 }); };
const shadowOf = async (g) => (await call(port, '/api/conductor/shadow?group=' + g)).body;
const calls = (g) => {
  const f = path.join(groupDir(g), 'shadow-view', 'calls.jsonl');
  return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
};
// a record whose both sides are not waiting or running any more
const settled = (r) => r.claude && r.codex && !['waiting', 'running'].includes(r.codex.status);

test('e2e: an owner message goes to the shadow; both sides compare; the next one carries the last answer', async () => {
  codex();
  const w = await world('sh-x');
  const set = await call(port, '/api/conductor', { method: 'POST', body: { group: w.g, shadow: 'codex' } });
  assert.equal(set.body.conductor.shadow, 'codex');
  w.mark('bash.txt', true, 'node /x/apps/dashboard/dash.mjs --port 1 ledger sh-x\nnode /x/apps/dashboard/dash.mjs --port 1 send sh-x-web --new "plan the frontend of #41"');
  assert.deepEqual((await w.send('Today: #41')).body, { ok: true });
  await w.idle();
  const first = await until(async () => { const r = (await shadowOf(w.g)).records[0]; return r && settled(r) && r; }, 'the first shadow record', WAIT_MS);
  assert.equal(first.kind, 'owner');
  assert.equal(first.text, 'Today: #41');
  assert.equal(first.claude.status, 'done');
  assert.deepEqual(first.claude.actions.map((a) => a.text), ['dash send sh-x-web --new "plan the frontend of #41"']);
  assert.equal(first.codex.status, 'done');
  assert.deepEqual(first.compare.rows.map((r) => r.match), ['same']);
  const c1 = calls(w.g);
  assert.equal(c1.length, 1);
  assert.ok(c1[0].args.includes('sandbox_mode="read-only"'));
  assert.match(c1[0].input, /You are the shadow conductor of the project group sh-x/);
  assert.match(c1[0].input, /Message from the owner \(the conductor got it too\):\nToday: #41/);
  // the next owner message: the shadow gets the conductor's last answer first, in the same session
  w.mark('bash.txt', false);
  await w.send('go 1');
  await w.idle();
  const second = await until(async () => { const r = (await shadowOf(w.g)).records; return r.length === 2 && settled(r[0]) && r[0]; }, 'the second record', WAIT_MS);
  assert.equal(second.text, 'go 1');
  assert.deepEqual(second.claude.actions, []);
  const c2 = calls(w.g)[1];
  assert.deepEqual(c2.args.slice(0, 2), ['exec', 'resume']);
  assert.match(c2.input, /^The real conductor ran in its last turn:\n- dash send sh-x-web --new "plan the frontend of #41"\n\nThe real conductor's last answer, which the owner answers:\nok \d+\n\nMessage from the owner \(the conductor got it too\):\ngo 1/);
  const score = (await shadowOf(w.g)).score;
  assert.equal(score.batches, 2);
  assert.equal(score.waiting, 2, 'both turns wait for the judge');
  assert.equal(score.judged, 0);
});

test('e2e: an owner message during a conductor turn goes to the shadow with no compare; a batch gets a record', async () => {
  codex();
  const w = await world('sh-y');
  await call(port, '/api/conductor', { method: 'POST', body: { group: w.g, shadow: 'codex' } });
  w.mark('hold');
  await w.send('first');
  await until(async () => (await w.chat()).busy, 'the held turn');
  await w.send('second, during the turn');
  const during = await until(async () => (await shadowOf(w.g)).records.find((r) => r.text === 'second, during the turn' && r.claude), 'the record of the second message', WAIT_MS);
  assert.equal(during.claude.status, 'skipped');
  assert.match(during.claude.why, /while the conductor was working/);
  w.mark('hold', false);
  await w.idle();
  const firstRec = await until(async () => (await shadowOf(w.g)).records.find((r) => r.text === 'first' && r.claude?.status === 'done'), 'the first record done', WAIT_MS);
  assert.equal(firstRec.kind, 'owner');
  // an event batch: the conductor is on, a merge sends one batch, and the shadow gets it as kind batch
  await w.on(true);
  await w.merge(5);
  const batch = await settle(async () => (await shadowOf(w.g)).records.find((r) => r.kind === 'batch' && settled(r)), 'the batch record');
  assert.match(batch.text, /PR #5 merged/);
  assert.equal(batch.claude.status, 'done');
});

test('e2e: with the shadow off, an owner message makes no record and starts no codex', async () => {
  codex();
  const w = await world('sh-z');
  await w.send('hello');
  await w.idle();
  assert.deepEqual((await shadowOf(w.g)).records, []);
  assert.deepEqual(calls(w.g), []);
});
