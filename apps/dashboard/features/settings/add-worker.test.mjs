import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkerHtml, joinCommand, joinedWorker, openAddWorker } from './add-worker.js';

const esc = (v) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const J = { url: 'http://100.64.0.10:4897', repo: 'https://github.com/example/claude-config.git', token: 'ab'.repeat(32) };

test('the command has the clone and the URL; the token is not in the command or the HTML', () => {
  assert.equal(joinCommand(J), '[ -d ~/claude-config ] || git clone https://github.com/example/claude-config.git ~/claude-config; cd ~/claude-config && git pull && npm run worker -- --url http://100.64.0.10:4897');
  const h = addWorkerHtml(J, esc);
  assert.match(h, /Copy command[^]*Copy token[^]*Waiting for the worker/);
  assert.ok(!h.includes(J.token));
});

test('with no worker port the dialog names the guide and has no command', () => {
  const h = addWorkerHtml({ url: null }, esc);
  assert.match(h, /cannot reach this dashboard yet[^]*Add a test worker computer/);
  assert.ok(!h.includes('awcmd'));
});

test('joinedWorker: a worker that polls now and did not poll at the open', () => {
  assert.equal(joinedWorker(['mini'], [{ name: 'mini', polling: true }, { name: 'old', polling: false }]), null);
  assert.equal(joinedWorker(['mini'], [{ name: 'mini', polling: true }, { name: 'pc', polling: true }]), 'pc');
});

test('openAddWorker: says when a new worker connects, stops looking, and the close calls onJoined once', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const nodes = {};
  const byId = (id) => (nodes[id] ??= { on: {}, classList: { add() {}, remove() {} }, addEventListener(k, f) { this.on[k] = f; }, showModal() { this.open = true; }, close() { this.open = false; this.onclose(); } });
  let workers = [{ name: 'mini', polling: true }], looks = 0, joined = 0;
  t.mock.method(globalThis, 'fetch', async (u) => ({ json: async () => { if (u === '/api/workers/join') return J; looks++; return { workers }; } }));
  await openAddWorker({ byId, esc }, () => { joined++; });
  const tick = async () => { t.mock.timers.tick(2000); await new Promise((r) => setImmediate(r)); };
  await tick();
  assert.equal(nodes.awstate, undefined, 'the known worker is no news');
  workers = [...workers, { name: 'pc', polling: true }];
  await tick();
  assert.match(nodes.awstate.textContent, /pc is connected/);
  const n = looks;
  await tick();
  assert.equal(looks, n);
  nodes.boarddlg.close();
  assert.equal(joined, 1);
});
