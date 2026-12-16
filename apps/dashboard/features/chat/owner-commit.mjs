// The owner grant of the "Do it: commit" button. A click asks the agent to run one `git add <paths>` and commit;
// the step gate (.claude/scripts/workflow-guard.sh) blocks a commit that finishes no plan, so the server writes a
// grant for exactly those paths (and the commit message) into the git dir of the chat's folder. The guard lets a commit
// pass for 10 minutes when every staged file is inside a granted path; commit-push.mjs reads the same grant and runs the
// add, the commit and the push in one call. Only the server writes the grant, on the owner's click.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, rmSync } from 'node:fs';

/** The file name of the grant in the git dir (`git rev-parse --git-path`); the guard reads the same name. */
export const OWNER_COMMIT_FILE = 'claude-owner-commit.json';

/** The time (ms) that a grant stays valid; the guard uses the same 10 minutes. */
export const OWNER_COMMIT_TTL_MS = 10 * 60 * 1000;

/** The longest commit message (characters) that a grant holds. */
const MAX_MSG = 20000;

/** Gives the absolute path of the grant file in the git dir of the folder `dir`, or '' when `dir` is no git repo. */
export function ownerCommitFile(dir) {
  const r = spawnSync('git', ['-C', dir, 'rev-parse', '--path-format=absolute', '--git-path', OWNER_COMMIT_FILE], { encoding: 'utf8' });
  const file = r.status === 0 ? r.stdout.trim() : '';
  return file && path.isAbsolute(file) ? file : '';
}

/**
 * Gives the paths of the one-line command `add` (`git add a.js b/c.css`), or null when it is no plain add of named
 * paths: an option (-A, --all, -u), `.`, a quote, a glob or a shell character.
 * Example: 'git add src/a.js test/a.test.mjs' gives ['src/a.js', 'test/a.test.mjs'].
 */
export function ownerCommitPaths(add) {
  const m = /^git add ((?:[^\s]+ ?)+)$/.exec(String(add || '').trim());
  if (!m) return null;
  const paths = m[1].trim().split(/\s+/);
  const bad = (p) => p.startsWith('-') || /^\.\/*$/.test(p) || /[\s'"`$*?[\]{}|;&<>\\()!~]/.test(p) || p.split('/').includes('..') || p.startsWith('/');
  return paths.length && !paths.some(bad) ? paths : null;
}

/**
 * Writes the grant for the command `add` and the commit message `msg` into the git dir of the folder `dir`, with the
 * time `now` (ms). A grant without a message lets only the guard pass a commit; commit-push.mjs needs the message.
 * Gives `{ ok: true, file }`, or `{ ok: false, error }` for a command that is no plain add or a folder that is no git repo.
 */
export function grantOwnerCommit(dir, add, now = Date.now(), msg = '') {
  const paths = ownerCommitPaths(add);
  if (!paths) return { ok: false, error: 'The git add line names no plain paths.' };
  const file = ownerCommitFile(dir);
  if (!file) return { ok: false, error: 'The chat folder is not a git repo.' };
  const m = typeof msg === 'string' ? msg.trim().slice(0, MAX_MSG) : '';
  writeFileSync(file, JSON.stringify(m ? { paths, msg: m, at: now } : { paths, at: now }) + '\n');
  return { ok: true, file };
}

/**
 * Reads the grant in the git dir of the folder `dir` at the time `now` (ms). Gives `{ ok: true, file, paths, msg }`
 * for a grant that is at most 10 minutes old and holds paths and a message, else `{ ok: false, error }`.
 */
export function readOwnerCommit(dir, now = Date.now()) {
  const file = ownerCommitFile(dir);
  if (!file) return { ok: false, error: 'This folder is not a git repo.' };
  let g;
  try { g = JSON.parse(readFileSync(file, 'utf8')); } catch { return { ok: false, error: 'No owner grant: click "Do it: commit" in the dashboard first.' }; }
  const age = now - Number(g.at);
  if (!(age >= 0 && age < OWNER_COMMIT_TTL_MS)) return { ok: false, error: 'The owner grant is older than 10 minutes: click "Do it: commit" again.' };
  const paths = Array.isArray(g.paths) ? g.paths.map((p) => String(p).replace(/^(\.\/)+/, '').replace(/\/+$/, '')).filter(Boolean) : [];
  if (!paths.length || typeof g.msg !== 'string' || !g.msg.trim()) return { ok: false, error: 'The owner grant has no paths or no commit message.' };
  return { ok: true, file, paths, msg: g.msg.trim() };
}

/** Removes the grant `file` (a send that failed takes its grant back). */
export function dropOwnerCommit(file) {
  try { rmSync(file, { force: true }); } catch {}
}
