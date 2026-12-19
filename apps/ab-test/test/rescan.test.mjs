import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listStages, refreshV3Leak, rescanStage } from '../rescan.mjs';
import { keptIdOf } from '../judge3.mjs';
import { folder } from './ab-helpers.mjs';

// a Codex event stream: one completed command item per command
const codexLog = (commands) => commands.map((command, i) => JSON.stringify({ type: 'item.completed', item: { id: `i${i}`, type: 'command_execution', command } })).join('\n') + '\n';
// a Claude stream-json log: one Bash call per command
const claudeLog = (commands) => [
  { type: 'system', subtype: 'init', session_id: 's-1', model: 'claude-test-1' },
  ...commands.map((command, i) => ({ type: 'assistant', message: { id: `m${i}`, content: [{ type: 'tool_use', id: `t${i}`, name: 'Bash', input: { command } }] } })),
  { type: 'result', is_error: false, session_id: 's-1' },
].map((o) => JSON.stringify(o)).join('\n') + '\n';

const OLD_LEAK = { suspect: true, lines: ['Bash (path outside the tree): {"command":"/bin/zsh -lc ..."}'] };
const HEREDOC = "/bin/zsh -lc \"cat > src/a.mjs <<'EOF'\nimport x from '../../lib/x.mjs';\nEOF\"";

/** A made-up sandbox: ticket.json, runs/x-1 (Codex), reviews/x-1-codex, reviews/b-1-claude, a .try folder, runs/a-1 and runs/b-1. */
function stageSandbox(t) {
  const dir = folder(t);
  const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
  const metrics = (engine, leak) => JSON.stringify({ v: 1, ticket: 9001, pr: 42, status: 'done', stage: 'x', engine, activeMin: 7, leak }, null, 2) + '\n';
  put('ticket.json', JSON.stringify({ number: 9001, pr: 42, title: 'Ana Example adds a button' }));
  mkdirSync(path.join(dir, 'runs/x-1/tree/src'), { recursive: true });
  put('runs/x-1/metrics.json', metrics('codex', OLD_LEAK));
  put('runs/x-1/codex.jsonl', codexLog([HEREDOC, '/bin/zsh -lc "npm test"']));
  mkdirSync(path.join(dir, 'reviews/x-1-codex/code'), { recursive: true });
  put('reviews/x-1-codex/metrics.json', metrics('codex', OLD_LEAK));
  put('reviews/x-1-codex/codex.jsonl', codexLog(["/bin/zsh -lc \"sed -n '1,5p' ../change.patch\""]));
  put('reviews/b-1-claude/metrics.json', metrics('claude', { suspect: false, lines: [] }));
  put('reviews/b-1-claude/log.jsonl', claudeLog(['cat ../../../ticket.json']));
  mkdirSync(path.join(dir, 'reviews/x-1-codex.try-1'), { recursive: true });
  mkdirSync(path.join(dir, 'runs/a-1'), { recursive: true });
  mkdirSync(path.join(dir, 'runs/b-1'), { recursive: true });
  return { dir, file: (name) => path.join(dir, name, 'metrics.json') };
}
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

test('listStages gives the runs, then the reviews and rechecks, and leaves out .try, A and B folders', (t) => {
  const { dir } = stageSandbox(t);
  mkdirSync(path.join(dir, 'runs/x-10'), { recursive: true });
  mkdirSync(path.join(dir, 'runs/x-2'), { recursive: true });
  mkdirSync(path.join(dir, 'rechecks/c1-1-codex'), { recursive: true });
  assert.deepEqual(listStages(dir), ['runs/x-1', 'runs/x-2', 'runs/x-10', 'reviews/b-1-claude', 'reviews/x-1-codex', 'rechecks/c1-1-codex']);
  assert.deepEqual(listStages(folder(t)), []);
});

test('rescanStage clears a zsh -lc heredoc write of a Codex run, keeps every other key and the first leakBefore', (t) => {
  const { dir, file } = stageSandbox(t);
  const before = readJson(file('runs/x-1'));
  const out = rescanStage({ dir, name: 'runs/x-1', repo: null });
  assert.deepEqual(out, { name: 'runs/x-1', leak: { suspect: false, lines: [] }, leakBefore: OLD_LEAK });
  const m = readJson(file('runs/x-1'));
  const { leak, leakBefore, ...rest } = m;
  const { leak: oldLeak, ...oldRest } = before;
  assert.deepEqual(rest, oldRest);
  assert.deepEqual(leakBefore, OLD_LEAK);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  // a second rescan keeps the first old value
  rescanStage({ dir, name: 'runs/x-1', repo: null });
  assert.deepEqual(readJson(file('runs/x-1')).leakBefore, OLD_LEAK);
  // a Codex review: a read of its own input from code/ is not a hit
  assert.deepEqual(rescanStage({ dir, name: 'reviews/x-1-codex', repo: null }).leak, { suspect: false, lines: [] });
});

test('rescanStage with extra flags a Codex stage that read an extra path; with no extra it does not', (t) => {
  const { dir } = stageSandbox(t);
  const deny = '/tmp/ab-deny-target-api';
  writeFileSync(path.join(dir, 'runs/x-1/codex.jsonl'), codexLog([`/bin/zsh -lc "cat ${deny}/secrets.txt"`]));
  assert.equal(rescanStage({ dir, name: 'runs/x-1', repo: null, extra: [deny] }).leak.suspect, true);
  assert.equal(rescanStage({ dir, name: 'runs/x-1', repo: null }).leak.suspect, false);
});

test('rescanStage of a Claude review reads log.jsonl', (t) => {
  const { dir, file } = stageSandbox(t);
  const out = rescanStage({ dir, name: 'reviews/b-1-claude', repo: null });
  assert.equal(out.leak.suspect, true);
  assert.match(out.leak.lines[0], /^Bash \(path outside the tree\): .*ticket\.json/);
  assert.deepEqual(readJson(file('reviews/b-1-claude')).leakBefore, { suspect: false, lines: [] });
});

test('rescanStage with no metrics, no engine or no log throws with missing and frees the lock', (t) => {
  const { dir, file } = stageSandbox(t);
  mkdirSync(path.join(dir, 'runs/x-2'), { recursive: true });
  assert.throws(() => rescanStage({ dir, name: 'runs/x-2', repo: null }), (e) => e.message === 'runs/x-2 has no metrics.json' && e.refused === true && e.missing === true);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  writeFileSync(file('runs/x-2'), JSON.stringify({ v: 1, status: 'done' }));
  assert.throws(() => rescanStage({ dir, name: 'runs/x-2', repo: null }), (e) => e.message === 'runs/x-2 has no engine' && e.missing === true);
  writeFileSync(file('runs/x-2'), JSON.stringify({ v: 1, status: 'done', engine: 'codex' }));
  assert.throws(() => rescanStage({ dir, name: 'runs/x-2', repo: null }), (e) => e.message === 'runs/x-2 has no codex.jsonl' && e.missing === true);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
});

test('rescanStage refuses a sandbox that another live process holds and leaves metrics.json unchanged', (t) => {
  const { dir, file } = stageSandbox(t);
  const lock = JSON.stringify({ pid: process.ppid, start: 1, run: 'x-9' });
  writeFileSync(path.join(dir, '.lock'), lock);
  const before = readFileSync(file('runs/x-1'), 'utf8');
  assert.throws(() => rescanStage({ dir, name: 'runs/x-1', repo: null }), (e) => e.refused === true && e.missing === false && /sandbox busy: x-9/.test(e.message));
  assert.equal(readFileSync(file('runs/x-1'), 'utf8'), before);
  assert.equal(readFileSync(path.join(dir, '.lock'), 'utf8'), lock);
});

// the 3 commands of #405: a Codex writer that reads its own inputs from base/
const WRITER_405 = [
  "/bin/zsh -lc \"rg -n 'x' ../plan.md\"",
  "/bin/zsh -lc 'cat ../requirements.json'",
  "/bin/zsh -lc \"sed -n '1,5p' test/a.mjs && sed -n '1,5p' ../plan.md\"",
];
const put = (dir, rel, value) => {
  mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  writeFileSync(path.join(dir, rel), typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
};

test('listStages adds the existing judge v3 stage folders after the reviews and rechecks, in order', (t) => {
  const { dir } = stageSandbox(t);
  for (const f of ['claude-wording', 'codex', 'claude-triage', 'claude', 'codex.try-1', 'base']) mkdirSync(path.join(dir, 'judge/v3', f), { recursive: true });
  put(dir, 'judge/v3/kept.json', {});
  mkdirSync(path.join(dir, 'rechecks/c1-1-codex'), { recursive: true });
  assert.deepEqual(listStages(dir), ['runs/x-1', 'reviews/b-1-claude', 'reviews/x-1-codex', 'rechecks/c1-1-codex',
    'judge/v3/claude', 'judge/v3/codex', 'judge/v3/claude-triage', 'judge/v3/claude-wording']);
});

test('rescanStage clears the 3 #405 commands of a Codex judge v3 writer, with no tree and with a recorded tree', (t) => {
  for (const tree of [undefined, path.join(os.tmpdir(), 'ab-v3-madeup1')]) {
    const { dir, file } = stageSandbox(t);
    const m = { v: 1, ticket: 9001, status: 'done', stage: 'writer', engine: 'codex', suiteHash: 'h-codex', leak: OLD_LEAK, ...(tree ? { tree } : {}) };
    put(dir, 'judge/v3/codex/metrics.json', m);
    put(dir, 'judge/v3/codex/codex.jsonl', codexLog(WRITER_405));
    const out = rescanStage({ dir, name: 'judge/v3/codex', repo: null });
    assert.deepEqual(out, { name: 'judge/v3/codex', leak: { suspect: false, lines: [] }, leakBefore: OLD_LEAK });
    const { leak, leakBefore, ...rest } = readJson(file('judge/v3/codex'));
    const { leak: oldLeak, ...oldRest } = m;
    assert.deepEqual(rest, oldRest);
    assert.deepEqual(leak, { suspect: false, lines: [] });
  }
});

test('rescanStage of a judge v3 stage with no tree keeps an old no-leak flag (the stand-in can only clear); with its tree it scans and writes', (t) => {
  const { dir, file } = stageSandbox(t);
  const tree = path.join(os.tmpdir(), 'ab-v3-abc123');
  const m = { v: 1, status: 'done', stage: 'writer', engine: 'claude', suiteHash: 'h-claude', leak: { suspect: false, lines: [] } };
  put(dir, 'judge/v3/claude/metrics.json', m);
  put(dir, 'judge/v3/claude/log.jsonl', claudeLog([`cd ${tree}/base && cat ../plan.md`]));
  const before = readFileSync(file('judge/v3/claude'), 'utf8');
  assert.deepEqual(rescanStage({ dir, name: 'judge/v3/claude', repo: null }),
    { name: 'judge/v3/claude', leak: { suspect: false, lines: [] }, leakBefore: null, kept: 'no tree recorded' });
  assert.equal(readFileSync(file('judge/v3/claude'), 'utf8'), before);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  put(dir, 'judge/v3/claude/metrics.json', { ...m, tree });
  const out = rescanStage({ dir, name: 'judge/v3/claude', repo: null });
  assert.deepEqual(out, { name: 'judge/v3/claude', leak: { suspect: false, lines: [] }, leakBefore: { suspect: false, lines: [] } });
  assert.deepEqual(readJson(file('judge/v3/claude')).leakBefore, { suspect: false, lines: [] });
});

const CLEAN = { suspect: false, lines: [] };
const LEAK = { suspect: true, lines: ['Bash (path outside the tree): x'] };
const KEPT = (n) => [{ file: `test/${n}.test.mjs`, name: `${n} keeps the rule` }];

/**
 * A made-up sandbox for refreshV3Leak(): both writers done with no leak, kept.json with the keptId of their suiteHash
 * values (codex.leak true: the old false hit), runs/a-1 and runs/b-1 with that keptId, runs/c1-1 with another keptId and
 * runs/x-1 with no quality3. `suites` replaces the kept.json suites.
 */
function v3Sandbox(t, { suites = null, writer = {} } = {}) {
  const dir = folder(t);
  put(dir, 'ticket.json', { number: 9001, pr: 42, title: 'Ana Example adds a button' });
  const w = (engine) => ({ v: 1, status: 'done', stage: 'writer', engine, suiteHash: `h-${engine}`, leak: CLEAN, merge: 'm1', ...writer[engine] });
  put(dir, 'judge/v3/claude/metrics.json', w('claude'));
  put(dir, 'judge/v3/codex/metrics.json', w('codex'));
  const s = suites ?? {
    claude: { kept: KEPT('claude'), dropped: [], leak: false, triage: null, wording: null },
    codex: { kept: KEPT('codex'), dropped: [], leak: true, triage: null, wording: null },
  };
  const keptId = keptIdOf(s, { claude: 'h-claude', codex: 'h-codex' });
  put(dir, 'judge/v3/kept.json', { keptId, merge: 'm1', suites: s });
  const q = (id) => ({ v: 1, status: 'done', note: 'Ana', quality3: { keptId: id, rate: 1, suites: { claude: { rate: 1, leak: Boolean(s.claude?.leak) }, codex: { rate: 1, leak: Boolean(s.codex?.leak) } } } });
  put(dir, 'runs/a-1/metrics.json', q(keptId));
  put(dir, 'runs/b-1/metrics.json', q(keptId));
  put(dir, 'runs/c1-1/metrics.json', q('other-kept-id'));
  put(dir, 'runs/x-1/metrics.json', { v: 1, status: 'done' });
  const raw = (rel) => readFileSync(path.join(dir, rel), 'utf8');
  return { dir, keptId, raw, json: (rel) => JSON.parse(raw(rel)) };
}
const stage = (dir, name, m) => put(dir, `judge/v3/${name}/metrics.json`, { v: 1, status: 'done', merge: 'm1', leak: CLEAN, ...m });

test('refreshV3Leak clears a false codex flag in kept.json and in the quality3 of the same keptId only; a second call changes nothing', (t) => {
  const { dir, raw, json } = v3Sandbox(t);
  const c1 = raw('runs/c1-1/metrics.json');
  const x1 = raw('runs/x-1/metrics.json');
  const out = refreshV3Leak({ dir });
  assert.deepEqual(out, { refreshed: true, suites: { claude: false, codex: false }, before: { claude: false, codex: true }, kept: [], results: ['a-1', 'b-1'] });
  assert.equal(json('judge/v3/kept.json').suites.codex.leak, false);
  assert.deepEqual(json('judge/v3/kept.json').suites.codex.kept, KEPT('codex'));
  for (const r of ['a-1', 'b-1']) {
    const m = json(`runs/${r}/metrics.json`);
    assert.equal(m.quality3.suites.codex.leak, false);
    assert.equal(m.quality3.suites.codex.rate, 1);
    assert.equal(m.note, 'Ana');
  }
  assert.equal(raw('runs/c1-1/metrics.json'), c1);
  assert.equal(raw('runs/x-1/metrics.json'), x1);
  assert.equal(existsSync(path.join(dir, '.lock')), false);
  const files = ['judge/v3/kept.json', 'runs/a-1/metrics.json', 'runs/b-1/metrics.json'].map(raw);
  assert.deepEqual(refreshV3Leak({ dir }).results, []);
  assert.deepEqual(['judge/v3/kept.json', 'runs/a-1/metrics.json', 'runs/b-1/metrics.json'].map(raw), files);
});

test('refreshV3Leak counts a recorded triage only with its failuresHash, merge and suiteHash; a null record ignores the folder', (t) => {
  const rec = (leak, triage) => ({ claude: { kept: KEPT('claude'), dropped: [], leak, triage, wording: null }, codex: { kept: KEPT('codex'), dropped: [], leak: false, triage: null, wording: null } });
  // a counted triage with a leak keeps the flag true
  let sb = v3Sandbox(t, { suites: rec(true, { failuresHash: 'f1' }) });
  stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'f1', leak: LEAK });
  assert.equal(refreshV3Leak({ dir: sb.dir }).suites.claude, true);
  assert.equal(sb.json('judge/v3/kept.json').suites.claude.leak, true);
  // a clean triage with another failuresHash does not clear the flag: the suite is left as it was
  sb = v3Sandbox(t, { suites: rec(true, { failuresHash: 'f1' }) });
  stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'f2' });
  const before = sb.raw('runs/b-1/metrics.json');
  let out = refreshV3Leak({ dir: sb.dir });
  assert.deepEqual(out.kept, [{ suite: 'claude', reason: 'triage not proven' }]);
  assert.equal(out.suites.claude, true);
  assert.equal(sb.json('judge/v3/kept.json').suites.claude.leak, true);
  assert.equal(sb.raw('runs/b-1/metrics.json'), before);
  // triage null: a leaking old triage folder does not count
  sb = v3Sandbox(t, { suites: rec(true, null) });
  stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'f1', leak: LEAK });
  out = refreshV3Leak({ dir: sb.dir });
  assert.equal(out.suites.claude, false);
  assert.equal(sb.json('judge/v3/kept.json').suites.claude.leak, false);
});

test('refreshV3Leak counts a recorded wording stage; a null wording record ignores a leaking wording folder', (t) => {
  const rec = (wording) => ({ claude: { kept: KEPT('claude'), dropped: [], leak: true, triage: null, wording }, codex: { kept: KEPT('codex'), dropped: [], leak: false, triage: null, wording: null } });
  let sb = v3Sandbox(t, { suites: rec({ failuresHash: 'w1' }) });
  stage(sb.dir, 'claude-wording', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'w1', leak: LEAK });
  assert.equal(refreshV3Leak({ dir: sb.dir }).suites.claude, true);
  sb = v3Sandbox(t, { suites: rec({ failuresHash: 'w1' }) });
  stage(sb.dir, 'claude-wording', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'w2' });
  assert.deepEqual(refreshV3Leak({ dir: sb.dir }).kept, [{ suite: 'claude', reason: 'wording not proven' }]);
  sb = v3Sandbox(t, { suites: rec(null) });
  stage(sb.dir, 'claude-wording', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'w1', leak: LEAK });
  assert.equal(refreshV3Leak({ dir: sb.dir }).suites.claude, false);
});

test('refreshV3Leak counts a recorded stage only with its tree: a later session with the same failures does not count', (t) => {
  const rec = (triage, wording) => ({ claude: { kept: KEPT('claude'), dropped: [], leak: true, triage, wording }, codex: { kept: KEPT('codex'), dropped: [], leak: false, triage: null, wording: null } });
  // the triage on disk ran again (a new prompt) with the same failures: its tree is not the recorded one
  let sb = v3Sandbox(t, { suites: rec({ failuresHash: 'f1', tree: '/tmp/ab-v3-old1' }, null) });
  stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'f1', tree: '/tmp/ab-v3-new1' });
  let out = refreshV3Leak({ dir: sb.dir });
  assert.deepEqual(out.kept, [{ suite: 'claude', reason: 'triage not proven' }]);
  assert.equal(sb.json('judge/v3/kept.json').suites.claude.leak, true);
  // the same for a wording stage
  sb = v3Sandbox(t, { suites: rec(null, { failuresHash: 'w1', tree: '/tmp/ab-v3-old2' }) });
  stage(sb.dir, 'claude-wording', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'w1', tree: '/tmp/ab-v3-new2' });
  assert.deepEqual(refreshV3Leak({ dir: sb.dir }).kept, [{ suite: 'claude', reason: 'wording not proven' }]);
  // the recorded tree counts
  sb = v3Sandbox(t, { suites: rec({ failuresHash: 'f1', tree: '/tmp/ab-v3-old1' }, null) });
  stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', failuresHash: 'f1', tree: '/tmp/ab-v3-old1' });
  out = refreshV3Leak({ dir: sb.dir });
  assert.deepEqual(out.kept, []);
  assert.equal(out.suites.claude, false);
});

test('refreshV3Leak with an old kept.json (no triage key): a needed triage must match, a not-needed one only keeps a true flag', (t) => {
  const old = (claude) => ({ claude: { kept: KEPT('claude'), dropped: [], ...claude }, codex: { kept: KEPT('codex'), dropped: [], leak: false } });
  // needed (an aDefect entry), the triage of another merge: left as it was
  let sb = v3Sandbox(t, { suites: old({ kept: [{ ...KEPT('claude')[0], aDefect: true }], leak: true }) });
  stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', merge: 'm0' });
  let out = refreshV3Leak({ dir: sb.dir });
  assert.deepEqual(out.kept, [{ suite: 'claude', reason: 'triage not proven' }]);
  assert.equal(sb.json('judge/v3/kept.json').suites.claude.leak, true);
  // a suite left as it was is not written into quality3: b-1 keeps true while kept.json has false
  sb = v3Sandbox(t, { suites: old({ kept: [{ ...KEPT('claude')[0], aDefect: true }], leak: false }) });
  const q = sb.json('runs/b-1/metrics.json');
  q.quality3.suites.claude.leak = true;
  put(sb.dir, 'runs/b-1/metrics.json', q);
  refreshV3Leak({ dir: sb.dir });
  assert.equal(sb.json('runs/b-1/metrics.json').quality3.suites.claude.leak, true);
  // not needed: a done triage of the same merge and suiteHash with a leak keeps a true flag ...
  sb = v3Sandbox(t, { suites: old({ leak: true }) });
  stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', leak: LEAK });
  assert.equal(refreshV3Leak({ dir: sb.dir }).suites.claude, true);
  // ... and does not raise a false one
  sb = v3Sandbox(t, { suites: old({ leak: false }) });
  stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', leak: LEAK });
  assert.equal(refreshV3Leak({ dir: sb.dir }).suites.claude, false);
  // not needed, a true flag and a triage on disk that cannot be proven (another merge, or not done): left as it was,
  // because that triage can be the source of the flag (nameGuesses() moved its last aDefect entry)
  for (const m of [{ merge: 'm0' }, { status: 'failed' }]) {
    sb = v3Sandbox(t, { suites: old({ leak: true }) });
    stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', ...m });
    out = refreshV3Leak({ dir: sb.dir });
    assert.deepEqual(out.kept, [{ suite: 'claude', reason: 'triage not proven' }], JSON.stringify(m));
    assert.equal(sb.json('judge/v3/kept.json').suites.claude.leak, true);
  }
  // a bad-test or unsure drop makes the triage needed: a triage of another merge with a clean answer does not clear a false flag
  for (const reason of ['bad-test', 'unsure']) {
    sb = v3Sandbox(t, { suites: old({ dropped: [{ ...KEPT('claude')[0], reason }], leak: false }) });
    stage(sb.dir, 'claude-triage', { engine: 'codex', suiteHash: 'h-claude', merge: 'm0' });
    out = refreshV3Leak({ dir: sb.dir });
    assert.deepEqual(out.kept, [{ suite: 'claude', reason: 'triage not proven' }], reason);
  }
  // a wording only drop of the triage makes the triage needed, one of the wording check does not
  const drop = (source) => old({ dropped: [{ ...KEPT('claude')[0], reason: 'wording only', source }], leak: true });
  sb = v3Sandbox(t, { suites: drop('triage') });
  assert.deepEqual(refreshV3Leak({ dir: sb.dir }).kept, [{ suite: 'claude', reason: 'triage not proven' }]);
  sb = v3Sandbox(t, { suites: drop('wording') });
  out = refreshV3Leak({ dir: sb.dir });
  assert.deepEqual(out.kept, []);
  assert.equal(out.suites.claude, false);
});

test('refreshV3Leak: no kept suite, the requirements leak, bad writers, no kept.json and a busy lock', (t) => {
  // a kept.json with no codex suite does not throw and names it
  let sb = v3Sandbox(t, { suites: { claude: { kept: KEPT('claude'), dropped: [], leak: false, triage: null, wording: null } } });
  let out = refreshV3Leak({ dir: sb.dir });
  assert.deepEqual(out.kept, [{ suite: 'codex', reason: 'no kept suite' }]);
  assert.equal(out.suites.codex, null);
  // the requirements leak keeps both flags true
  sb = v3Sandbox(t);
  put(sb.dir, 'judge/v2/requirements.json', { leak: { suspect: true } });
  assert.deepEqual(refreshV3Leak({ dir: sb.dir }).suites, { claude: true, codex: true });
  // writer checks: nothing changes
  const cases = [
    [(dir) => rmSync(path.join(dir, 'judge/v3/codex/metrics.json')), 'writer missing'],
    [(dir) => put(dir, 'judge/v3/codex/metrics.json', 'not json'), 'writer missing'],
    [(dir) => stage(dir, 'codex', { engine: 'codex', suiteHash: 'h-codex', status: 'failed: x' }), 'writer not done'],
    [(dir) => stage(dir, 'codex', { engine: 'codex', suiteHash: 'h-other' }), 'kept set made by other writers'],
  ];
  for (const [spoil, reason] of cases) {
    sb = v3Sandbox(t);
    spoil(sb.dir);
    const files = ['judge/v3/kept.json', 'runs/a-1/metrics.json', 'runs/b-1/metrics.json'].map(sb.raw);
    assert.deepEqual(refreshV3Leak({ dir: sb.dir }), { refreshed: false, reason });
    assert.deepEqual(['judge/v3/kept.json', 'runs/a-1/metrics.json', 'runs/b-1/metrics.json'].map(sb.raw), files);
    assert.equal(existsSync(path.join(sb.dir, '.lock')), false);
  }
  // no kept.json
  const { dir } = stageSandbox(t);
  assert.equal(refreshV3Leak({ dir }), null);
  // a busy lock
  sb = v3Sandbox(t);
  const lock = JSON.stringify({ pid: process.ppid, start: 1, run: 'x-9' });
  writeFileSync(path.join(sb.dir, '.lock'), lock);
  const kept = sb.raw('judge/v3/kept.json');
  assert.throws(() => refreshV3Leak({ dir: sb.dir }), (e) => e.refused === true && /sandbox busy: x-9/.test(e.message));
  assert.equal(sb.raw('judge/v3/kept.json'), kept);
  assert.equal(readFileSync(path.join(sb.dir, '.lock'), 'utf8'), lock);
});

test('refreshV3Leak with a writer record: a writer with the same suiteHash and another tree is another writer; the same tree or no record refreshes', (t) => {
  const rec = (tree) => ({
    claude: { kept: KEPT('claude'), dropped: [], leak: false, triage: null, wording: null, writer: { tree: '/tmp/ab-v3-w0' } },
    codex: { kept: KEPT('codex'), dropped: [], leak: true, triage: null, wording: null, ...(tree === undefined ? {} : { writer: { tree } }) },
  });
  const both = { claude: { tree: '/tmp/ab-v3-w0' }, codex: { tree: '/tmp/ab-v3-w2' } };
  // a later Codex writer with byte-equal tests (same suiteHash) ran in another tree: nothing is written
  let sb = v3Sandbox(t, { suites: rec('/tmp/ab-v3-w1'), writer: both });
  const files = ['judge/v3/kept.json', 'runs/a-1/metrics.json', 'runs/b-1/metrics.json'].map(sb.raw);
  assert.deepEqual(refreshV3Leak({ dir: sb.dir }), { refreshed: false, reason: 'kept set made by other writers' });
  assert.deepEqual(['judge/v3/kept.json', 'runs/a-1/metrics.json', 'runs/b-1/metrics.json'].map(sb.raw), files);
  // a writer with no tree is not the recorded one either
  sb = v3Sandbox(t, { suites: rec('/tmp/ab-v3-w1'), writer: { claude: both.claude } });
  assert.deepEqual(refreshV3Leak({ dir: sb.dir }), { refreshed: false, reason: 'kept set made by other writers' });
  // the recorded tree, a null tree record and an old kept.json with no writer record refresh the false codex flag
  for (const tree of ['/tmp/ab-v3-w2', null, undefined]) {
    sb = v3Sandbox(t, { suites: rec(tree), writer: both });
    const out = refreshV3Leak({ dir: sb.dir });
    assert.equal(out.refreshed, true, String(tree));
    assert.equal(sb.json('judge/v3/kept.json').suites.codex.leak, false);
  }
});
