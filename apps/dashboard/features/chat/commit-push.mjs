#!/usr/bin/env node
// One call for the "Do it: commit" button: stage the granted paths, commit with the granted message and push the branch.
// The dashboard server writes the grant (owner-commit.mjs) on the owner's click; this script refuses to run without it.
// When the push is refused because origin has new commits, it fetches them, puts the local commits on top (rebase,
// never a force push) and pushes again. It stops and changes nothing more on a conflict or when the uncommitted
// changes of the folder touch a file that origin changed.
// Usage: node commit-push.mjs   (in the folder of the commit; prints one line per step, exit 0 = pushed)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readOwnerCommit, dropOwnerCommit } from './owner-commit.mjs';

/** Runs git with the arguments `args` in the folder `dir`; `input` goes to its stdin. Gives `{ ok, out, err }`. */
function git(dir, args, input) {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', input });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

/** Splits the output `s` of git into its non-empty lines. */
const lines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);

/** Tells if the file `f` is one of the granted `paths` or inside a granted folder (the rule of the step gate). */
const granted = (f, paths) => paths.some((p) => f === p || f.startsWith(p + '/'));

/**
 * Gives the files of the folder `dir` that have uncommitted changes, also untracked files and both names of a rename.
 * It reads `git status -z` raw: a trim would cut the two status letters and the first letter of the name.
 */
function dirtyFiles(dir) {
  const r = spawnSync('git', ['-C', dir, 'status', '--porcelain', '-z', '--untracked-files=all'], { encoding: 'utf8' });
  const parts = (r.stdout || '').split('\0'), files = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].length < 4) continue;
    files.push(parts[i].slice(3));
    if (/^[RC]/.test(parts[i])) files.push(parts[++i]);   // -z gives the old name of a rename as the next part
  }
  return files.filter(Boolean);
}

/**
 * Puts the local commits of `branch` in the folder `dir` on top of `origin/<branch>` after a refused push. It decides
 * from the commit count after a fetch, not from git's message text (git translates it).
 * Gives `{ ok: true, note }`, `{ ok: false, error }` when it stops (the branch and the folder are as before), or
 * `{ ok: false, notBehind: true }` when origin has no new commits (the push failed for another reason).
 */
function catchUp(dir, branch) {
  const remote = 'origin/' + branch;
  if (!git(dir, ['fetch', 'origin', branch]).ok) return { ok: false, notBehind: true };
  const n = lines(git(dir, ['rev-list', 'HEAD..' + remote]).out).length;
  if (!n) return { ok: false, notBehind: true };
  if (git(dir, ['rev-list', '--merges', remote + '..HEAD']).out)
    return { ok: false, error: 'The local commits hold a merge commit, so a rebase would change them. Merge ' + remote + ' by hand (/merge-parent).' };
  const incoming = lines(git(dir, ['diff', '--name-only', 'HEAD...' + remote]).out);
  // the uncommitted changes, also untracked files: a file that origin changed too would break the rebase or the stash
  const dirty = dirtyFiles(dir);
  const clash = dirty.filter((d) => incoming.includes(d));
  if (clash.length) return { ok: false, error: 'Origin changed files that have uncommitted changes here: ' + clash.join(', ') + '. Commit or move them first.' };
  const r = git(dir, ['rebase', '--autostash', remote]);
  if (!r.ok) {
    const conflicts = lines(git(dir, ['diff', '--name-only', '--diff-filter=U']).out);
    git(dir, ['rebase', '--abort']);
    return { ok: false, error: 'The rebase onto ' + remote + ' has a conflict' + (conflicts.length ? ' in ' + conflicts.join(', ') : '') + '; it was undone. Merge by hand (/merge-parent).' };
  }
  return { ok: true, note: 'rebased onto ' + remote + ' (' + n + ' new commit' + (n === 1 ? '' : 's') + ' from origin)' };
}

/**
 * Runs the granted commit and the push in the folder `dir` at the time `now` (ms). Gives `{ ok, lines }`: one line per
 * step, the last line says the result. A second run after a failed push skips the commit when HEAD has the message.
 * Example: a grant { paths: ['a.js'], msg: 'fix: x' } gives ['committed 1a2b3c4 on main: fix: x', 'pushed main to origin'].
 */
export function commitPush(dir, now = Date.now()) {
  const out = [];
  const stop = (msg) => ({ ok: false, lines: [...out, 'STOPPED: ' + msg] });
  const g = readOwnerCommit(dir, now);
  if (!g.ok) return stop(g.error);
  const branch = git(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD']).out;
  if (!branch) return stop('HEAD is detached: check out a branch first.');
  const add = git(dir, ['add', '--', ...g.paths]);
  if (!add.ok) return stop('git add failed: ' + add.err);
  const staged = lines(git(dir, ['diff', '--cached', '--name-only']).out);
  const other = staged.filter((f) => !granted(f, g.paths));
  if (other.length) return stop('Files outside the grant are staged too: ' + other.join(', ') + '. Unstage them first.');
  const subject = g.msg.split('\n')[0];
  if (staged.length) {
    const c = git(dir, ['commit', '-q', '-F', '-'], g.msg + '\n');
    if (!c.ok) return stop('git commit failed: ' + (c.err || c.out));
    out.push('committed ' + git(dir, ['rev-parse', '--short', 'HEAD']).out + ' on ' + branch + ': ' + subject);
  } else if (git(dir, ['log', '-1', '--format=%B']).out.trim() === g.msg) {
    out.push('nothing new to stage; HEAD ' + git(dir, ['rev-parse', '--short', 'HEAD']).out + ' already has this commit');
  } else return stop('The granted paths have no changes to commit.');
  let p = git(dir, ['push', 'origin', 'HEAD']);
  if (!p.ok) {
    const u = catchUp(dir, branch);
    if (!u.ok && !u.notBehind) return stop('Push refused: origin/' + branch + ' has new commits. ' + u.error + ' The commit stays local.');
    if (u.ok) {
      out.push('push refused: origin/' + branch + ' had new commits; ' + u.note + '; the commit is now ' + git(dir, ['rev-parse', '--short', 'HEAD']).out);
      p = git(dir, ['push', 'origin', 'HEAD']);
    }
  }
  if (!p.ok) return stop('git push failed: ' + p.err + ' The commit stays local.');
  dropOwnerCommit(g.file);
  out.push('pushed ' + branch + ' to origin');
  return { ok: true, lines: out };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = commitPush(process.cwd());
  console.log(r.lines.join('\n'));
  process.exit(r.ok ? 0 : 1);
}
