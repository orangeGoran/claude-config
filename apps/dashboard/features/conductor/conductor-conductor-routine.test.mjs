import { test, beforeEach } from 'node:test';
import { assert, path, existsSync, groupDir, sleep, until, settle, quiet, world, setPrs, prRow, readJson, server as sharedServer } from './conductor-helpers.mjs';

let server;
beforeEach(() => { server = sharedServer; });

test('e2e: an opened PR wakes no conductor turn; the server keeps the merge order, and the next real batch shows the mark', async () => {
  const w = await world('cd-routine');
  await w.on(true);
  await w.send('warm');
  await w.idle();
  // the conductor starts small: only Bash and Read, no MCP servers of the settings (CONDUCTOR_TRIM_ARGS of chat-session.mjs)
  const start = w.starts()[0].start;
  assert.deepEqual(start.slice(start.indexOf('--tools'), start.indexOf('--tools') + 3), ['--tools', 'Bash,Read', '--strict-mcp-config']);
  // real time: the conductor delivers only to a chat with 3 quiet seconds after warm (chatIdleNow())
  await sleep(3500);
  const rows = Array.from({ length: 30 }, (_, i) => prRow(i + 1, 'OPEN'));
  rows.push({ ...prRow(31, 'OPEN'), createdAt: new Date().toISOString() });
  setPrs(w.api, rows);
  const order = path.join(groupDir(w.g), 'merge-order.json');
  await settle(() => readJson(order)?.prs?.length === 1, 'the merge order with #31');
  assert.deepEqual(readJson(order).prs, [{ project: w.api, pr: 31 }]);
  await quiet();
  assert.equal(w.users().filter((u) => u.includes('PR #31 opened')).length, 0, 'no conductor turn for the opened PR');
  assert.equal((await w.cond()).queued, 1, 'the handled line waits in the queue');

  // a merge of a PR outside the merge order is news: one batch with both lines, the opened one marked
  rows[4] = prRow(5, 'MERGED');
  setPrs(w.api, rows);
  await settle(() => w.batches(5).length === 1, 'the batch of #5');
  assert.match(w.batches(5)[0], /PR #31 opened: Change 31 \[done by the server: added to the end of the merge order \(1 PRs\)\]/);
  assert.doesNotMatch(w.batches(5)[0], /PR #5 merged[^\n]*done by the server/);

  // the last PR of the order merges: the order file goes, and the conductor gets a turn
  rows[30] = { ...prRow(31, 'MERGED'), createdAt: rows[30].createdAt };
  setPrs(w.api, rows);
  await settle(() => w.batches(31).length === 1, 'the batch of #31 merged');
  assert.match(w.batches(31)[0], /PR #31 merged: Change 31[^\n]*\[done by the server: taken off the merge order, no PR is left in it\]/);
  assert.equal(existsSync(order), false);
  await until(async () => (await w.cond()).queued === 0, 'an empty queue');
});
