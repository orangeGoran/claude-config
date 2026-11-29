// Tests for scripts/artifact-copies.mjs.
//   node --test test/artifact-copies.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scripts/artifact-copies.mjs', import.meta.url));

// A temp home with one project "demo" and a fake grep on PATH that writes a marker when it runs:
// no mode may scan the session logs (many GB, more than a minute), Claude no longer publishes artifacts.
const setup = (t) => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'artifact-copies-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const bin = path.join(tmp, 'bin'), qa = path.join(tmp, 'qa'), marker = path.join(tmp, 'grep-ran');
  mkdirSync(bin);
  mkdirSync(path.join(qa, 'demo', 'artifacts'), { recursive: true });
  writeFileSync(path.join(qa, 'demo', 'project.json'), JSON.stringify({ repos: [{ path: path.join(tmp, 'repo') }] }));
  writeFileSync(path.join(bin, 'grep'), `#!/bin/sh\ntouch "${marker}"\n`);
  chmodSync(path.join(bin, 'grep'), 0o755);
  const run = (...args) => {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: tmp, encoding: 'utf8',
      env: { ...process.env, QA_HOME: qa, HOME: tmp, PATH: `${bin}:${process.env.PATH}` } });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(marker), 'grep did not run');
    return r.stdout;
  };
  return { tmp, qa, run };
};

test('--save does not scan the session logs', (t) => {
  const { tmp, run } = setup(t);
  mkdirSync(path.join(tmp, 'page'));
  const page = path.join(tmp, 'page', 'mockup.html');
  writeFileSync(page, '<!doctype html><title>Mockup</title><p>Ana Example</p>');
  assert.ok(existsSync(JSON.parse(run('--save', page)).file), 'the page is saved');
});

test('--save skips a broken link next to the page', (t) => {
  const { tmp, run } = setup(t);
  mkdirSync(path.join(tmp, 'page', 'profile'), { recursive: true });
  symlinkSync(path.join(tmp, 'gone'), path.join(tmp, 'page', 'profile', 'RunningChromeVersion'));
  const page = path.join(tmp, 'page', 'mockup.html');
  writeFileSync(page, '<!doctype html><title>Mockup</title><p>Ana Example</p>');
  assert.ok(existsSync(JSON.parse(run('--save', page)).file), 'the page is saved');
});

test('a download is placed by the project named in it, without a log scan', (t) => {
  const { tmp, qa, run } = setup(t);
  const manifest = path.join(tmp, 'm.jsonl');
  writeFileSync(manifest, JSON.stringify({ url: 'https://claude.ai/artifact/abc123', title: 'demo plan', updated: '2026-11-01', error: 'gone' }) + '\n');
  run(manifest);
  assert.ok(existsSync(path.join(qa, 'demo', 'artifacts', '2026-11-01-demo-plan.html')));
});

test('--projects keeps a page that the old log lookup placed', (t) => {
  const { qa, run } = setup(t);
  const page = path.join(qa, 'demo', 'artifacts', '2026-10-01-notes.html');
  writeFileSync(page, '<!doctype html>\n<meta name="qa:source" content="https://claude.ai/artifact/old1">\n'
    + '<meta name="qa:project-from" content="log">\n<title>Notes</title><p>no project name here</p>');
  run('--projects');
  assert.ok(existsSync(page), 'the page stays in demo, not moved to _other');
});
