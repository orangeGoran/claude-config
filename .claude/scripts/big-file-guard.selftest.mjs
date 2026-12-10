#!/usr/bin/env node
// big-file-guard.selftest.mjs — tests of big-file-guard.mjs, against temp git repos with made-up files.
//
//   node --test .claude/scripts/big-file-guard.selftest.mjs
//
// Every fixture is made up (project acme-api, plan order-notes). Each test makes a new temp git repo
// with the report .plans/auto-runs/20261210-090000-order-notes.md and a temp BIG_FILE_LOG.
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, realpathSync, symlinkSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'big-file-guard.mjs');
const SLUG = '20261210-090000-order-notes';
const REPORT = `.plans/auto-runs/${SLUG}.md`;
const MAP = '- src/big.ts (900 lines): a 1-100';
const MAP_SPACE = '- src/big file.ts (900 lines): b 1-50';
const lines = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n') + '\n';

/** Makes a temp git repo with the report (with a ## File map), src/big.ts (900 lines), src/big file.ts, src/small.ts and a log path. */
function repo({ withReport = true } = {}) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'big-file-guard-test-')));
  const put = (f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  put('src/big.ts', lines(900));
  put('src/big file.ts', lines(900));
  put('src/small.ts', lines(10));
  put('src/pic.png', lines(900));
  if (withReport) put(REPORT, [`# Auto-pipeline run: ${SLUG}`, '', '## Status: RUNNING', '', '## Timeline', '', '- 09:00:00 — preflight passed', '', '## File map', '', MAP, MAP_SPACE, ''].join('\n'));
  const log = path.join(dir, 'log', 'big-file-reads.jsonl');
  return { dir, put, log, logLines: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []) };
}

/** Runs the hook with one Read call. */
function hook(r, toolInput, { tool = 'Read', cwd = r.dir, session = 's-1', log = r.log, raw } = {}) {
  const input = raw ?? JSON.stringify({ session_id: session, cwd, tool_name: tool, tool_input: toolInput });
  return spawnSync(process.execPath, [SCRIPT, '--report', REPORT, '--slug', SLUG, '--project', 'acme-api'], {
    cwd: r.dir, encoding: 'utf8', input, env: { ...process.env, BIG_FILE_LOG: log },
  });
}
const cleanup = (r) => rmSync(r.dir, { recursive: true, force: true });
const big = (r, extra = {}) => ({ file_path: path.join(r.dir, 'src/big.ts'), ...extra });

test('a big file with no range: exit 2, the rule and the map line, one deny/no-range log line', () => {
  const r = repo();
  try {
    const res = hook(r, big(r));
    assert.equal(res.status, 2);
    for (const want of ['900 lines', 'grep -n', 'at most 150 lines per call', `File map (run report): ${MAP}`]) assert.ok(res.stderr.includes(want), want);
    const log = r.logLines();
    assert.equal(log.length, 1);
    assert.deepEqual(Object.keys(log[0]), ['v', 'ts', 'project', 'slug', 'session', 'file', 'lines', 'decision', 'reason', 'offset', 'limit']);
    assert.equal(log[0].decision, 'deny');
    assert.equal(log[0].reason, 'no-range');
    assert.equal(log[0].file, 'src/big.ts');
    assert.equal(log[0].project, 'acme-api');
    assert.equal(log[0].slug, SLUG);
  } finally { cleanup(r); }
});

test('stdin written 300 ms late (and in two parts) is still read: exit 2, not a fail-open exit 0', async () => {
  const r = repo();
  try {
    const input = JSON.stringify({ session_id: 's-1', cwd: r.dir, tool_name: 'Read', tool_input: big(r) });
    const code = await new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [SCRIPT, '--report', REPORT], { cwd: r.dir, env: { ...process.env, BIG_FILE_LOG: r.log }, stdio: ['pipe', 'ignore', 'ignore'] });
      p.on('error', reject);
      p.on('close', resolve);
      setTimeout(() => p.stdin.write(input.slice(0, 20)), 300);
      setTimeout(() => p.stdin.end(input.slice(20)), 400);
    });
    assert.equal(code, 2);
    assert.equal(r.logLines().length, 1);
  } finally { cleanup(r); }
});

test('the range rule: limit 300, offset+limit, only offset, string and float values', () => {
  const r = repo();
  try {
    const cases = [
      [{ limit: 300 }, 2, 'range-over-200'],
      [{ offset: 100, limit: 150 }, 0, 'range'],
      [{ offset: 100 }, 2, 'range-over-200'],
      [{ offset: 750 }, 0, 'range'],
      [{ limit: '150' }, 2, 'no-range'],
      [{ offset: 100, limit: '150' }, 2, 'range-over-200'],
      [{ limit: 150.5 }, 0, 'range'],
    ];
    for (const [extra, code, reason] of cases) {
      const res = hook(r, big(r, extra));
      assert.equal(res.status, code, JSON.stringify(extra));
      assert.equal(r.logLines().at(-1).reason, reason, JSON.stringify(extra));
    }
    const log = r.logLines();
    assert.equal(log.length, cases.length);
    assert.equal(log[5].limit, null);
    assert.equal(log[5].offset, 100);
    assert.equal(log[6].limit, 151);
    assert.ok(hook(r, big(r, { limit: 300 })).stderr.includes('A range of more than 200 lines is too big.'));
  } finally { cleanup(r); }
});

test('a session_id of 10,000 characters: the log line is at most 2,000 bytes and session has 100 characters', () => {
  const r = repo();
  try {
    assert.equal(hook(r, big(r), { session: 's'.repeat(10000) }).status, 2);
    const text = readFileSync(r.log, 'utf8');
    assert.ok(Buffer.byteLength(text) <= 2000);
    assert.equal(JSON.parse(text).session.length, 100);
  } finally { cleanup(r); }
});

test('a big file outside the checkout: exit 2, the absolute (or ~) path, no map line', () => {
  const r = repo();
  const other = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'big-file-guard-other-')));
  try {
    writeFileSync(path.join(other, 'big.ts'), lines(900));
    const res = hook(r, { file_path: path.join(other, 'big.ts') });
    assert.equal(res.status, 2);
    assert.ok(!res.stderr.includes('File map'));
    const f = r.logLines()[0].file;
    const home = os.homedir();
    const want = other.startsWith(home + path.sep) ? `~${other.slice(home.length)}/big.ts` : `${other}/big.ts`;
    assert.equal(f, want);
  } finally { cleanup(r); rmSync(other, { recursive: true, force: true }); }
});

test('a session cwd in src/ and a relative path: the file is still src/big.ts and the map line is found', () => {
  const r = repo();
  try {
    const res = hook(r, { file_path: 'big.ts' }, { cwd: path.join(r.dir, 'src') });
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes(MAP));
    assert.equal(r.logLines()[0].file, 'src/big.ts');
  } finally { cleanup(r); }
});

test('a path with a space: the map line is found', () => {
  const r = repo();
  try {
    const res = hook(r, { file_path: path.join(r.dir, 'src/big file.ts') });
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes(`File map (run report): ${MAP_SPACE}`), res.stderr);
  } finally { cleanup(r); }
});

test('not checked: a small file, a .png, a missing file, a Grep call, bad stdin — exit 0 and no log line', () => {
  const r = repo();
  try {
    assert.equal(hook(r, { file_path: path.join(r.dir, 'src/small.ts') }).status, 0);
    assert.equal(hook(r, { file_path: path.join(r.dir, 'src/pic.png') }).status, 0);
    assert.equal(hook(r, { file_path: path.join(r.dir, 'src/none.ts') }).status, 0);
    assert.equal(hook(r, { pattern: 'x' }, { tool: 'Grep' }).status, 0);
    assert.equal(hook(r, null, { raw: '{not json' }).status, 0);
    assert.equal(r.logLines().length, 0);
  } finally { cleanup(r); }
});

test('an unwritable log: the refusal still exits 2 and an allowed read still exits 0', () => {
  const r = repo();
  try {
    const log = path.join(r.dir, 'src/small.ts', 'log.jsonl');
    const res = hook(r, big(r), { log });
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes('Big-file rule'));
    assert.equal(hook(r, big(r, { offset: 1, limit: 100 }), { log }).status, 0);
  } finally { cleanup(r); }
});

test('a missing report: the refusal has no map line and exits 2', () => {
  const r = repo({ withReport: false });
  try {
    const res = hook(r, big(r));
    assert.equal(res.status, 2);
    assert.ok(!res.stderr.includes('File map'));
  } finally { cleanup(r); }
});

test('logLine: a file path of 3,000 multibyte characters is cut from its start to fit 2,000 bytes', async () => {
  const { logLine } = await import(SCRIPT);
  const text = logLine({ project: 'acme-api', slug: SLUG, session: 's-1', file: 'ž'.repeat(3000), lines: 900, decision: 'deny', reason: 'no-range' });
  assert.ok(Buffer.byteLength(`${text}\n`) <= 2000);
  const obj = JSON.parse(text);
  assert.ok(obj.file.startsWith('…'));
  assert.ok(obj.file.length > 100);
});

test('a file over 20 MB (with more than 800 lines) is not checked: exit 0 and no log line', () => {
  const r = repo();
  try {
    const line = 'x'.repeat(1023) + '\n';
    r.put('src/huge.ts', line.repeat(20 * 1024 + 1));
    assert.equal(hook(r, { file_path: path.join(r.dir, 'src/huge.ts') }).status, 0);
    assert.equal(r.logLines().length, 0);
  } finally { cleanup(r); }
});

test('a session cwd and a path through a symlinked folder: the file is still src/big.ts and the map line is found', () => {
  const r = repo();
  const linkDir = mkdtempSync(path.join(os.tmpdir(), 'big-file-guard-link-'));
  try {
    const link = path.join(linkDir, 'repo');
    symlinkSync(r.dir, link);
    const res = hook(r, { file_path: path.join(link, 'src/big.ts') }, { cwd: link });
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes(`File map (run report): ${MAP}`), res.stderr);
    assert.equal(r.logLines()[0].file, 'src/big.ts');
  } finally { cleanup(r); rmSync(linkDir, { recursive: true, force: true }); }
});

test('logLine: project and slug are cut to 200 characters; a line that does not fit even with an empty file is null', async () => {
  const { logLine } = await import(SCRIPT);
  const obj = JSON.parse(logLine({ project: 'p'.repeat(500), slug: 's'.repeat(500), session: 's-1', file: 'src/big.ts', lines: 900, decision: 'deny', reason: 'no-range' }));
  assert.equal(obj.project.length, 200);
  assert.equal(obj.slug.length, 200);
  assert.equal(obj.file, 'src/big.ts');
  assert.equal(logLine({ ts: 't'.repeat(3000), file: 'src/big.ts', lines: 900, decision: 'deny', reason: 'no-range' }), null);
});

test('relFile: a folder named ..cache inside the checkout is a relative path, a file above it is not', async () => {
  const { relFile } = await import(SCRIPT);
  const r = repo();
  try {
    r.put('..cache/big.ts', lines(900));
    assert.equal(relFile(path.join(r.dir, '..cache/big.ts'), r.dir), '..cache/big.ts');
    assert.ok(!relFile(path.join(r.dir, '..', 'x.ts'), r.dir).startsWith('..'));
  } finally { cleanup(r); }
});

test('countLines, num and decide: the boundaries', async () => {
  const { countLines, num, decide } = await import(SCRIPT);
  assert.equal(countLines(Buffer.from('')), 0);
  assert.equal(countLines(Buffer.from('a')), 1);
  assert.equal(countLines(Buffer.from('a\nb\n')), 2);
  assert.equal(countLines(Buffer.from('a\nb')), 2);
  assert.deepEqual([num('5'), num(0), num(-3), num(NaN), num(2.1), num(7)], [null, null, null, null, 3, 7]);
  assert.equal(decide({ lines: 800 }), null);
  assert.deepEqual(decide({ lines: 801 }), { decision: 'deny', reason: 'no-range' });
  assert.deepEqual(decide({ lines: 1240, offset: 1150 }), { decision: 'allow', reason: 'range' });
  assert.deepEqual(decide({ lines: 1240, limit: 200 }), { decision: 'allow', reason: 'range' });
  assert.deepEqual(decide({ lines: 1240, limit: 201 }), { decision: 'deny', reason: 'range-over-200' });
});
