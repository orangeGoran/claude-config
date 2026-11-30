// Tests for skills/bootstrap-project/scripts/waves.mjs: the local wave list of the upgrade runs.
// HOME is a temp folder, set before the import, so no test reads or writes the real wave list.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-waves-test-')));
process.env.HOME = HOME;
after(() => rmSync(HOME, { recursive: true, force: true }));
const W = await import(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/bootstrap-project/scripts/waves.mjs'));

let n = 0;
const newHash = () => (++n).toString(16).padStart(16, 'a');
const SHOP = path.join(HOME, 'repos', 'nimbus-shop'), WEB = path.join(HOME, 'repos', 'nimbus-web');

/** The lines of one upgrade run: a run line and one update line per feature. */
function runLines(hash, { repo = SHOP, run, runAt, renderHash = '1111222233334444', features = ['a run lock'], of } = {}) {
  const base = { v: 1, run, runAt, at: runAt, templatesHash: hash, repo, project: path.basename(repo), renderHash, branch: `auto/bootstrap-upgrade-${renderHash}` };
  return [{ ...base, kind: 'run', id: `${run}#0`, of: of ?? features.length },
    ...features.map((f, i) => ({ ...base, kind: 'update', id: `${run}#${i + 1}`, names: [path.basename(repo), 'Nimbus Example Co'],
      path: '.claude/scripts/auto-pipeline.sh', repoPath: '.claude/scripts/auto-pipeline.sh', feature: f, why: 'every project needs it', excerpt: 'lock() {}' }))];
}

test('per repo the complete run with the newest runAt wins, also when the older run is appended after it', () => {
  const h = newHash();
  W.appendUpdates(h, runLines(h, { run: 'r2', runAt: '2026-11-27T10:00:00Z', features: ['new one', 'new two'] }));
  W.appendUpdates(h, runLines(h, { run: 'r1', runAt: '2026-11-26T10:00:00Z', features: ['old one'] }));
  const w = W.readWave(h);
  assert.deepEqual(w.updates.map((u) => u.feature).sort(), ['new one', 'new two']);
});

test('a run with 1 of its 2 lines is ignored, and the older complete run stays', () => {
  const h = newHash();
  W.appendUpdates(h, runLines(h, { run: 'r1', runAt: '2026-11-26T10:00:00Z', features: ['old one'] }));
  W.appendUpdates(h, runLines(h, { run: 'r2', runAt: '2026-11-27T10:00:00Z', features: ['new one', 'new two'] }).slice(0, 2));
  assert.deepEqual(W.readWave(h).updates.map((u) => u.feature), ['old one']);
});

test('two repos are both read, and pendingWaves counts their updates and projects', () => {
  const h = newHash();
  W.appendUpdates(h, runLines(h, { run: 's1', runAt: '2026-11-27T10:00:00Z' }));
  W.appendUpdates(h, runLines(h, { repo: WEB, run: 'w1', runAt: '2026-11-27T11:00:00Z' }));
  assert.equal(W.readWave(h).pending.length, 2);
  const p = W.pendingWaves().find((x) => x.hash === h);
  assert.deepEqual(p, { hash: h, updates: 2, projects: 2, at: '2026-11-27T11:00:00Z', round: 1 });
});

test('a non-JSON line, a line with a wrong type and an unknown kind are skipped; a duplicate id is read once', () => {
  const h = newHash();
  const lines = runLines(h, { run: 'r1', runAt: '2026-11-27T10:00:00Z' });
  W.appendUpdates(h, lines);
  appendFileSync(W.waveFile(h), '{ not json\n');
  W.appendUpdates(h, [{ ...lines[1], id: 'r1#9', feature: 42 }, { ...lines[1], kind: 'other', id: 'r1#8' }, lines[1]]);
  const w = W.readWave(h);
  assert.equal(w.updates.length, 1);
  assert.equal(w.updates[0].feature, 'a run lock');
  assert.deepEqual([...W.waveIds(h)].sort(), ['r1#0', 'r1#1']);
});

test('a collected line removes its ids from the pending list; a later update is pending again in round 2', () => {
  const h = newHash();
  W.appendUpdates(h, runLines(h, { run: 'r1', runAt: '2026-11-27T10:00:00Z' }));
  assert.equal(W.appendCollected(h, { round: 1, branch: `auto/bootstrap-collect-${h}`, collectId: 'c1', pr: { number: 7, url: 'https://github.test/pr/7' }, ids: ['r1#1'] }), true);
  assert.equal(W.readWave(h).pending.length, 0);
  assert.ok(!W.pendingWaves().some((x) => x.hash === h));
  // a second append for the same branch adds nothing
  assert.equal(W.appendCollected(h, { round: 1, branch: `auto/bootstrap-collect-${h}`, collectId: 'c1', pr: null, ids: ['r1#1'] }), false);
  assert.equal(readFileSync(W.waveFile(h), 'utf8').split('\n').filter((l) => l.includes('"collected"')).length, 1);
  W.appendUpdates(h, runLines(h, { repo: WEB, run: 'w1', runAt: '2026-11-28T10:00:00Z', features: ['a later one'] }));
  const p = W.pendingWaves().find((x) => x.hash === h);
  assert.equal(p.updates, 1);
  assert.equal(p.round, 2);
  assert.deepEqual(W.readWave(h).pending.map((u) => u.feature), ['a later one']);
});

test('a newer complete run with of: 0 makes the older updates of the repo not pending', () => {
  const h = newHash();
  W.appendUpdates(h, runLines(h, { run: 'r1', runAt: '2026-11-26T10:00:00Z' }));
  W.appendUpdates(h, runLines(h, { run: 'r2', runAt: '2026-11-27T10:00:00Z', features: [] }));
  assert.deepEqual(W.readWave(h), { hash: h, updates: [], collected: [], pending: [] });
});

test('the PR joins only from a status file with the same renderHash and state pr', () => {
  const h = newHash();
  // SHOP: the same hash and state pr; WEB: another hash; CMD: the same hash, but committed (no PR yet)
  const CMD = path.join(HOME, 'repos', 'nimbus-cli');
  for (const [repo, hash, st] of [[SHOP, '1111222233334444', 'pr'], [WEB, '9999888877776666', 'pr'], [CMD, '1111222233334444', 'committed']]) {
    mkdirSync(path.join(repo, '.plans', 'auto-runs'), { recursive: true });
    writeFileSync(path.join(repo, '.plans', 'auto-runs', 'bootstrap-upgrade.json'), JSON.stringify({ state: st, hash, pr: { number: 12, url: 'https://github.test/pr/12' } }));
  }
  W.appendUpdates(h, runLines(h, { run: 'r1', runAt: '2026-11-27T10:00:00Z' }));
  W.appendUpdates(h, runLines(h, { repo: WEB, run: 'w1', runAt: '2026-11-27T10:00:00Z' }));
  W.appendUpdates(h, runLines(h, { repo: CMD, run: 'c1', runAt: '2026-11-27T10:00:00Z' }));
  const w = W.readWave(h);
  assert.deepEqual(w.updates.find((u) => u.repo === SHOP).pr, { number: 12, url: 'https://github.test/pr/12' });
  assert.equal(w.updates.find((u) => u.repo === WEB).pr, null);
  assert.equal(w.updates.find((u) => u.repo === CMD).pr, null, 'a status that is not in state pr gives no PR');
});

test('a bad hash throws', () => {
  assert.throws(() => W.waveFile('../x'), /not a template hash/);
  assert.throws(() => W.appendUpdates('zz', []), /not a template hash/);
});
