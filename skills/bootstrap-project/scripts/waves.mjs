// waves.mjs — the local wave list of the bootstrap upgrade runs.
//
// Each unattended upgrade run (upgrade-run.mjs) appends the template updates it found to
// ~/.claude/pipeline-dashboard/bootstrap-waves/<templatesHash>.jsonl, one JSON line per item.
// The collector run (collect-run.mjs) reads them, writes the features into the templates, and
// appends a `collected` line. The file is append-only: several runs can write at the same time,
// and one short appendFileSync per line never mixes two writers' lines. The reader drops a second
// line with the same id, so every append is safe to repeat. The shapes are in
// references/contracts.md ("Wave list"). This file imports nothing from upgrade-run.mjs.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HASH = /^[0-9a-f]{16}$/;
const FILE = /^([0-9a-f]{16})\.jsonl$/;

/** Gives the folder of the wave files. It reads the home folder at call time, so a test can set HOME. */
export const wavesDir = () => path.join(os.homedir(), '.claude', 'pipeline-dashboard', 'bootstrap-waves');

/** Gives the wave file of a template hash. It throws when the hash is not 16 hex characters. */
export function waveFile(hash) {
  if (!HASH.test(String(hash))) throw new Error(`not a template hash: ${String(hash).slice(0, 40)}`);
  return path.join(wavesDir(), `${hash}.jsonl`);
}

/** Appends the lines (objects) to the wave file, one appendFileSync per line. The caller passes text that is already redacted. */
export function appendUpdates(hash, lines) {
  const file = waveFile(hash);
  mkdirSync(path.dirname(file), { recursive: true });
  for (const l of lines) appendFileSync(file, JSON.stringify(l) + '\n');
}

/** Reads the raw lines of a wave file that are JSON objects. A missing file gives []. */
function rawLines(hash) {
  const file = waveFile(hash);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').flatMap((l) => {
    if (!l.trim()) return [];
    try { const o = JSON.parse(l); return o && typeof o === 'object' && !Array.isArray(o) ? [o] : []; } catch { return []; }
  });
}

const isStr = (v) => typeof v === 'string';
const isStrs = (v) => Array.isArray(v) && v.every(isStr);
const COMMON = ['id', 'run', 'runAt', 'at', 'templatesHash', 'repo', 'project', 'renderHash', 'branch'];
const UPDATE = ['path', 'repoPath', 'feature', 'why', 'excerpt'];

/** Gives true when a line has every field of its kind with the right type. */
function validLine(l) {
  if (l.v !== 1) return false;
  if (l.kind === 'run') return COMMON.every((k) => isStr(l[k])) && Number.isInteger(l.of) && l.of >= 0;
  if (l.kind === 'update') return COMMON.every((k) => isStr(l[k])) && UPDATE.every((k) => isStr(l[k])) && isStrs(l.names);
  if (l.kind === 'collected') {
    const prOk = l.pr === null || (l.pr && typeof l.pr === 'object' && Number.isInteger(l.pr.number) && isStr(l.pr.url));
    return isStr(l.at) && isStr(l.templatesHash) && Number.isInteger(l.round) && l.round >= 1 && isStr(l.branch)
      && isStr(l.collectId) && prOk && isStrs(l.ids);
  }
  return false;
}

/** Gives the valid lines of a wave file, with a second line of the same id (or the same collected branch) dropped. */
function validLines(hash) {
  const seen = new Set();
  return rawLines(hash).filter((l) => {
    if (!validLine(l)) return false;
    const key = l.kind === 'collected' ? `collected\0${l.branch}` : `id\0${l.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Gives the set of the `run` and `update` line ids in the wave file. */
export function waveIds(hash) {
  return new Set(validLines(hash).filter((l) => l.kind !== 'collected').map((l) => l.id));
}

/**
 * Appends a `collected` line for one collector round. It does nothing when the wave already has a
 * line for that branch, so a repeated call never adds a round. Gives true when it appended.
 */
export function appendCollected(hash, { round, branch, collectId, pr = null, ids }) {
  if (validLines(hash).some((l) => l.kind === 'collected' && l.branch === branch)) return false;
  appendUpdates(hash, [{ v: 1, kind: 'collected', at: new Date().toISOString(), templatesHash: hash, round, branch, collectId,
    pr: pr ? { number: pr.number, url: pr.url } : null, ids: [...ids] }]);
  return true;
}

/** Gives the upgrade PR of a repo when its status names this render hash and state `pr`, else null. */
function upgradePr(repo, renderHash, cache) {
  if (!cache.has(repo)) {
    let s = null;
    try { s = JSON.parse(readFileSync(path.join(repo, '.plans', 'auto-runs', 'bootstrap-upgrade.json'), 'utf8')); } catch {}
    cache.set(repo, s);
  }
  const s = cache.get(repo);
  return s && s.hash === renderHash && s.state === 'pr' && s.pr && Number.isInteger(s.pr.number) ? { number: s.pr.number, url: String(s.pr.url || '') } : null;
}

/**
 * Reads one wave. Per repo it keeps only the update lines of the complete run (its `run` line and
 * all `of` update lines present) with the newest `runAt`; a newer complete run with `of: 0` leaves
 * none. Each update gets `pr` (the repo's upgrade PR for its render hash, or null).
 * Gives `{ hash, updates, collected, pending }`; `pending` are the updates that no `collected` line lists.
 */
export function readWave(hash) {
  const lines = validLines(hash);
  const runs = new Map();
  for (const l of lines) if (l.kind === 'run') runs.set(l.run, { line: l, updates: [] });
  for (const l of lines) if (l.kind === 'update' && runs.has(l.run)) runs.get(l.run).updates.push(l);
  const best = new Map();
  for (const r of runs.values()) {
    if (r.updates.length !== r.line.of) continue;
    const cur = best.get(r.line.repo);
    if (!cur || r.line.runAt > cur.line.runAt) best.set(r.line.repo, r);
  }
  const cache = new Map();
  const updates = [...best.values()].flatMap((r) => r.updates)
    .map((u) => ({ ...u, pr: upgradePr(u.repo, u.renderHash, cache) }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const collected = lines.filter((l) => l.kind === 'collected');
  const taken = new Set(collected.flatMap((c) => c.ids));
  return { hash, updates, collected, pending: updates.filter((u) => !taken.has(u.id)) };
}

/** Gives the next collector round of a wave: the highest `round` of its `collected` lines + 1. */
export const nextRound = (wave) => wave.collected.reduce((m, c) => Math.max(m, c.round), 0) + 1;

/**
 * Gives every wave with at least one pending update, newest last update first, as
 * `[{ hash, updates, projects, at, round }]` (counts of the pending updates and their repos).
 */
export function pendingWaves() {
  let names = [];
  try { names = readdirSync(wavesDir()); } catch { return []; }
  return names.flatMap((n) => {
    const m = FILE.exec(n);
    if (!m) return [];
    const w = readWave(m[1]);
    if (!w.pending.length) return [];
    return [{ hash: w.hash, updates: w.pending.length, projects: new Set(w.pending.map((u) => u.repo)).size,
      at: w.pending.reduce((a, u) => (u.at > a ? u.at : a), ''), round: nextRound(w) }];
  }).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
