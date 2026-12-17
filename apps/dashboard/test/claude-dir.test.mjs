// DASH_CLAUDE_DIR: a test dashboard reads its registry and writes its own files in that folder, not in HOME/.claude.
// A browser test of a pipeline run needs this: Claude Code refuses writes below a `.claude` folder.
//
//   node --test apps/dashboard/test/claude-dir.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { stopServer, RM_RETRY } from './teardown.mjs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test('a server with DASH_CLAUDE_DIR reads the registry there and keeps HOME/.claude empty', async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'claude-dir-'));
  const home = path.join(tmp, 'home');
  const dir = path.join(tmp, 'browser-home', 'claude');   // no `.claude` part in the path
  const root = path.join(tmp, 'demo-web');
  mkdirSync(home, { recursive: true });
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'pipeline-projects.json'), JSON.stringify({ projects: [{ name: 'demo-web', root }] }));
  const [port, qaPort] = [await freePort(), await freePort()];
  const child = spawn(process.execPath, [SCRIPT], {
    env: { ...process.env, HOME: home, DASH_CLAUDE_DIR: dir, DASH_PORT: String(port), QA_REPORTS_PORT: String(qaPort),
           QA_HOME: '', DASH_NO_OPEN: '1', DASH_NO_SUMMARY: '1', DASH_WATCH_MS: '0', DASH_NO_NOTIFY: '1',
           SCOUT_NO_NOTIFY: '1', DASH_STATE_CACHE_MS: '0', CHECK_SLOT_DIR: path.join(tmp, 'check-slots'),
           CLAUDE_TMP: path.join(tmp, 'claude-tmp') },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (c) => (err += c));
  try {
    let state = null;
    for (const deadline = Date.now() + 15000; !state && Date.now() < deadline; await sleep(100)) {
      if (child.exitCode != null) throw new Error('server exited: ' + err);
      try { const r = await fetch(`http://127.0.0.1:${port}/api/state`); if (r.ok) state = await r.json(); } catch {}
    }
    assert.ok(state, 'server never came up: ' + err);
    const reg = await (await fetch(`http://127.0.0.1:${port}/api/registry`)).json();
    assert.deepEqual(reg.map((p) => p.name), ['demo-web']);
    // a status edit writes the plan's plan-meta.json in the project's state folder below pipeline-dashboard/
    const meta = await fetch(`http://127.0.0.1:${port}/api/meta`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: 'demo-web', slug: 'demo-plan', status: 'review' }) });
    assert.equal(meta.status, 200);
    assert.ok(existsSync(path.join(dir, 'pipeline-dashboard', 'state', 'demo-web', 'plan-meta.json')),
      'the server writes its own files below DASH_CLAUDE_DIR');
    assert.equal(existsSync(path.join(home, '.claude', 'pipeline-projects.json')), false);
    assert.equal(existsSync(path.join(home, '.claude', 'pipeline-dashboard')), false);
  } finally {
    await stopServer(child);
    rmSync(tmp, RM_RETRY);
  }
});
