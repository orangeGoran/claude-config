#!/usr/bin/env node
// handoff-pilot.mjs — measure verify + ship from a compacted session (arm A) and from a fresh
// session with a handoff file (arm B) against today's single long session (arm 0).
//
//   node scripts/handoff-pilot.mjs snapshot --repo <path> <slug> [--base <branch>] [--allow-large]
//   node scripts/handoff-pilot.mjs run-arm <0|A|B|C> --repo <path> <slug> [--offline]   (C: arm 0 on a copy, for the noise check)
//   node scripts/handoff-pilot.mjs drive <0|A|B|C> --repo <path> <slug> --attempt <arm>-<n> [--offline]   (run-arm starts it)
//   node scripts/handoff-pilot.mjs status --repo <path> <slug>
//   node scripts/handoff-pilot.mjs check-original --repo <path> <slug>
//   node scripts/handoff-pilot.mjs preflight-codex <worktree>
//   node scripts/handoff-pilot.mjs measure --repo <path> <slug>
//   node scripts/handoff-pilot.mjs compare --repo <path> [--repo <path> ...]
//   node scripts/handoff-pilot.mjs cleanup --repo <path> <slug> [--arm A|B|C | --all]
//   node scripts/handoff-pilot.mjs night --repo <path> <plan-file> [--offline]   (launch → pause → snapshot → A → B → 0 → measure)
//
// <path> is the main checkout of the repo (default: the current folder). Every file goes to
// <repo>/.plans/auto-runs/pilot/<slug>/ with mode 600; no command prints the contents of a file.
// Exit codes: 0 done, 1 refused or a check failed, 2 usage or an error.
// Environment: PILOT_GH_READONLY_TOKEN (arms A and B, and arm 0 with --offline);
// HANDOFF_PILOT_MAX_BYTES (the size limit of the files outside the skip list, default 2 GB);
// HOME (the transcripts are in ~/.claude/projects).
//
// Plan: .plans/20261204-001650-handoff-pilot.md. Only Node built-ins and the system git and tar.
import {
  readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync, lstatSync, readlinkSync,
  symlinkSync, unlinkSync, cpSync, statSync, realpathSync, openSync, constants as FS,
} from 'node:fs';
import { execFileSync, spawnSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';

export const SKIP_NAMES = ['node_modules', '.pnpm-store', 'dist', '.next', 'coverage'];
export const PAUSE_STATUS = 'BLOCKED: pilot pause before verify';
export const CUT_STATUS = 'BLOCKED: pilot cut before ship';
export const CHECKED_STATUS = 'BLOCKED: pilot ship checked';
export const END_LINE = 'ship: checks done';
export const NO_PUSH_URL = 'no-push://pilot';
const DEFAULT_MAX_BYTES = 2 * 1024 ** 3;
const SELF = fileURLToPath(import.meta.url);

// ---- small helpers ------------------------------------------------------------------------

/** Runs git in the folder cwd with no shell. Returns the output as a Buffer. */
export function gitBuf(args, cwd) {
  return execFileSync('git', args, { cwd, maxBuffer: 1024 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
/** Runs git in the folder cwd with no shell. Returns the output text without its last newline. */
export function git(args, cwd) {
  return gitBuf(args, cwd).toString('utf8').replace(/\r?\n$/, '');
}
const tryGit = (args, cwd) => { try { return git(args, cwd); } catch { return null; } };
const lines0 = (buf) => buf.toString('utf8').split('\0').filter(Boolean);
/** Returns the sha256 hex of a Buffer or a text. */
export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const nowIso = () => new Date().toISOString();
const writePrivate = (file, data) => { mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); writeFileSync(file, data, { mode: 0o600 }); };
const readText = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
const isUnder = (p, root) => p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);

/** Returns the transcript folder of a working directory (the rule of session_dir in auto-pipeline.sh). */
export function sessionDir(home, workdir) {
  return path.join(home, '.claude', 'projects', workdir.replace(/[^a-zA-Z0-9]/g, '-'));
}

/** Returns the value of a `- **<key>**: <value>` line of a report (backticks removed), or null. */
export function reportField(text, key) {
  const m = String(text || '').match(new RegExp(`^- \\*\\*${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\*\\*: *(.*)$`, 'm'));
  return m ? m[1].replace(/`/g, '').trim() : null;
}
/** Returns the text after `## Status:` of a report, or null. */
export function reportStatus(text) {
  const m = String(text || '').match(/^## Status: *(.*)$/m);
  return m ? m[1].trim() : null;
}
/** Sets `- **<key>**: <value>` right after the Mode line (the rule of set_report_line), and drops an older copy. */
export function setReportLine(text, key, value) {
  const pre = `- **${key}**:`;
  const out = [];
  let done = false;
  for (const l of text.split('\n')) {
    if (l.startsWith(pre)) { if (!done) { out.push(`${pre} ${value}`); done = true; } continue; }
    out.push(l);
    if (!done && /^- \*\*Mode\*\*:/.test(l)) { out.push(`${pre} ${value}`); done = true; }
  }
  return out.join('\n');
}

/** Returns the attempt copy of a report: the branch, worktree, log and pilot attempt lines replaced. */
export function attemptReport(text, { branch, worktree, log, attempt }) {
  let t = text
    .replace(/^- \*\*Branch\*\*:.*$/m, `- **Branch**: \`${branch}\``)
    .replace(/^- \*\*Worktree\*\*:.*$/m, `- **Worktree**: \`${worktree}\``)
    .replace(/^- \*\*Log\*\*:.*$/m, `- **Log**: \`${log}\``);
  t = setReportLine(t, 'Pilot attempt', attempt);
  return t;
}

/** Returns the base branch: --base, else BASE_BRANCH of the repo's auto-pipeline.sh, else main. */
function baseBranch(repo, given) {
  if (given) return given.replace(/^origin\//, '');
  const src = readText(path.join(repo, '.claude/scripts/auto-pipeline.sh')) || '';
  const m = src.match(/^BASE_BRANCH="([^"@]+)"$/m);
  return m ? m[1] : 'main';
}

/** Returns the paths of one pilot run. */
export function pathsOf(repo, slug) {
  const runs = path.join(repo, '.plans', 'auto-runs');
  const dir = path.join(runs, 'pilot', slug);
  return {
    repo, slug, runs, dir,
    state: path.join(dir, 'state.json'),
    snapshot: path.join(dir, 'snapshot'),
    report: path.join(runs, `${slug}.md`),
    handoff: path.join(runs, `${slug}-handoff.md`),
    worktrees: path.join(path.dirname(repo), 'worktrees', path.basename(repo)),
  };
}

/** Reads state.json, or returns null. */
export function readState(p) {
  const t = readText(p.state);
  return t ? JSON.parse(t) : null;
}
function saveState(p, s) { writePrivate(p.state, JSON.stringify(s, null, 2) + '\n'); }

/** Returns the suite-mark files of a report: { '-suite-<suite>.json': abs path }. */
export function markFiles(reportDir, slug) {
  const out = {};
  let names = [];
  try { names = readdirSync(reportDir); } catch { return out; }
  for (const n of names.sort()) {
    if (!n.startsWith(`${slug}-suite-`)) continue;
    const rest = n.slice(slug.length);
    if (/^-suite-[a-z0-9]+\.json$/.test(rest)) out[rest] = path.join(reportDir, n);
  }
  return out;
}

// ---- manifest -----------------------------------------------------------------------------

/** Returns the index entries of the submodules: [{ path, gitlink }]. */
function submodulesOf(dir) {
  return lines0(gitBuf(['ls-files', '-s', '-z'], dir)).filter((l) => l.startsWith('160000 '))
    .map((l) => ({ path: l.slice(l.indexOf('\t') + 1), gitlink: l.split(' ')[1] }));
}
/** Returns the HEAD of an initialized submodule folder, or null. */
function subHead(abs) {
  const top = tryGit(['rev-parse', '--show-toplevel'], abs);
  if (!top || realpathSync(top) !== realpathSync(abs)) return null;
  return tryGit(['rev-parse', 'HEAD'], abs);
}
/** Returns the first skip-list folder of a relative path (the path up to that name), or null. */
export function skipRoot(rel) {
  const parts = rel.replace(/\/+$/, '').split('/');
  const i = parts.findIndex((x) => SKIP_NAMES.includes(x));
  return i < 0 ? null : parts.slice(0, i + 1).join('/');
}
function walk(abs, rel, cb) {
  let st;
  try { st = lstatSync(abs); } catch { return; }
  if (st.isDirectory()) {
    for (const n of readdirSync(abs).sort()) { if (n !== '.git') walk(path.join(abs, n), rel ? `${rel}/${n}` : n, cb); }
  } else cb(rel, abs, st);
}

/**
 * Returns the untracked and ignored files of a repo folder outside the skip list, and the
 * skip-list folders, relative to dir: { files: [rel], skip: [rel] }.
 */
export function extrasOf(dir) {
  const files = new Set(), skip = new Set();
  const add = (rel) => {
    const s = skipRoot(rel);
    if (s) { skip.add(s); return; }
    if (rel.endsWith('/')) walk(path.join(dir, rel), rel.replace(/\/+$/, ''), (r) => { const s2 = skipRoot(r); if (s2) skip.add(s2); else files.add(r); });
    else files.add(rel);
  };
  for (const r of lines0(gitBuf(['ls-files', '--others', '--exclude-standard', '-z'], dir))) add(r);
  for (const r of lines0(gitBuf(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'], dir))) add(r);
  return { files: [...files].sort(), skip: [...skip].sort() };
}

/** Returns all extras of a worktree and its initialized submodules, relative to the worktree. */
function allExtras(wt) {
  const out = extrasOf(wt);
  for (const s of submodulesOf(wt)) {
    const abs = path.join(wt, s.path);
    if (!subHead(abs)) continue;
    const e = extrasOf(abs);
    out.files.push(...e.files.map((f) => `${s.path}/${f}`));
    out.skip.push(...e.skip.map((f) => `${s.path}/${f}`));
  }
  return out;
}

/**
 * Classifies a symlink of the tree rooted at root. Returns { class, target }: `rewritten` (an
 * absolute target inside root; the target is written as <wt>/<relative>), `inside` (a relative
 * target inside root), `outside` (a target outside root that exists) or `dangling`.
 */
export function classifyLink(linkAbs, target, roots) {
  const resolved = path.isAbsolute(target) ? path.normalize(target) : path.resolve(path.dirname(linkAbs), target);
  const root = roots.find((r) => isUnder(resolved, r));
  if (root && path.isAbsolute(target)) return { class: 'rewritten', target: `<wt>/${path.relative(root, resolved)}` };
  if (root) return { class: 'inside', target };
  return { class: existsSync(resolved) ? 'outside' : 'dangling', target };
}
const rootsOf = (wt) => { const r = [path.resolve(wt)]; try { const real = realpathSync(wt); if (!r.includes(real)) r.push(real); } catch { /* missing */ } return r; };

/** Returns the suite-mark check result of each suite: valid (exit 0), changed (1), none (2) or no script. */
function suiteResults(wt, report, slug) {
  const out = {};
  const script = path.join(wt, '.claude/scripts/suite-mark.mjs');
  for (const key of Object.keys(markFiles(path.dirname(report), slug))) {
    const suite = key.match(/^-suite-([a-z0-9]+)\.json$/)[1];
    if (!existsSync(script)) { out[suite] = 'no script'; continue; }
    const r = spawnSync(process.execPath, [script, 'check', suite, '--report', report], { cwd: wt, encoding: 'utf8' });
    out[suite] = r.status === 0 ? 'valid' : r.status === 1 ? 'changed' : 'none';
  }
  return out;
}

/**
 * Builds the manifest of a worktree and its report files: the head and the staged and unstaged
 * diff hashes per repo and submodule, a hash per extra file, count and size per skip-list folder,
 * each symlink with its class, the hashes of the report, the handoff file and each suite mark,
 * and the suite-mark check result per suite.
 */
export function buildManifest(wt, { report, handoff, slug }) {
  const m = { v: 1, repos: {}, submodules: {}, extra: {}, skip: {}, links: {}, files: {}, suites: {} };
  const repoEntry = (dir) => ({
    head: git(['rev-parse', 'HEAD'], dir),
    staged: sha256(gitBuf(['diff', '--cached', '--binary', '--ignore-submodules=all'], dir)),
    unstaged: sha256(gitBuf(['diff', '--binary', '--ignore-submodules=all'], dir)),
  });
  m.repos['.'] = repoEntry(wt);
  for (const s of submodulesOf(wt)) {
    const abs = path.join(wt, s.path);
    const head = subHead(abs);
    m.submodules[s.path] = { gitlink: s.gitlink, head };
    if (head) m.repos[s.path] = repoEntry(abs);
  }
  const roots = rootsOf(wt);
  const linkOf = (rel, abs) => {
    const c = classifyLink(abs, readlinkSync(abs), roots);
    m.links[rel] = c;
    return `link:${c.class}:${c.target}`;
  };
  const ex = allExtras(wt);
  for (const rel of ex.files) {
    const abs = path.join(wt, rel);
    let st;
    try { st = lstatSync(abs); } catch { continue; }
    if (st.isSymbolicLink()) m.extra[rel] = linkOf(rel, abs);
    else if (st.isFile()) m.extra[rel] = `${st.mode & 0o100 ? '755' : '644'}:${sha256(readFileSync(abs))}`;
  }
  for (const rel of ex.skip) {
    let files = 0, bytes = 0;
    walk(path.join(wt, rel), rel, (r, abs, st) => {
      files++;
      // a rewritten link has another length: its bytes are not counted, its target is in links
      if (st.isSymbolicLink()) linkOf(r, abs); else bytes += st.size;
    });
    m.skip[rel] = { files, bytes };
  }
  const hashOf = (f) => { const t = f && existsSync(f) ? readFileSync(f) : null; return t ? sha256(t) : null; };
  m.files.report = hashOf(report);
  m.files.handoff = hashOf(handoff);
  m.files.marks = {};
  for (const [k, f] of Object.entries(markFiles(path.dirname(report), slug))) m.files.marks[k] = hashOf(f);
  m.suites = suiteResults(wt, report, slug);
  return m;
}

function flatten(o, pre = '', out = {}) {
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    for (const [k, v] of Object.entries(o)) flatten(v, pre ? `${pre} › ${k}` : k, out);
    if (!Object.keys(o).length && pre) out[pre] = '{}';
  } else out[pre] = JSON.stringify(o);
  return out;
}
/** Returns the keys where two manifests differ, sorted (for example `extra › .env`). */
export function diffManifest(a, b) {
  const fa = flatten(a), fb = flatten(b);
  return [...new Set([...Object.keys(fa), ...Object.keys(fb)])].filter((k) => fa[k] !== fb[k]).sort();
}

// ---- created list and rollback ------------------------------------------------------------

function removeWorktree(repo, wt) {
  if (!existsSync(wt)) { tryGit(['worktree', 'prune'], repo); return; }
  if (existsSync(path.join(wt, '.gitmodules'))) {
    tryGit(['submodule', 'deinit', '-f', '--all'], wt);
    const gd = tryGit(['rev-parse', '--absolute-git-dir'], wt);
    if (gd && gd.includes(`${path.sep}.git${path.sep}worktrees${path.sep}`)) rmSync(path.join(gd, 'modules'), { recursive: true, force: true });
  }
  if (tryGit(['worktree', 'remove', '--force', '--force', wt], repo) === null) rmSync(wt, { recursive: true, force: true });
  tryGit(['worktree', 'prune'], repo);
}

/** Removes the created items in reverse order: worktrees, branches, paths and config keys. */
export function rollback(repo, created) {
  for (const c of [...created].reverse()) {
    if (c.type === 'worktree') removeWorktree(repo, c.value);
    else if (c.type === 'branch') { if (/^auto\/.+-pilot-[ab]$/.test(c.value)) tryGit(['branch', '-D', c.value], repo); }
    else if (c.type === 'path') rmSync(c.value, { recursive: true, force: true });
    else if (c.type === 'config') tryGit(['config', '--unset', c.value], repo);
  }
}

// ---- snapshot -----------------------------------------------------------------------------

const encodeRepo = (rel) => (rel === '.' ? 'root' : 'sub-' + rel.replace(/[^a-zA-Z0-9]/g, '_'));

/** Returns the message ids and entry uuids of a transcript, and its last timestamp. */
export function transcriptIds(file) {
  const ids = new Set();
  let last = null;
  for (const o of readJsonl(file)) {
    if (o.uuid) ids.add(`u:${o.uuid}`);
    if (o.type === 'assistant' && o.message?.id) ids.add(`m:${o.message.id}`);
    if (typeof o.timestamp === 'string') last = o.timestamp;
  }
  return { ids: [...ids], last };
}

/** Writes the immutable paused state into snapshot/ and returns its manifest. */
function writeSnapshot(p, wt, manifest) {
  const snap = p.snapshot;
  mkdirSync(snap, { recursive: true, mode: 0o700 });
  const subs = {};
  for (const rel of Object.keys(manifest.repos)) {
    const dir = rel === '.' ? wt : path.join(wt, rel);
    const enc = encodeRepo(rel);
    writePrivate(path.join(snap, 'repos', enc, 'staged.patch'), gitBuf(['diff', '--cached', '--binary', '--ignore-submodules=all'], dir));
    writePrivate(path.join(snap, 'repos', enc, 'unstaged.patch'), gitBuf(['diff', '--binary', '--ignore-submodules=all'], dir));
  }
  for (const [rel, s] of Object.entries(manifest.submodules)) subs[rel] = { ...s, source: path.join(wt, rel), dir: encodeRepo(rel) };
  writePrivate(path.join(snap, 'submodules.json'), JSON.stringify(subs, null, 2) + '\n');
  const ex = allExtras(wt);
  if (ex.files.length) {
    const list = path.join(snap, 'extra.list');
    writePrivate(list, ex.files.join('\0') + '\0');
    execFileSync('tar', ['-cf', path.join(snap, 'extra.tar'), '-C', wt, '--null', '-T', list], { stdio: ['ignore', 'ignore', 'pipe'] });
    rmSync(list);
    execFileSync('chmod', ['600', path.join(snap, 'extra.tar')]);
  }
  for (const rel of ex.skip) {
    cpSync(path.join(wt, rel), path.join(snap, 'skip', rel), { recursive: true, verbatimSymlinks: true, mode: FS.COPYFILE_FICLONE, errorOnExist: false });
  }
  writePrivate(path.join(snap, 'skip.json'), JSON.stringify(ex.skip) + '\n');
  if (existsSync(p.report)) writePrivate(path.join(snap, 'files', 'report.md'), readFileSync(p.report));
  if (existsSync(p.handoff)) writePrivate(path.join(snap, 'files', 'handoff.md'), readFileSync(p.handoff));
  for (const [k, f] of Object.entries(markFiles(p.runs, p.slug))) writePrivate(path.join(snap, 'files', 'marks', k.slice(1)), readFileSync(f));
  writePrivate(path.join(snap, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}

/** Returns the size of the extra files of a worktree (outside the skip list). */
function extraBytes(wt) {
  let n = 0;
  for (const rel of allExtras(wt).files) { try { n += lstatSync(path.join(wt, rel)).size; } catch { /* gone */ } }
  return n;
}

/** Rewrites each absolute symlink into the original worktree to the same place inside the attempt. */
function rewriteLinks(attemptWt, originalWt, rels) {
  const roots = rootsOf(originalWt);
  for (const rel of rels) {
    walk(path.join(attemptWt, rel), rel, (_r, abs, st) => {
      if (!st.isSymbolicLink()) return;
      const t = readlinkSync(abs);
      if (!path.isAbsolute(t)) return;
      const root = roots.find((r) => isUnder(path.normalize(t), r));
      if (!root) return;
      unlinkSync(abs);
      symlinkSync(path.join(attemptWt, path.relative(root, path.normalize(t))), abs);
    });
  }
}

/** Returns the tracked symlinks of a worktree (and its submodules) whose target resolves inside the original worktree. */
export function trackedLinksInto(wt, originalWt) {
  const roots = rootsOf(originalWt);
  const out = [];
  const scan = (dir, pre) => {
    for (const l of lines0(gitBuf(['ls-files', '-s', '-z'], dir))) {
      if (!l.startsWith('120000 ')) continue;
      const rel = l.slice(l.indexOf('\t') + 1);
      const abs = path.join(dir, rel);
      let t;
      try { t = readlinkSync(abs); } catch { continue; }
      const resolved = path.isAbsolute(t) ? path.normalize(t) : path.resolve(path.dirname(abs), t);
      if (roots.some((r) => isUnder(resolved, r))) out.push(pre + rel);
    }
  };
  scan(wt, '');
  for (const s of submodulesOf(wt)) if (subHead(path.join(wt, s.path))) scan(path.join(wt, s.path), `${s.path}/`);
  return out;
}

/** Builds one attempt (arm A or B, number n) from snapshot/ and checks it against the snapshot manifest. */
export function buildAttempt(p, state, arm, n) {
  const letter = arm.toLowerCase();
  const wt = path.join(p.worktrees, `${p.slug}-pilot-${letter}`);
  const branch = `auto/${p.slug}-pilot-${letter}`;
  const dir = path.join(p.dir, `${arm}-${n}`);
  if (existsSync(wt)) throw new Error(`the pilot worktree exists: ${wt}`);
  if (tryGit(['show-ref', '--verify', `refs/heads/${branch}`], p.repo) !== null) throw new Error(`the pilot branch exists: ${branch}`);
  if (existsSync(dir)) throw new Error(`the attempt folder exists: ${dir}`);
  const snap = p.snapshot;
  const manifest = JSON.parse(readFileSync(path.join(snap, 'manifest.json'), 'utf8'));
  const subs = JSON.parse(readFileSync(path.join(snap, 'submodules.json'), 'utf8'));
  const add = (type, value) => { state.created.push({ type, value }); saveState(p, state); };
  add('path', dir);
  mkdirSync(path.join(dir, 'gh'), { recursive: true, mode: 0o700 });
  add('branch', branch);
  add('worktree', wt);
  git(['worktree', 'add', '-q', '--no-track', '-b', branch, wt, manifest.repos['.'].head], p.repo);
  // submodules at their recorded commits; a missing commit is fetched from the recorded source
  if (Object.keys(subs).length) {
    // only the submodules that the original has initialized: an uninitialized one stays empty
    const inited = Object.entries(subs).filter(([, s]) => s.head).map(([rel]) => rel);
    if (inited.length) tryGit(['-c', 'protocol.file.allow=always', 'submodule', 'update', '--init', '--', ...inited], wt);
    for (const [rel, s] of Object.entries(subs)) {
      const abs = path.join(wt, rel);
      if (s.head) {
        // without a submodule repo, git in that folder would act on the attempt worktree itself
        if (!subHead(abs)) throw new Error(`the submodule ${rel} could not be initialized in the attempt`);
        if (tryGit(['checkout', '-q', '--detach', s.head], abs) === null) {
          git(['-c', 'protocol.file.allow=always', 'fetch', '-q', s.source, s.head], abs);
          git(['checkout', '-q', '--detach', s.head], abs);
        }
      }
      git(['update-index', '--cacheinfo', `160000,${s.gitlink},${rel}`], wt);
    }
  }
  for (const rel of Object.keys(manifest.repos)) {
    const target = rel === '.' ? wt : path.join(wt, rel);
    const enc = encodeRepo(rel);
    const staged = path.join(snap, 'repos', enc, 'staged.patch');
    const unstaged = path.join(snap, 'repos', enc, 'unstaged.patch');
    if (statSync(staged).size) git(['apply', '--index', '--binary', staged], target);
    if (statSync(unstaged).size) git(['apply', '--binary', unstaged], target);
  }
  if (existsSync(path.join(snap, 'extra.tar'))) execFileSync('tar', ['-xpf', path.join(snap, 'extra.tar'), '-C', wt], { stdio: ['ignore', 'ignore', 'pipe'] });
  const skip = JSON.parse(readFileSync(path.join(snap, 'skip.json'), 'utf8'));
  for (const rel of skip) cpSync(path.join(snap, 'skip', rel), path.join(wt, rel), { recursive: true, verbatimSymlinks: true, mode: FS.COPYFILE_FICLONE });
  const original = state.originalWorktree;
  const ex = allExtras(wt);
  rewriteLinks(wt, original, [...ex.files, ...ex.skip]);
  // a tracked symlink is part of the diff: it cannot be rewritten without changing the copy, so a
  // tracked link into the original worktree stops the build (the arm could write the original through it)
  const into = trackedLinksInto(wt, original);
  if (into.length) throw new Error(`a tracked symlink points into the original worktree: ${into.slice(0, 10).join(', ')}`);
  // the attempt folder: the report copy, the handoff file and the suite marks
  const attempt = `${arm}-${n}`;
  const reportText = readText(path.join(snap, 'files', 'report.md')) || '';
  const expected = attemptReport(reportText, { branch, worktree: wt, log: path.join(dir, `${p.slug}.log`), attempt });
  writePrivate(path.join(dir, `${p.slug}.md`), expected);
  const ho = path.join(snap, 'files', 'handoff.md');
  if (existsSync(ho)) writePrivate(path.join(dir, `${p.slug}-handoff.md`), readFileSync(ho));
  const marksDir = path.join(snap, 'files', 'marks');
  if (existsSync(marksDir)) for (const f of readdirSync(marksDir)) writePrivate(path.join(dir, `${p.slug}-${f}`), readFileSync(path.join(marksDir, f)));
  // no push from an arm worktree
  if (tryGit(['config', '--get', 'extensions.worktreeConfig'], p.repo) !== 'true') {
    git(['config', 'extensions.worktreeConfig', 'true'], p.repo);
    add('config', 'extensions.worktreeConfig');
  }
  for (const r of (tryGit(['remote'], wt) || '').split('\n').filter(Boolean)) git(['config', '--worktree', `remote.${r}.pushurl`, NO_PUSH_URL], wt);
  // faithfulness
  const got = buildManifest(wt, { report: path.join(dir, `${p.slug}.md`), handoff: path.join(dir, `${p.slug}-handoff.md`), slug: p.slug });
  const want = { ...manifest, files: { ...manifest.files, report: sha256(expected) } };
  const diff = diffManifest(want, got);
  if (diff.length) throw new Error(`attempt ${attempt} is not a faithful copy: ${diff.slice(0, 20).join(', ')}`);
  return { arm, n, worktree: wt, branch, reportDir: dir, report: path.join(dir, `${p.slug}.md`), handoff: path.join(dir, `${p.slug}-handoff.md`), sessions: [], calls: [], status: 'ready', pid: null, startedAt: null, endedAt: null };
}

/** The snapshot command. Returns the exit code. */
export function snapshot(p, { base, allowLarge, home }) {
  const old = readState(p);
  if (old && !old.failed) return refuse(`a pilot exists for ${p.slug}: ${p.state}`);
  const text = readText(p.report);
  if (text === null) return refuse(`no report: ${p.report}`);
  const status = reportStatus(text) || '';
  if (!status.startsWith(PAUSE_STATUS)) return refuse(`the report status is not the pilot pause: ${status}`);
  const mode = (reportField(text, 'Mode') || '').split(' ')[0];
  if (mode !== 'pr') return refuse(`the report Mode is not pr: ${mode}`);
  const sessionId = reportField(text, 'Session');
  if (!sessionId) return refuse('the report has no Session line');
  if (!SESSION_ID_RE.test(sessionId)) return refuse('the Session line is not a session id');
  const wt = reportField(text, 'Worktree');
  if (!wt || !existsSync(wt)) return refuse(`the run worktree does not exist: ${wt}`);
  // the report can be edited by the run: the worktree must be the one git has for auto/<slug>
  const gitWt = worktreeOfBranch(p.repo, `auto/${p.slug}`);
  if (!gitWt || !samePath(gitWt, wt)) return refuse(`the report Worktree is not the worktree of auto/${p.slug}: ${wt}`);
  for (const l of ['a', 'b']) {
    if (existsSync(path.join(p.worktrees, `${p.slug}-pilot-${l}`))) return refuse(`a pilot worktree exists: ${p.slug}-pilot-${l}`);
    if (tryGit(['show-ref', '--verify', `refs/heads/auto/${p.slug}-pilot-${l}`], p.repo) !== null) return refuse(`a pilot branch exists: auto/${p.slug}-pilot-${l}`);
  }
  if (existsSync(p.snapshot)) return refuse(`the snapshot folder exists: ${p.snapshot}`);
  const max = Number(process.env.HANDOFF_PILOT_MAX_BYTES || DEFAULT_MAX_BYTES);
  const size = extraBytes(wt);
  if (size > max && !allowLarge) return refuse(`the files outside the skip list hold ${size} bytes, over the limit ${max} (--allow-large overrides)`);
  const branch = baseBranch(p.repo, base);
  const baseCommit = git(['rev-parse', `origin/${branch}`], p.repo);
  writeFileSync(p.report, setReportLine(text, 'Pilot base', baseCommit));
  const transcript = path.join(sessionDir(home, wt), `${sessionId}.jsonl`);
  const t = transcriptIds(transcript);
  const state = {
    slug: p.slug, repo: p.repo, base: branch, pausedAt: t.last || nowIso(), baseCommit,
    session: { id: sessionId, transcript: existsSync(transcript) ? transcript : null },
    originalWorktree: wt, created: [], original: null, attempts: [],
  };
  saveState(p, state);
  try {
    state.created.push({ type: 'path', value: p.snapshot });
    const manifest = buildManifest(wt, { report: p.report, handoff: p.handoff, slug: p.slug });
    state.original = manifest;
    writeSnapshot(p, wt, manifest);
    writePrivate(path.join(p.snapshot, 'paused-ids.json'), JSON.stringify(t.ids) + '\n');
    saveState(p, state);
    for (const arm of ['A', 'B']) { state.attempts.push(buildAttempt(p, state, arm, 1)); saveState(p, state); }
  } catch (e) {
    rollback(p.repo, state.created);
    // the Pilot base line goes too: a later resume of the original merges origin/<base> again
    writeFileSync(p.report, text);
    state.created = [];
    state.attempts = [];
    state.failed = String(e.message).split('\n')[0];
    saveState(p, state);
    console.error(`snapshot failed: ${state.failed} (the created paths, branches and config keys are removed)`);
    return 1;
  }
  console.log(`snapshot: ${p.slug} — base ${baseCommit.slice(0, 12)}, attempts A-1 and B-1 built and faithful`);
  return 0;
}

function refuse(msg) { console.error(`refused: ${msg}`); return 1; }

// ---- original guard -----------------------------------------------------------------------

/** Rebuilds the manifest of the original run and checks GitHub. Returns { ok, problems }. */
export function checkOriginal(p, state) {
  const problems = [];
  const now = buildManifest(state.originalWorktree, { report: p.report, handoff: p.handoff, slug: p.slug });
  for (const k of diffManifest(state.original, now)) problems.push(`changed: ${k}`);
  const ls = spawnSync('git', ['ls-remote', 'origin', `refs/heads/auto/${p.slug}-pilot-*`], { cwd: p.repo, encoding: 'utf8' });
  if (ls.status !== 0) problems.push(`git ls-remote failed: ${(ls.stderr || '').trim().split('\n')[0]}`);
  else if (ls.stdout.trim()) problems.push(`a remote pilot branch exists: ${ls.stdout.trim().split('\n').map((l) => l.split('\t')[1]).join(', ')}`);
  for (const l of ['a', 'b']) {
    const head = `auto/${p.slug}-pilot-${l}`;
    const r = spawnSync('gh', ['pr', 'list', '--head', head, '--state', 'all', '--json', 'number'], { cwd: p.repo, encoding: 'utf8' });
    if (r.status !== 0) { problems.push(`gh pr list --head ${head} failed`); continue; }
    let list = [];
    try { list = JSON.parse(r.stdout || '[]'); } catch { problems.push(`gh pr list --head ${head} gave no JSON`); continue; }
    if (list.length) problems.push(`a PR has the head ${head}: #${list.map((x) => x.number).join(', #')}`);
  }
  return { ok: problems.length === 0, problems };
}

// ---- codex preflight ----------------------------------------------------------------------

/**
 * Runs a read-only Codex read in the worktree. Returns { ok, text }. Only exit 0 with the final
 * message OK passes: the progress output holds the files that Codex read, so a word search there
 * (for example "billing" in AGENTS.md) is not a refusal.
 */
export function preflightCodex(wt) {
  const out = path.join(os.tmpdir(), `handoff-pilot-codex-${process.pid}.md`);
  const r = spawnSync('codex', ['exec', '--sandbox', 'read-only', '-o', out, 'Read AGENTS.md of this repository. Your final message must be only the word OK.'],
    { cwd: wt, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10 * 60 * 1000 });
  const msg = readText(out) || '';
  rmSync(out, { force: true });
  const text = `${r.stdout || ''}\n${r.stderr || ''}\n${msg}`.trim();
  if (r.error) return { ok: false, text: r.error.message };
  if (r.status !== 0 || !/^ok\.?$/i.test(msg.trim())) return { ok: false, text: text || `exit ${r.status}` };
  return { ok: true, text: msg.trim() };
}

// ---- arms ---------------------------------------------------------------------------------

/** The keep list of the /compact calls of arm A. */
export function keepList(att) {
  return 'Keep, with exact values: the plan path, the branch, the base commit, the git diff --stat, each test command with its result and its suite mark, '
    + 'the review findings so far with their status (fixed, deferred, rejected, with the reason), the decisions taken, the open owner questions, '
    + `the browser-retest scope. The worktree is now ${att.worktree}, the report is now ${att.report}.`;
}

/** Returns the prompts of the two sessions of an arm. */
export function prompts(p, state, att, { offline }) {
  const head = `/skill-auto-pipeline ${p.slug}.md --report=${att.report} --stop-after=pr --base=${state.base}`;
  const verify = `${head} --start-at=verify --pilot-stop=before-ship --handoff=${att.handoff}`;
  const shipStop = att.arm !== '0' || offline ? ' --pilot-stop=ship-checked' : '';
  const ship = `${head} --start-at=document${shipStop} --handoff=${att.handoff}`;
  return { verify, ship };
}

/** Returns the calls of an arm: [{ kind, prompt, resume: 'paused'|'last'|null, fork }]. */
export function armCalls(p, state, att, opts) {
  const pr = prompts(p, state, att, opts);
  const compact = `/compact ${keepList(att)}`;
  if (att.arm === 'A') return [
    { kind: 'compact', prompt: compact, resume: 'paused', fork: true },
    { kind: 'verify', prompt: pr.verify, resume: 'last' },
    { kind: 'compact', prompt: compact, resume: 'last' },
    { kind: 'ship', prompt: pr.ship, resume: 'last' },
  ];
  if (att.arm === 'B') return [{ kind: 'verify', prompt: pr.verify, resume: null }, { kind: 'ship', prompt: pr.ship, resume: null }];
  // arm C: arm 0 on a copy (a fork of the paused session, no compaction), so arm 0 can be repeated to measure the noise
  if (att.arm === 'C') return [{ kind: 'verify', prompt: pr.verify, resume: 'paused', fork: true }, { kind: 'ship', prompt: pr.ship, resume: 'last' }];
  return [{ kind: 'verify', prompt: pr.verify, resume: 'paused' }, { kind: 'ship', prompt: pr.ship, resume: 'last' }];
}

const countLines = (text, line) => String(text || '').split('\n').filter((l) => l.replace(/^- (\d{4}-\d\d-\d\d )?\d\d:\d\d(:\d\d)? — /, '').startsWith(line)).length;

/** Returns true when the session wrote its stop: a new status, or (arm 0, ship) a new end line. */
export function stopReached(kind, arm, before, after, offline) {
  if (kind === 'verify') return reportStatus(after)?.startsWith(CUT_STATUS) && !reportStatus(before)?.startsWith(CUT_STATUS);
  if (arm === '0' && !offline) return countLines(after, END_LINE) > countLines(before, END_LINE);
  return Boolean(reportStatus(after)?.startsWith(CHECKED_STATUS) && !reportStatus(before)?.startsWith(CHECKED_STATUS));
}

export const SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

/** Returns the worktree that has the branch checked out (git's own list), or null. */
function worktreeOfBranch(repo, branch) {
  let wt = null;
  for (const l of (tryGit(['worktree', 'list', '--porcelain'], repo) || '').split('\n')) {
    if (l.startsWith('worktree ')) wt = l.slice(9);
    else if (l === `branch refs/heads/${branch}`) return wt;
  }
  return null;
}
const samePath = (a, b) => { try { return realpathSync(a) === realpathSync(b); } catch { return path.resolve(a) === path.resolve(b); } };

/**
 * Checks the values of state.json that the driver acts on against the paths the pilot derives
 * from the repo and the slug. state.json lies in a folder that a run session can write, so a
 * changed value must never pick another file to copy, another folder to run in, or the arm.
 * Returns the problem, or null.
 */
export function stateProblem(p, state, att, arm, home) {
  if (att.arm !== arm) return `attempt ${att.arm}-${att.n} is not arm ${arm}`;
  if (!SESSION_ID_RE.test(String(state.session?.id || ''))) return 'session.id is not a session id';
  const gitWt = worktreeOfBranch(p.repo, `auto/${p.slug}`);
  if (gitWt && !samePath(gitWt, state.originalWorktree)) return `originalWorktree is not the worktree of auto/${p.slug}`;
  if (state.session.transcript && state.session.transcript !== path.join(sessionDir(home, state.originalWorktree), `${state.session.id}.jsonl`)) return 'session.transcript is not the transcript of the paused session';
  const want = arm === '0'
    ? { worktree: state.originalWorktree, reportDir: p.runs, report: p.report, handoff: p.handoff, branch: `auto/${p.slug}` }
    : { worktree: path.join(p.worktrees, `${p.slug}-pilot-${arm.toLowerCase()}`), reportDir: path.join(p.dir, `${arm}-${att.n}`), branch: `auto/${p.slug}-pilot-${arm.toLowerCase()}` };
  if (arm !== '0') Object.assign(want, { report: path.join(want.reportDir, `${p.slug}.md`), handoff: path.join(want.reportDir, `${p.slug}-handoff.md`) });
  for (const k of Object.keys(want)) if (att[k] !== want[k]) return `${k} of ${att.arm}-${att.n}`;
  return null;
}

/** Reads the paused ids of the snapshot (snapshot/paused-ids.json), or an empty set. */
const readPausedIds = (p) => new Set(JSON.parse(readText(path.join(p.snapshot, 'paused-ids.json')) || '[]'));

/**
 * Returns the paused part of a transcript: the lines up to the last line whose uuid the snapshot
 * recorded (u:<uuid>). With no recorded line it returns the whole text (the transcript of an
 * older snapshot, which has no ids).
 */
export function pausedPart(text, pausedIds) {
  const lines = String(text || '').split('\n');
  let last = -1;
  lines.forEach((l, i) => { try { if (pausedIds.has('u:' + JSON.parse(l).uuid)) last = i; } catch { /* not JSON */ } });
  return last < 0 ? text : lines.slice(0, last + 1).join('\n') + '\n';
}

/** Runs the calls of one attempt through the launcher, one after the other. Returns the attempt. */
export function drive(p, arm, attemptName, { offline, home }) {
  const state = readState(p);
  const att = state.attempts.find((a) => `${a.arm}-${a.n}` === attemptName);
  if (!att) throw new Error(`no attempt ${attemptName}`);
  const bad = stateProblem(p, state, att, arm, home);
  if (bad) throw new Error(`refused: state.json does not match the pilot paths (${bad}); nothing started`);
  const save = () => { const s = readState(p); s.attempts = s.attempts.map((a) => (`${a.arm}-${a.n}` === attemptName ? att : a)); Object.assign(state, s); saveState(p, s); };
  Object.assign(att, { status: 'running', pid: process.pid, startedAt: nowIso(), endedAt: null, sessions: [], calls: [], reason: null, offline: Boolean(offline) });
  save();
  const launcher = path.join(p.repo, '.claude/scripts/auto-pipeline.sh');
  const log = path.join(att.reportDir, `${p.slug}.log`);
  if ((arm === 'A' || arm === 'C') && state.session.transcript) {
    // the forked session must find the paused transcript in the folder of the arm worktree
    const dst = path.join(sessionDir(home, att.worktree), `${state.session.id}.jsonl`);
    mkdirSync(path.dirname(dst), { recursive: true, mode: 0o700 });
    // only the paused part: arm 0 appends its own verify and ship to the original transcript later
    writePrivate(dst, pausedPart(readFileSync(state.session.transcript, 'utf8'), readPausedIds(p)));
  }
  let last = null;
  const finish = (status, reason) => { att.status = status; att.reason = reason || null; att.endedAt = nowIso(); save(); return att; };
  for (const c of armCalls(p, state, att, { offline })) {
    const resume = c.resume === 'paused' ? state.session.id : c.resume === 'last' ? last : null;
    const before = readText(att.report);
    const logStart = existsSync(log) ? statSync(log).size : 0;
    const call = { kind: c.kind, resume, fork: Boolean(c.fork), load: os.loadavg()[0], startedAt: nowIso(), logStart };
    const args = [launcher, '--pilot-arm', p.slug, att.reportDir, att.worktree, c.prompt, ...(resume ? ['--resume', resume, ...(c.fork ? ['--fork'] : [])] : []), ...(offline ? ['--offline'] : [])];
    const r = spawnSync('bash', args, { cwd: p.repo, encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 });
    const id = (r.stdout || '').trim().split('\n').pop().trim();
    Object.assign(call, { exit: r.status, endedAt: nowIso(), logEnd: existsSync(log) ? statSync(log).size : 0, sessionId: /^[A-Za-z0-9-]{6,}$/.test(id) ? id : null });
    att.calls.push(call);
    if (call.sessionId && !att.sessions.includes(call.sessionId)) att.sessions.push(call.sessionId);
    save();
    if (!call.sessionId) {
      if (arm === 'A' && c.fork) {
        const s = readState(p); s.stopped = 'the copied transcript could not be resumed: the pilot stops for this run'; saveState(p, s);
        return finish('incomplete', s.stopped);
      }
      // arm C is only the noise check: its failure does not stop the pilot of the run
      if (arm === 'C' && c.fork) return finish('incomplete', `the copied transcript could not be resumed (exit ${r.status})`);
      return finish('incomplete', `${c.kind}: the launcher printed no session id (exit ${r.status})`);
    }
    last = call.sessionId;
    if (c.kind !== 'compact' && !stopReached(c.kind, arm, before, readText(att.report), offline)) {
      return finish('incomplete', `${c.kind}: the report shows no ${c.kind === 'verify' ? CUT_STATUS : arm === '0' && !offline ? END_LINE : CHECKED_STATUS} written in this attempt`);
    }
  }
  return finish('complete');
}

/** The run-arm command: chooses or builds the attempt, then starts the detached driver. */
export function runArm(p, arm, { offline }) {
  const state = readState(p);
  if (!state || state.failed) return refuse(`no snapshot for ${p.slug}`);
  if (state.stopped) return refuse(state.stopped);
  if (state.attempts.some((a) => a.status === 'running' && pidAlive(a.pid))) return refuse('an attempt is running');
  if ((arm !== '0' || offline) && !process.env.PILOT_GH_READONLY_TOKEN) return refuse('PILOT_GH_READONLY_TOKEN is not set (arms A, B and C, and --offline, need the read-only token)');
  let att;
  if (arm === '0') {
    if (state.attempts.some((a) => a.status === 'invalid')) return refuse('an attempt is invalid: the owner looks first');
    // arm 0 changes the original: a second arm 0 has no paused state, and the guard would mark A and B invalid
    const ran0 = state.attempts.find((a) => a.arm === '0');
    if (ran0) return refuse(`arm 0 already ran (attempt 0-${ran0.n}, ${ran0.status}): the original is no longer the paused state`);
    // arms A and B run first, while the real run stays paused: arm 0 changes the original
    for (const x of ['A', 'B']) {
      const done = state.attempts.some((a) => a.arm === x && (a.status === 'complete' || a.status === 'incomplete'));
      if (!done) return refuse(`arm ${x} has not run yet: run arms A and B before arm 0`);
    }
    const g = checkOriginal(p, state);
    if (!g.ok) {
      for (const a of state.attempts) if (a.arm !== '0') a.status = 'invalid';
      saveState(p, state);
      return refuse(`check-original failed: ${g.problems.join('; ')}`);
    }
    const n = state.attempts.filter((a) => a.arm === '0').length + 1;
    att = { arm: '0', n, worktree: state.originalWorktree, branch: `auto/${p.slug}`, reportDir: p.runs, report: p.report, handoff: p.handoff, sessions: [], calls: [], status: 'ready', pid: null, startedAt: null, endedAt: null };
    state.attempts.push(att);
  } else {
    const mine = state.attempts.filter((a) => a.arm === arm);
    // a ready attempt whose worktree a cleanup removed cannot run: build the next one
    att = mine.find((a) => a.status === 'ready' && !a.removed);
    if (!att) {
      if (mine.some((a) => existsSync(a.worktree) && !a.removed)) return refuse(`attempt ${arm} has a worktree: run cleanup ${p.slug} --arm ${arm} first`);
      try {
        att = buildAttempt(p, state, arm, mine.length + 1);
      } catch (e) {
        const at = state.created.findIndex((c) => c.type === 'path' && c.value === path.join(p.dir, `${arm}-${mine.length + 1}`));
        if (at >= 0) rollback(p.repo, state.created.splice(at));
        saveState(p, state);
        return refuse(e.message);
      }
      state.attempts.push(att);
    }
  }
  // every arm runs the same Codex review: a refused Codex read on its worktree stops the arm
  // (a refused arm 0 attempt is removed again, so arm 0 can start after the fix)
  const cx = preflightCodex(att.worktree);
  if (!cx.ok) {
    if (arm === '0') state.attempts = state.attempts.filter((a) => a !== att);
    saveState(p, state);
    return refuse(`codex preflight on ${att.worktree} failed, arm ${arm} not started: ${cx.text}`);
  }
  saveState(p, state);
  const name = `${att.arm}-${att.n}`;
  const out = openSync(path.join(p.dir, `drive-${name}.log`), 'a', 0o600);
  const child = spawn(process.execPath, [SELF, 'drive', arm, '--repo', p.repo, p.slug, '--attempt', name, ...(offline ? ['--offline'] : [])], { detached: true, stdio: ['ignore', out, out], env: process.env });
  child.unref();
  // read again: the driver may already have saved its own attempt state
  const now = readState(p);
  const mineNow = now.attempts.find((a) => `${a.arm}-${a.n}` === name);
  if (mineNow && !mineNow.pid) { mineNow.pid = child.pid; mineNow.status = 'running'; saveState(p, now); }
  console.log(`started arm ${arm} attempt ${name} (pid ${child.pid}); see: node scripts/handoff-pilot.mjs status --repo ${p.repo} ${p.slug}`);
  return 0;
}
function pidAlive(pid) { if (!pid) return false; try { process.kill(pid, 0); return true; } catch { return false; } }

// ---- night: one pilot run, unattended ------------------------------------------------------

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const FINAL_RE = /^(DONE|FAILED|ENDED|BLOCKED|CLEANED)/;

/** Calls check() every pollMs until it returns a value other than null. Returns that value, or 'timeout'. */
function waitFor(check, { pollMs, maxMs }) {
  const end = Date.now() + maxMs;
  for (;;) {
    const v = check();
    if (v !== null) return v;
    if (Date.now() > end) return 'timeout';
    sleepSync(pollMs);
  }
}

/** Returns 'pause' when the run is at the pilot pause with its Session line, the status when it ended in another way, else null. */
export function pauseState(text) {
  const s = reportStatus(text) || '';
  if (s.startsWith(PAUSE_STATUS)) return reportField(text, 'Session') ? 'pause' : null;
  return FINAL_RE.test(s) ? s : null;
}

/**
 * The night command: one pilot run from the launch to measure, with no owner. It launches the plan
 * with --to-pr --pilot (not when the run is already at the pause), waits for the pause, takes the
 * snapshot, runs arms A, B and 0 one after the other and waits for each, then runs measure.
 * A step that is already complete is skipped, so a second call continues. It stops at the first failure.
 */
export function night(p, plan, { offline, home, pollMs, maxMs }) {
  const log = (m) => console.log(`${nowIso()} night ${p.slug}: ${m}`);
  const wait = { pollMs, maxMs };
  let state = readState(p);
  if (!state || state.failed) {
    const at = pauseState(readText(p.report));
    if (at !== 'pause') {
      if (readText(p.report) !== null) return refuse(`the run exists and is not at the pilot pause (${reportStatus(readText(p.report))}): night launches only a new run`);
      const launcher = path.join(p.repo, '.claude/scripts/auto-pipeline.sh');
      const r = spawnSync('bash', [launcher, '--to-pr', '--pilot', plan], { cwd: p.repo, encoding: 'utf8', env: process.env });
      if (r.status !== 0 || readText(p.report) === null) return refuse(`the launch failed (exit ${r.status}): ${String(r.stdout || '').trim()} ${String(r.stderr || '').trim()}`.trim());
      log('launched; waiting for the pilot pause');
      const end = waitFor(() => pauseState(readText(p.report)), wait);
      if (end !== 'pause') return refuse(`the run did not reach the pilot pause: ${end}`);
    }
    log('at the pilot pause; snapshot');
    if (snapshot(p, { home }) !== 0) return 1;
  }
  for (const arm of ['A', 'B', '0']) {
    state = readState(p);
    const mine = state.attempts.filter((a) => a.arm === arm);
    if (mine.some((a) => a.status === 'complete')) { log(`arm ${arm} is complete already`); continue; }
    log(`arm ${arm}: start`);
    if (runArm(p, arm, { offline: arm === '0' && offline }) !== 0) return 1;
    const end = waitFor(() => {
      const a = readState(p).attempts.filter((x) => x.arm === arm).pop();
      if (a.status === 'running') return pidAlive(a.pid) ? null : 'the driver stopped while the attempt was running';
      return a.status === 'ready' ? null : a.status + (a.reason ? ` (${a.reason})` : '');
    }, wait);
    if (end !== 'complete') return refuse(`arm ${arm} ended: ${end}`);
    log(`arm ${arm}: complete`);
  }
  log('measure');
  return measure(p, { home });
}

// ---- measure ------------------------------------------------------------------------------

/** Reads a JSONL file; a bad line is skipped. A missing file gives []. */
export function readJsonl(file) {
  const t = readText(file);
  if (t === null) return [];
  const out = [];
  for (const l of t.split('\n')) { if (!l.trim()) continue; try { out.push(JSON.parse(l)); } catch { /* skip */ } }
  return out;
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const tokensOf = (u) => ({ cacheRead: num(u?.cache_read_input_tokens), cacheWrite: num(u?.cache_creation_input_tokens), input: num(u?.input_tokens), output: num(u?.output_tokens) });
const zero = () => ({ cacheRead: 0, cacheWrite: 0, input: 0, output: 0 });
const addT = (a, b) => { for (const k of Object.keys(a)) a[k] += b[k]; return a; };
const ts = (o) => (typeof o?.timestamp === 'string' ? Date.parse(o.timestamp) : NaN);
const toolText = (c) => (typeof c?.content === 'string' ? c.content : Array.isArray(c?.content) ? c.content.map((x) => x?.text || '').join('') : '');

/** Sums the usage of the assistant lines of a subagent transcript between two times; each message id counts once. */
function subagentTokens(dir, from, to) {
  const out = zero();
  let names = [];
  try { names = readdirSync(dir).filter((n) => n.endsWith('.jsonl')); } catch { return { tokens: out, files: 0 }; }
  const seen = new Map();
  let files = 0;
  for (const n of names) {
    let any = false;
    for (const o of readJsonl(path.join(dir, n))) {
      if (o.type !== 'assistant' || !o.message?.usage) continue;
      const t = ts(o);
      if (!(t >= from && t <= to)) continue;
      seen.set(o.message.id || `${n}:${seen.size}`, tokensOf(o.message.usage));
      any = true;
    }
    if (any) files++;
  }
  for (const v of seen.values()) addT(out, v);
  return { tokens: out, files };
}

/** Sums the usage of the result lines of a stream-json log between two byte offsets. */
function logResultTokens(log, start, end) {
  const out = zero();
  let buf;
  try { buf = readFileSync(log); } catch { return out; }
  for (const l of buf.subarray(start, end).toString('utf8').split('\n')) {
    if (!l.startsWith('{')) continue;
    let o; try { o = JSON.parse(l); } catch { continue; }
    if (o.type === 'result' && o.usage) addT(out, tokensOf(o.usage));
  }
  return out;
}

/**
 * Measures one attempt from the cut to the Timeline line `ship: checks done`. Returns the token
 * columns, or { status: 'incomplete', reason } when a transcript, a usage field or the end line
 * is missing.
 */
export function measureAttempt(p, state, att, { home, pausedIds, pausedFiles }) {
  const res = { attempt: `${att.arm}-${att.n}`, arm: att.arm, status: att.status, totals: zero(), main: zero(), subagents: zero(), compaction: zero(),
    compactions: 0, turns: 0, wallMs: 0, coldStart: 0, codexTokens: null, pauseMs: null, loads: [], extraLookups: { count: 0, chars: 0, tokens: 0 } };
  if (att.status !== 'complete') return { ...res, status: 'incomplete', reason: att.reason || `status ${att.status}` };
  const log = path.join(att.reportDir, `${p.slug}.log`);
  const sdir = sessionDir(home, att.worktree);
  const compactRanges = att.calls.filter((c) => c.kind === 'compact').map((c) => [Date.parse(c.startedAt), Date.parse(c.endedAt)]);
  for (const c of att.calls) {
    res.loads.push(c.load);
    if (c.kind === 'compact') { addT(res.compaction, logResultTokens(log, c.logStart, c.logEnd)); res.compactions++; }
  }
  if (att.calls[0]) res.pauseMs = Date.parse(att.calls[0].startedAt) - Date.parse(state.pausedAt);
  let ended = false;
  const reads = new Map(); // tool_use id -> { kind, file }
  const edited = new Set();
  // each message id counts once in the attempt, also when a later session holds a copy of it
  const seen = new Set();
  for (const sid of att.sessions) {
    if (ended) break;
    const file = path.join(sdir, `${sid}.jsonl`);
    if (!existsSync(file)) return { ...res, status: 'incomplete', reason: `no transcript ${sid}` };
    let first = true, t0 = NaN, t1 = NaN, agents = 0;
    for (const o of readJsonl(file)) {
      if (ended) break;
      if (o.uuid && pausedIds.has(`u:${o.uuid}`)) continue;
      if (o.type === 'user' && Array.isArray(o.message?.content)) {
        for (const c of o.message.content) {
          if (c?.type !== 'tool_result') continue;
          const text = toolText(c);
          const m = text.match(/tokens used\s*:?\s*\n?\s*([\d,]+)/i);
          if (m) res.codexTokens = (res.codexTokens || 0) + Number(m[1].replace(/,/g, ''));
          const r = reads.get(c.tool_use_id);
          if (r && att.arm !== '0') { res.extraLookups.count++; res.extraLookups.chars += text.length; }
        }
        continue;
      }
      if (o.type !== 'assistant' || o.isSidechain) continue;
      const mid = o.message?.id;
      if (mid && pausedIds.has(`m:${mid}`)) continue;
      const t = ts(o);
      if (compactRanges.some(([a, b]) => t >= a && t <= b)) continue;
      if (!o.message?.usage) return { ...res, status: 'incomplete', reason: `a message of ${sid} has no usage` };
      for (const c of Array.isArray(o.message.content) ? o.message.content : []) {
        if (c?.type !== 'tool_use') continue;
        const input = c.input || {};
        const rel = (f) => (typeof f === 'string' ? path.relative(att.worktree, path.resolve(att.worktree, f)) : null);
        if (c.name === 'Edit' || c.name === 'Write') edited.add(rel(input.file_path));
        if (c.name === 'Read') { const f = rel(input.file_path); if (pausedFiles.has(f) && !edited.has(f)) reads.set(c.id, { file: f }); }
        if (c.name === 'Bash' && typeof input.command === 'string') { for (const f of pausedFiles) if (!edited.has(f) && input.command.includes(f)) { reads.set(c.id, { file: f }); break; } }
        if (c.name === 'Agent' || c.name === 'Task') agents++;
        if (JSON.stringify(input).includes(END_LINE)) ended = true;
      }
      if (mid && seen.has(mid)) continue;
      if (mid) seen.add(mid);
      const tok = tokensOf(o.message.usage);
      if (first) { res.coldStart += tok.cacheWrite; first = false; }
      addT(res.main, tok);
      res.turns++;
      if (Number.isNaN(t0)) t0 = t;
      t1 = t;
    }
    if (!Number.isNaN(t0)) {
      res.wallMs += t1 - t0;
      const sub = subagentTokens(path.join(sdir, sid, 'subagents'), t0, t1);
      // each subagent the session started must have its transcript, or its tokens are missing
      if (sub.files < agents) return { ...res, status: 'incomplete', reason: `${sid} started ${agents} subagents, ${sub.files} subagent transcripts have usage in the window` };
      addT(res.subagents, sub.tokens);
    }
  }
  if (!ended) return { ...res, status: 'incomplete', reason: `no tool call wrote the Timeline line "${END_LINE}"` };
  res.extraLookups.tokens = Math.round(res.extraLookups.chars / 4);
  addT(addT(addT(res.totals, res.main), res.subagents), res.compaction);
  if (att.arm === '0') {
    // a run without a pause has a warm cache: count the first cache write after the pause as a read
    const firstWrite = (() => {
      const f = att.sessions[0] && readJsonl(path.join(sdir, `${att.sessions[0]}.jsonl`)).find((o) => o.type === 'assistant' && !o.isSidechain && o.message?.usage && !pausedIds.has(`m:${o.message.id}`));
      return f ? num(f.message.usage.cache_creation_input_tokens) : 0;
    })();
    res.adjusted = { ...res.totals, cacheWrite: res.totals.cacheWrite - firstWrite, cacheRead: res.totals.cacheRead + firstWrite };
  }
  return res;
}

/** Returns the files whose content differs between the plan commits of two arms (null when a commit is missing). */
export function endResultDiff(repo, head, branchA, branch0) {
  // first parent only: the base commits that the ship merged in are not on that line
  const planCommit = (b) => tryGit(['rev-list', '--reverse', '--first-parent', '--no-merges', `${head}..${b}`], repo)?.split('\n').filter(Boolean)[0] || null;
  const a = planCommit(branchA), z = planCommit(branch0);
  if (!a || !z) return null;
  const files = new Set([...git(['diff', '--name-only', head, a], repo).split('\n'), ...git(['diff', '--name-only', head, z], repo).split('\n')].filter(Boolean));
  const blob = (c, f) => tryGit(['rev-parse', `${c}:${f}`], repo);
  return [...files].filter((f) => blob(a, f) !== blob(z, f)).sort();
}

/** Returns the findings lines of a report: [{ id, title, file, line }]. */
export function findingsOf(text) {
  const out = [];
  for (const l of String(text || '').split('\n')) {
    const m = l.match(/^\s*(?:[-*]|\|)?\s*\**(F\d+)\**[.:]?\s*\|?\s*(.+)$/);
    if (!m) continue;
    const loc = m[2].match(/([\w./-]+\.[A-Za-z0-9]+):(\d+)/);
    out.push({ id: m[1], title: m[2].replace(/\s*\|.*$/, '').trim().slice(0, 120), file: loc ? loc[1] : null, line: loc ? Number(loc[2]) : null });
  }
  return out;
}

/** Groups findings of all arms: same file and lines within 10 → one proposed group. */
export function groupFindings(byArm) {
  const rows = [];
  for (const [arm, list] of Object.entries(byArm)) for (const f of list) rows.push({ ...f, arm });
  const groups = [];
  for (const r of rows) {
    const g = r.file && groups.find((x) => x.file === r.file && Math.abs((x.line ?? 0) - (r.line ?? 0)) <= 10);
    if (g) { g.arms.add(r.arm); g.ids.push(`${r.arm}:${r.id}`); } else groups.push({ title: r.title, file: r.file, line: r.line, arms: new Set([r.arm]), ids: [`${r.arm}:${r.id}`] });
  }
  return groups.map((g, i) => ({ row: i + 1, title: g.title, where: g.file ? `${g.file}:${g.line}` : '-', arms: [...g.arms].sort().join(' '), ids: g.ids.join(', ') }));
}

/**
 * Returns the files that the paused session read before the cut (paths relative to the run
 * worktree). Only the entries that the snapshot recorded count: arm 0 appends to the transcript later.
 */
export function pausedFilesOf(transcript, pausedIds, wt) {
  const out = new Set();
  for (const o of readJsonl(transcript)) {
    const atCut = (o.uuid && pausedIds.has(`u:${o.uuid}`)) || (o.message?.id && pausedIds.has(`m:${o.message.id}`));
    if (!atCut) continue;
    for (const c of o.type === 'assistant' && Array.isArray(o.message?.content) ? o.message.content : []) {
      if (c?.type === 'tool_use' && c.name === 'Read' && typeof c.input?.file_path === 'string') out.add(path.relative(wt, path.resolve(wt, c.input.file_path)));
    }
  }
  return out;
}

/** Parses the finding rows of an existing findings.md, with the owner's columns: [{ row, title, where, arms, ids, real, same, note }]. */
export function parseFindingRows(text) {
  const out = [];
  for (const l of String(text || '').split('\n')) {
    const c = l.split('|').map((x) => x.trim());
    if (c.length < 10 || !/^\d+$/.test(c[1])) continue;
    out.push({ row: Number(c[1]), title: c[2], where: c[3], arms: c[4], ids: c[5], real: c[6], same: c[7], note: c[8] });
  }
  return out;
}

/**
 * Merges the finding groups of a new measure into the rows of an existing sheet. A group that
 * shares an id with a row adds its arms and ids to that row; any other group is a new row at the
 * end. The row numbers and the owner's columns (real, same as row, note) stay as they are.
 */
export function mergeFindingRows(old, groups) {
  const rows = old.map((r) => ({ ...r }));
  let next = rows.reduce((m, r) => Math.max(m, r.row), 0) + 1;
  const split = (s) => String(s || '').split(/,\s*/).filter(Boolean);
  for (const g of groups) {
    const ids = split(g.ids);
    const hit = rows.find((r) => split(r.ids).some((i) => ids.includes(i)));
    if (hit) {
      hit.ids = [...new Set([...split(hit.ids), ...ids])].join(', ');
      hit.arms = [...new Set([...hit.arms.split(/\s+/), ...g.arms.split(/\s+/)].filter(Boolean))].sort().join(' ');
    } else rows.push({ row: next++, title: g.title, where: g.where, arms: g.arms, ids: g.ids, real: '', same: '', note: '' });
  }
  return rows;
}

/**
 * Returns the keys of the findings of each complete attempt, as [key, row]: the first complete
 * attempt of an arm keeps the arm name (0, A, B, C), so the ids of a judged findings.md stay valid;
 * a later complete attempt of the same arm is <arm>-<n> (for example B-2, a repeat for the noise check).
 */
export function findingKeys(rows) {
  const out = [], seen = new Set();
  for (const arm of ['A', 'B', 'C', '0']) {
    for (const r of rows.filter((x) => x.arm === arm && x.status === 'complete')) {
      out.push([seen.has(arm) ? r.attempt : arm, r]);
      seen.add(arm);
    }
  }
  return out;
}

/**
 * Counts the findings of two keys: rows of both, of x only, of y only. A row judged not real
 * is left out; a row with "same as row" counts as that row.
 */
export function pairCounts(rows, x, y) {
  const byRow = new Map(rows.map((r) => [Number(r.row), r]));
  const notReal = (r) => String(r?.real || '').trim().toLowerCase() === 'no';
  const sets = new Map();
  for (const r of rows) {
    const t = byRow.has(Number(r.same)) ? Number(r.same) : Number(r.row);
    if (notReal(r) || notReal(byRow.get(t))) continue;
    const s = sets.get(t) || new Set();
    for (const k of String(r.arms || '').split(/\s+/).filter(Boolean)) s.add(k);
    sets.set(t, s);
  }
  let both = 0, onlyX = 0, onlyY = 0;
  for (const s of sets.values()) { if (s.has(x) && s.has(y)) both++; else if (s.has(x)) onlyX++; else if (s.has(y)) onlyY++; }
  return { both, onlyX, onlyY };
}

/** Returns the lines of the repeat comparison: arm 0 against each other key, and each arm against its repeats. */
export function repeatLines(rows) {
  const keys = [...new Set(rows.flatMap((r) => String(r.arms || '').split(/\s+/).filter(Boolean)))].sort();
  const pairs = keys.filter((k) => k !== '0').map((k) => ['0', k]);
  for (const k of keys) { const m = k.match(/^([ABC0])-\d+$/); if (m && keys.includes(m[1])) pairs.push([m[1], k]); }
  if (!keys.includes('0') || !pairs.length) return ['Not measured (arm 0 has no findings yet).'];
  // Codex starts a fresh session in every arm: the handoff cannot change what it sees, so its differences are noise
  const codex = (r) => /\(codex\)/i.test(String(r.title || ''));
  const line = (part, x, y) => {
    const c = pairCounts(part, x, y), all = c.both + c.onlyX + c.onlyY;
    return `both ${c.both}, only ${x} ${c.onlyX}, only ${y} ${c.onlyY} (agreement ${all ? Math.round((c.both / all) * 100) : 0}%)`;
  };
  return pairs.flatMap(([x, y]) => [
    `- ${x} vs ${y}: ${line(rows, x, y)}`,
    `  - Claude review: ${line(rows.filter((r) => !codex(r)), x, y)}`,
    `  - Codex review: ${line(rows.filter(codex), x, y)}`,
  ]).concat(['', 'Rows judged not real are left out, and a row with "same as row" counts as that row. Arm C is arm 0 on a copy: 0 vs C and B vs B-<n> show the noise of a repeated review. Codex starts a fresh session in every arm, so its differences are noise too; only the Claude review can feel the handoff.']);
}

/** Returns the handoff misses of an attempt report against the snapshot. */
export function handoffMisses(snapReport, attReport, suites, decisions, sheet) {
  const misses = [];
  const added = (re) => (String(attReport).match(re) || []).length - (String(snapReport).match(re) || []).length;
  for (const [suite, r] of Object.entries(suites || {})) {
    if (r === 'valid' && added(new RegExp(`suite mark: ${suite} recorded`, 'g')) > 0) misses.push(`suite ${suite} ran again although its mark was valid`);
  }
  // a question of the snapshot that the attempt writes again (the `## Questions` heading is no question)
  const titles = (t) => (String(t).match(/^##+ Question \d+[:.]? *.*$/gm) || []).map((l) => l.replace(/^##+ Question \d+[:.]? */, '').trim());
  const was = titles(snapReport), now = titles(attReport);
  const count = (list, x) => list.filter((y) => y === x).length;
  if ([...new Set(was)].some((q) => count(now, q) > count(was, q))) misses.push('an owner question was asked again');
  for (const d of decisions || []) {
    const key = d.slice(0, 40);
    if (sheet !== null && !String(sheet).includes(key)) misses.push(`decision missing in the decision sheet: ${key}`);
  }
  return misses;
}
const decisionsOf = (handoff) => {
  const m = String(handoff || '').match(/^##+ Decisions[^\n]*\n([\s\S]*?)(?=^##|(?![\s\S]))/m);
  return m ? m[1].split('\n').filter((l) => /^\s*-\s+\S/.test(l)).map((l) => l.replace(/^\s*-\s+/, '').trim()) : [];
};

/** The measure command: writes measure.json and findings.md (an existing sheet keeps its rows and owner columns; new findings are added). Returns the exit code. */
export function measure(p, { home }) {
  const state = readState(p);
  if (!state || state.failed) return refuse(`no snapshot for ${p.slug}`);
  // without snapshot/ the paused ids are gone: the paused session would count as arm work
  if (state.snapshotRemoved || !existsSync(path.join(p.snapshot, 'paused-ids.json'))) return refuse(`snapshot/ of ${p.slug} is removed (cleanup --all): measure before the cleanup`);
  const pausedIds = new Set(JSON.parse(readText(path.join(p.snapshot, 'paused-ids.json')) || '[]'));
  const pausedFiles = state.session.transcript ? pausedFilesOf(state.session.transcript, pausedIds, state.originalWorktree) : new Set();
  const rows = state.attempts.map((a) => measureAttempt(p, state, a, { home, pausedIds, pausedFiles }));
  const pick = (arm) => [...rows].reverse().find((r) => r.arm === arm && r.status === 'complete') || null;
  const head = state.original.repos['.'].head;
  const zero0 = state.attempts.find((a) => a.arm === '0' && pick('0')?.attempt === `0-${a.n}`);
  const endResult = {};
  for (const arm of ['A', 'B', 'C']) {
    const r = pick(arm);
    if (!r && arm === 'C') continue;
    const a = r && state.attempts.find((x) => `${x.arm}-${x.n}` === r.attempt);
    endResult[arm] = a && zero0 ? endResultDiff(p.repo, head, a.branch, zero0.branch) : null;
  }
  const snapReport = readText(path.join(p.snapshot, 'files', 'report.md')) || '';
  const decisions = decisionsOf(readText(path.join(p.snapshot, 'files', 'handoff.md')));
  const misses = {}, byArm = {};
  for (const [key, r] of findingKeys(rows)) {
    const a = state.attempts.find((x) => `${x.arm}-${x.n}` === r.attempt);
    const text = readText(a.report);
    byArm[key] = findingsOf(text);
    misses[key] = handoffMisses(snapReport, text, state.original.suites, decisions, readText(path.join(a.reportDir, `${p.slug}-decision-sheet.md`)));
  }
  const out = { slug: p.slug, repo: p.repo, pausedAt: state.pausedAt, measuredAt: nowIso(), arms: rows, endResult, handoffMisses: misses,
    limits: ['skip-list folders are compared by file count and total size only', 'arm 0 ran after a pause; see its adjusted total'] };
  writePrivate(path.join(p.dir, 'measure.json'), JSON.stringify(out, null, 2) + '\n');
  const fFile = path.join(p.dir, 'findings.md');
  {
    const rowsOut = mergeFindingRows(parseFindingRows(readText(fFile)), groupFindings(byArm));
    const cell = (s) => String(s ?? '').replace(/\|/g, '/');
    const md = [`# Findings: ${p.slug}`, '', 'Fill in `real` (yes/no), `same as row` and `note`. Proposed groups: same file, lines within 10. A later measure keeps these three columns and adds new rows at the end.', '',
      '| row | finding | where | arms | ids | real | same as row | note |', '| --- | --- | --- | --- | --- | --- | --- | --- |',
      ...rowsOut.map((g) => `| ${g.row} | ${cell(g.title)} | ${cell(g.where)} | ${g.arms} | ${g.ids} | ${cell(g.real)} | ${cell(g.same)} | ${cell(g.note)} |`), '',
      '## Repeat comparison', '', ...repeatLines(rowsOut), '',
      '## Handoff misses', '', ...Object.entries(misses).flatMap(([a, l]) => l.map((x) => `- arm ${a}: ${x}`)), ...(Object.values(misses).flat().length ? [] : ['None detected.']), '',
      '## End-result differences', '', ...Object.entries(endResult).map(([a, l]) => `- arm ${a}: ${l === null ? 'not measured (no plan commit)' : l.length ? l.join(', ') : 'none'}`), ''];
    writePrivate(fFile, md.join('\n'));
  }
  const fmt = (n) => (n === null || n === undefined ? 'n/a' : String(n));
  console.log('| attempt | status | cache read | cache write | input | output | turns | wall min | subagents | compaction | cold start | codex | extra lookups (tok) |');
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const r of rows) {
    const sub = r.subagents.cacheRead + r.subagents.cacheWrite + r.subagents.input + r.subagents.output;
    const comp = r.compaction.cacheRead + r.compaction.cacheWrite + r.compaction.input + r.compaction.output;
    console.log(`| ${r.attempt} | ${r.status}${r.reason ? ` (${r.reason})` : ''} | ${r.totals.cacheRead} | ${r.totals.cacheWrite} | ${r.totals.input} | ${r.totals.output} | ${r.turns} | ${Math.round(r.wallMs / 600) / 100} | ${sub} | ${comp} | ${r.coldStart} | ${r.codexTokens === null ? 'not measured' : r.codexTokens} | ${fmt(r.extraLookups.tokens)} |`);
  }
  return 0;
}

// ---- compare ------------------------------------------------------------------------------

/** Parses findings.md: [{ row, arms: [..], real: 'yes'|'no'|'' }]. */
export function parseFindings(text) {
  const out = [];
  for (const l of String(text || '').split('\n')) {
    const c = l.split('|').map((x) => x.trim());
    if (c.length < 9 || !/^\d+$/.test(c[1])) continue;
    out.push({ row: Number(c[1]), arms: c[4].split(/\s+/).filter(Boolean), real: c[6].toLowerCase(), same: c[7] });
  }
  return out;
}

/** Returns the share of each repo's pipeline sessions (run reports launched in the 30 days before a date). */
export function repoWeights(repos, before) {
  const end = Date.parse(before), start = end - 30 * 86400000;
  const counts = {};
  for (const r of repos) {
    let n = 0;
    let names = [];
    try { names = readdirSync(path.join(r, '.plans', 'auto-runs')).filter((x) => x.endsWith('.md')); } catch { /* none */ }
    for (const f of names) {
      const t = reportField(readText(path.join(r, '.plans', 'auto-runs', f)), 'Launched');
      const d = t ? Date.parse(t.replace(' ', 'T')) : NaN;
      if (d >= start && d < end) n++;
    }
    counts[r] = n;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const w = {};
  for (const [r, n] of Object.entries(counts)) w[r] = total ? n / total : 0;
  return { counts, weights: w };
}

const savingOf = (base, arm) => (base === 0 ? null : (base - arm) / base);
const pct = (v) => (v === null || v === undefined || Number.isNaN(v) ? 'n/a' : `${Math.round(v * 1000) / 10}%`);

/** Computes the result of the pilot from the measure.json files. Returns { text, data }. */
export function compareRuns(runs, repos) {
  const first = runs.map((r) => r.pausedAt).sort()[0] || nowIso();
  const { counts, weights } = repoWeights(repos, first);
  const keys = ['cacheRead', 'cacheWrite', 'input', 'output'];
  const lines = ['# Handoff pilot — result', '', `Runs: ${runs.length}. Repo weights (pipeline sessions in the 30 days before ${first.slice(0, 10)}): ${repos.map((r) => `${path.basename(r)} ${counts[r]} (${pct(weights[r])})`).join(', ')}.`];
  const zeroW = repos.filter((r) => weights[r] === 0);
  if (zeroW.length) lines.push(`Weight 0 (no sessions): ${zeroW.map((r) => path.basename(r)).join(', ')}.`);
  lines.push('', '| run | arm | cache read + write | saving (observed) | saving (adjusted) | ' + keys.join(' | ') + ' |', '| --- | --- | --- | --- | --- | ' + keys.map(() => '---').join(' | ') + ' |');
  const sums = { A: { obs: 0, adj: 0, base: 0, baseAdj: 0 }, B: { obs: 0, adj: 0, base: 0, baseAdj: 0 } };
  const perRepo = {};
  const incomplete = [];
  const data = { runs: [] };
  for (const run of runs) {
    const best = (arm) => [...run.arms].reverse().find((r) => r.arm === arm && r.status === 'complete');
    for (const r of run.arms) if (r.status !== 'complete') incomplete.push(`${run.slug} ${r.attempt}: ${r.status}${r.reason ? ` (${r.reason})` : ''}`);
    const z = best('0');
    if (!z) continue;
    const cw = (t) => t.cacheRead + t.cacheWrite;
    const b0 = cw(z.totals), b0a = cw(z.adjusted || z.totals);
    lines.push(`| ${run.slug} | 0 | ${b0} | — | — | ${keys.map((k) => z.totals[k]).join(' | ')} |`);
    for (const arm of ['A', 'B']) {
      const r = best(arm);
      if (!r) continue;
      const v = cw(r.totals);
      sums[arm].obs += v; sums[arm].base += b0; sums[arm].baseAdj += b0a;
      const pr = (perRepo[run.repo] ||= { A: { v: 0, b: 0 }, B: { v: 0, b: 0 } });
      pr[arm].v += v; pr[arm].b += b0;
      data.runs.push({ slug: run.slug, arm, value: v, base: b0, saving: savingOf(b0, v) });
      lines.push(`| ${run.slug} | ${arm} | ${v} | ${pct(savingOf(b0, v))} | ${pct(savingOf(b0a, v))} | ${keys.map((k) => `${r.totals[k]} (${pct(savingOf(z.totals[k], r.totals[k]))})`).join(' | ')} |`);
    }
  }
  lines.push('', '## Savings of A and B against 0 (cache read + cache write)', '');
  data.savings = {};
  for (const arm of ['A', 'B']) {
    const raw = savingOf(sums[arm].base, sums[arm].obs), adj = savingOf(sums[arm].baseAdj, sums[arm].obs);
    let weighted = 0, wsum = 0;
    for (const [repo, pr] of Object.entries(perRepo)) {
      const s = savingOf(pr[arm].b, pr[arm].v);
      if (s === null || !(repo in weights)) continue;
      weighted += weights[repo] * s; wsum += weights[repo];
    }
    const w = wsum ? weighted / wsum : null;
    data.savings[arm] = { raw, adjusted: adj, weighted: w };
    lines.push(`- Arm ${arm}: raw ${pct(raw)}, raw against the adjusted arm 0 ${pct(adj)}, repo-weighted ${pct(w)}.`);
  }
  // quality
  lines.push('', '## Findings', '');
  const unjudged = [];
  data.quality = { A: { found: 0, missed: 0 }, B: { found: 0, missed: 0 } };
  for (const run of runs) {
    const f = parseFindings(run.findingsText);
    if (f.some((x) => x.real !== 'yes' && x.real !== 'no')) { unjudged.push(run.slug); continue; }
    for (const x of f.filter((y) => y.real === 'yes' && !y.same)) {
      for (const arm of ['A', 'B']) {
        if (x.arms.includes(arm)) data.quality[arm].found++;
        else if (x.arms.includes('0')) data.quality[arm].missed++;
      }
    }
  }
  for (const arm of ['A', 'B']) lines.push(`- Arm ${arm}: real findings found ${data.quality[arm].found}, missed (found by arm 0) ${data.quality[arm].missed}.`);
  if (unjudged.length) lines.push(`- Left out of the quality verdict (a row is not judged): ${unjudged.join(', ')}.`);
  lines.push('', '## End-result differences and handoff misses', '');
  for (const run of runs) {
    for (const arm of ['A', 'B']) {
      const d = run.endResult?.[arm];
      lines.push(`- ${run.slug} arm ${arm}: end result ${d === null || d === undefined ? 'not measured' : d.length ? d.join(', ') : 'equal'}; handoff misses ${(run.handoffMisses?.[arm] || []).length ? run.handoffMisses[arm].join('; ') : 'none'}.`);
    }
  }
  lines.push('', '## Incomplete and invalid attempts', '', ...(incomplete.length ? incomplete.map((x) => `- ${x}`) : ['None.']));
  lines.push('', '## Limits', '', '- The skip-list folders (node_modules, .pnpm-store, dist, .next, coverage) are compared by file count and total size only: a change of equal count and size is not detected.', '- Arm 0 ran after a pause: its first cache write is counted as a read in the adjusted total.', '- Codex tokens are reported per run, not in the savings.', '');
  return { text: lines.join('\n'), data };
}

/** The compare command. Returns the exit code. */
export function compare(repos) {
  const runs = [];
  for (const repo of repos) {
    const dir = path.join(repo, '.plans', 'auto-runs', 'pilot');
    let names = [];
    try { names = readdirSync(dir); } catch { continue; }
    for (const n of names.sort()) {
      const m = readText(path.join(dir, n, 'measure.json'));
      if (!m) continue;
      runs.push({ ...JSON.parse(m), repo, findingsText: readText(path.join(dir, n, 'findings.md')) || '' });
    }
  }
  if (!runs.length) return refuse('no measure.json found');
  const { text } = compareRuns(runs, repos);
  const out = path.join(repos[0], '.plans', 'auto-runs', 'pilot', 'result.md');
  writePrivate(out, text);
  console.log(`wrote ${out}`);
  return 0;
}

// ---- cleanup and status -------------------------------------------------------------------

/** The cleanup command: removes the arm worktrees, their branches and config; --all also snapshot/. */
export function cleanup(p, { arm, all }) {
  const state = readState(p);
  if (!state) return refuse(`no pilot state for ${p.slug}`);
  for (const a of state.attempts) {
    if (a.arm === '0' || (arm && a.arm !== arm) || a.removed) continue;
    if (!/-pilot-[abc]$/.test(a.worktree) || !/^auto\/.+-pilot-[abc]$/.test(a.branch)) continue;
    if (a.status === 'running' && pidAlive(a.pid)) return refuse(`attempt ${a.arm}-${a.n} is running (pid ${a.pid})`);
    removeWorktree(p.repo, a.worktree);
    tryGit(['branch', '-D', a.branch], p.repo);
    a.removed = true;
    console.log(`removed ${a.arm}-${a.n}: ${a.worktree} and ${a.branch}`);
  }
  const keep = (c) => !(c.type === 'worktree' || c.type === 'branch') || !state.attempts.some((a) => a.removed && (a.worktree === c.value || a.branch === c.value));
  state.created = state.created.filter(keep);
  if (all) {
    rmSync(p.snapshot, { recursive: true, force: true });
    // the no-push URL of a pilot worktree that stays (another arm, another pilot) needs the setting
    const pilotWts = (tryGit(['worktree', 'list', '--porcelain'], p.repo) || '').split('\n')
      .filter((l) => l.startsWith('worktree ') && /-pilot-[abc]$/.test(l));
    const unset = !pilotWts.length && state.created.some((c) => c.type === 'config' && c.value === 'extensions.worktreeConfig');
    if (unset) tryGit(['config', '--unset', 'extensions.worktreeConfig'], p.repo);
    state.created = state.created.filter((c) => (c.type === 'path' ? c.value !== p.snapshot && existsSync(c.value) : c.type === 'config' ? !unset : true));
    state.snapshotRemoved = true;
    console.log('removed snapshot/');
  }
  saveState(p, state);
  return 0;
}

/** Returns the status lines of each attempt. */
export function statusLines(state) {
  if (!state) return ['no pilot'];
  const out = [`${state.slug}: base ${String(state.baseCommit).slice(0, 12)}, paused ${state.pausedAt}${state.failed ? `, snapshot failed: ${state.failed}` : ''}${state.stopped ? `, stopped: ${state.stopped}` : ''}`];
  for (const a of state.attempts) out.push(`${a.arm}-${a.n}\t${a.status}${a.reason ? ` (${a.reason})` : ''}\tsessions ${a.sessions.length}\t${a.worktree}${a.removed ? ' (removed)' : ''}`);
  return out;
}

// ---- command line -------------------------------------------------------------------------

/** Parses the command line. Returns { cmd, pos: [..], opts } or { usage }. */
export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = { repo: [] }, pos = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--repo' || a === '--base' || a === '--attempt' || a === '--arm') {
      if (!rest[i + 1]) return { usage: true };
      if (a === '--repo') opts.repo.push(path.resolve(rest[++i])); else opts[a.slice(2)] = rest[++i];
    } else if (a === '--offline' || a === '--allow-large' || a === '--all') opts[a.slice(2).replace('-l', 'L')] = true;
    else if (a.startsWith('--')) return { usage: true };
    else pos.push(a);
  }
  if (!opts.repo.length) opts.repo.push(process.cwd());
  return { cmd, pos, opts };
}

const USAGE = readFileSync(SELF, 'utf8').split('\n').slice(4, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n');

/** Runs one command. Returns the exit code. */
export function main(argv) {
  const a = parseArgs(argv);
  if (a.usage || !a.cmd) { console.error(USAGE); return 2; }
  const home = process.env.HOME || os.homedir();
  const repo = a.opts.repo[0];
  const SLUG_RE = /^[A-Za-z0-9._-]+$/;
  try {
    switch (a.cmd) {
      case 'snapshot': {
        if (!SLUG_RE.test(a.pos[0] || '')) break;
        return snapshot(pathsOf(repo, a.pos[0]), { base: a.opts.base, allowLarge: a.opts.allowLarge, home });
      }
      case 'run-arm': {
        const [arm, slug] = a.pos;
        if (!['0', 'A', 'B', 'C'].includes(arm) || !SLUG_RE.test(slug || '')) break;
        return runArm(pathsOf(repo, slug), arm, { offline: a.opts.offline });
      }
      case 'drive': {
        const [arm, slug] = a.pos;
        if (!['0', 'A', 'B', 'C'].includes(arm) || !SLUG_RE.test(slug || '') || !a.opts.attempt) break;
        const p = pathsOf(repo, slug);
        if ((arm !== '0' || a.opts.offline) && !process.env.PILOT_GH_READONLY_TOKEN) return refuse('PILOT_GH_READONLY_TOKEN is not set');
        const att = drive(p, arm, a.opts.attempt, { offline: a.opts.offline, home });
        console.log(`${att.arm}-${att.n}: ${att.status}${att.reason ? ` (${att.reason})` : ''}`);
        return att.status === 'complete' ? 0 : 1;
      }
      case 'status': {
        if (!SLUG_RE.test(a.pos[0] || '')) break;
        for (const l of statusLines(readState(pathsOf(repo, a.pos[0])))) console.log(l);
        return 0;
      }
      case 'check-original': {
        if (!SLUG_RE.test(a.pos[0] || '')) break;
        const p = pathsOf(repo, a.pos[0]);
        const state = readState(p);
        if (!state || state.failed) return refuse(`no snapshot for ${p.slug}`);
        const ran0 = state.attempts.find((x) => x.arm === '0');
        if (ran0) return refuse(`arm 0 already ran (attempt 0-${ran0.n}): it changed the original, so the guard no longer applies`);
        const g = checkOriginal(p, state);
        if (!g.ok) {
          for (const x of state.attempts) if (x.arm !== '0') x.status = 'invalid';
          saveState(p, state);
          for (const l of g.problems) console.error(l);
          console.error('the attempts are marked invalid; arm 0 does not start until the owner looks');
          return 1;
        }
        console.log('the original is unchanged and GitHub has no pilot branch or PR');
        return 0;
      }
      case 'preflight-codex': {
        if (!a.pos[0]) break;
        const r = preflightCodex(path.resolve(a.pos[0]));
        if (!r.ok) { console.error(`codex refused: ${r.text}`); return 1; }
        console.log('codex read: OK');
        return 0;
      }
      case 'measure': {
        if (!SLUG_RE.test(a.pos[0] || '')) break;
        return measure(pathsOf(repo, a.pos[0]), { home });
      }
      case 'compare': return compare(a.opts.repo);
      case 'cleanup': {
        if (!SLUG_RE.test(a.pos[0] || '') || (a.opts.arm && !['A', 'B', 'C'].includes(a.opts.arm))) break;
        return cleanup(pathsOf(repo, a.pos[0]), { arm: a.opts.arm, all: a.opts.all });
      }
      case 'night': {
        const plan = path.basename(a.pos[0] || '');
        const slug = plan.replace(/\.md$/, '');
        if (!plan.endsWith('.md') || !SLUG_RE.test(slug)) break;
        if (!process.env.PILOT_GH_READONLY_TOKEN) return refuse('PILOT_GH_READONLY_TOKEN is not set (arms A and B need the read-only token)');
        const pollMs = Number(process.env.HANDOFF_PILOT_POLL_MS || 60000);
        return night(pathsOf(repo, slug), plan, { offline: a.opts.offline, home, pollMs, maxMs: 10 * 60 * 60 * 1000 });
      }
      default: break;
    }
  } catch (e) {
    console.error(`handoff-pilot ${a.cmd}: ${String(e.stderr || '').trim().split('\n')[0] || e.message}`);
    return 2;
  }
  console.error(USAGE);
  return 2;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(SELF)) process.exitCode = main(process.argv.slice(2));
