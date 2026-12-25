#!/usr/bin/env node
// release-start.mjs: the release step of `/pr <source> staging`, with no LLM. Run it in the project's checkout,
// after `git fetch origin <source>`.
//
//   node release-start.mjs <source>                          check only: it changes nothing on origin
//   node release-start.mjs <source> --set-version <x.y.z>    the owner confirmed this version: set it on origin
//
// It is active only when the root package.json of the source has the package script `changelog:release` (the
// contract is in SKILL.md). It checks the version in a temporary shallow clone, and it only reads the checkout.
// When the version is wrong and the source is the release base, the check prints the right version. With
// `--set-version` it pushes one commit to the source that changes only the version of package.json. When origin
// refuses that push (a protected branch), it opens (or updates) a PR with the same change.
//
// Exit codes: 0 go on (`RESULT: not-active` or `RESULT: ready`), 3 the version is wrong and nothing changed
// (`RESULT: version-wrong`), 2 a version PR is open (`RESULT: version-pr`), 1 stop (the reason is printed).
// The last line is `RESULT: <not-active|ready|version-wrong|version-pr|stopped>`.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { parseVersion, setVersion } from '../../apps/dashboard/core/pr-update.mjs';
import { redactFull } from '../../apps/dashboard/core/watch.mjs';

const COMMAND = 'changelog:release';
const DESTINATION = 'staging';
const PREFIX = 'release/version-';
const PR_LIMIT = 1000;
const STOP_WAIT_MS = 5000;
const EXIT = { 'not-active': 0, ready: 0, 'version-wrong': 3, 'version-pr': 2, stopped: 1 };

// GH_REPO would send gh to another repo, and the GIT_* values would send git to another folder than its cwd.
const ENV = { ...process.env };
for (const k of ['GH_REPO', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete ENV[k];

/** Hides secrets as redactFull() does, and the user part of a URL of each scheme (`ssh://ana:x@host`). */
const hide = (text) => redactFull(String(text).replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/?#]*@/gi, '$1[redacted]@'));
const say = (s) => console.log(hide(s));

class Stop extends Error {}
/** Ends the run with exit code 1 and a reason. */
function stop(reason) { throw new Stop(reason); }

let child = null;       // the running child process; it leads its own process group
let stopping = false;   // a signal came: start no other command
let clone = null;       // the temporary folder
let pushNote = '';      // says which branch is (or can be) on origin

/**
 * Runs a command with no shell, in its own process group. Resolves `{ ok, code, raw, out, all }`: `raw` is stdout as
 * bytes, `out` is stdout trimmed at the end, `all` is stdout and stderr with the secrets hidden. After a signal it
 * never resolves: onSignal() ends the process.
 */
function run(cmd, args, cwd) {
  return new Promise((resolve) => {
    if (stopping) return;
    const c = spawn(cmd, args, { cwd, env: ENV, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child = c;
    const out = [], all = [];
    let ended = false;
    const end = (code) => {
      if (ended || stopping) return;
      ended = true;
      child = null;
      const raw = Buffer.concat(out);
      resolve({ ok: code === 0, code, raw, out: raw.toString('utf8').trimEnd(), all: hide(Buffer.concat(all).toString('utf8')).trim() });
    };
    c.stdout.on('data', (d) => { out.push(d); all.push(d); });
    c.stderr.on('data', (d) => all.push(d));
    c.on('error', (e) => { all.push(Buffer.from(e.message)); end(null); });
    c.on('close', (code) => end(code));
  });
}
const tail = (text, n) => text.split('\n').slice(-n).join('\n');
function must(r, what) {
  if (!r.ok) stop(what + ' failed: ' + (tail(r.all, 8) || 'exit code ' + r.code));
  return r.out;
}

/** Tells if a process of the group is left. macOS gives EPERM for a group with only ended processes: wait for it. */
function groupLives(pid) {
  try { process.kill(-pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
}
const signalGroup = (pid, sig) => { try { process.kill(-pid, sig); } catch { /* the group is gone */ } };
async function waitForGroup(pid, ms) {
  for (const end = Date.now() + ms; groupLives(pid) && Date.now() < end;) await new Promise((r) => { setTimeout(r, 50); });
}
const removeClone = () => { if (clone) rmSync(clone, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); };

/** Stops the running command with its children, deletes the clone and ends the process with exit code 1. */
async function onSignal(sig) {
  if (stopping) return;
  stopping = true;
  const pid = child?.pid;
  if (pid) {
    signalGroup(pid, 'SIGTERM');
    await waitForGroup(pid, STOP_WAIT_MS);
    if (groupLives(pid)) { signalGroup(pid, 'SIGKILL'); await waitForGroup(pid, 1000); }
  }
  try { removeClone(); } catch (e) { say('Could not delete ' + clone + ': ' + e.message); }
  say('STOP: stopped by ' + sig + (pushNote ? '. ' + pushNote : ''));
  say('RESULT: stopped');
  process.exit(1);
}

/** Reads the commit of branch `name` on origin. Returns null when origin has no such branch; stops on an error. */
async function onOrigin(top, name) {
  const ref = 'refs/heads/' + name;
  const r = await run('git', ['ls-remote', '--exit-code', 'origin', ref], top);
  if (r.code === 2) return null;
  must(r, 'git ls-remote origin ' + ref);
  const line = r.out.split('\n').find((l) => l.split('\t')[1] === ref);
  return line ? line.split('\t')[0] : null;
}

/** Stops when the source on origin is not the checked commit any more. */
async function sourceStill({ top, source, commit }) {
  if (await onOrigin(top, source) !== commit) stop(`origin/${source} moved during the run: run /pr ${source} ${DESTINATION} again`);
}

/** Tells if the root package.json at `ref` has the package script. Stops when the file cannot be read or parsed. */
async function hasCommand(top, ref) {
  if (!must(await run('git', ['ls-tree', '--full-tree', ref, '--', 'package.json'], top), 'git ls-tree ' + ref)) return false;
  const text = must(await run('git', ['show', ref + ':package.json'], top), 'git show ' + ref + ':package.json');
  let j;
  try { j = JSON.parse(text); } catch { j = null; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) stop('the root package.json of ' + ref + ' is not a JSON object');
  return !!j.scripts?.[COMMAND];
}

/** Finds the release base: `develop` when origin has it, else the default branch of origin. */
async function releaseBase(top) {
  if (await onOrigin(top, 'develop')) return 'develop';
  const out = must(await run('git', ['ls-remote', '--symref', 'origin', 'HEAD'], top), 'git ls-remote --symref origin HEAD');
  const m = out.match(/^ref: refs\/heads\/(\S+)\tHEAD$/m);
  if (!m) stop('origin has no develop branch and names no default branch');
  return m[1];
}

/** Gives the URL of origin for a clone in another folder: a relative path is resolved against the checkout. */
async function originUrl(top) {
  const url = must(await run('git', ['remote', 'get-url', 'origin'], top), 'git remote get-url origin');
  return /^[^/]*:/.test(url) ? url : path.resolve(top, url);   // `scheme://` and `host:path` have a colon before the first slash
}

/** Clones one commit of the source into a new temporary folder and checks out its submodules. */
async function makeClone({ top, source, commit }) {
  const url = await originUrl(top);
  clone = mkdtempSync(path.join(os.tmpdir(), 'pr-release-start-'));
  must(await run('git', ['clone', '--quiet', '--depth', '1', '--single-branch', '--no-tags', '--branch', source, '--', url, clone], top), 'git clone');
  if (must(await run('git', ['rev-parse', 'HEAD'], clone), 'git rev-parse HEAD') !== commit)
    stop(`origin/${source} moved during the run: run /pr ${source} ${DESTINATION} again`);
  if (existsSync(path.join(clone, '.gitmodules')))
    must(await run('git', ['submodule', 'update', '--init', '--depth', '1'], clone), 'git submodule update');
}

/** Installs the packages with no lifecycle scripts. Returns the package manager that runs the command. */
async function install() {
  const has = (f) => existsSync(path.join(clone, f));
  const plan = has('pnpm-lock.yaml') ? ['pnpm', 'install', '--frozen-lockfile', '--ignore-scripts']
    : has('package-lock.json') ? ['npm', 'ci', '--ignore-scripts'] : null;
  if (!plan) {
    const other = ['yarn.lock', 'bun.lock', 'bun.lockb'].find(has);
    if (other) stop('the project has a ' + other + ': only pnpm and npm are supported');
    return 'npm';
  }
  const r = await run(plan[0], plan.slice(1), clone);
  if (!r.ok) stop(plan.join(' ') + ' failed:\n' + tail(r.all, 15));
  return plan[0];
}

/** Runs the project's command: `check` looks at the version, else it writes the version. */
function releaseCommand(manager, check) {
  const flag = !check ? [] : manager === 'npm' ? ['--', '--check'] : ['--check'];
  return run(manager, ['run', COMMAND, ...flag], clone);
}

/** Stops when a tracked file other than package.json changed, or package.json is not byte for byte `want`. */
async function onlyVersionChanged(file, want) {
  const status = must(await run('git', ['status', '--porcelain', '--untracked-files=no', '--ignore-submodules=dirty'], clone), 'git status');
  if (status !== ' M package.json') stop(COMMAND + ' must change only package.json. Changed files:\n' + (status || '(none)'));
  if (want && !readFileSync(file).equals(want)) stop(COMMAND + ' changed more of package.json than the value of its version');
}

/** Writes the new version with the project's command and checks the result. Returns `{ from, to }`. */
async function writeVersion(manager, oldText) {
  const file = path.join(clone, 'package.json');
  const w = await releaseCommand(manager, false);
  if (w.code !== 0) stop(`${COMMAND} failed (exit code ${w.code}):\n${w.all}`);
  await onlyVersionChanged(file, null);
  const read = (text) => { try { return JSON.parse(text)?.version; } catch { return undefined; } };
  const from = read(oldText), to = read(readFileSync(file, 'utf8'));
  if (!parseVersion(to)) stop(COMMAND + ' wrote a version that is not x.y.z: ' + to);
  if (from === to) stop(COMMAND + ' did not change the version ' + from);
  const text = setVersion(oldText, to, [[]]);
  if (text === null) stop('package.json has no version that can be set without a change of its format');
  const want = Buffer.from(text);
  await onlyVersionChanged(file, want);
  const c = await releaseCommand(manager, true);
  if (c.code !== 0) stop(`${COMMAND} --check still fails after the new version ${to} (exit code ${c.code}):\n${c.all}`);
  await onlyVersionChanged(file, want);
  return { from, to };
}

/** Writes the tree of the source plus the new version. Stops when it differs from the source in another file or mode. */
async function versionTree(commit) {
  must(await run('git', ['add', 'package.json'], clone), 'git add');
  const tree = must(await run('git', ['write-tree'], clone), 'git write-tree');
  const diff = must(await run('git', ['diff-tree', '-r', '--raw', commit, tree], clone), 'git diff-tree');
  if (!/^:(\d+) \1 \S+ \S+ M\tpackage\.json$/.test(diff)) stop('the version commit would change more than the text of package.json:\n' + diff);
  return tree;
}

/** Makes a commit with the identity of the owner's checkout. Returns its id. */
async function makeCommit(top, tree, parents, message) {
  const id = [];
  for (const [key, field] of [['user.name', 'NAME'], ['user.email', 'EMAIL']]) {
    const v = (await run('git', ['config', '--get', key], top)).out;
    if (!v) continue;
    id.push('-c', key + '=' + v);
    for (const who of ['AUTHOR', 'COMMITTER']) delete ENV[`GIT_${who}_${field}`];   // git takes these before the config
  }
  return must(await run('git', [...id, 'commit-tree', tree, ...parents.flatMap((p) => ['-p', p]), '-m', message], clone), 'git commit-tree');
}

/** Pushes a commit to a branch of origin, never with force. */
async function push(commit, branch) {
  pushNote = `The branch ${branch} can be on origin already`;
  const r = await run('git', ['push', '--quiet', '--no-recurse-submodules', 'origin', `${commit}:refs/heads/${branch}`], clone);
  if (!r.ok) stop(`git push of ${branch} was refused (did another run push it?). Never force.\n${tail(r.all, 8)}`);
  pushNote = `The branch ${branch} is on origin`;
}

/**
 * Pushes the version commit to the source itself, never with force. Returns its id, or null when origin refused the
 * push and the source is still the checked commit (for example a protected branch).
 */
async function pushVersion(ctx, tree, title) {
  const { top, source, commit } = ctx;
  const c = await makeCommit(top, tree, [commit], title);
  await sourceStill(ctx);
  pushNote = `The new version can be on origin/${source} already`;
  const r = await run('git', ['push', '--quiet', '--no-recurse-submodules', 'origin', `${c}:refs/heads/${source}`], clone);
  if (r.ok || await onOrigin(top, source) === c) {   // the push can arrive although its answer is lost
    pushNote = `The new version is on origin/${source}`;
    return c;
  }
  await sourceStill(ctx);
  pushNote = '';
  say(`origin refused the push to ${source}:\n${tail(r.all, 8)}`);
  return null;
}

/** Fetches the tip of a branch of origin into the shallow clone (`depth` 2: with its parents). Returns its commit id. */
async function fetchTip(branch, depth = 1) {
  must(await run('git', ['fetch', '--quiet', '--depth', String(depth),'--no-tags', '--no-recurse-submodules', 'origin', 'refs/heads/' + branch], clone), 'git fetch of ' + branch);
  return must(await run('git', ['rev-parse', 'FETCH_HEAD'], clone), 'git rev-parse FETCH_HEAD');
}

/** Runs gh in the clone and parses its JSON answer. */
async function ghJson(args) {
  const what = 'gh ' + args.slice(0, 2).join(' ');
  const out = must(await run('gh', args, clone), what);
  try { return JSON.parse(out); } catch { return stop(what + ' gave no JSON'); }
}

/** Opens the version PR on a new branch, or on the branch that an earlier run pushed before its PR step failed. */
async function createPr(ctx, tree, text) {
  const { top, base, commit } = ctx;
  const branch = PREFIX + ctx.version;
  if (await onOrigin(top, branch)) {
    const tip = await fetchTip(branch);
    const tipTree = must(await run('git', ['rev-parse', tip + '^{tree}'], clone), 'git rev-parse');
    const head = must(await run('git', ['cat-file', 'commit', tip], clone), 'git cat-file').split('\n\n')[0];
    const parents = head.split('\n').filter((l) => l.startsWith('parent ')).map((l) => l.slice(7));
    if (tipTree !== tree || parents.length !== 1 || parents[0] !== commit)
      stop(`the branch ${branch} is on origin with other content and has no open PR: delete it or open its PR again, then run /pr again`);
    pushNote = `The branch ${branch} is on origin`;
    await sourceStill(ctx);
  } else {
    const c = await makeCommit(top, tree, [commit], text.title);
    await sourceStill(ctx);
    await push(c, branch);
  }
  const r = await run('gh', ['pr', 'create', '--base', base, '--head', branch, '--title', text.title, '--body', text.body], clone);
  if (!r.ok) stop(`gh pr create failed, but the branch ${branch} is on origin. Run /pr again: it opens the PR of that branch.\n${tail(r.all, 8)}`);
  return r.out.split('\n').findLast((l) => /^https?:\/\//.test(l)) ?? r.out;
}

/** Reads the blob id of package.json at a commit, or '' when it has none. */
const pkgBlob = async (commit) => (await run('git', ['rev-parse', '--verify', '--quiet', commit + ':package.json'], clone)).out;

/**
 * Tells if the tip was made from a source with the package.json of today. When it was not, the source changed the file
 * after the PR: a merge can conflict, also when the PR has the right version already.
 */
async function sameBase(tip, commit) {
  const parents = must(await run('git', ['log', '-1', '--format=%P', tip], clone), 'git log');
  const last = parents.split(' ').at(-1);   // a commit of two parents has the source as its last parent
  return !!last && await pkgBlob(last) === await pkgBlob(commit);
}

/** Brings the open version PR to the new version, with a commit of two parents when its package.json or its base differs. */
async function updatePr(ctx, pr, tree, text) {
  if (pr.files?.length !== 1 || pr.files[0].path !== 'package.json')
    stop('the open version PR changes more than package.json. Fix or close it first: ' + pr.url);
  const tip = await fetchTip(pr.headRefName, 2);
  const mine = must(await run('git', ['hash-object', '-w', '--path', 'package.json', 'package.json'], clone), 'git hash-object');
  const same = await pkgBlob(tip) === mine && await sameBase(tip, ctx.commit);
  const c = same ? null : await makeCommit(ctx.top, tree, [tip, ctx.commit], text.title);
  await sourceStill(ctx);
  // a push to the branch of a closed PR would make the deleted branch again
  const now = await ghJson(['pr', 'view', String(pr.number), '--json', 'state,headRefOid']);
  if (now.state !== 'OPEN' || now.headRefOid !== tip) stop('the version PR was closed or changed during the run: run /pr again. ' + pr.url);
  if (c) await push(c, pr.headRefName);
  if (pr.title !== text.title)
    must(await run('gh', ['pr', 'edit', String(pr.number), '--title', text.title, '--body', text.body], clone), `gh pr edit of ${pr.url}`);
  return pr.url;
}

/** Opens or updates the version PR. Returns its link. */
async function versionPr(ctx, from, tree, title) {
  const { base, source, version } = ctx;
  const body = ['## Summary', '', `Sets the version in \`package.json\` from ${from} to ${version} for the next release. It changes nothing else.`, '',
    '## Next steps', '', '1. Merge this PR.', `2. Run \`/pr ${source} ${DESTINATION}\` again. It opens the PR to \`${DESTINATION}\`.`].join('\n');
  const list = await ghJson(['pr', 'list', '--base', base, '--state', 'open', '--limit', String(PR_LIMIT),
    '--json', 'number,url,title,headRefName,isCrossRepository,files']);
  if (!Array.isArray(list)) stop('gh pr list gave no list');
  if (list.length >= PR_LIMIT) stop(`${base} has ${PR_LIMIT} or more open PRs: the list can be cut, so a version PR can be missing`);
  const open = list.filter((p) => !p.isCrossRepository && p.headRefName.startsWith(PREFIX));
  if (open.length > 1) stop('more than one version PR is open. Close all but one:\n' + open.map((p) => p.url).join('\n'));
  return open.length ? updatePr(ctx, open[0], tree, { title, body }) : createPr(ctx, tree, { title, body });
}

async function start(argv) {
  const [name = '', flag, confirmed] = argv;
  const source = name.startsWith('-') ? '' : name.replace(/^origin\//, '');
  if (!source || !(argv.length === 1 || (argv.length === 3 && flag === '--set-version' && parseVersion(confirmed))))
    stop('usage: node release-start.mjs <source> [--set-version <x.y.z>]');
  if (!(await run('git', ['check-ref-format', 'refs/heads/' + source], process.cwd())).ok) stop('not a branch name: ' + source);
  const top = must(await run('git', ['rev-parse', '--show-toplevel'], process.cwd()), 'git rev-parse');

  const commit = await onOrigin(top, source);
  const ref = (commit ? 'refs/remotes/origin/' : 'refs/heads/') + source;
  if (commit) {
    const local = await run('git', ['rev-parse', '--verify', '--quiet', ref + '^{commit}'], top);
    if (local.out !== commit) stop(`origin/${source} moved since the fetch: run /pr ${source} ${DESTINATION} again`);
  }
  if (!await hasCommand(top, ref)) return 'not-active';
  if (!commit) stop(`${source} is not on origin: push it first`);
  const base = await releaseBase(top);
  say('base: ' + base);

  const ctx = { top, source, commit, base };
  await makeClone(ctx);
  const oldText = readFileSync(path.join(clone, 'package.json'), 'utf8');
  const manager = await install();
  const check = await releaseCommand(manager, true);
  if (check.all) say(check.all);
  if (check.code === 0) {
    await sourceStill(ctx);
    say('commit: ' + commit);
    return 'ready';
  }
  if (check.code !== 1) stop(`${COMMAND} --check gave ${check.code === null ? 'no exit code' : 'exit code ' + check.code} (see its output above)`);
  if (source !== base) stop(`the version is not right on ${source}. Prepare the release from ${base} first: /pr ${base} ${DESTINATION}`);

  const { from, to } = await writeVersion(manager, oldText);
  say(`version: ${from} -> ${to}`);
  const tree = await versionTree(commit);
  if (!confirmed) {
    await sourceStill(ctx);
    return 'version-wrong';
  }
  if (confirmed !== to) stop(`the confirmed version is ${confirmed}, but the right version is now ${to}: run /pr ${source} ${DESTINATION} again`);
  const title = 'chore(release): set the version to ' + to;
  const pushed = await pushVersion(ctx, tree, title);
  if (pushed) {
    say('commit: ' + pushed);
    return 'ready';
  }
  say('Version PR: ' + await versionPr({ ...ctx, version: to }, from, tree, title));
  return 'version-pr';
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
for (const s of SIGNALS) process.on(s, onSignal);
let result;
try {
  try { result = await start(process.argv.slice(2)); } finally { removeClone(); }
} catch (e) {
  say('STOP: ' + (e instanceof Stop ? '' : 'unexpected error: ') + e.message);
  result = 'stopped';
}
for (const s of SIGNALS) process.off(s, onSignal);
say('RESULT: ' + result);
process.exitCode = EXIT[result];
