// The owner grant of the "Do it: commit" button. A click asks the agent to run one `git add <paths>` and commit;
// the step gate (.claude/scripts/workflow-guard.sh) blocks a commit that finishes no plan, so the server writes a
// grant for exactly those paths into the git dir of the chat's folder. The guard lets a commit pass for 10 minutes
// when every staged file is inside a granted path. Only the server writes the grant, on the owner's click.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';

/** The file name of the grant in the git dir (`git rev-parse --git-path`); the guard reads the same name. */
export const OWNER_COMMIT_FILE = 'claude-owner-commit.json';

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
 * Writes the grant for the command `add` into the git dir of the folder `dir`, with the time `now` (ms).
 * Gives `{ ok: true, file }`, or `{ ok: false, error }` for a command that is no plain add or a folder that is no git repo.
 */
export function grantOwnerCommit(dir, add, now = Date.now()) {
  const paths = ownerCommitPaths(add);
  if (!paths) return { ok: false, error: 'The git add line names no plain paths.' };
  const r = spawnSync('git', ['-C', dir, 'rev-parse', '--path-format=absolute', '--git-path', OWNER_COMMIT_FILE], { encoding: 'utf8' });
  const file = r.status === 0 ? r.stdout.trim() : '';
  if (!file || !path.isAbsolute(file)) return { ok: false, error: 'The chat folder is not a git repo.' };
  writeFileSync(file, JSON.stringify({ paths, at: now }) + '\n');
  return { ok: true, file };
}

/** Removes the grant `file` (a send that failed takes its grant back). */
export function dropOwnerCommit(file) {
  try { rmSync(file, { force: true }); } catch {}
}
