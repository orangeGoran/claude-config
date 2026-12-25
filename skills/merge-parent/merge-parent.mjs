#!/usr/bin/env node
// merge-parent.mjs: the fixed steps of /merge-parent, with no LLM. Run it in the branch's checkout.
//
//   node merge-parent.mjs [<parent>]              check, fetch, merge the parent; a clean merge is committed and pushed
//   node merge-parent.mjs --finish [-m <message>] after the conflicts are resolved: check, commit, push
//
// Exit codes: 0 done (pushed, or nothing to push), 2 conflicts left for the agent (the merge stays open),
// 1 stop (the reason is printed; the merge stays as it is, never aborted).
// The last line is `RESULT: <pushed|up-to-date|conflicts|stopped>`. The version rules are the ones of the
// dashboard's PR update (apps/dashboard/core/pr-update.mjs); this script imports them through its real path.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, rmSync, statSync, lstatSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  targetVersion, versionFileOf, versionFields, versionSetupOf, classifyConflicts, conflictSides, setVersion, hasVersion,
} from '../../apps/dashboard/core/pr-update.mjs';

const LOCKFILES = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'composer.lock'];
const MARKER = /^(<{7}( |$)|={7}$|>{7}( |$))/m;

/** Runs a command with no shell. Returns `{ ok, code, out, err }`, with `out` and `err` trimmed at the end. */
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  return { ok: r.status === 0, code: r.status, out: (r.stdout || '').replace(/\s+$/, ''), err: (r.stderr || r.error?.message || '').replace(/\s+$/, '') };
}
const git = (...args) => run('git', args);
const say = (s) => console.log(s);

class Stop extends Error {}
/** Ends the run with exit code 1 and a reason. The working tree stays as it is. */
function stop(reason) { throw new Stop(reason); }
function must(r, what) {
  if (!r.ok) stop(what + ' failed: ' + (r.err || r.out).split('\n').slice(-3).join(' '));
  return r.out;
}

/** The path of the run's state file in the git folder (not in the working tree). */
const statePath = () => must(git('rev-parse', '--git-path', 'merge-parent.json'), 'git rev-parse');

/** Reads the open PR of this branch. Returns null when the branch has no PR; stops on any other gh error. */
function readPr() {
  const r = run('gh', ['pr', 'view', '--json', 'number,baseRefName,labels,state']);
  if (!r.ok) {
    if (/no (open )?pull requests? found/i.test(r.err)) return null;
    stop('gh pr view failed: ' + r.err.split('\n').slice(-2).join(' '));
  }
  const j = JSON.parse(r.out);
  return { number: j.number, base: j.baseRefName, state: j.state, labels: (j.labels || []).map((l) => l.name) };
}

/** Reads the version of a JSON version file at `ref`: a string, undefined (no file or no field) or null (no parse). */
function versionAt(ref, file) {
  const r = git('show', ref + ':' + file);
  if (!r.ok) return undefined;
  let j;
  try { j = JSON.parse(r.out); } catch { return null; }
  return j && typeof j === 'object' && j.version !== undefined ? String(j.version) : undefined;
}

/**
 * Reads who sets the version from `.claude/bootstrap.json` at `ref`: `{ by: 'pr' }` (also with no such file) or
 * `{ by: 'release', file }`. Stops for a damaged file and for a failed read of a file that exists.
 */
function setupAt(ref) {
  const file = '.claude/bootstrap.json';
  const r = git('show', ref + ':' + file);
  if (!r.ok) {
    // exit codes and lists only, never git's message text: git translates its messages
    const ls = typeof r.code === 'number' ? git('ls-tree', '--full-tree', '--name-only', ref, '--', file) : r;
    if (!ls.ok || ls.out) stop('cannot read ' + file + ' at ' + ref + ': ' + (r.err || ls.err));
  }
  const setup = versionSetupOf(r.ok ? r.out : null);
  if (setup.error) stop(setup.error + ' (at ' + ref + ')');
  return setup;
}

/**
 * Finds the version fields of the project at `ref` (Step 2a of the skill): the version file comes from the answers
 * file when the release sets the version, else from the project's changelog-validate.mjs. Returns versionFields()
 * (`{ none: true }` when the project raises no version) with `by`, or stops for an unsafe path or another file kind.
 */
function fieldsAt(ref) {
  const setup = setupAt(ref);
  if (setup.by === 'release') {
    const own = versionFields(setup.file);
    if (!own) stop('the version file ' + setup.file + ' is not a package.json: set the version by hand');
    return { ...own, by: setup.by };
  }
  const r = git('show', ref + ':.claude/scripts/changelog-validate.mjs');
  if (!r.ok && !/does not exist|exists on disk, but not in/.test(r.err)) stop('git show of changelog-validate.mjs failed: ' + r.err);
  const vf = versionFileOf(r.ok ? r.out : null);
  const fields = versionFields(vf);
  if (!fields) stop(vf === null ? 'the VERSION_FILE value in changelog-validate.mjs is not a safe path'
    : 'the version file ' + vf + ' is not a package.json: set the version by hand');
  return { ...fields, by: setup.by };
}

/**
 * Gives the reason to skip the changelog check and the version step, or null. A sprint branch (`sprint/**`) only
 * takes in its parent and never ships through its own PR, and a branch with no PR has no ship step yet: for both,
 * the check always fails (no own entry, the version equals the parent's), so it would block every merge.
 */
function noGateReason(branch, pr) {
  if (branch.startsWith('sprint/')) return 'sprint branch';
  if (!pr) return 'no PR';
  return null;
}

/**
 * Gives the version decision for a merge of `parentRef` into `headRef` (Step 3a): `{ write: <v> }`, `{ write: null }`
 * (nothing to write) or `{ error }`. `why` tells the report what happened. With `skip` (a noGateReason), it makes no
 * version step: it keeps the side that moved. When the release sets the version (`fields.by`), `skip` does not count:
 * the parent's version wins on each branch when both sides moved it.
 */
function versionPlan(fields, headRef, parentRef, skip = null) {
  if (fields.none) return { write: null, why: 'no version file' };
  const mb = must(git('merge-base', headRef, parentRef), 'git merge-base');
  const v = { mergeBase: versionAt(mb, fields.file), head: versionAt(headRef, fields.file), base: versionAt(parentRef, fields.file) };
  const release = fields.by === 'release', noStep = release ? null : skip;
  const t = noStep ? {} : targetVersion({ ...v, by: fields.by });
  const vals = `merge base ${v.mergeBase ?? 'none'}, branch ${v.head ?? 'none'}, parent ${v.base ?? 'none'}`;
  if (t.error) return { error: t.error + ' (' + vals + ')' };
  if (t.version && release) return { write: t.version, why: `${v.head} -> ${t.version} (the parent's version: the release sets it; ${vals})` };
  if (t.version) return { write: t.version, why: `${v.head} -> ${t.version} (the branch's ${t.kind} step on top of the parent; ${vals})` };
  // keep: the side that moved; never an invented value
  const keep = v.head === undefined || v.head === v.mergeBase ? v.base : v.head;
  const note = noStep ? ', no version step: ' + noStep : '';
  return { write: keep ?? null, keep: true, why: keep ? 'kept ' + keep + ' (' + vals + note + ')' : 'none on either side' };
}

/** Writes the version into the version file and the lock fields that exist. Returns the files it changed. */
function writeVersion(fields, plan) {
  const wrote = [];
  if (!plan.write) return wrote;
  for (const [file, keys] of [[fields.file, [[]]], [fields.lock, fields.lockKeys]]) {
    // a write through a link could change a file outside the repo
    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) stop(file + ' is a symbolic link: set the version by hand');
    if (!existsSync(file)) {
      if (file === fields.lock || plan.keep) continue;
      stop('cannot read ' + file + ' after the merge');
    }
    const text = readFileSync(file, 'utf8');
    const has = hasVersion(text, keys);
    if (has === null) stop(file + ' does not parse as JSON after the merge');
    if (!has) { if (file === fields.lock || plan.keep) continue; stop(file + ' has no version field after the merge'); }
    const nt = setVersion(text, plan.write, keys);
    if (nt === null) stop('cannot write the version in ' + file + ' without a change of its format');
    if (nt !== text) { writeFileSync(file, nt); wrote.push(file); }
  }
  return wrote;
}

/**
 * Finds the changelog check command (Step 5 item 3). Returns `{ cmd, args }`, `{ shell, env }` or null. Both paths
 * compare with origin/<parent>: the rendered script gets `--base`, a project command gets the variables that the
 * changelog-gate workflow sets (CHANGELOG_BASE_REF, and CHANGELOG_SKIP=true with the no-changelog label).
 * When the release sets the version (`setup.by`), a rendered script that is still there is an old one that asks for a
 * raise in each PR, so only the project command counts.
 */
function changelogCommand(parent, labels, setup) {
  const skip = labels.includes('no-changelog');
  if (setup.by !== 'release' && existsSync('.claude/scripts/changelog-validate.mjs')) {
    const args = ['.claude/scripts/changelog-validate.mjs', '--base', 'origin/' + parent];
    if (skip) args.push('--skip-required');
    return { cmd: process.execPath, args, label: 'node ' + args.join(' ') };
  }
  const fromDoc = (file, test) => {
    if (!existsSync(file)) return null;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!test(line)) continue;
      const m = line.match(/`([^`]+)`/);
      if (m) return m[1];
    }
    return null;
  };
  const shell = fromDoc('changelog.d/AGENTS.md', (l) => /must print .?PASS/.test(l))
    || fromDoc('AGENTS.md', (l) => /^\|[^|]*changelog[^|]*\|/i.test(l));
  if (!shell) return null;
  const vars = { CHANGELOG_BASE_REF: 'origin/' + parent, ...(skip ? { CHANGELOG_SKIP: 'true' } : {}) };
  const label = Object.entries(vars).map(([k, v]) => k + '=' + v).join(' ') + ' ' + shell;
  return { shell, env: { ...process.env, ...vars }, label };
}

/** Sorts the `x` lines of a changelog check: missing entry, version line, other. */
function changelogLines(out) {
  const xs = out.split('\n').map((l) => l.trim()).filter((l) => /^(x|✗) /.test(l)).map((l) => l.slice(2));
  return {
    pass: /\bPASS\b/.test(out) && !xs.length,
    missing: xs.filter((l) => /adds no file under/.test(l)),
    version: xs.filter((l) => /the version is still|is not one step|has no version/.test(l)),
    other: xs.filter((l) => !/adds no file under|the version is still|is not one step|has no version/.test(l)),
    any: xs.length,
  };
}

/**
 * The PR-state check, the changelog check and the push (Step 5 items 2 to 5). `versionCase` is 'keep', 'step' or
 * 'none' (no merge in this run: the unpushed merges decide). `setup` is the result of setupAt(): when the release sets
 * the version, the check must exist, must exit with 0 to pass, and a version line always stops the push.
 */
function publish({ branch, parent, pr, versionCase, setup }) {
  const hasRemote = !!git('ls-remote', '--heads', 'origin', 'refs/heads/' + branch).out;
  const ahead = hasRemote ? +must(git('rev-list', '--count', 'origin/' + branch + '..HEAD'), 'git rev-list') : 1;
  if (!ahead) { say('Nothing to push: origin/' + branch + ' has every commit.'); return 'up-to-date'; }
  if (pr) {
    const st = run('gh', ['pr', 'view', String(pr.number), '--json', 'state', '--jq', '.state']);
    if (!st.ok) stop('cannot read the PR state: ' + st.err);
    if (st.out !== 'OPEN') stop(`PR #${pr.number} is ${st.out}: no push, a push would make the deleted branch again`);
  }
  const skip = noGateReason(branch, pr), release = setup.by === 'release';
  const c = skip ? null : changelogCommand(parent, pr ? pr.labels : [], setup);
  if (c) initSubmodules();
  if (skip) say('changelog check: skipped (' + skip + ')');
  else if (!c && release) stop('no changelog command: no push. Name it in changelog.d/AGENTS.md or in the Commands table of AGENTS.md');
  else if (!c) say('changelog check: not available');
  else {
    const r = c.shell ? run(c.shell, [], { shell: true, env: c.env }) : run(c.cmd, c.args);
    const res = changelogLines(r.out);
    if (release && res.pass && !r.ok) stop('the changelog check (' + c.label + ') printed PASS but ended with exit code ' + r.code + ': no push\n' + (r.out + '\n' + r.err).trim());
    say('changelog check (' + c.label + '): ' + (res.pass ? 'PASS' : res.any ? 'FAIL' : 'no result'));
    for (const l of [...res.missing, ...res.version, ...res.other]) say('  x ' + l);
    if (!res.pass) {
      if (!res.any) stop('the changelog check printed neither PASS nor an x line:\n' + (r.out + '\n' + r.err).trim());
      if (res.other.length) stop('the changelog check has a line that blocks the push (see above)');
      if (res.version.length && release) stop('the changelog check refuses the version: no push');
      if (res.version.length) {
        const vc = versionCase === 'none' ? unpushedMergeCase(branch) : versionCase;
        if (vc === 'step') stop('the version line is wrong after the version step: no push');
        say('  (the version line is expected: the branch has not raised its version yet; its ship step does that)');
      }
      if (res.missing.length) say('  (the missing entry is the branch\'s own gap, not the merge\'s)');
    }
  }
  const up = git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}').ok;
  const p = up ? git('push', 'origin', branch) : git('push', '-u', 'origin', branch);
  if (!p.ok) {
    git('fetch', '--quiet', '--no-recurse-submodules', 'origin', '+refs/heads/' + branch + ':refs/remotes/origin/' + branch);
    const mine = git('log', '--oneline', 'origin/' + branch + '..HEAD').out;
    const theirs = git('log', '--oneline', 'HEAD..origin/' + branch).out;
    stop('git push refused (the remote branch moved?). Never force.\nlocal only:\n' + mine + '\nremote only:\n' + theirs
      + '\n' + p.err.split('\n').slice(-3).join('\n'));
  }
  say('Pushed ' + must(git('rev-parse', '--short', 'HEAD'), 'git rev-parse') + ' to origin/' + branch + '.');
  return 'pushed';
}

/**
 * Checks out the submodules that this checkout never initialized (a new worktree has empty submodule folders),
 * so a changelog check that loads code from a submodule (for example `contracts/`) can run. It does not touch
 * a submodule that is already checked out. It stops when the checkout fails.
 */
function initSubmodules() {
  if (!existsSync('.gitmodules')) return;
  const paths = git('submodule', 'status').out.split('\n')
    .filter((l) => l.startsWith('-')).map((l) => l.slice(1).trim().split(/\s+/)[1]).filter(Boolean);
  if (!paths.length) return;
  say('Submodules not checked out: ' + paths.join(', ') + ' → git submodule update --init');
  must(git('submodule', 'update', '--init', '--', ...paths), 'git submodule update --init');
}

/** Gives the paths of the submodules in the index (gitlinks, mode 160000), also the conflicted ones. */
function submodulePaths() {
  const paths = git('ls-files', '--stage').out.split('\n')
    .filter((l) => l.startsWith('160000 ')).map((l) => l.slice(l.indexOf('\t') + 1));
  return [...new Set(paths)];
}

/**
 * Checks out, in each submodule whose checkout is not the commit of the index, the commit of the index.
 * A fast-forward or a merge moves the pointer but never the checkout, so a later `git add` would stage the old
 * checkout as the pointer. `skip` lists paths to leave alone (the conflicted ones). A failed checkout is only a
 * note: commitAndPublish() never stages a submodule that the merge did not conflict on.
 */
function syncSubmodules(skip = []) {
  if (!existsSync('.gitmodules')) return;
  const paths = git('submodule', 'status').out.split('\n')
    .filter((l) => l.startsWith('+')).map((l) => l.slice(1).trim().split(/\s+/)[1]).filter((p) => p && !skip.includes(p));
  if (!paths.length) return;
  const r = git('submodule', 'update', '--', ...paths);
  if (r.ok) say('Submodules moved to the commit of the branch: ' + paths.join(', '));
  else say('Note: cannot check out the branch commit in ' + paths.join(', ') + ' (the pointer stays as git merged it): '
    + (r.err || r.out).split('\n').slice(-2).join(' '));
}

/** For the up-to-date path:'step' when an unpushed merge of the parent made a version step, else 'keep'. */
function unpushedMergeCase(branch) {
  const merges = git('log', '--merges', '--format=%H', 'HEAD', '--not', '--remotes=origin').out.split('\n').filter(Boolean);
  for (const m of merges) {
    const fields = fieldsAt(m + '^2');
    if (fields.none || fields.by === 'release') continue;   // a release-mode merge takes the parent's version: no step
    const plan = versionPlan(fields, m + '^1', m + '^2');
    if (plan.error) stop('the unpushed merge ' + m.slice(0, 7) + ' of ' + branch + ': ' + plan.error);
    if (!plan.keep && plan.write) return 'step';
  }
  return 'keep';
}

/** Lists the files of the open merge that still have conflict markers. */
function filesWithMarkers() {
  const files = new Set([
    ...git('diff', '--name-only', '--diff-filter=U').out.split('\n'),
    ...git('diff', '--name-only', 'HEAD').out.split('\n'),
  ].filter(Boolean));
  // A submodule path (for example `contracts`) is a folder, not a file: skip it.
  return [...files].filter((f) => existsSync(f) && statSync(f).isFile() && MARKER.test(readFileSync(f, 'utf8')));
}

function start(argParent) {
  const branch = git('branch', '--show-current').out;
  if (!branch) stop('HEAD is detached: check out the branch first');
  if (git('rev-parse', '-q', '--verify', 'MERGE_HEAD').ok) stop('a merge is already in progress: resolve it and run with --finish, or run git merge --abort');
  const gd = must(git('rev-parse', '--git-dir'), 'git rev-parse');
  if (existsSync(path.join(gd, 'rebase-merge')) || existsSync(path.join(gd, 'rebase-apply'))) stop('a rebase is in progress');
  // A merge never touches the files inside a submodule, so edited files there (generated output,
  // for example `pnpm openapi:export` in `contracts/`) do not block it. A moved submodule pointer still does.
  const dirty = git('status', '--porcelain', '--untracked-files=no', '--ignore-submodules=dirty').out;
  if (dirty) stop('the working tree has uncommitted changes. Commit or discard them first (no stash):\n' + dirty);
  const subDirty = git('status', '--porcelain', '--untracked-files=no').out;
  if (subDirty) say('Note: a submodule has edited files; the merge leaves them as they are:\n' + subDirty);

  const pr = readPr();
  let parent = argParent ? argParent.replace(/^origin\//, '') : pr?.base;
  if (!parent) {
    if (git('ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/develop').ok) parent = 'develop';
    else parent = must(run('gh', ['repo', 'view', '--json', 'defaultBranchRef', '-q', '.defaultBranchRef.name']), 'gh repo view');
  }
  if (parent === branch) stop('the branch is the parent itself (' + parent + ')');
  say('Update: ' + parent + ' → ' + branch + (pr ? ` (PR #${pr.number}, ${pr.state})` : ' (no PR)'));

  const hasRemote = !!git('ls-remote', '--heads', 'origin', 'refs/heads/' + branch).out;
  const refspecs = ['+refs/heads/' + parent + ':refs/remotes/origin/' + parent];
  if (hasRemote) refspecs.push('+refs/heads/' + branch + ':refs/remotes/origin/' + branch);
  // only the branch refs: a submodule commit that cannot be fetched must not stop the run (syncSubmodules() fetches)
  must(git('fetch', '--quiet', '--no-recurse-submodules', 'origin', ...refspecs), 'git fetch');
  const setup = setupAt('origin/' + parent);   // a damaged answers file stops the run before any push
  if (hasRemote && +git('rev-list', '--count', 'HEAD..origin/' + branch).out > 0) {
    const ff = git('merge', '--ff-only', 'origin/' + branch);
    if (!ff.ok) stop('the remote branch moved and cannot fast-forward. The user decides.\nlocal only:\n'
      + git('log', '--oneline', 'origin/' + branch + '..HEAD').out + '\nremote only:\n' + git('log', '--oneline', 'HEAD..origin/' + branch).out);
    say('Fast-forwarded to origin/' + branch + '.');
    syncSubmodules();
  }
  const incoming = +must(git('rev-list', '--count', 'HEAD..origin/' + parent), 'git rev-list');
  if (!incoming) {
    say('Already up to date with ' + parent + '.');
    return publish({ branch, parent, pr, versionCase: 'none', setup });
  }
  say(`Incoming: ${incoming} commits from ${parent}:\n` + git('diff', '--stat', 'HEAD...origin/' + parent).out);

  const fields = fieldsAt('origin/' + parent);
  const m = git('-c', 'merge.conflictStyle=merge', 'merge', '--no-ff', '--no-commit', 'origin/' + parent);
  if (!m.ok && !git('rev-parse', '-q', '--verify', 'MERGE_HEAD').ok) stop('git merge failed: ' + (m.err || m.out));
  const U = git('diff', '--name-only', '--diff-filter=U').out.split('\n').filter(Boolean);
  writeFileSync(statePath(), JSON.stringify({ branch, parent, pr, incoming }) + '\n');
  syncSubmodules(U);

  if (U.length) {
    // a conflicted submodule (for example `contracts`) is a folder: it has no text, so it counts as a conflict for the agent
    const files = U.map((p) => ({ path: p, text: existsSync(p) && statSync(p).isFile() ? readFileSync(p, 'utf8') : null }));
    if (fields.none || classifyConflicts(files, fields) !== 'version') {
      say('Conflicts (' + U.length + '), the merge stays open:');
      for (const f of U) say('  ' + f + (LOCKFILES.includes(path.basename(f)) ? '  (lockfile: take the parent\'s, then install)' : '')
        + (!fields.none && f === fields.file ? '  (version file: version line takes the parent\'s value; --finish sets it)' : ''));
      say('Resolve them, run the scoped checks, then: node ' + process.argv[1] + ' --finish -m "<message>"');
      return 'conflicts';
    }
    for (const f of files) writeFileSync(f.path, conflictSides(f.text).ours);   // only version lines differ
    say('Only the version lines conflicted: the version rule sets them.');
  }
  return commitAndPublish({ branch, parent, pr, fields, message: null, setup });
}

function commitAndPublish({ branch, parent, pr, fields, message, setup }) {
  const plan = versionPlan(fields, 'HEAD', 'MERGE_HEAD', noGateReason(branch, pr));
  if (plan.error) stop('version: ' + plan.error + '. Set `version` by hand, then run --finish; the merge stays open');
  const wrote = writeVersion(fields, plan);
  say('version: ' + plan.why + (wrote.length ? ' (wrote ' + wrote.join(', ') + ')' : ''));
  const left = filesWithMarkers();
  if (left.length) stop('conflict markers are left in: ' + left.join(', '));
  // the tree was clean before the merge, so every tracked change is the merge's; new files the agent added itself.
  // A submodule is staged only while it is still unmerged: git add -u stages the checkout, not git's merged pointer,
  // and a checkout that a fast-forward or the merge left behind would revert the pointer.
  const U = git('diff', '--name-only', '--diff-filter=U').out.split('\n').filter(Boolean);
  const keep = submodulePaths().filter((p) => !U.includes(p)).map((p) => ':(exclude,literal)' + p);
  must(git('add', '-u', '--', '.', ...keep), 'git add');
  if (git('diff', '--name-only', '--diff-filter=U').out) stop('git still lists unmerged files: ' + git('diff', '--name-only', '--diff-filter=U').out);
  must(message ? git('commit', '-m', message) : git('commit', '--no-edit'), 'git commit');
  try { rmSync(statePath(), { force: true }); } catch {}
  say('Committed the merge as ' + must(git('rev-parse', '--short', 'HEAD'), 'git rev-parse') + ': ' + git('log', '-1', '--format=%s').out);
  return publish({ branch, parent, pr, versionCase: plan.write && !plan.keep ? 'step' : 'keep', setup });
}

function finish(message) {
  if (!git('rev-parse', '-q', '--verify', 'MERGE_HEAD').ok) stop('no merge is in progress: run without --finish to start one');
  const sp = statePath();
  if (!existsSync(sp)) stop('no state of a /merge-parent run: commit this merge by hand');
  const s = JSON.parse(readFileSync(sp, 'utf8'));
  if (git('branch', '--show-current').out !== s.branch) stop('the branch is not ' + s.branch);
  const setup = setupAt('MERGE_HEAD');
  return commitAndPublish({ ...s, fields: fieldsAt('MERGE_HEAD'), message, setup });
}

const argv = process.argv.slice(2);
let result;
try {
  if (argv[0] === '--finish') {
    const i = argv.indexOf('-m');
    result = finish(i >= 0 ? argv[i + 1] : null);
  } else result = start(argv.find((a) => !a.startsWith('-')));
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  say('STOP: ' + e.message);
  result = 'stopped';
}
say('RESULT: ' + result);
process.exitCode = result === 'stopped' ? 1 : result === 'conflicts' ? 2 : 0;
