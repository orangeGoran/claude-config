#!/usr/bin/env node
// upgrade-run.mjs — upgrade the bootstrap-project scaffolding of one repo with no chat, and
// end in a draft PR. The plans dashboard starts it from the "bootstrap update" chip.
//
//   node upgrade-run.mjs <repo> [--no-push]
//
// What it does, in order (the status file names the last step that started):
//   prepare  take the lock, fetch origin/<base>, find the template hash, make the worktree
//            <parent of repo>/worktrees/<repo name>/bootstrap-upgrade-<hash> on the branch
//            auto/bootstrap-upgrade-<hash>, or continue a branch that an earlier run left
//   render   render.mjs --upgrade into a private work folder; a part whose owner value is missing
//            renders off, and the PR asks for the value ("📝 Values the upgrade needs from you")
//   claude   copy each changed file (the repo version and the rendered version) into a run
//            folder as numbered files, and run a headless Claude session there:
//            /bootstrap-project --upgrade --unattended <run folder>/task.json
//   apply    check decisions.json, write the new, replaced and merged files into the worktree
//   verify   verify.mjs before (after the install) and after the apply; a check that newly fails fails the run
//   install  stack.installCmd in the worktree (when set and the manifest exists), so the checks and the hooks
//            find their tools; it runs before the apply, and only when the apply can write a file
//   checks   the repo's own lint check and type check (stack.commands.lintCheck, .typecheck) before and
//            after the apply; a check that newly fails goes to the top of the PR body, not into an error
//   commit   one commit (the project's git hooks run)
//   push, pr push the branch and open a draft PR (skipped with --no-push)
//
// What it writes in <repo>/.plans/auto-runs/ (gitignored):
//   bootstrap-upgrade.lock                one line <pid> while the run is live
//   bootstrap-upgrade.json                the run status (references/contracts.md)
//   bootstrap-upgrade-pr-body-<hash>.md   the PR body, written right before the commit
//   bootstrap-upgrade.log                 the output of this script and of the Claude session
//   bootstrap-upgrade-<hash>.md           the run report, written when the run ends: the result, the PR body
//                                         and the command that continues the Claude session
//   bootstrap-upgrade-updates-<hash>.json the wave lines of the run, saved right before the commit; the run
//                                         appends them to the wave list only with proof of its commit
//
// The template updates that the Claude session found go to the local wave list
// ~/.claude/pipeline-dashboard/bootstrap-waves/<templatesHash>.jsonl (waves.mjs), which the
// collector run (collect-run.mjs) reads.
//
// The main checkout is never written, except these files. The script never pushes the base
// branch and never force-pushes.
//
// Exit code 0 when the run is done or there is nothing to do, 1 when it failed or is locked.
import { spawnSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, openSync, writeSync, closeSync,
  copyFileSync, chmodSync, lstatSync, readdirSync, rmSync, unlinkSync, realpathSync } from 'node:fs';
import os from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isExecutable, moduleOn, baseBranch, templatesHash, symlinkedPath, mcpServersFromRepo, RETIRED_MODULES } from './render.mjs';
import { appendUpdates, waveIds } from './waves.mjs';

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RENDER = path.join(SKILL_DIR, 'scripts', 'render.mjs');
const VERIFY = path.join(SKILL_DIR, 'scripts', 'verify.mjs');
const CLAUDE_TIMEOUT_MS = 45 * 60 * 1000;
const DECISIONS = ['merge', 'keep', 'replace'];
const PLACEHOLDER = /@@[A-Z][A-Z0-9_ ]*@@/;
const PR_TITLE = 'chore(claude): upgrade the bootstrap-project scaffolding';
const EXCERPT_MAX = 8000;
// the most items of one TLDR list (what changes for you, the questions)
const TLDR_MAX = 3;

/** Runs a program and gives `{ status, stdout, stderr }`. It never throws. */
export function run(cmd, args, cwd, opts = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.error) return { status: null, stdout: '', stderr: r.error.message };
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

const cmdName = (cmd, args) => [cmd === process.execPath ? 'node' : cmd,
  ...args.slice(0, 4).map((a) => (path.isAbsolute(a) ? path.basename(a) : a))].join(' ');

/** Runs a program and gives its stdout. It throws an Error with the command and stderr when the exit code is not 0. */
export function must(cmd, args, cwd, opts = {}) {
  const r = run(cmd, args, cwd, opts);
  if (r.status !== 0) throw new Error(`${cmdName(cmd, args)} failed: ${(r.stderr || r.stdout).trim().split('\n').slice(-5).join(' ')}`);
  return r.stdout;
}

/** Removes secrets and personal data from a text (the scout redact() patterns plus credentials in a URL). It does not cut the text. */
export const redactText = (s) => String(s ?? '')
  .replace(/:\/\/[^\s/@]+@/g, '://<redacted>@')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
  .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>')
  .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '<ip>')
  .replace(/\b(Bearer|token|key|secret|password)(\s*[=:][=: ]*|\s+)(\S+)/gi, (m, k, sep, v) =>
    // after a space only: a word such as "key concepts" or "token to" stays; a value with a digit or 20+ characters goes
    (/[=:]/.test(sep) || /^bearer$/i.test(k) || /\d/.test(v) || v.length >= 20 ? `${k}${sep}<redacted>` : m));

/** Removes secrets and personal data from an error text and cuts it to 500 characters. */
export const redactError = (s) => redactText(s).slice(0, 500);

const runsDir = (repo) => path.join(repo, '.plans', 'auto-runs');
const lockFile = (repo) => path.join(runsDir(repo), 'bootstrap-upgrade.lock');
const statusFile = (repo) => path.join(runsDir(repo), 'bootstrap-upgrade.json');
const logFile = (repo) => path.join(runsDir(repo), 'bootstrap-upgrade.log');
const bodyFile = (repo, hash) => path.join(runsDir(repo), `bootstrap-upgrade-pr-body-${hash}.md`);
const bodyMark = (hash) => `<!-- bootstrap-upgrade ${hash} -->`;
const updatesFile = (repo, hash) => path.join(runsDir(repo), `bootstrap-upgrade-updates-${hash}.json`);
// the template features that earlier upgrades left out on purpose; the upgrade PR commits it
export const LEFT_OUT_FILE = '.claude/bootstrap-left-out.json';
const sameText = (x) => String(x ?? '').replace(/\s+/g, ' ').trim();

/**
 * Reads the features that earlier upgrades left out on purpose from LEFT_OUT_FILE of `dir`.
 * Gives `[{ text, since }]` (`since`: the template hash of the upgrade that first left it out).
 * A missing or broken file gives an empty list.
 */
export function readLeftOut(dir) {
  let d;
  try { d = JSON.parse(readFileSync(path.join(dir, LEFT_OUT_FILE), 'utf8')); } catch { return []; }
  const xs = Array.isArray(d?.leftOut) ? d.leftOut : [];
  return xs.map((x) => (x && typeof x === 'object' ? { text: sameText(x.text), since: String(x.since ?? '') } : { text: sameText(x), since: '' }))
    .filter((x) => x.text);
}

/**
 * Splits the `leftOut` list of this run against the list of earlier runs (readLeftOut()).
 * Gives `{ fresh, known, gone, next }`: `fresh` is new in this run, `known` was left out before too,
 * `gone` was left out before and is not in this run's list, and `next` is the list to save
 * (each item keeps the `since` hash of the run that first left it out). Items match on their text,
 * with the spaces made the same.
 */
export function splitLeftOut(now, before, hash) {
  const old = new Map(before.map((x) => [x.text, x]));
  const cur = [...new Set((now || []).map(sameText).filter(Boolean))];
  const fresh = cur.filter((t) => !old.has(t));
  const known = cur.filter((t) => old.has(t)).map((t) => old.get(t));
  const gone = before.filter((x) => !cur.includes(x.text));
  const next = cur.map((t) => old.get(t) || { text: t, since: hash });
  return { fresh, known, gone, next };
}
const UPDATES_FILE = /^bootstrap-upgrade-updates-([0-9a-f]{16})\.json$/;
const now = () => new Date().toISOString();

/** Merges `patch` into the status file (or replaces it when `fresh`). `error` always goes through redactError(). */
export function writeStatus(repo, patch, fresh = false) {
  let cur = {};
  if (!fresh) { try { cur = JSON.parse(readFileSync(statusFile(repo), 'utf8')); } catch {} }
  const next = { ...cur, ...patch };
  if (next.error != null) next.error = redactError(next.error);
  writeFileSync(statusFile(repo), JSON.stringify(next, null, 2) + '\n');
}

/** Gives the SHA of the branch on origin, or '' when origin has no such branch. It throws when git fails or prints something else. */
export function remoteBranchSha(repo, branch) {
  const out = must('git', ['-C', repo, 'ls-remote', '--heads', 'origin', 'refs/heads/' + branch], repo).trim();
  if (!out) return '';
  const m = out.match(/^([0-9a-f]{40})\trefs\/heads\/(\S+)$/);
  if (!m || m[2] !== branch) throw new Error(`git ls-remote printed an unexpected line: ${out.split('\n')[0]}`);
  return m[1];
}

const git = (cwd, ...args) => run('git', ['-C', cwd, ...args], cwd);
const listedWorktrees = (repo) => must('git', ['-C', repo, 'worktree', 'list', '--porcelain'], repo)
  .split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice('worktree '.length));
const localBranchExists = (repo, branch) => git(repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/' + branch).status === 0;

/** Removes the worktree (when git lists it) and the local branch. Used only for the run's own worktree and branch. */
function dropWorktree(repo, wt, branch) {
  if (listedWorktrees(repo).includes(wt)) git(repo, 'worktree', 'remove', '--force', wt);
  if (localBranchExists(repo, branch)) git(repo, 'branch', '-D', branch);
}

/** Makes sure the local branch has its worktree at `wt`. */
function ensureWorktree(repo, wt, branch, fromRemote) {
  if (listedWorktrees(repo).includes(wt)) return;
  if (existsSync(wt)) throw new Error(`the folder ${wt} is not a worktree of this repo: look at it and remove it by hand`);
  if (localBranchExists(repo, branch)) must('git', ['-C', repo, 'worktree', 'add', wt, branch], repo);
  else if (fromRemote) must('git', ['-C', repo, 'worktree', 'add', '--track', '-b', branch, wt, 'origin/' + branch], repo);
  else throw new Error(`the branch ${branch} is gone`);
}

/** Reads the PRs of a branch through the GitHub REST API, as the dashboard reads them. State: OPEN, MERGED or CLOSED. It throws when gh cannot list them. */
export function branchPrs(repo, branch) {
  try {
    const owner = must('gh', ['repo', 'view', '--json', 'owner', '--jq', '.owner.login'], repo).trim();
    const list = JSON.parse(must('gh', ['api', `repos/{owner}/{repo}/pulls?state=all&head=${owner}:${branch}`], repo));
    if (!Array.isArray(list)) throw new Error('the PR list is not a list');
    return list.map((p) => ({ number: p.number, url: p.html_url,
      state: p.state === 'open' ? 'OPEN' : p.merged_at ? 'MERGED' : 'CLOSED' }));
  } catch (e) {
    throw new Error(`gh cannot see this repo's PRs: run gh auth status (${e.message})`);
  }
}

const UPGRADE_BRANCH = /^auto\/bootstrap-upgrade-([0-9a-f]{16})$/;

/**
 * Reads the output of `gh api --paginate` for a list: one JSON array, or one array per page printed
 * one after another (`[…][…]`). Gives one flat list. It throws when a page is not JSON or not a list.
 */
export function parsePages(text) {
  const s = String(text ?? '').trim();
  if (!s) return [];
  const pages = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '[' || c === '{') { if (depth++ === 0) start = i; }
    else if (c === ']' || c === '}') { if (--depth === 0) pages.push(s.slice(start, i + 1)); }
  }
  if (depth !== 0 || !pages.length) throw new Error('the PR list is not JSON');
  return pages.flatMap((p) => {
    const v = JSON.parse(p);
    if (!Array.isArray(v)) throw new Error('the PR list is not a list');
    return v;
  });
}

/**
 * Gives the open upgrade PRs of this repo for another template hash, as `[{ number, url, hash }]`,
 * lowest number first. Only PRs whose head branch is `auto/bootstrap-upgrade-<hash>` in this repo
 * count, so a PR that a person opened is never in the list. It throws when gh cannot list the PRs.
 */
export function oldUpgradePrs(repo, hash) {
  let list;
  try { list = parsePages(must('gh', ['api', '--paginate', 'repos/{owner}/{repo}/pulls?state=open&per_page=100'], repo)); }
  catch (e) { throw new Error(`gh cannot see this repo's PRs: run gh auth status (${e.message})`); }
  return list.flatMap((p) => {
    const m = UPGRADE_BRANCH.exec(String(p?.head?.ref || ''));
    // a PR from a fork can have the same branch name: it is not ours
    const own = p?.head?.repo?.full_name && p?.base?.repo?.full_name ? p.head.repo.full_name === p.base.repo.full_name : true;
    return m && m[1] !== hash && own && Number.isInteger(p.number) ? [{ number: p.number, url: p.html_url, hash: m[1] }] : [];
  }).sort((a, b) => a.number - b.number);
}

/** Closes the older upgrade PRs with a comment that names the new PR. Gives a note for each PR that gh could not close. */
function closeOldPrs(ctx, number) {
  const notes = [];
  for (const p of ctx.oldPrs || []) {
    if (p.number === number) continue;
    const comment = `Replaced by #${number} (template hash \`${ctx.hash}\`). Closed by the bootstrap upgrade run without a merge.`;
    if (run('gh', ['pr', 'close', String(p.number), '--comment', comment], ctx.repo).status === 0) console.log(`closed the older upgrade PR #${p.number}`);
    else notes.push(`close the older upgrade PR #${p.number} by hand: gh could not close it`);
  }
  return notes;
}

/**
 * Adds the label no-changelog when the changelog module is on. When that fails, the PR body gets
 * an owner checkbox. Gives null, or a note for the status `error` when the owner must add the
 * label by hand and the body could not tell them.
 */
function labelRule(ctx, number) {
  if (!moduleOn(ctx.params, 'changelog')) return null;
  if (run('gh', ['pr', 'edit', String(number), '--add-label', 'no-changelog'], ctx.repo).status === 0) return null;
  const note = `add the label no-changelog to PR #${number} by hand: gh could not add it, and could not put the checkbox into the PR body`;
  const file = bodyFile(ctx.repo, ctx.hash);
  // start from the body that GitHub has: the owner may have edited it, and a run whose saved body
  // is gone (a crash, another machine) has none. Only when gh cannot read it, use the saved body.
  const r = run('gh', ['pr', 'view', String(number), '--json', 'body', '--jq', '.body'], ctx.repo);
  if (r.status === 0 && r.stdout.trim()) writeFileSync(file, r.stdout);
  else if (!existsSync(file)) return note;
  const line = '- [ ] add the label `no-changelog`';
  const head = '## Questions for the owner\n\n';
  const text = readFileSync(file, 'utf8');
  // an empty list says "None.": the checkbox takes its place; a body with no list gets one at the end
  const next = text.includes(line) ? text
    : text.includes(head + 'None.\n') ? text.replace(head + 'None.\n', `${head}${line}\n`)
      // a list item right under the heading: join it; else (a sentence, a grouped question) keep a blank line
      : text.includes(head) ? text.replace(head, text.split(head)[1].startsWith('- [') ? `${head}${line}\n` : `${head}${line}\n\n`)
        : `${text.replace(/\n*$/, '\n')}\n${head}${line}\n`;
  const said = next.replace('No question for you.', '1 question for you below.');
  if (said !== text) writeFileSync(file, said);
  return run('gh', ['pr', 'edit', String(number), '--body-file', file], ctx.repo).status === 0 ? null : note;
}

/** The saved PR body of a resumed run must exist and name this hash. */
function checkBody(repo, hash) {
  const file = bodyFile(repo, hash);
  const first = existsSync(file) ? readFileSync(file, 'utf8').split('\n')[0] : '';
  if (first !== bodyMark(hash)) throw new Error('the branch has commits but no saved PR body: open the PR by hand or delete the branch');
}

/** Pushes the branch (when `push`) and opens the draft PR, then writes status `pr`. */
function publish(ctx, push) {
  const { repo, wt, branch, base, hash } = ctx;
  writeStatus(repo, { step: 'push' });
  if (push) must('git', ['-C', wt, 'push', '-u', 'origin', branch], wt);
  writeStatus(repo, { step: 'pr' });
  const out = must('gh', ['pr', 'create', '--draft', '--base', base, '--head', branch, '--title', PR_TITLE,
    '--body-file', bodyFile(repo, hash)], repo);
  const url = out.trim().split('\n').reverse().find((l) => /^https?:\/\/\S+\/\d+$/.test(l.trim()))?.trim();
  if (!url) throw new Error('gh pr create printed no PR URL');
  const number = Number(url.split('/').pop());
  return finishPr(ctx, { number, url }, `upgrade PR #${number}: ${url}`);
}

/** Adds the label rule, closes the older upgrade PRs and writes status `pr`. A step that gh cannot do becomes the note in `error`. Gives 0. */
function finishPr(ctx, pr, line) {
  const notes = [labelRule(ctx, pr.number), ...closeOldPrs(ctx, pr.number)].filter(Boolean);
  const note = notes.length ? notes.join('; ') : null;
  writeStatus(ctx.repo, { state: 'pr', step: 'pr', pr, error: note, endedAt: now() });
  console.log(line);
  if (note) console.error('upgrade-run: ' + note);
  return 0;
}

/**
 * Checks decisions.json of the run folder against the changed files of the render. It gives the
 * decisions, or throws with the problem. Nothing is written.
 */
export function checkDecisions(runDir, changed) {
  let d;
  try { d = JSON.parse(readFileSync(path.join(runDir, 'decisions.json'), 'utf8')); }
  catch (e) { throw new Error(`decisions.json is missing or not JSON: ${e.message}`); }
  if (!d || !Array.isArray(d.files)) throw new Error('decisions.json has no files list');
  const want = changed.map((c) => c.path);
  const seen = new Set();
  for (const f of d.files) {
    if (!f || typeof f.path !== 'string') throw new Error('decisions.json has a file entry with no path');
    if (seen.has(f.path)) throw new Error(`decisions.json names ${f.path} twice`);
    seen.add(f.path);
    if (!want.includes(f.path)) throw new Error(`decisions.json names ${f.path}, which is not a changed file`);
    if (!DECISIONS.includes(f.decision)) throw new Error(`decisions.json: ${f.path} has the decision "${f.decision}" (merge, keep or replace)`);
  }
  const missing = want.filter((p) => !seen.has(p));
  if (missing.length) throw new Error(`decisions.json has no decision for ${missing.join(', ')}`);
  const mergedDir = path.join(runDir, 'merged');
  // no merged/ folder is the same as an empty one (every decision is keep or replace)
  let entries = [], dirStat = null;
  try { dirStat = lstatSync(mergedDir); } catch {}
  if (dirStat) {
    if (!dirStat.isDirectory()) throw new Error('merged/ is not a real folder (a symlink or a file)');
    entries = readdirSync(mergedDir);
  }
  const nOf = (p) => changed.find((c) => c.path === p).n;
  const mergeNs = d.files.filter((f) => f.decision === 'merge').map((f) => String(nOf(f.path)));
  for (const n of mergeNs) {
    let st;
    try { st = lstatSync(path.join(mergedDir, n)); } catch { throw new Error(`merged/${n} is missing (${changed[n - 1].path} is a merge)`); }
    if (!st.isFile()) throw new Error(`merged/${n} is not a regular file (a symlink or a folder)`);
    if (PLACEHOLDER.test(readFileSync(path.join(mergedDir, n), 'utf8'))) throw new Error(`merged/${n} (${changed[n - 1].path}) has a leftover template placeholder`);
  }
  const extra = entries.filter((e) => !mergeNs.includes(e));
  if (extra.length) throw new Error(`merged/ holds files that no merge entry names: ${extra.join(', ')}`);
  const list = (v) => (Array.isArray(v) ? v : []);
  const impact = d.impact && typeof d.impact === 'object' ? d.impact : {};
  return {
    files: d.files.map((f) => ({ path: f.path, decision: f.decision, added: list(f.added).map(String), kept: list(f.kept).map(String), dropped: list(f.dropped).map(String) })),
    impact: { changes: list(impact.changes).map(String), added: list(impact.added).map(String), leftOut: list(impact.leftOut).map(String), fixed: list(impact.fixed).map(String) },
    tldr: list(d.tldr).map(String).filter((x) => x.trim()).slice(0, TLDR_MAX),
    // repoPath: only a changed path (the collector reads it as the file that has the feature); excerpt: at most EXCERPT_MAX characters
    templateUpdates: list(d.templateUpdates).filter((t) => t && typeof t === 'object').map((t) => ({
      path: String(t.path ?? ''), feature: String(t.feature ?? ''), why: String(t.why ?? ''),
      repoPath: want.includes(t.repoPath) ? t.repoPath : '', excerpt: String(t.excerpt ?? '').slice(0, EXCERPT_MAX) })),
    questions: list(d.questions).map(question).filter(Boolean),
  };
}

/**
 * Gives one owner question in a fixed shape: a plain string, or { title, facts, options: [{ text, recommended }] }.
 * A question object with fewer than 2 options becomes its title (or facts) as a plain string. It gives null for an empty question.
 */
export function question(q) {
  if (q && typeof q === 'object') {
    const title = String(q.title || '').trim(), facts = String(q.facts || '').trim();
    const options = (Array.isArray(q.options) ? q.options : [])
      .map((o) => (o && typeof o === 'object' ? { text: String(o.text || '').trim(), recommended: o.recommended === true } : { text: String(o || '').trim(), recommended: false }))
      .filter((o) => o.text);
    if (options.length >= 2) return { title: title || 'Decision', facts, options };
    return [title, facts].filter(Boolean).join(': ') || null;
  }
  const s = String(q ?? '').trim();
  return s || null;
}

// symlinkedPath() (render.mjs): a write through a symlink can land outside the worktree
export { symlinkedPath };

/**
 * Gives the paths of the retired modules (RETIRED_MODULES) that are there in the folder `wt`. A
 * dangling symlink is there too. Only an ENOENT or ENOTDIR error means "not there"; any other
 * error (for example EACCES) is thrown, so the run stops before Claude.
 */
export function retiredPresent(wt) {
  return Object.values(RETIRED_MODULES).flat().filter((p) => {
    try { lstatSync(path.join(wt, p)); return true; } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return false;
      throw e;
    }
  });
}

/** Runs verify.mjs --json and gives the ids of the required checks that fail. */
function verifyFailed(wt) {
  const r = run(process.execPath, [VERIFY, wt, '--json'], wt);
  let out = null;
  try { out = JSON.parse(r.stdout); } catch {}
  if ((r.status !== 0 && r.status !== 1) || !out || !Array.isArray(out.failed))
    throw new Error(`verify.mjs could not run (exit ${r.status}): ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ')}`);
  return out.failed;
}

/**
 * Runs one headless Claude session in `cwd` with the prompt and waits for its exit. Its output
 * goes to the `log` file (appended). The session has no Bash, no web tools and no MCP servers.
 * It rejects when claude cannot start, exits with an error, or runs longer than `timeoutMs`.
 */
export function claudeSession({ cwd, prompt, sessionId, log, timeoutMs = CLAUDE_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    const fd = openSync(log, 'a');
    const child = spawn('claude', ['-p', prompt,
      '--session-id', sessionId,
      '--permission-mode', 'acceptEdits',
      '--disallowedTools', 'Bash', 'WebFetch', 'WebSearch',
      '--strict-mcp-config',
      '--verbose', '--output-format', 'stream-json'],
    { cwd, env: { ...process.env, CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0' }, stdio: ['ignore', fd, fd] });
    closeSync(fd);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); reject(new Error(`claude could not start: ${e.message}`)); });
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      if (timedOut) reject(new Error('the Claude session timed out'));
      else if (code !== 0) reject(new Error(`the Claude session failed (exit ${code ?? signal}); see ${log}`));
      else resolve();
    });
  });
}

/** Runs the headless Claude session of the upgrade in the run folder and waits for its exit. */
function runClaude(repo, runDir, hash) {
  // a known session id: the report gives the command that continues this session
  const sessionId = randomUUID();
  writeStatus(repo, { session: { id: sessionId, runDir, hash } });
  const fd = openSync(logFile(repo), 'a');
  writeSync(fd, `\n=== bootstrap upgrade, Claude session ${sessionId}, ${now()} ===\n`);
  closeSync(fd);
  return claudeSession({ cwd: runDir, prompt: `/bootstrap-project --upgrade --unattended ${path.join(runDir, 'task.json')}`,
    sessionId, log: logFile(repo) });
}

/** Gives the private names of a project: its folder name and the name, title, client, short tag and remote parts of its answers. Empty values are left out. */
export function projectNames(repo, params) {
  const p = params?.project || {};
  const remote = String(p.remote || '').split('/');
  return [...new Set([path.basename(repo), p.name, p.title, p.client, p.short, ...remote]
    .map((v) => String(v ?? '').trim()).filter(Boolean))];
}

/**
 * Builds the wave lines of a run: one `run` line (`of` = the number of updates), then one
 * `update` line per template update. The free-text fields go through redactText().
 */
export function waveLines(ctx, updates, runAt) {
  const base = { v: 1, run: ctx.runId, runAt, at: runAt, templatesHash: ctx.templatesHash, repo: ctx.repo,
    project: path.basename(ctx.repo), renderHash: ctx.hash, branch: ctx.branch };
  return [{ ...base, kind: 'run', id: `${ctx.runId}#0`, of: updates.length },
    ...updates.map((t, i) => ({ ...base, kind: 'update', id: `${ctx.runId}#${i + 1}`, names: ctx.names,
      path: redactText(t.path), repoPath: redactText(t.repoPath), feature: redactText(t.feature), why: redactText(t.why), excerpt: redactText(t.excerpt) }))];
}

/** Appends wave lines and never throws: a failed append logs one redacted line, and the next run tries again (from the saved file). */
function appendSafe(hash, lines) {
  try {
    const have = waveIds(hash);
    appendUpdates(hash, lines.filter((l) => !have.has(l.id)));
    return true;
  } catch (e) {
    console.error('upgrade-run: the wave list could not be written: ' + redactError(e.message));
    return false;
  }
}

/** Gives the branches that have a worktree in this repo. It never throws. */
function worktreeBranches(repo) {
  const r = git(repo, 'worktree', 'list', '--porcelain');
  return r.status === 0 ? r.stdout.split('\n').filter((l) => l.startsWith('branch refs/heads/')).map((l) => l.slice('branch refs/heads/'.length)) : [];
}

/**
 * Gives true when this saved run has its commit: the saved `commit` exists locally or is the
 * tip of the remote branch; with no saved `commit`, the branch tip (local, else remote) has the
 * upgrade commit message of its hash and a commit time not before `runAt`. Every git call goes
 * through run(): a missing branch or a failing git gives false.
 */
function commitProof(repo, saved, hash) {
  // the remote tip costs a network call: ask for it only when the local check gives no proof
  const remoteTip = () => { try { return remoteBranchSha(repo, saved.branch); } catch { return ''; } };
  if (typeof saved.commit === 'string' && /^[0-9a-f]{40}$/.test(saved.commit)) {
    if (git(repo, 'cat-file', '-e', `${saved.commit}^{commit}`).status === 0) return true;
    return remoteTip() === saved.commit;
  }
  const tips = [git(repo, 'rev-parse', '--verify', '--quiet', `refs/heads/${saved.branch}^{commit}`).stdout.trim(), remoteTip()].filter(Boolean);
  const since = Math.floor(Date.parse(saved.runAt) / 1000);
  return tips.some((sha) => {
    const r = git(repo, 'log', '-1', '--format=%ct%x00%s', sha);
    if (r.status !== 0) return false;
    const [ct, subject] = r.stdout.trim().split('\0');
    return subject === `${PR_TITLE} (${hash})` && Number(ct) >= since;
  });
}

/**
 * Appends the saved wave lines of every earlier run of this repo whose commit exists (see
 * commitProof()), into the wave of the saved `templatesHash`, and deletes the saved file after a
 * good append. A saved file with no proof and no worktree of its branch is deleted too. It never
 * throws: the upgrade run never fails because of it.
 */
export function flushWave(repo) {
  let names = [];
  try { names = readdirSync(runsDir(repo)); } catch { return; }
  for (const n of names) {
    const m = UPDATES_FILE.exec(n);
    if (!m) continue;
    const file = path.join(runsDir(repo), n);
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'));
      if (!saved || !Array.isArray(saved.lines) || typeof saved.branch !== 'string' || typeof saved.runAt !== 'string') continue;
      // after a good append the wave holds the lines: the saved file has done its job
      if (commitProof(repo, saved, m[1])) { if (appendSafe(saved.templatesHash, saved.lines)) rmSync(file, { force: true }); }
      else if (!worktreeBranches(repo).includes(saved.branch)) rmSync(file, { force: true });
    } catch (e) {
      console.error(`upgrade-run: the saved wave lines ${n} could not be read: ${redactError(e.message)}`);
    }
  }
}

const cell = (xs) => (Array.isArray(xs) ? xs : [xs]).map((x) => redactText(x).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')).join('; ') || '—';

/** Puts a check output into a code fence that is longer than any run of backticks in it. */
const fenced = (text) => {
  const fence = '`'.repeat(Math.max(3, ...(String(text).match(/`+/g) || []).map((m) => m.length + 1)));
  return [fence, text || '(no output)', fence];
};

/** One Verify line for a repo check after the apply (an item of compareChecks()). */
const checkLine = (c, kind) => {
  const name = `\`${c.id}\` (\`${redactText(c.cmd).replace(/`/g, "'")}\`)`;
  if (kind === 'skipped') return `- ${c.id}: skipped (${c.note}).`;
  if (kind === 'couldNotStart') return `- ${name}: could not start (${c.note}). This is not a failure of the upgrade.`;
  if (kind === 'passed') return `- ${name}: passes after the upgrade.`;
  if (kind === 'alreadyFailing') return `- ${name}: already failing before the upgrade${c.changed ? '; its output after the upgrade differs (below)' : ', with the same output after it'}.`;
  return `- ${name}: fails after the upgrade${c.timedOut ? ' (timed out)' : ''} (see the top of this PR).`;
};

/**
 * Builds the PR body. The text that Claude wrote goes through redactText(). `checks` is
 * `{ before, after }` from repoChecks(), or null when the run did not run the repo checks.
 * `pending` is the `pending` list of render.mjs --json (`[{ key, part, question, example }]`): each
 * value gets a box in the section "📝 Values the upgrade needs from you". `chat` (a Claude session ran,
 * so the upgrade chat exists) adds that way to answer it. An orphan row with `retired: true` is a file
 * that the run deleted (its module was removed from the templates): it gets a "Deleted" line, no question.
 * `leftOutBefore` is readLeftOut() of the base: the "Left out on purpose" section shows the features
 * that this upgrade left out first, apart from those that earlier upgrades left out already.
 */
export function prBody({ hash, slug, files, changed, decisions, alreadyFailing, replaces = null, oldPrs = null, checks: checkRuns = null,
  pending = [], chat = true, leftOutBefore = [] }) {
  const cmp = checkRuns ? compareChecks(checkRuns.before, checkRuns.after) : null;
  const broken = cmp ? cmp.newFailing : [];
  const dec = new Map(decisions.files.map((f) => [f.path, f]));
  const count = (d) => decisions.files.filter((f) => f.decision === d).length;
  const newFiles = files.filter((f) => f.status === 'new' || f.status === 'merge');
  const orphans = files.filter((f) => f.status === 'orphan' && !f.retired);
  const retired = files.filter((f) => f.status === 'orphan' && f.retired);
  const flat = (x) => redactText(x).replace(/\s*\n\s*/g, ' ');
  const impact = decisions.impact || {};
  const bullets = (xs) => ((xs || []).length ? xs.map((x) => `- ${flat(x)}`) : ['None.']);
  // a CONFIG line can hold a value that must not reach a PR (a token, an email): redact it too.
  // CONFIG values are project facts: the repo keeps them, and they are never a question.
  const configFiles = files.filter((f) => (f.diff || []).length);
  const config = configFiles.flatMap((f) => f.diff.map((d) => ({ path: f.path, line: redactText(d).replace(/`/g, "'") })));
  const grouped = decisions.questions.filter((q) => q && typeof q === 'object');
  const checks = [
    ...(broken.length ? [`Fix the failing checks before the merge: ${broken.map((c) => `\`${c.id}\``).join(', ')} (see the top of this PR).`] : []),
    ...decisions.questions.filter((q) => typeof q === 'string').map(flat),
    ...orphans.map((f) => `Not deleted: \`${f.path}\` (${f.note || 'its module is off'}). Delete it by hand, or keep it?`),
    ...alreadyFailing.map((id) => `The verify check \`${id}\` already failed before the upgrade: fix it in a follow-up?`),
    // the templates changed while an older upgrade PR was open: both change the same files.
    // With the open PR list from GitHub (oldPrs), the run closes them itself; only without it the owner must
    ...(oldPrs === null && replaces && replaces.hash !== hash ? [`This PR replaces upgrade PR #${replaces.number} (template hash \`${replaces.hash}\`): close #${replaces.number} without a merge.`] : []),
  ];
  const nQ = grouped.length + checks.length;
  // the TLDR is for an owner who reads nothing else: the verdict, what they will notice, what they decide
  const ticks = (ids) => ids.map((i) => `\`${i}\``).join(', ');
  const verdict = broken.length
    ? `**${broken.length === 1 ? 'A check of this repo fails' : `${broken.length} checks of this repo fail`} after the upgrade** and did not fail before it: do not merge until ${broken.length === 1 ? 'it passes' : 'they pass'}.`
    : pending.length ? `**Not ready to merge:** the upgrade needs ${pending.length === 1 ? 'a value' : `${pending.length} values`} from you (below).`
      : `**Safe to merge:** no check of this repo fails because of the upgrade.${alreadyFailing.length ? ` Already failing before it: ${ticks(alreadyFailing)}.` : ''}`;
  const notice = (decisions.tldr || []).length ? decisions.tldr : [...(impact.changes || []), ...(impact.added || [])];
  const titles = [...grouped.map((q) => q.title), ...checks].map(flat);
  const L = [bodyMark(hash), '', '## TLDR', '', verdict, '',
    ...(notice.length ? ['**What changes for you:**', '', ...notice.slice(0, TLDR_MAX).map((x) => `- ${flat(x)}`), ''] : []),
    `**You decide:** ${nQ ? `${nQ} ${nQ === 1 ? 'question' : 'questions'} for you below.` : 'No question for you.'}${pending.length ? ` ${pending.length === 1 ? '1 value' : `${pending.length} values`} for you to give below.` : ''}`, '',
    ...(titles.length ? [...titles.slice(0, TLDR_MAX).map((x) => `- ${x}`), ...(titles.length > TLDR_MAX ? [`- and ${titles.length - TLDR_MAX} more`] : []), ''] : []),
    `<sub>Template \`${hash}\`: ${count('replace')} replaced, ${count('merge')} merged, ${count('keep')} kept, ${newFiles.length} new${retired.length ? `, ${retired.length} deleted (module removed from the templates)` : ''}. Details below.</sub>`, '',
    ...(oldPrs && oldPrs.length ? [`It replaces the older upgrade ${oldPrs.length === 1 ? 'PR' : 'PRs'} ${oldPrs.map((p) => `#${p.number} (\`${p.hash}\`)`).join(', ')}: the run closes ${oldPrs.length === 1 ? 'it' : 'them'} without a merge when it opens this PR.`, ''] : [])];
  if (broken.length) {
    L.push('## ❌ Checks that fail after the upgrade', '');
    for (const c of broken) {
      L.push(`\`${c.id}\` (\`${redactText(c.cmd).replace(/`/g, "'")}\`) did not fail before the upgrade and fails after it${c.timedOut ? ' (timed out)' : ''}. The last lines of its output:`, '',
        ...fenced(c.tail), '');
    }
  }
  if (pending.length) {
    // a free-text value, not a choice: not in the questions (nQ); the marker names the key
    L.push('## 📝 Values the upgrade needs from you', '',
      'The templates need a value that `.claude/bootstrap.json` does not have. The part that needs it stays off in this PR until the value is set. Give the value in one of these ways:', '',
      ...(chat ? ['- Give the value in the upgrade chat (💬 on the dashboard).'] : []),
      "- In the upgrade worktree, run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs . --set '<key>=<value>'`. Merge each `mergeByHand` file of its output by hand (from its `before` and `after` stage files), run `render.mjs . --rehash` when it says `\"rehash\": true`, then commit and push.", '',
      'The values:', '',
      ...pending.map((v) => `- [ ] **${flat(v.part)}**: ${flat(v.question)} Field \`${v.key}\`, for example \`${flat(v.example)}\`. <!-- bootstrap-upgrade:value ${v.key} -->`), '');
  }
  L.push('## ⚠️ What changes in your current setup', '', ...bullets(impact.changes));
  // the setup changes always show ("None." is news too); the other lists only when they have items
  if ((impact.added || []).length) L.push('', '## ✨ New behaviour', '', ...bullets(impact.added));
  const lo = splitLeftOut(impact.leftOut, leftOutBefore, hash);
  if (lo.fresh.length || lo.known.length || lo.gone.length) {
    L.push('', '## ✋ Left out on purpose', '', '**New in this upgrade:**', '', ...bullets(lo.fresh));
    if (lo.known.length) {
      L.push('', `<details><summary>Left out before, still left out (${lo.known.length})</summary>`, '',
        ...lo.known.map((x) => `- ${flat(x.text)}${x.since ? ` <sub>since \`${x.since}\`</sub>` : ''}`), '', '</details>');
    }
    if (lo.gone.length) L.push('', '**Left out before, not left out now** (the upgrade takes them in, or the template no longer has them):', '', ...bullets(lo.gone.map((x) => x.text)));
  }
  if ((impact.fixed || []).length) L.push('', '## 🛠️ Fixed without asking', '', ...bullets(impact.fixed));
  L.push('', '## Questions for the owner', '');
  if (!nQ) L.push('None.');
  else {
    if (grouped.length) L.push('Tick one box per question. The recommended answer is ticked.', '');
    grouped.forEach((q, i) => {
      L.push(`**${i + 1}. ${flat(q.title)}**`, ...(q.facts ? [flat(q.facts)] : []));
      q.options.forEach((o, j) => {
        const letter = String.fromCharCode(65 + j);
        L.push(o.recommended ? `- [x] **${letter} (recommended):** ${flat(o.text)}` : `- [ ] ${letter}: ${flat(o.text)}`);
      });
      L.push('');
    });
    // a blank line alone keeps one list in Markdown: the paragraph ends the options of the last question
    if (grouped.length && checks.length) L.push('**Other checks**', '');
    L.push(...checks.map((q) => `- [ ] ${q}`));
    if (!checks.length) L.pop();
  }
  L.push('', '## Verify', '', alreadyFailing.length
    ? `\`verify.mjs\`: no check fails because of the upgrade. Already failing before the upgrade: ${alreadyFailing.map((i) => `\`${i}\``).join(', ')}.`
    : '`verify.mjs`: every required check passes.');
  if (cmp) {
    L.push('', 'The checks of this repo, before and after the apply:', '');
    for (const kind of ['newFailing', 'alreadyFailing', 'couldNotStart', 'passed', 'skipped'])
      for (const c of cmp[kind]) L.push(checkLine(c, kind));
    for (const c of cmp.alreadyFailing.filter((x) => x.changed)) {
      L.push('', `<details><summary>Output of \`${c.id}\` after the upgrade (it differs from the output before)</summary>`, '',
        ...fenced(c.tail), '', '</details>');
    }
  }
  L.push('', '## After the merge', '',
    `Run \`bash .claude/scripts/auto-pipeline.sh --cleanup ${slug}\`; when it cannot delete the branch after a squash merge, run \`git branch -D auto/${slug}\`.`);
  L.push('', '## Reference', '');
  L.push(`- **Your project settings**: ${configFiles.length ? `${configFiles.map((f) => `\`${f.path}\``).join(', ')} keep their own CONFIG values (commands, run rules, folder lists).` : 'no CONFIG value differs from the answers.'}`);
  L.push(`- **New files**: ${newFiles.length ? newFiles.map((f) => `\`${f.path}\`${f.status === 'merge' ? ' (merged lines)' : ''}`).join(', ') : 'none.'}`);
  L.push(`- **Not deleted**: ${orphans.length ? orphans.map((f) => `\`${f.path}\``).join(', ') : 'none.'}`);
  if (retired.length) L.push(`- **Deleted** (module removed from the templates): ${retired.map((f) => `\`${f.path}\``).join(', ')}`);
  L.push(`- **Template updates** (go into the bootstrap templates, not this repo): ${decisions.templateUpdates.length ? '' : 'none.'}`,
    ...decisions.templateUpdates.map((t) => `  - \`${cell(t.path)}\`: ${cell(t.feature)} (${cell(t.why)})`));
  if (config.length) {
    L.push('', '<details><summary>CONFIG lines that differ from the answers</summary>', '',
      'The repo keeps its own CONFIG block: `-` is the line the repo keeps, `+` is the value from the answers.', '',
      ...config.map((c) => `- \`${c.path}\`: \`${c.line}\``), '', '</details>');
  }
  if (changed.length) {
    L.push('', '<details><summary>Per-file decisions</summary>', '',
      '| File | Decision | What moved in | Project text kept | Dropped |', '| --- | --- | --- | --- | --- |');
    for (const c of changed) {
      const d = dec.get(c.path);
      L.push(`| \`${c.path}\` | ${d.decision} | ${cell(d.added)} | ${cell(d.kept)} | ${cell(d.dropped)} |`);
    }
    L.push('', '</details>');
  }
  L.push('');
  return L.join('\n');
}

const INSTALL_TIMEOUT_MS = 20 * 60 * 1000;

/**
 * Runs the install step of the answers (`stack.installCmd`) in the worktree, as auto-pipeline.sh does,
 * so that the project's git hooks find their tools (for example husky's `.husky/_/`).
 * It does nothing when `installCmd` is empty or the worktree has no `stack.manifest` (default `package.json`).
 * It throws when the tool is not on PATH or the install fails.
 */
export function installDeps(repo, wt, params) {
  const argv = String(params?.stack?.installCmd ?? '').trim().split(/\s+/).filter(Boolean);
  const manifest = String(params?.stack?.manifest || 'package.json');
  if (!argv.length || !existsSync(path.join(wt, manifest))) return;
  writeStatus(repo, { step: 'install' });
  const r = run(argv[0], argv.slice(1), wt, { timeout: INSTALL_TIMEOUT_MS });
  if (r.status === null && /ENOENT/.test(r.stderr)) throw new Error(`${argv[0]} is not on PATH (stack.installCmd in .claude/bootstrap.json)`);
  if (r.status !== 0) throw new Error(`the install step \`${argv.join(' ')}\` failed: ${(r.stderr || r.stdout || 'timed out').trim().split('\n').slice(-5).join(' ')}`);
}

/** The repo checks that the upgrade run starts, in this order. Only check commands: `stack.commands.lint` fixes files. */
export const REPO_CHECKS = ['lintCheck', 'typecheck'];
const CHECK_TIMEOUT_MS = 10 * 60 * 1000;
const CHECK_TAIL_LINES = 40;
// one long line (a JSON reporter, a minified stack) must not push the PR body over GitHub's 65536 characters
const CHECK_TAIL_CHARS = 4000;
const CHECK_OUTPUT_MAX = 1024 * 1024;

/**
 * Gives the last 40 lines (at most 4000 characters) of a check output with no local paths and no secrets:
 * the worktree path (also its realpathSync() form) becomes `<worktree>`, the home folder becomes `<home>`,
 * then redactText() and the secret names and token forms that it does not catch (`GITHUB_TOKEN=…`, `"password": "…"`, `ghp_…`, `sk-…`).
 */
export function checkTail(text, wt) {
  let s = String(text ?? '');
  let real = wt;
  try { real = realpathSync(wt); } catch {}
  // the longest path first: the worktree usually lies in the home folder
  const swaps = [[wt, '<worktree>'], [real, '<worktree>'], [os.homedir(), '<home>']]
    .filter(([p]) => p && p !== '/').sort((a, b) => b[0].length - a[0].length);
  for (const [p, to] of swaps) s = s.split(p).join(to);
  // a window of twice the limit before the redaction: the patterns of redactText() take square time on one
  // long line, and the second cut below drops the start of the window, where a secret may be cut in half
  const lines = s.replace(/\s+$/, '').split('\n').slice(-CHECK_TAIL_LINES).join('\n');
  let win = lines.slice(-2 * CHECK_TAIL_CHARS);
  // a window cut can leave half a secret at its start, which no pattern catches, and the redaction can make the
  // text short enough that the cut below keeps it: drop the cut first line, or on one long line the first two words
  if (win.length < lines.length) win = win.includes('\n') ? win.replace(/^[^\n]*\n/, '') : win.replace(/^\S*\s+\S*/, '');
  const tail = redactText(win)
    // a quoted field name, as in JSON or YAML output: "password": "…", 'api_key': '…'
    .replace(/(["'])([\w.-]*(?:token|key|secret|password|passwd)[\w.-]*)\1(\s*[:=]\s*)(["'])(?:(?!\4)[^\n])*\4/gi, '$1$2$1$3$4<redacted>$4')
    .replace(/\b([A-Za-z0-9]+_)*(TOKEN|KEY|SECRET|PASSWORD|PASSWD)(_[A-Za-z0-9]+)*([=:] *)(?!<redacted>)\S+/gi, (m, _a, _b, _c, sep) => m.slice(0, m.indexOf(sep) + sep.length) + '<redacted>')
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|sk-[A-Za-z0-9_-]{16,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16})\b/g, '<redacted>');
  // cut after the redaction, so that a cut never leaves half a secret that the patterns miss
  return tail.length > CHECK_TAIL_CHARS ? `…${tail.slice(-CHECK_TAIL_CHARS)}` : tail;
}

/** The time that a check gets to close its output after its process stopped (a process outside the group can hold the pipe). */
const CHECK_CLOSE_GRACE_MS = 5000;

/** Runs one check command in its own process group and gives `{ started, ok, timedOut, output, error }`. A timeout kills the whole group. */
function runCheck(argv, wt, timeoutMs) {
  return new Promise((resolve) => {
    let output = '', timedOut = false, done = false, exitCode = null, grace = null;
    const keep = (b) => { output = (output + b).slice(-CHECK_OUTPUT_MAX); };
    let child;
    // spawn() throws (no 'error' event) for some exec errors, such as ENOEXEC or ENOTDIR: that is "could not start" too
    try { child = spawn(argv[0], argv.slice(1), { cwd: wt, shell: false, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { resolve({ started: false, ok: false, timedOut: false, output: '', error: e.message }); return; }
    const killGroup = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} };
    const end = (r) => {
      if (done) return;
      done = true; clearTimeout(timer); clearTimeout(grace);
      child.stdout?.destroy(); child.stderr?.destroy();
      resolve(r);
    };
    const finish = () => end({ started: true, ok: !timedOut && exitCode === 0, timedOut, output, error: null });
    // a process that left the group (setsid) can hold the output pipe open: the run does not wait for it
    const waitClose = () => { clearTimeout(grace); grace = setTimeout(finish, CHECK_CLOSE_GRACE_MS); };
    const timer = setTimeout(() => { timedOut = true; killGroup(); waitClose(); }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', (e) => end({ started: false, ok: false, timedOut: false, output: '', error: e.code === 'ENOENT' ? `${argv[0]} is not on PATH` : e.message }));
    // a child process that the check left (it holds the output pipe open) stops with the group;
    // after the exit the time limit no longer applies
    child.on('exit', (code) => { exitCode = code; clearTimeout(timer); killGroup(); waitClose(); });
    child.on('close', (code) => { if (code !== null || exitCode === null) exitCode = code; finish(); });
  });
}

/**
 * Runs the repo's lint check and type check (`stack.commands.lintCheck`, `stack.commands.typecheck`
 * of the answers) in the worktree, one after the other, with no shell. An empty command, or one with
 * a placeholder such as `<file>`, is skipped. Each check has a time limit of 10 minutes
 * (`BOOTSTRAP_UPGRADE_CHECK_TIMEOUT_MS` changes it).
 * Gives `[{ id, cmd, ran, started, ok, timedOut, tail, digest, note }]`: `ran` is false for a skipped check,
 * `started` is false when the command could not start, and `note` says why. `digest` is the SHA-256 of the
 * whole kept output (at most 1 MB), so a change above the tail is seen too.
 */
export async function repoChecks(wt, params) {
  const timeoutMs = Number(process.env.BOOTSTRAP_UPGRADE_CHECK_TIMEOUT_MS) > 0 ? Number(process.env.BOOTSTRAP_UPGRADE_CHECK_TIMEOUT_MS) : CHECK_TIMEOUT_MS;
  const out = [];
  for (const id of REPO_CHECKS) {
    const cmd = String(params?.stack?.commands?.[id] ?? '').trim();
    const argv = cmd.split(/\s+/).filter(Boolean);
    const base = { id, cmd, ran: false, started: false, ok: false, timedOut: false, tail: '', digest: '', note: null };
    if (!argv.length) { out.push({ ...base, note: 'no command' }); continue; }
    if (/<[a-z-]+>/.test(cmd)) { out.push({ ...base, note: 'the command has a placeholder' }); continue; }
    const r = await runCheck(argv, wt, timeoutMs);
    out.push({ ...base, ran: true, started: r.started, ok: r.ok, timedOut: r.timedOut,
      tail: r.started ? checkTail(r.output, wt) : '', digest: r.started ? createHash('sha256').update(r.output).digest('hex') : '', note: r.started ? (r.timedOut ? 'timed out' : null) : redactText(r.error) });
  }
  return out;
}

/**
 * Compares the repo checks before and after the apply. Gives `{ newFailing, alreadyFailing, couldNotStart, passed, skipped }`,
 * each a list of the after results. A new failure is a check that started after the apply and failed, and that did not
 * fail before the apply (it passed, or it could not start, so nobody saw it fail). `alreadyFailing` items get `changed`:
 * the whole output after the apply (its `digest`, else its tail) differs from the output before.
 */
export function compareChecks(before, after) {
  const res = { newFailing: [], alreadyFailing: [], couldNotStart: [], passed: [], skipped: [] };
  for (const a of after || []) {
    const b = (before || []).find((x) => x.id === a.id) || null;
    if (!a.ran) res.skipped.push(a);
    else if (!a.started) res.couldNotStart.push(a);
    else if (a.ok) res.passed.push(a);
    else if (b && b.started && !b.ok) res.alreadyFailing.push({ ...a, changed: a.digest && b.digest ? a.digest !== b.digest : a.tail !== b.tail });
    else res.newFailing.push(a);
  }
  return res;
}

/** The steps render, Claude, install, checks, verify, apply, verify, checks, commit. Gives the exit code. */
async function upgradeInWorktree(ctx, opt) {
  const { repo, wt, branch, hash, slug } = ctx;
  let committed = false, ok = false;
  let workDir = null, runDir = null, claudeRan = false;
  // the run folder stays once Claude ran in it: a continued session finds the files it saw
  const cleanDirs = () => {
    for (const d of [workDir, claudeRan ? null : runDir]) if (d) rmSync(d, { recursive: true, force: true });
  };
  try {
    writeStatus(repo, { step: 'render' });
    workDir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-upgrade-work-')));
    runDir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-upgrade-run-')));
    writeStatus(repo, { runDir });
    const rendered = JSON.parse(must(process.execPath, [RENDER, wt, '--upgrade', '--json', '--stage', path.join(workDir, 'stage')], wt));
    const files = rendered.files;
    // owner values the answers lack: their part renders off, and the PR asks for them
    const pending = Array.isArray(rendered.pending) ? rendered.pending : [];
    const changed = files.filter((f) => f.status === 'changed').map((f, i) => ({ ...f, n: i + 1 }));
    const todo = files.filter((f) => ['changed', 'new', 'merge'].includes(f.status));
    // the files of a retired module: the run deletes them, also when the project changed them
    const retired = files.filter((f) => f.status === 'orphan' && f.retired).map((f) => f.path);
    // ctx.params is the bootstrap.json of the main checkout: an old module key there is work too (the apply drops it)
    const retiredKey = Object.keys(RETIRED_MODULES).some((m) => Object.hasOwn(ctx.params.modules || {}, m));
    // check each retired path on its own, not only the render rows: the run never deletes through a symlink
    const retiredLinked = symlinkedPath(wt, retiredPresent(wt));
    if (retiredLinked) throw new Error(`${retiredLinked} is a symlink or lies under one: the upgrade does not delete through a symlink; delete this file by hand`);
    if (!todo.length && !retired.length && !retiredKey && ctx.saved === hash) {
      dropWorktree(repo, wt, branch);
      // no wave line: no Claude session looked at the repo, so this run knows nothing new about its
      // features. An `of: 0` line would hide the updates that an earlier run of this wave found.
      writeStatus(repo, { state: 'same', error: null, endedAt: now() });
      ok = true;
      console.log('nothing to upgrade');
      return 0;
    }
    const leftOutBefore = readLeftOut(wt);
    const linked = symlinkedPath(wt, todo.map((f) => f.path));
    if (linked) throw new Error(`${linked} is a symlink or lies under one: the upgrade does not write through a symlink; upgrade this file by hand`);

    let decisions = { files: [], templateUpdates: [], questions: [] };
    if (changed.length) {
      writeStatus(repo, { step: 'claude' });
      for (const sub of ['current', 'stage', 'refs']) mkdirSync(path.join(runDir, sub));
      for (const c of changed) {
        copyFileSync(path.join(wt, c.path), path.join(runDir, 'current', String(c.n)));
        copyFileSync(path.join(workDir, 'stage', c.path), path.join(runDir, 'stage', String(c.n)));
      }
      for (const r of ['unattended.md', 'lessons.md']) copyFileSync(path.join(SKILL_DIR, 'references', r), path.join(runDir, 'refs', r));
      const task = {
        // for a continued session: the run has ended by then, and the status file names the worktree, branch and PR
        repo, status: statusFile(repo),
        changed: changed.map((c) => ({ n: c.n, path: c.path, current: `current/${c.n}`, stage: `stage/${c.n}`, merged: `merged/${c.n}`, note: c.note || '', diff: c.diff || [] })),
        // the run deletes the files of a retired module itself: they are no orphan question
        orphans: files.filter((f) => f.status === 'orphan' && !f.retired).map((f) => f.path),
        // the PR asks for these values itself: the session keeps their part off (unattended.md)
        pending: pending.map(({ key, part }) => ({ key, part })),
        // the features that earlier upgrades left out on purpose: a feature still left out keeps its text
        leftOutBefore: leftOutBefore.map((x) => x.text),
      };
      writeFileSync(path.join(runDir, 'task.json'), JSON.stringify(task, null, 2) + '\n');
      const before = must('git', ['-C', wt, 'status', '--porcelain', '--ignored'], wt);
      claudeRan = true;
      await runClaude(repo, runDir, hash);
      const after = must('git', ['-C', wt, 'status', '--porcelain', '--ignored'], wt);
      if (after !== before) throw new Error('the Claude session changed the worktree: it may write only in the run folder');
      writeStatus(repo, { step: 'apply' });
      decisions = checkDecisions(runDir, changed);
    }

    const dec = new Map(decisions.files.map((f) => [f.path, f.decision]));
    const list = [...files.filter((f) => f.status === 'new' || f.status === 'merge').map((f) => f.path),
      ...changed.filter((c) => dec.get(c.path) === 'replace').map((c) => c.path)];
    const merged = changed.filter((c) => dec.get(c.path) === 'merge');
    // the install and the checks run only when the apply can write a file (a new, replaced or
    // merged file, or bootstrap.json): a keep of every file ends with no install
    let checksBefore = null;
    const runChecks = async () => { installDeps(repo, wt, ctx.params); writeStatus(repo, { step: 'checks' }); return repoChecks(wt, ctx.params); };
    // a merge whose text equals the repo file writes nothing
    const mergeWrites = merged.some((c) => !readFileSync(path.join(runDir, 'merged', String(c.n))).equals(readFileSync(path.join(wt, c.path))));
    // render.mjs --apply writes bootstrap.json as JSON.stringify(params, null, 2): a new hash or another layout is a write
    let paramsWrites = ctx.saved !== hash;
    try {
      const text = readFileSync(path.join(wt, '.claude', 'bootstrap.json'), 'utf8');
      paramsWrites ||= JSON.stringify(JSON.parse(text), null, 2) + '\n' !== text;
    } catch { paramsWrites = true; }
    // the apply removes a retired module key from bootstrap.json
    paramsWrites ||= retiredKey;
    // the apply saves a missing rules.enabledMcpServers from the list of .claude/settings.json
    if (!paramsWrites && ctx.params.rules && ctx.params.rules.enabledMcpServers === undefined) {
      try { paramsWrites = mcpServersFromRepo(wt) !== null; } catch { paramsWrites = true; }
    }
    if (list.length || mergeWrites || paramsWrites || retired.length) checksBefore = await runChecks();

    // verify.mjs before the apply runs after the install, as the run after the apply does:
    // a file that the install writes is then in both runs, and cannot show as a new failure
    writeStatus(repo, { step: 'verify' });
    const failedBefore = verifyFailed(wt);

    writeStatus(repo, { step: 'apply' });
    must(process.execPath, [RENDER, wt, '--upgrade', '--stage', path.join(workDir, 'stage-apply'), '--apply', list.length ? list.join(',') : 'new'], wt);
    for (const c of merged) {
      const dest = path.join(wt, c.path);
      copyFileSync(path.join(runDir, 'merged', String(c.n)), dest);
      if (isExecutable(c.path)) chmodSync(dest, 0o755);
    }
    if (retired.length) {
      // git rm stages the delete of a tracked file; rmSync removes a file that git does not track
      must('git', ['-C', wt, 'rm', '-q', '--ignore-unmatch', '--', ...retired], wt);
      for (const p of retired) rmSync(path.join(wt, p), { force: true });
    }

    // only a Claude session decides what is left out: without one, the saved list stays as it is
    const leftOutPaths = [];
    if (changed.length) {
      const { next } = splitLeftOut(decisions.impact.leftOut, leftOutBefore, hash);
      const file = path.join(wt, LEFT_OUT_FILE);
      if (next.length || existsSync(file)) {
        if (symlinkedPath(wt, [LEFT_OUT_FILE])) throw new Error(`${LEFT_OUT_FILE} is a symlink or lies under one: the upgrade does not write through a symlink`);
        writeFileSync(file, JSON.stringify({ leftOut: next }, null, 2) + '\n');
        leftOutPaths.push(LEFT_OUT_FILE);
      }
    }

    writeStatus(repo, { step: 'verify' });
    const failedAfter = verifyFailed(wt);
    const broken = failedAfter.filter((id) => !failedBefore.includes(id));
    if (broken.length) throw new Error(`verify.mjs fails after the upgrade: ${broken.join(', ')}`);
    const alreadyFailing = failedAfter.filter((id) => failedBefore.includes(id));

    writeStatus(repo, { step: 'commit' });
    must('git', ['-C', wt, 'add', '--', ...list, ...merged.map((c) => c.path), ...leftOutPaths, '.claude/bootstrap.json'], wt);
    if (git(wt, 'diff', '--cached', '--quiet').status === 0) {
      dropWorktree(repo, wt, branch);
      // no commit, so nothing to throw away: the lines go to the wave right away
      appendSafe(ctx.templatesHash, waveLines(ctx, decisions.templateUpdates, now()));
      writeStatus(repo, { state: 'same', error: null, endedAt: now() });
      ok = true;
      console.log('nothing to commit: the upgrade changes no file');
      return 0;
    }
    // not expected: the apply wrote a file although no file was to be written; with no run before
    // the apply, a failing check counts as new
    if (!checksBefore) { installDeps(repo, wt, ctx.params); checksBefore = []; }
    writeStatus(repo, { step: 'checks' });
    const checksAfter = await repoChecks(wt, ctx.params);
    writeFileSync(bodyFile(repo, hash), prBody({ hash, slug, files, changed, decisions, alreadyFailing, replaces: ctx.replaces, oldPrs: ctx.oldPrs,
      checks: { before: checksBefore, after: checksAfter }, pending, chat: claudeRan, leftOutBefore }));
    writeStatus(repo, { step: 'commit' });
    // the wave lines wait in the saved file until the commit exists (flushWave())
    const runAt = now();
    const saved = { runId: ctx.runId, runAt, templatesHash: ctx.templatesHash, branch, lines: waveLines(ctx, decisions.templateUpdates, runAt) };
    writeFileSync(updatesFile(repo, hash), JSON.stringify(saved, null, 2) + '\n');
    must('git', ['-C', wt, 'commit', '-m', `${PR_TITLE} (${hash})`], wt);
    committed = true;
    try {
      const commit = must('git', ['-C', wt, 'rev-parse', 'HEAD'], wt).trim();
      writeFileSync(updatesFile(repo, hash), JSON.stringify({ ...saved, commit }, null, 2) + '\n');
    } catch (e) { console.error('upgrade-run: the commit SHA could not be saved: ' + redactError(e.message)); }
    flushWave(repo);
    if (opt.noPush) {
      writeStatus(repo, { state: 'committed', error: null, endedAt: now() });
      ok = true;
      console.log(`committed on ${branch} in ${wt}`);
      return 0;
    }
    const code = publish(ctx, true);
    ok = true;
    return code;
  } catch (e) {
    // after the commit the worktree stays for a retry, and the run folder is of no more use
    if (committed) throw e;
    // the lines of thrown-away work never reach the wave
    rmSync(updatesFile(repo, hash), { force: true });
    // a failed cleanup must not hide the real error
    try { dropWorktree(repo, wt, branch); } catch {}
    throw new Error(`${runDir ? runDir + ': ' : ''}${e.message}`);
  } finally {
    if (ok || committed) cleanDirs();
    else if (workDir) rmSync(workDir, { recursive: true, force: true });
  }
}

/** The whole run after the lock is taken. Gives the exit code. */
async function upgrade(repo, opt) {
  const startedAt = now();
  // the PR of the last run, kept across failed runs: a PR for a newer hash names it in its body
  let replaces = null, session = null;
  try {
    const prev = JSON.parse(readFileSync(statusFile(repo), 'utf8'));
    // a retry that only pushes or opens the PR has no Claude session of its own: the report names the earlier one
    const q = prev.session;
    if (q && typeof q.id === 'string' && typeof q.runDir === 'string' && typeof q.hash === 'string') session = { id: q.id, runDir: q.runDir, hash: q.hash };
    const p = prev.state === 'pr' && prev.pr ? { number: prev.pr.number, hash: prev.hash } : prev.replaces;
    if (p && Number.isInteger(p.number) && typeof p.hash === 'string') replaces = { number: p.number, hash: p.hash };
  } catch {}
  writeStatus(repo, { state: 'running', step: 'prepare', hash: null, base: null, branch: null, worktree: null, runDir: null,
    pid: process.pid, pr: null, error: null, startedAt, endedAt: null, replaces, session }, true);
  try {
    // the wave key (the same for every project on these templates) and the id of this run's wave lines
    const tHash = templatesHash(), runId = randomUUID();
    writeStatus(repo, { templatesHash: tHash, runId });
    const paramsFile = path.join(repo, '.claude', 'bootstrap.json');
    let paramsText, params;
    try { paramsText = readFileSync(paramsFile, 'utf8'); params = JSON.parse(paramsText); }
    catch (e) { throw new Error(`cannot read .claude/bootstrap.json: ${e.message}`); }
    const base = baseBranch(params);
    // a name that starts with "-" would reach git as an option
    if (base.startsWith('-')) throw new Error(`git.base "${base}" is not a branch name`);
    writeStatus(repo, { base });
    must('git', ['-C', repo, 'fetch', 'origin', base], repo);
    const baseSha = must('git', ['-C', repo, 'rev-parse', '--verify', `origin/${base}^{commit}`], repo).trim();
    // before every resume branch: the lines of an earlier committed run reach the wave
    flushWave(repo);
    const remoteParams = git(repo, 'show', `${baseSha}:.claude/bootstrap.json`);
    if (remoteParams.status !== 0 || remoteParams.stdout !== paramsText)
      throw new Error(`.claude/bootstrap.json differs from origin/${base}: push or pull .claude/bootstrap.json first`);

    must('git', ['-C', repo, 'worktree', 'prune'], repo);
    const wtDir = path.join(path.dirname(repo), 'worktrees', path.basename(repo));
    mkdirSync(wtDir, { recursive: true });
    const pending = path.join(wtDir, `bootstrap-upgrade-pending-${process.pid}-${Date.parse(startedAt)}`);
    if (existsSync(pending)) throw new Error(`the folder ${pending} exists: look at it and remove it by hand`);
    must('git', ['-C', repo, 'worktree', 'add', '--detach', pending, baseSha], repo);
    let status;
    try { status = JSON.parse(must(process.execPath, [RENDER, pending, '--status'], pending)); }
    finally { git(repo, 'worktree', 'remove', '--force', pending); }
    const hash = status.hash;
    if (!/^[0-9a-f]{16}$/.test(String(hash))) throw new Error('render.mjs --status gave no hash');
    const slug = `bootstrap-upgrade-${hash}`, branch = `auto/${slug}`, wt = path.join(wtDir, slug);
    // oldPrs: the open upgrade PRs for other hashes (null with --no-push: the run does not ask GitHub)
    const ctx = { repo, params, base, baseSha, hash, slug, branch, wt, saved: status.saved, replaces, oldPrs: null,
      templatesHash: tHash, runId, names: projectNames(repo, params) };
    writeStatus(repo, { hash, branch, worktree: wt });

    const remoteSha = remoteBranchSha(repo, branch);
    const hasLocal = localBranchExists(repo, branch);
    if (!opt.noPush) {
      const prs = branchPrs(repo, branch);
      const open = prs.find((p) => p.state === 'OPEN');
      ctx.oldPrs = oldUpgradePrs(repo, hash);
      if (open) return finishPr(ctx, { number: open.number, url: open.url }, `upgrade PR #${open.number} is already open: ${open.url}`);
      if (prs.length && (remoteSha || hasLocal)) {
        const rmWt = listedWorktrees(repo).includes(wt) ? `git worktree remove --force ${wt}, ` : '';
        throw new Error(`PR #${prs[0].number} for this hash was ${prs[0].state === 'MERGED' ? 'merged (git pull, then the upgrade is done)' : 'closed'}; to start again run: ${rmWt}git branch -D ${branch} and git push origin --delete ${branch}`);
      }
    }

    if (remoteSha) {
      must('git', ['-C', repo, 'fetch', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`], repo);
      ensureWorktree(repo, wt, branch, true);
      if (opt.noPush) { writeStatus(repo, { state: 'committed', error: null, endedAt: now() }); return 0; }
      checkBody(repo, hash);
      const local = must('git', ['-C', repo, 'rev-parse', branch], repo).trim();
      if (local === remoteSha) return publish(ctx, false);
      if (git(repo, 'merge-base', '--is-ancestor', remoteSha, branch).status === 0) return publish(ctx, true);
      throw new Error(`the local and remote branch differ: ${branch}`);
    }
    const ahead = hasLocal ? Number(must('git', ['-C', repo, 'rev-list', '--count', `${baseSha}..${branch}`], repo).trim()) : 0;
    if (ahead > 0) {
      ensureWorktree(repo, wt, branch, false);
      if (opt.noPush) { writeStatus(repo, { state: 'committed', error: null, endedAt: now() }); return 0; }
      checkBody(repo, hash);
      return publish(ctx, true);
    }
    if (hasLocal || existsSync(wt)) {
      const listed = listedWorktrees(repo).includes(wt);
      if (existsSync(wt) && !listed) throw new Error(`the folder ${wt} is not a worktree of this repo: look at it and remove it by hand`);
      if (listed) {
        const s = git(wt, 'status', '--porcelain', '--ignore-submodules=none');
        if (s.status !== 0 || s.stdout.trim()) throw new Error(`the worktree ${wt} has uncommitted changes: look at them, then run git worktree remove --force ${wt}`);
        must('git', ['-C', repo, 'worktree', 'remove', '--force', wt], repo);
      }
      if (localBranchExists(repo, branch)) must('git', ['-C', repo, 'branch', '-D', branch], repo);
    }
    // a fresh worktree: the saved lines of earlier, thrown-away work of this hash go
    rmSync(updatesFile(repo, hash), { force: true });
    must('git', ['-C', repo, 'worktree', 'add', '--no-track', '-b', branch, wt, baseSha], repo);
    return await upgradeInWorktree(ctx, opt);
  } catch (e) {
    writeStatus(repo, { state: 'failed', error: e.message, endedAt: now() });
    console.error('upgrade-run: ' + redactError(e.message));
    return 1;
  }
}

/** Gives the command that continues the Claude session of a run. The run folder can be gone (the OS cleans the temp folder): mkdir -p makes it again, and the session history is in ~/.claude/projects/. */
export const resumeCommand = (runDir, sessionId) => `mkdir -p '${runDir}' && cd '${runDir}' && claude --resume ${sessionId}`;

/** Writes the run report bootstrap-upgrade-<hash>.md from the status file and the saved PR body. It does nothing when the run has no hash yet. */
export function writeReport(repo) {
  const s = JSON.parse(readFileSync(statusFile(repo), 'utf8'));
  if (!/^[0-9a-f]{16}$/.test(String(s.hash))) return;
  const result = {
    pr: s.pr ? `draft PR [#${s.pr.number}](${s.pr.url})` : 'draft PR',
    committed: `committed on \`${s.branch}\`, not pushed`,
    same: 'nothing to upgrade',
    failed: `failed at step \`${s.step}\`: ${s.error || 'no reason given'}`,
  }[s.state] || `state \`${s.state}\``;
  const L = [`# Bootstrap upgrade of ${path.basename(repo)} (${s.hash})`, '',
    `- **Result**: ${result}`, `- **Branch**: \`${s.branch}\` from \`${s.base}\``, `- **Worktree**: \`${s.worktree}\``,
    `- **Log**: \`${logFile(repo)}\``, `- **Ended**: ${s.endedAt || now()}`, ''];
  L.push('## Continue the Claude session', '');
  const q = s.session && s.session.hash === s.hash ? s.session : null;
  if (q) {
    L.push('Ask the session why it decided something, or tell it what to change. It made the merge decisions in its run folder: `current/` (the repo files), `stage/` (the template files), `merged/` and `decisions.json`. The real files are in the worktree: to change the PR, tell it what to change: it edits the files there, commits and pushes to the PR. After an edit of `.claude/bootstrap.json`, run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs <worktree> --rehash` before that commit, or the dashboard shows "bootstrap update" again after the merge.', '',
      '```', resumeCommand(q.runDir, q.id), '```', '');
  } else L.push('No Claude session ran (no changed file to merge).', '');
  const body = bodyFile(repo, s.hash);
  if (existsSync(body)) L.push('## PR body', '', ...readFileSync(body, 'utf8').split('\n').slice(1).join('\n').replace(/^## /gm, '### ').split('\n'));
  writeFileSync(path.join(runsDir(repo), `bootstrap-upgrade-${s.hash}.md`), L.join('\n').trimEnd() + '\n');
}

/** The CLI. Gives the exit code; it never calls process.exit(). */
export async function main(argv) {
  const noPush = argv.includes('--no-push');
  const bad = argv.filter((a) => a.startsWith('--') && a !== '--no-push');
  const pos = argv.filter((a) => !a.startsWith('--'));
  if (bad.length || pos.length !== 1) { console.error('usage: node upgrade-run.mjs <repo> [--no-push]'); return 1; }
  let repo;
  try { repo = realpathSync(path.resolve(pos[0])); } catch { console.error(`upgrade-run: no folder ${pos[0]}`); return 1; }
  mkdirSync(runsDir(repo), { recursive: true });
  const lock = lockFile(repo);
  let fd;
  try { fd = openSync(lock, 'wx'); } catch (e) {
    if (e.code === 'EEXIST') { console.error(`upgrade-run: an upgrade run is already live, or a stale lock is left: ${lock}`); return 1; }
    throw e;
  }
  writeSync(fd, String(process.pid) + '\n');
  closeSync(fd);
  try {
    const code = await upgrade(repo, { noPush });
    try { writeReport(repo); } catch (e) { console.error('upgrade-run: no report: ' + redactError(e.message)); }
    return code;
  } finally {
    // remove only the own lock
    try { if (readFileSync(lock, 'utf8').trim() === String(process.pid)) unlinkSync(lock); } catch {}
  }
}

// realpath: the skill is usually called through the ~/.claude/skills symlink
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; },
    (e) => { console.error('upgrade-run: ' + redactError(e.message)); process.exitCode = 1; });
}
