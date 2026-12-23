// The origin copy of a plan file: the fetch of origin/<base> before a start, and the read of the plan text on it.
// The watcher's start and the launch line use it (docs/plans-dashboard.md, "Launch queue" and "Waits for and the event
// watcher"). `gitRaw(root, args, timeout)` gives `{ ok, code, out }`; `code` is not a number when git was killed.
// Exit codes and lists only, never git's message text: git translates its messages in another locale.

import path from 'node:path';
import { envMs } from './env.mjs';

const FETCH_MS = 15000;

/** The newest work of fetchLine() of each root: root → promise. */
const fetchLines = new Map();

/**
 * Runs `work()` after the earlier work of the same `root` ended, and gives its result. Two git calls that write the
 * same `refs/remotes/origin/<base>` at one time can fail on the ref lock; here the second one waits. A work that throws
 * does not stop the next one, and other roots do not wait.
 * Example: `dash push` during the fetch of a watcher start waits for that fetch, then does its own.
 */
export function fetchLine(root, work) {
  const run = (fetchLines.get(root) || Promise.resolve()).then(work);
  const done = run.catch(() => {}).then(() => { if (fetchLines.get(root) === done) fetchLines.delete(root); });
  fetchLines.set(root, done);
  return run;
}

/** Tells if the repo at `root` has a remote named origin: `'yes'`, `'no'` (also: no git repo), or `'unknown'` (git failed). */
const originRemote = async ({ gitRaw, existsSync }, root) => {
  const remote = await gitRaw(root, ['remote']);
  if (remote.ok) return remote.out.split('\n').map((s) => s.trim()).includes('origin') ? 'yes' : 'no';
  return existsSync(path.join(root, '.git')) ? 'unknown' : 'no';
};

/**
 * Fetches `origin/<base>` of the repo at `root`, with a limit of DASH_ORIGIN_FETCH_MS (default 15000 ms, at most 120000;
 * 0 gives the default). Gives `'ok'`, `'failed'` (the fetch or the read of the remotes failed), or `'none'` when there
 * is no origin copy: no git repo, or no remote named origin.
 * Example: `await fetchOrigin({ gitRaw, existsSync }, { root: '/work/demo', base: 'main' })` with no network → `'failed'`.
 */
export async function fetchOrigin({ gitRaw, existsSync }, { root, base }) {
  const remote = await originRemote({ gitRaw, existsSync }, root);
  if (remote !== 'yes') return remote === 'no' ? 'none' : 'failed';
  const limit = envMs('DASH_ORIGIN_FETCH_MS', FETCH_MS, 120000) || FETCH_MS;
  const r = await fetchLine(root, () => gitRaw(root, ['fetch', '-q', 'origin', `+refs/heads/${base}:refs/remotes/origin/${base}`], limit));
  return r.ok ? 'ok' : 'failed';
}

/**
 * Reads the plan file `rel` (relative to the repo root) on `origin/<base>` as the local ref knows it. Gives
 * `{ state: 'text', text }`, `{ state: 'none' }` when there is no origin copy (the path is not on origin, no git repo,
 * or no remote named origin), or `{ state: 'unreadable' }` for any other failed read (a timeout, a missing ref, a blob
 * that git cannot read): the caller holds the plan then.
 * Example: `await readOriginPlan({ gitRaw, existsSync }, { root: '/work/demo', base: 'main', rel: '.plans/orders.md' })`
 * → `{ state: 'text', text: '# Plan: orders\n…' }`.
 */
export async function readOriginPlan({ gitRaw, existsSync }, { root, base, rel }) {
  const r = await gitRaw(root, ['show', 'origin/' + base + ':' + rel]);
  if (r.ok) return { state: 'text', text: r.out };
  // a timeout (git killed: no exit code) says nothing, whatever the ref says (D6a)
  if (typeof r.code !== 'number') return { state: 'unreadable' };
  // the ref is there and lists no such path → the path is not on origin; it lists the path → the blob read failed
  const ls = await gitRaw(root, ['ls-tree', '--name-only', 'origin/' + base, '--', rel]);
  if (ls.ok) return { state: ls.out.trim() === '' ? 'none' : 'unreadable' };
  return { state: (await originRemote({ gitRaw, existsSync }, root)) === 'no' ? 'none' : 'unreadable' };
}

/**
 * Gives the reason why a met plan waits for its push, or null when a run from `origin/<base>` gets the local text. `rel`
 * is the plan file relative to the repo root; `same()` tells if the origin copy has the content of the local file. The
 * local ref is read as it is (no fetch); no `origin/<base>` ref gives null.
 * Example: a plan that is only on this computer → `'waits for the push to origin/main'`.
 */
export async function pushHold({ gitRaw, same }, { root, base, rel }) {
  if (!(await gitRaw(root, ['rev-parse', '--verify', '--quiet', 'origin/' + base])).ok) return null;
  if (!(await gitRaw(root, ['cat-file', '-e', 'origin/' + base + ':' + rel])).ok) return 'waits for the push to origin/' + base;
  return (await same()) ? null : 'the plan on origin/' + base + ' differs from the local file: push or pull it';
}
