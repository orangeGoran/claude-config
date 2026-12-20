#!/usr/bin/env node
// plan-lanes.mjs — compute which .plans/ plans can run in parallel.
//
//   node .claude/scripts/plan-lanes.mjs [--json]
//
// Reads every top-level .plans/*.md, extracts the repo files each plan says it
// will touch, and groups plans into "lanes" = connected components of the
// hard-conflict graph. Plans in DIFFERENT lanes can run concurrently in separate
// worktrees; plans in the SAME lane must be serialized.
//
// Hard conflict  = the two plans share more than MINOR_MAX_SHARED code files
//                  (files not soft and not docs). Forces serialization.
// Minor conflict = the two plans share 1..MINOR_MAX_SHARED code files. Reported,
//                  but does not force serialization: fix the merge conflict by hand.
// Soft conflict  = shared append-only files (registrations, translations,
//                  generated types, the version bump). Reported only.
// Waiting       = the plan header has a "- **Waits for**:" line that the plans dashboard's watcher has not seen met, or the lines changed after its last check. A waiting plan stays in its lane but is never in the batch: the watcher can start it by itself when it is met.
//
// Repo-specific settings are in the CONFIG block; the rest is the same in every
// repo that has this script (template: claude-config skills/bootstrap-project).
// Pure data, no judgment.
import { readFileSync, readdirSync, existsSync, realpathSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// ============================ CONFIG (claude-config) ============================
// EDIT 1: the repo values below. Written by /bootstrap-project; change them when the
// layout changes. Everything outside this block is the same in every repo.

// Plans name their base in a `**Base**:` line; this is the fallback.
const BASE = process.env.PLAN_LANES_BASE || 'main';

// A full path under one of these roots is a repo file even when it does not exist
// yet (the plan creates it). Anything else must resolve to a tracked file.
const FOOTPRINT_ROOTS = ['apps/dashboard/', 'apps/dashboard/page/', 'apps/dashboard/features/', 'apps/scout/', 'apps/ab-test/', 'apps/test-worker/', 'apps/plans-mac/', 'test/', 'scripts/', 'skills/', 'docs/', '.github/'];
const ROOT_FILES = new Set(['package.json', 'CLAUDE.md', 'README.md', 'AGENTS.md', '.gitignore']);
// Docs that plans rewrite like code (the parent plan). Two plans that both edit one
// are a minor overlap (one shared file), not a lane.
const HARD_DOCS = new Set(['docs/roadmap.md']);

// Files many plans touch only to append or regenerate. Counting them as hard
// conflicts would collapse every plan into one lane; the merge is a few lines.
// Add module registration files, barrels and generated types here when they exist.
const SOFT_FILES = new Set(['README.md', 'docs/plans-dashboard.md', '.gitignore', 'package.json']);
const SOFT_PATTERNS = [
  /^changelog\.d\//,          // one new entry per plan
];
// Never repo footprint (build output, run state). layout.lanes.ignorePatterns in bootstrap.json.
const IGNORE_PATTERNS = [/(^|\/)(dist|build|coverage|node_modules|\.build)\//];

// Without a `## Affected files` section, read the files from these sections
// (heading starts with the text). Without those either, the whole plan minus SKIP.
// layout.lanes.scopeSections and layout.lanes.skipSections in bootstrap.json.
const SCOPE_SECTIONS = ['implementation steps', 'steps'];
// 'reference implementation': files a plan only reads, never changes
const SKIP_SECTIONS = ['context', 'reference implementation', 'out of scope', 'follow-ups', 'how to verify', 'open questions'];

// A plan whose migration file a generator writes names no migrations/ path. These words
// in the plan text mark it as a plan that adds a migration too.
const MIGRATION_HINTS = ['migration:generate'];

// readable lane label for one file: the first capture group of the first pattern that
// matches (layout.lanes.labelPatterns in bootstrap.json). The default: <container>/<name>
// for app and package folders, else the top folder. EDIT 2: add a deeper rule for big source folders.
const LABEL_PATTERNS = [/^((?:apps|packages|services|libs|native|src\/domains|src\/modules)\/[^/]+)/, /^([^/]+)\//];
const areaOf = (f) => {
  for (const re of LABEL_PATTERNS) {
    const m = f.match(re);
    if (m) return m[1] ?? m[0];
  }
  return f;
};
// ============================================================================

const PLANS_DIR = process.env.PLAN_LANES_PLANS_DIR
  ? path.resolve(process.env.PLAN_LANES_PLANS_DIR) : path.join(REPO, '.plans');
const DONE_DIR = path.join(REPO, '.plans', 'done');
const RUNS_DIR = path.join(REPO, '.plans', 'auto-runs');
const VALID_DIR = path.join(REPO, '.plans', '.validations');
// The plans dashboard's central state for this repo: plan statuses and tags always,
// summaries when the repo has no tracked copy (same folder as the dashboard's resolveProject: the registry name).
/**
 * Returns the dashboard's name of this repo: the registry entry whose root is this repo or, in a linked worktree,
 * its main checkout; else the folder name of the main checkout.
 * It compares real paths, because Node starts the script by its real path (/private/var/… on macOS).
 */
function projectName() {
  const real = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
  // a linked worktree (../worktrees/<repo>/<slug>) belongs to the project of its main checkout
  let main = REPO;
  try {
    const common = path.resolve(REPO, execFileSync('git', ['-C', REPO, 'rev-parse', '--git-common-dir'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    if (path.basename(common) === '.git') main = path.dirname(common);
  } catch { /* not a git repo: use REPO */ }
  try {
    const list = JSON.parse(readFileSync(path.join(os.homedir(), '.claude', 'pipeline-projects.json'), 'utf8')).projects;
    if (Array.isArray(list)) {
      const roots = new Set([real(REPO), real(main)]);
      const hit = list.find((x) => x && typeof x.name === 'string' && typeof x.root === 'string'
        && roots.has(real(x.root.replace(/^~(?=\/|$)/, os.homedir()))));
      if (hit) return hit.name;
    }
  } catch { /* no registry or bad JSON: use the folder name */ }
  return path.basename(main);
}
const CENTRAL_STATE = path.join(os.homedir(), '.claude', 'pipeline-dashboard', 'state', projectName());
const pick = (...files) => files.find((f) => existsSync(f)) ?? files[0];
// statuses and tags: the dashboard keeps them centrally for every project, never in the repo
const META_FILE = path.join(CENTRAL_STATE, 'plan-meta.json');
const SUMMARY_CACHE = pick(path.join(RUNS_DIR, 'plan-summaries.json'), path.join(CENTRAL_STATE, 'plan-summaries.json'));
const GENERIC_RUNS = path.join(CENTRAL_STATE, 'runs.json');
// the dashboard watcher's result: met[slug], waits[slug] ([{ text, met, error }] of its last check) and checkedAt (server.mjs saveWatch)
const WATCH_FILE = path.join(CENTRAL_STATE, 'watch.json');

const MINOR_MAX_SHARED = 2;
const WAIT_STALE_MS = 10 * 60 * 1000;   // ten watcher ticks of 60 s

// a missing or bad file, and a file that holds null, a number or a string, read as {}
const readJson = (f) => {
  try { const v = JSON.parse(readFileSync(f, 'utf8')); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
};
const readText = (f) => { try { return readFileSync(f, 'utf8'); } catch { return null; } };
const gitLines = (args) => {
  try {
    return execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024 })
      .split('\n').map((l) => l.trim()).filter(Boolean);
  } catch { return []; }   // missing branch etc. — treat as no evidence
};
// One git call per worktree and per run branch, side by side. One by one they took 30 s in
// a repo with 170 worktrees and 180 run branches, and the dashboard and verify.mjs time out.
const GIT_JOBS = Math.max(4, Math.min(16, os.availableParallelism?.() ?? os.cpus().length));
const gitLinesAsync = (args) => new Promise((resolve) => {
  execFile('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }, (err, out) =>
    resolve(err ? [] : out.split('\n').map((l) => l.trim()).filter(Boolean)));
});
const gitLinesMany = async (argsList) => {
  const out = new Array(argsList.length);
  let next = 0;
  const worker = async () => { while (next < argsList.length) { const i = next++; out[i] = await gitLinesAsync(argsList[i]); } };
  await Promise.all(Array.from({ length: Math.min(GIT_JOBS, argsList.length) }, worker));
  return out;
};

// --- plan text helpers ------------------------------------------------------------
// Split a plan into `## ` sections. A line scanner, not a regex: multiline anchors
// around `\s*` silently swallow or truncate bodies. `###` stays inside its section.
function sectionsOf(text) {
  const out = [{ title: null, body: [] }];
  for (const line of text.split('\n')) {
    const h = line.match(/^#{1,2} (.*)$/);
    if (h) out.push({ title: h[1].trim().toLowerCase(), body: [] });
    else out.at(-1).body.push(line);
  }
  return out.map((s) => ({ title: s.title, body: s.body.join('\n') }));
}
// `- **Branch**: fix/x` style header fields (same pattern as the dashboard's planBranch)
const field = (text, name) =>
  (text.match(new RegExp(String.raw`^\s*[-*]\s*\*\*${name}\*\*:\s*` + '`?([\\w./:-]+)`?\\s*$', 'm')) || [])[1] ?? null;
/**
 * Reads the `- **Waits for**:` lines of the plan header (the text before the first `## ` line).
 * Lines inside a ``` fence do not count, and backticks are removed. Same rules as the dashboard's parseWaitsFor.
 * Returns the condition texts in header order (an empty list when there is none).
 */
function waitsForLines(text) {
  const out = [];
  let fence = false;
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;   // a `## ` line inside an example block does not end the header
    if (line.startsWith('## ')) break;
    const m = line.match(/^\s*[-*]\s*\*\*Waits for\*\*:\s*(.+?)\s*$/);
    if (m) out.push(m[1].replace(/`/g, '').trim());
  }
  return out;
}

// --- file classification ----------------------------------------------------------
// A SOFT_FILES entry that ends in / is a folder: every file under it is soft.
const SOFT_DIRS = [...SOFT_FILES].filter((s) => s.endsWith('/'));
const isSoft = (f) => SOFT_FILES.has(f) || SOFT_DIRS.some((d) => f.startsWith(d)) || SOFT_PATTERNS.some((r) => r.test(f));
const isDoc = (f) => f.endsWith('.md') && !HARD_DOCS.has(f);
const isIgnored = (f) => IGNORE_PATTERNS.some((r) => r.test(f));
const isFootprint = (f) => !isIgnored(f)
  && (ROOT_FILES.has(f) || HARD_DOCS.has(f) || FOOTPRINT_ROOTS.some((r) => f.startsWith(r)));
const isHard = (f) => isFootprint(f) && !isDoc(f) && !isSoft(f);

// --- name -> repo file -------------------------------------------------------------
// Plans name files as full paths, partial paths (`components/d4/X.tsx`) or bare
// names with a line (`AdminSidebar.tsx:348`). Resolve partial names by a unique
// suffix match against the tracked files; an ambiguous name (`page.tsx`) is dropped
// and reported, never guessed.
const EXT = 'tsx?|jsx?|mjs|cjs|json|css|scss|html|ya?ml|sql|sh|md|swift|py|conf|toml|example';
const TOKEN_RE = new RegExp(String.raw`(?<![\w.@/()\[\]-])([\w.@()\[\]-]+(?:\/[\w.@()\[\]-]+)*\.(?:${EXT}))(?![\w/])`, 'g');
const tracked = gitLines(['ls-files']);
const trackedSet = new Set(tracked);
// CONFIG paths that match no tracked file: after a layout change (an app moved to the
// repo root) every plan names "unknown" files and nothing is schedulable. Say which.
const configWarnings = tracked.length ? [
  // a submodule is one tracked entry without the slash ("contracts", not "contracts/…")
  ...FOOTPRINT_ROOTS.filter((r) => !tracked.some((f) => f.startsWith(r) || f === r.replace(/\/$/, ''))).map((r) => `root ${r} has no tracked file`),
  ...[...ROOT_FILES, ...HARD_DOCS, ...SOFT_FILES].filter((f) => !trackedSet.has(f) && !tracked.some((t) => t.startsWith(f.replace(/\/?$/, '/'))))
    .map((f) => `file ${f} is not tracked`),
] : [];
const bySuffix = new Map();
for (const f of tracked) {
  const parts = f.split('/');
  for (let i = 1; i < parts.length; i++) {
    const s = parts.slice(i).join('/');
    if (!bySuffix.has(s)) bySuffix.set(s, []);
    bySuffix.get(s).push(f);
  }
}
function resolveName(tok) {
  const t = tok.replace(/^\.\//, '');
  if (t.startsWith('.plans/') || t.includes('..') || isIgnored(t)) return null;
  if (trackedSet.has(t) || isFootprint(t)) return { file: t };
  const c = bySuffix.get(t) || [];
  return c.length === 1 ? { file: c[0] } : { unresolved: t, candidates: c.length };
}
// `src/app/…/d3/page.tsx`: a path with the middle left out
const ELIDED_RE = new RegExp(String.raw`(?<![\w.@/()\[\]-])([\w.@()\[\]-]+(?:\/[\w.@()\[\]-]+)*)\/(?:…|\.\.\.)\/([\w.@()\[\]-]+(?:\/[\w.@()\[\]-]+)*\.(?:${EXT}))(?![\w/])`, 'g');
function resolveElided(prefix, suffix) {
  const c = tracked.filter((f) => f.startsWith(prefix + '/') && f.endsWith('/' + suffix));
  return c.length === 1 ? { file: c[0] } : { unresolved: `${prefix}/…/${suffix}`, candidates: c.length };
}

// The files a plan says it will edit.
function footprintOf(text) {
  // `## Affected files` lists edits only; other sections also name files the plan
  // merely READS to copy a pattern, and counting those invents conflicts.
  const secs = sectionsOf(text);
  const affected = secs.filter((s) => s.title === 'affected files');
  const scoped = secs.filter((s) => s.title && SCOPE_SECTIONS.some((p) => s.title.startsWith(p)));
  let scope, footprintSource;
  if (affected.length) { scope = affected; footprintSource = 'affected-files-section'; }
  else if (scoped.length) { scope = scoped; footprintSource = 'steps-sections'; }
  else {
    scope = secs.filter((s) => !s.title || !SKIP_SECTIONS.some((p) => s.title.startsWith(p)));
    footprintSource = 'whole-document';
  }
  const raw = new Set(), unresolved = new Set();
  for (const s of scope) {
    const found = [];
    const body = s.body.replace(ELIDED_RE, (_, prefix, suffix) => { found.push(resolveElided(prefix, suffix)); return ' '; });
    for (const m of body.matchAll(TOKEN_RE)) found.push(resolveName(m[1]));
    for (const r of found) {
      if (r?.file) raw.add(r.file);
      else if (r?.unresolved && !r.unresolved.endsWith('.md')) unresolved.add(r.candidates ? `${r.unresolved} (${r.candidates} matches)` : r.unresolved);
    }
  }
  const files = [...raw].sort();
  return {
    files,
    hard: files.filter(isHard),
    soft: files.filter((f) => isFootprint(f) && (isSoft(f) || isDoc(f))),
    unresolved: [...unresolved].sort(),
    footprintSource,
  };
}

const meta = readJson(META_FILE);
const summaries = readJson(SUMMARY_CACHE);
// a file that holds null or a number reads as no watcher state (readJson)
const watch = readJson(WATCH_FILE);

/**
 * The one place that decides if a plan's conditions are met. It reads the dashboard watcher's result and never checks a condition itself.
 * A stored met[slug] === true counts at any age: the conditions do not go back. Without it the plan waits (the safe side).
 * When the watcher saved other condition texts (waits[slug]) than the plan has now, the owner changed the lines: the plan is not met.
 * Returns null when the plan has no condition, else { conditions, met, checkedAt, stale, note, results }.
 * `results` is the watcher's [{ text, met, error }] when its texts are the same as the plan's, else null.
 */
function waitStateOf(slug, conditions) {
  if (!conditions.length) return null;
  const saved = Array.isArray(watch.waits?.[slug]) ? watch.waits[slug] : null;
  const same = !!saved && saved.length === conditions.length && saved.every((w, i) => w && w.text === conditions[i]);
  const changed = !!saved && !same;
  const met = watch.met?.[slug] === true && !changed;
  const results = same ? saved.map(({ text, met: ok, error }) => ({ text, met: ok === true, error: error ?? null })) : null;
  const errors = (results || []).filter((r) => r.error);
  const checkedAt = typeof watch.checkedAt === 'string' ? watch.checkedAt : null;
  const age = checkedAt ? Date.now() - Date.parse(checkedAt) : NaN;
  const stale = !(age >= 0 && age < WAIT_STALE_MS);   // no time, a bad time and a future time are stale
  const when = Number.isFinite(age) && age >= 0 ? Math.round(age / 60000) + ' min ago' : 'at an unknown time';
  const status = meta[slug]?.status;
  const note = met ? null
    : status === 'parked' || status === 'proposed' ? `status ${status}: the watcher does not start it by itself`
    // the watcher skips a plan with a run report (server.mjs watchProject: `p.run`), so it never checks or starts it
    : slug in runStatus ? `run report .plans/auto-runs/${slug}.md exists: the watcher does not check or start it; launch it by hand when the condition is met`
    : !Object.keys(watch).length ? 'no watcher state: start the plans dashboard to check the conditions'
    // the watcher skips a plan it started before (watcher.mjs: `next.launched`); after a failed start with no run and no
    // worktree it checks the changed lines again only when it knows the old lines (the start record or watch.json waits)
    : changed && watch.launched?.[slug] ? 'the Waits for lines changed after the watcher started the plan: the watcher checks them again only when that start failed and it knows the old lines; else launch it by hand when the condition is met'
    : changed ? "the Waits for lines changed after the watcher's last check: it checks them again on its next tick"
    // checkedAt moves only when the watcher's PR read works (server.mjs watchProject step 1)
    : stale ? `watcher last checked ${checkedAt ? when : 'never'}: start the plans dashboard, or check that its gh can read the PRs`
    : errors.length ? errors.map((r) => `cannot check: ${r.text} (${r.error})`).join('; ')
    : null;
  return { conditions, met, checkedAt, stale, note, results };
}

// --- collect plans -----------------------------------------------------------------
const planFiles = (() => { try { return readdirSync(PLANS_DIR).filter((f) => f.endsWith('.md') && !f.startsWith('.')).sort(); } catch { return []; } })();
const planText = Object.fromEntries(planFiles.map((f) => [f.slice(0, -3), readFileSync(path.join(PLANS_DIR, f), 'utf8')]));

// branch and base of every known plan (top-level and done/), so a worktree on a
// plan-named branch (fix/x) maps back to its plan
const planBranch = {}, planBase = {}, planPr = {};
/**
 * Returns true when a value can be the base of a run: BASE, or sprint/<name> with <name> as in
 * SPRINT_NAME_RE of the plans dashboard (apps/dashboard/features/sprints/sprints.mjs of claude-config).
 * auto-pipeline.sh base_problem() uses the same rule.
 */
const isRunBase = (b) => b === BASE || /^sprint\/[a-z0-9][a-z0-9-]{0,39}$/.test(b ?? '');
/**
 * Returns true when a value can be the stacked base of the run `slug`: auto/<name>, where <name> matches
 * ^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$, has no "..", does not end in ".lock", and is not `slug`.
 * auto-pipeline.sh stack_problem() uses the same rule.
 */
const isStackBase = (b, slug) => {
  const m = /^auto\/([A-Za-z0-9_-][A-Za-z0-9._-]{0,199})$/.exec(b ?? '');
  return !!m && !m[1].includes('..') && !m[1].endsWith('.lock') && m[1] !== slug;
};
const noteHeader = (slug, text) => {
  planBranch[slug] = field(text, 'Branch') || `auto/${slug}`;
  const base = field(text, 'Base');
  planBase[slug] = isRunBase(base) ? base : BASE;
  const pr = field(text, 'PR');
  if (pr) planPr[slug] = (pr.match(/(\d+)\/?$/) || [])[1] ?? null;
};
if (existsSync(DONE_DIR)) {
  for (const f of readdirSync(DONE_DIR).filter((x) => x.endsWith('.md'))) {
    const t = readText(path.join(DONE_DIR, f));
    if (t) noteHeader(f.slice(0, -3), t);
  }
}
for (const [slug, text] of Object.entries(planText)) noteHeader(slug, text);
const branchOf = (slug) => planBranch[slug] || `auto/${slug}`;
const baseOf = (slug) => planBase[slug] || BASE;
const slugOfBranch = new Map(Object.entries(planBranch).map(([s, b]) => [b, s]));
const autoSlug = (b) => (b.match(/^auto\/(.+)$/) || [])[1];
const branchSlug = (b) => slugOfBranch.get(b) ?? autoSlug(b);

// --- auto-pipeline reports -----------------------------------------------------------
const RUN_SIDE_REPORTS = ['-pr-body.md', '-pr-body-live.md', '-codex.md', '-decision-sheet.md', '-test-review.md', '-handoff.md'];
// the ticket bodies of skill-auto-pipeline item 7.5: <slug>-ticket-D<n>.md
const TICKET_BODY_RE = /-ticket-D\d+\.md$/;
const runStatus = Object.create(null);   // no prototype: a plan named `constructor` has no report
if (existsSync(RUNS_DIR)) {
  for (const f of readdirSync(RUNS_DIR)) {
    if (!f.endsWith('.md') || RUN_SIDE_REPORTS.some((x) => f.endsWith(x)) || TICKET_BODY_RE.test(f)) continue;
    const text = readFileSync(path.join(RUNS_DIR, f), 'utf8');
    const m = text.match(/^## Status:\s*(.*)$/m);
    runStatus[f.slice(0, -3)] = m ? m[1].trim() : 'unknown';
    // the report keeps the base that the run's worktree really has (auto-pipeline.sh writes it):
    // it wins over the plan header; an old report with no Base line, or a bad value, means BASE
    const b = (text.match(/^- \*\*Base\*\*:[ \t]*`?([^`\r\n]*?)`?[ \t]*\r?$/m) || [])[1];
    // a stacked run (Base auto/<parent>) lands on its Final base: that is the plan base here. The branch
    // is then compared with the final base, so its file list holds the parent's files too: a wider lane is safe
    const fb = (text.match(/^- \*\*Final base\*\*:[ \t]*`?([^`\r\n]*?)`?[ \t]*\r?$/m) || [])[1];
    const slug = f.slice(0, -3);
    planBase[slug] = isStackBase(b, slug) && isRunBase(fb) ? fb : isRunBase(b) ? b : BASE;
  }
}

// --- dashboard runs without a pipeline (they run in the main checkout) --------------
const pidAlive = (pid) => { try { return !!pid && (process.kill(pid, 0), true); } catch { return false; } };
const genericLive = new Set(Object.entries(readJson(GENERIC_RUNS))
  .filter(([, r]) => r && r.exitCode == null && pidAlive(r.pid)).map(([s]) => s));

// --- live worktrees ------------------------------------------------------------------
// A worktree holding uncommitted work is finished-but-unreviewed: its lane is
// OCCUPIED no matter what the branch says.
const localBranches = new Set(gitLines(['branch', '--format=%(refname:short)']));
const worktreePath = new Map();   // slug -> worktree directory
const worktreeDirty = new Set();
const pendingFiles = new Map();   // slug -> Set(repo paths held uncommitted)
{
  let cwd = null;
  for (const line of gitLines(['worktree', 'list', '--porcelain'])) {
    const w = line.match(/^worktree (.+)$/);
    if (w) { cwd = w[1]; continue; }
    const b = line.match(/^branch refs\/heads\/(.+)$/);
    const slug = b && cwd !== REPO && branchSlug(b[1]);
    if (!slug) continue;
    worktreePath.set(slug, cwd);
  }
  const slugs = [...worktreePath.keys()];
  // the untracked cache makes a repeat status about 5x faster (the scan for untracked files is most of it)
  const statuses = await gitLinesMany(slugs.map((s) => ['-C', worktreePath.get(s), '-c', 'core.untrackedCache=true',
    'status', '--porcelain', '--ignore-submodules=all']));
  slugs.forEach((slug, i) => {
    const dirty = statuses[i]
      .map((l) => l.replace(/^.{1,2}\s+/, '').split(' -> ').pop())
      .filter((f) => f && !f.startsWith('.plans/'));
    if (!dirty.length) return;
    worktreeDirty.add(slug);
    pendingFiles.set(slug, new Set(dirty));
  });
}

// --- did a run actually ship? ----------------------------------------------------------
// Not `git branch --merged`: a branch with zero own commits reads as merged, and a
// squash-merged branch never does. Strongest evidence first:
//   1. .plans/done/<slug>.md tracked on the base branch.
//   2. every commit on the branch has an equivalent on its base (`git cherry`).
const shippedCommit = Object.create(null);   // slug -> landing commit (or null); no prototype, as runStatus
const refCache = new Map(), goneCache = new Map();   // base -> refOf() / baseGone() result
/**
 * Returns the git ref of a run base. BASE stays as it is (today's behavior). Another base (a
 * sprint branch) is origin/<base> when that remote-tracking ref exists: the main checkout never
 * checks out a sprint branch, and origin/<base> is what auto-pipeline.sh fetched. Else the name.
 */
const refOf = (base) => {
  if (base === BASE) return base;
  if (!refCache.has(base)) {
    refCache.set(base, gitLines(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${base}`]).length ? `origin/${base}` : base);
  }
  return refCache.get(base);
};
/**
 * Returns true when a base other than BASE has no branch any more: no origin/<base> and no local
 * <base> (for example a sprint branch that was merged back and deleted, and `fetch --prune` removed
 * its remote-tracking ref). Such a base has no done files to read.
 */
const baseGone = (base) => {
  if (base === BASE) return false;
  if (!goneCache.has(base)) goneCache.set(base, !gitLines(['rev-parse', '--verify', '--quiet', `${refOf(base)}^{commit}`]).length);
  return goneCache.get(base);
};
for (const base of new Set([BASE, ...Object.values(planBase)])) {
  const ref = refOf(base);
  // the last commit that touched each done file: one history pass, not one `git log` per file
  const lastCommit = new Map();
  let commit = null;
  for (const line of gitLines(['log', '-c', '--format=%x00%h', '--name-only', ref, '--', '.plans/done/'])) {
    if (line.startsWith('\0')) { commit = line.slice(1); continue; }
    if (!lastCommit.has(line)) lastCommit.set(line, commit);
  }
  for (const f of gitLines(['ls-tree', '-r', '--name-only', ref, '.plans/done/'])) {
    const m = f.match(/\.plans\/done\/(.+)\.md$/);
    // a done file marks its slug shipped only on the slug's own base: a done file on BASE does
    // not mark a sprint run shipped, and the other way round. When the slug's base has no branch
    // any more (baseGone), a done file on BASE counts again: there is no other evidence left
    if (!m || m[1] in shippedCommit) continue;
    if (baseOf(m[1]) !== base && !(base === BASE && baseGone(baseOf(m[1])))) continue;
    shippedCommit[m[1]] = lastCommit.get(f) ?? null;
  }
}
const branchOwnCommits = Object.create(null);
const candidateSlugs = [...new Set([...worktreePath.keys(), ...planFiles.map((f) => f.slice(0, -3)),
  ...[...localBranches].map(autoSlug).filter(Boolean)])].filter((slug) => localBranches.has(branchOf(slug)));
// A branch whose tip the base already holds has no commit of its own: `git cherry` prints nothing.
// One `git branch --merged` per base finds them all, so only the other branches need a cherry call.
const mergedInto = new Map();
for (const base of new Set(candidateSlugs.map(baseOf))) {
  mergedInto.set(base, new Set(gitLines(['branch', '--merged', refOf(base), '--format=%(refname:short)'])));
}
const cherrySlugs = candidateSlugs.filter((slug) => !mergedInto.get(baseOf(slug)).has(branchOf(slug)));
const cherryOut = await gitLinesMany(cherrySlugs.map((slug) => ['cherry', refOf(baseOf(slug)), branchOf(slug)]));
const cherryOf = new Map(cherrySlugs.map((slug, i) => [slug, cherryOut[i]]));
const cherries = candidateSlugs.map((slug) => cherryOf.get(slug) ?? []);
const baseTip = new Map();
candidateSlugs.forEach((slug, i) => {
  const cherry = cherries[i];
  branchOwnCommits[slug] = cherry.filter((l) => l.startsWith('+')).length;
  if (cherry.length && cherry.every((l) => l.startsWith('-')) && !(slug in shippedCommit)) {
    const base = baseOf(slug);
    if (!baseTip.has(base)) baseTip.set(base, gitLines(['log', '-1', '--format=%h', refOf(base)])[0] ?? null);
    shippedCommit[slug] = baseTip.get(base);
  }
});

// --- run state: uncommitted work outranks any merge evidence ---------------------------
const runState = (slug) => {
  if (worktreeDirty.has(slug)) return 'awaiting-review';          // lane OCCUPIED
  if (slug in shippedCommit) return 'shipped';                     // lane FREE
  if (genericLive.has(slug) || worktreePath.has(slug) || branchOwnCommits[slug]) return 'in-flight';
  return runStatus[slug] ? 'stale-report' : 'not-started';
};
const occupied = (state) => state === 'in-flight' || state === 'awaiting-review';

// --- plans with uncommitted edits: never launch a half-written plan ---------------------
const dirtyPlans = new Set();
for (const line of gitLines(['status', '--porcelain', '--', '.plans'])) {
  const m = line.match(/\.plans\/([^/]+)\.md$/);
  if (m) dirtyPlans.add(m[1]);
}

// --- validation evidence ---------------------------------------------------------------
// Report forms: new `validation-claude`, `validation-codex`; old `validation`, `codex-raw`, `codex`.
// A name belongs to one plan only, so no list of plans is needed. Counts are distinct rounds.
// Objects with no prototype: a file name such as `constructor-validation-1.md` must not hit Object.prototype.
// An empty report (only blank lines, for example a Codex run that stopped early) does not count.
const validationRounds = Object.create(null);
if (existsSync(VALID_DIR)) {
  const seen = Object.create(null);
  const hasText = (file) => { try { return readFileSync(file, 'utf8').trim() !== ''; } catch { return false; } };
  for (const f of readdirSync(VALID_DIR)) {
    const m = f.match(/^(.*?)-(validation-claude|validation-codex|validation|codex-raw|codex)-(\d+)\.md$/);
    if (!m || !hasText(path.join(VALID_DIR, f))) continue;
    const who = m[2] === 'validation-claude' || m[2] === 'validation' ? 'claude' : 'codex';
    seen[m[1]] ??= { claude: new Set(), codex: new Set(), rounds: new Set() };
    seen[m[1]][who].add(m[3]);
    seen[m[1]].rounds.add(m[3]);
  }
  for (const [slug, s] of Object.entries(seen)) {
    validationRounds[slug] = { claude: s.claude.size, codex: s.codex.size, rounds: s.rounds.size };
  }
}

// --- files held by active runs -----------------------------------------------------------
// uncommitted (worktree edits), committed (branch commits not on base), planned (the
// run's own plan — the only signal for a run that just started). Worktree copy wins.
const launchedSlugs = new Set([...worktreePath.keys(), ...Object.keys(runStatus), ...genericLive,
  ...Object.entries(branchOwnCommits).filter(([, n]) => n).map(([s]) => s)]);
const heldByRun = new Map();
for (const slug of launchedSlugs) {
  const state = runState(slug);
  if (!occupied(state)) continue;
  const uncommitted = [...(pendingFiles.get(slug) ?? [])];
  const committed = localBranches.has(branchOf(slug))
    ? gitLines(['diff', '--name-only', `${refOf(baseOf(slug))}...${branchOf(slug)}`]).filter((f) => !f.startsWith('.plans/'))
    : [];
  const planCopy = [worktreePath.has(slug) && path.join(worktreePath.get(slug), '.plans', `${slug}.md`),
    path.join(PLANS_DIR, `${slug}.md`)].filter(Boolean).find((f) => existsSync(f));
  const planned = planCopy ? footprintOf(readFileSync(planCopy, 'utf8')).hard : [];
  heldByRun.set(slug, {
    state,
    all: new Set([...uncommitted, ...committed, ...planned].filter(isHard)),
    bySource: { uncommitted: new Set(uncommitted), committed: new Set(committed), planned: new Set(planned) },
  });
}

// --- per-plan extraction -------------------------------------------------------------------
const plans = Object.entries(planText).map(([slug, text]) => {
  const { files, hard, soft, unresolved, footprintSource } = footprintOf(text);
  const areas = [...new Set(hard.map(areaOf))].sort();
  const opsHits = (text.match(/\baws\s+(?:s3|ec2|ssm|route53|cloudfront|acm|iam)\b/gi) || []).length;
  // roadmap plans announce themselves in the title or the opening callout — scoped to
  // the header block, so a child plan that mentions its parent is not hidden; a title word such
  // as `/merge-parent` is not "parent plan"
  const headerBlock = text.split(/\n## /)[0];
  const looksRoadmap = /^#.*\b(master plan|parent plan)\b/im.test(text.split('\n').slice(0, 5).join('\n'))
    || /\bMaster plan\.|\bParent plan\.|\bparent roadmap\b/i.test(headerBlock);
  const state = runState(slug);
  return {
    slug,
    file: path.relative(REPO, path.join(PLANS_DIR, `${slug}.md`)),
    status: meta[slug]?.status ?? null,
    tags: meta[slug]?.tags ?? [],
    summary: summaries[slug] ?? null,
    branch: branchOf(slug),
    base: baseOf(slug),
    sizeKb: +(text.length / 1024).toFixed(1),
    footprintSource,
    hardFileCount: hard.length,
    hardFiles: hard,
    softFiles: soft,
    unresolvedNames: unresolved,
    areas,
    // a generated migration has no file name in the plan, so the generator words count too
    addsMigration: files.some((f) => /(^|\/)migrations?\//.test(f)) || MIGRATION_HINTS.some((h) => text.includes(h)),
    opsCommandHits: opsHits,
    opsManual: opsHits >= 5 && hard.length < 8,
    looksRoadmap,
    looksHandoff: /^# Handoff/m.test(text),
    validation: validationRounds[slug] ?? { claude: 0, codex: 0, rounds: 0 },
    autoRunStatus: runStatus[slug] ?? null,
    hasLiveWorktree: worktreePath.has(slug),
    runState: state,
    shippedCommit: shippedCommit[slug] ?? null,
    hasUncommittedEdits: dirtyPlans.has(slug),
    waits: waitStateOf(slug, waitsForLines(text)),
    // an active run holds edits not on base yet; a "conflict-free" plan can still land on them
    blockedByActiveRun: [...heldByRun].filter(([s]) => s !== slug).map(([s, held]) => {
      const shared = hard.filter((f) => held.all.has(f));
      return {
        slug: s, state: held.state, files: shared,
        sources: Object.fromEntries(Object.entries(held.bySource)
          .map(([k, set]) => [k, shared.filter((f) => set.has(f)).length]).filter(([, n]) => n)),
      };
    }).filter((b) => b.files.length),
  };
});

// --- conflict graph over implementable plans -----------------------------------------------
const schedulable = plans.filter((p) => p.hardFileCount > 0 && !p.looksRoadmap && !p.looksHandoff
  && !occupied(p.runState) && p.runState !== 'shipped' && !p.opsManual);
const excluded = plans.filter((p) => !schedulable.includes(p));

const overlaps = [];
const parent = new Map(schedulable.map((p) => [p.slug, p.slug]));
const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
for (let i = 0; i < schedulable.length; i++) {
  for (let j = i + 1; j < schedulable.length; j++) {
    const a = schedulable[i], b = schedulable[j];
    const setB = new Set(b.hardFiles), softB = new Set(b.softFiles);
    const shared = a.hardFiles.filter((f) => setB.has(f));
    const sharedSoft = a.softFiles.filter((f) => softB.has(f));
    if (shared.length > MINOR_MAX_SHARED) {
      union(a.slug, b.slug);
      overlaps.push({ a: a.slug, b: b.slug, kind: 'hard', count: shared.length, files: shared.slice(0, 8) });
    } else if (shared.length) {
      overlaps.push({ a: a.slug, b: b.slug, kind: 'minor', count: shared.length, files: shared });
    } else if (sharedSoft.length) {
      overlaps.push({ a: a.slug, b: b.slug, kind: 'soft', count: sharedSoft.length, files: sharedSoft });
    }
  }
}

const laneMap = new Map();
for (const p of schedulable) {
  const root = find(p.slug);
  if (!laneMap.has(root)) laneMap.set(root, []);
  laneMap.get(root).push(p.slug);
}
const lanes = [...laneMap.values()]
  .sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]))
  .map((members, i) => {
    const areaCounts = {};
    for (const s of members) for (const a of schedulable.find((p) => p.slug === s).areas) areaCounts[a] = (areaCounts[a] || 0) + 1;
    const label = Object.entries(areaCounts).sort((x, y) => y[1] - x[1]).slice(0, 3).map((e) => e[0]).join(' + ');
    return { lane: i + 1, label: label || 'misc', members: members.sort(), concurrentCapacity: 1 };
  });
const laneOf = new Map(lanes.flatMap((l) => l.members.map((s) => [s, l.lane])));

// --- launched runs, split by resolved state (not the report's frozen `## Status:` line) ---
const launched = [...launchedSlugs].sort().map((slug) => {
  const state = runState(slug);
  const pr = planPr[slug];
  return {
    slug,
    state,
    branch: branchOf(slug),
    hasWorktree: worktreePath.has(slug),
    worktreeDirty: worktreeDirty.has(slug),
    // the dashboard shows the text up to the first `.` or `—`
    autoRunStatus: runStatus[slug]
      ?? (state === 'awaiting-review' ? 'Awaiting review — uncommitted work in the worktree'
        : genericLive.has(slug) ? 'Running — dashboard launcher'
        : pr ? `PR #${pr} open — branch ${branchOf(slug)}`
        : state === 'in-flight' ? `In flight — branch ${branchOf(slug)}` : null),
    planFileStillInPlansDir: slug in planText,
    areas: plans.find((p) => p.slug === slug)?.areas ?? null,
    shippedCommit: shippedCommit[slug] ?? null,
  };
});
const inFlight = launched.filter((r) => occupied(r.state));   // running or awaiting review
const awaitingReview = launched.filter((r) => r.state === 'awaiting-review');
const needsCleanup = launched.filter((r) => r.state === 'shipped' && r.hasWorktree);
const staleReports = launched.filter((r) => !r.hasWorktree && (r.state === 'shipped' || r.state === 'stale-report'));

// --- recommended batch: the best launchable plan of each lane --------------------------
// Ranked by explicit ready status, validation rounds, then smaller footprint.
const conflictsWith = new Map(schedulable.map((p) => [p.slug, new Set()]));
for (const o of overlaps) {
  if (o.kind !== 'hard') continue;
  conflictsWith.get(o.a).add(o.b);
  conflictsWith.get(o.b).add(o.a);
}
const score = (p) => (p.status === 'ready' ? 1000 : 0)
  + p.validation.rounds * 50
  - (p.blockedByActiveRun.length ? 300 : 0)
  - p.hardFileCount;
// waiting = schedulable (not running, not shipped) and not seen met: a plan launched by hand is in inFlight instead
const waitingPlans = schedulable.filter((p) => p.waits && !p.waits.met);
const batch = [];
for (const p of [...schedulable].sort((a, b) => score(b) - score(a))) {
  if (p.hasUncommittedEdits) continue;   // mid-edit — stays in its lane, not launchable now
  if (p.waits && !p.waits.met) continue;   // the watcher can start it when its condition is met
  if (batch.some((q) => laneOf.get(q.slug) === laneOf.get(p.slug))) continue;
  batch.push(p);
}
const recommendedBatch = batch.map((p) => ({
  slug: p.slug,
  file: p.file,
  lane: laneOf.get(p.slug),
  status: p.status,
  validation: p.validation,
  hardFileCount: p.hardFileCount,
  areas: p.areas,
  addsMigration: p.addsMigration,
  blocks: [...conflictsWith.get(p.slug)].sort(),
  minorWith: overlaps
    .filter((o) => o.kind === 'minor' && (o.a === p.slug || o.b === p.slug))
    .map((o) => ({ slug: o.a === p.slug ? o.b : o.a, files: o.files }))
    .filter((m) => batch.some((q) => q.slug === m.slug)),
  blockedByActiveRun: p.blockedByActiveRun,
  // the watcher can start a waiting plan by itself while this plan runs
  sharesWithWaiting: waitingPlans.filter((w) => w.slug !== p.slug)
    .map((w) => ({ slug: w.slug, conditions: w.waits.conditions, files: p.hardFiles.filter((f) => w.hardFiles.includes(f)) }))
    .filter((w) => w.files.length),
}));

const result = {
  repo: REPO,
  baseBranch: BASE,
  planCount: plans.length,
  schedulableCount: schedulable.length,
  maxParallel: recommendedBatch.length,
  laneCount: lanes.length,
  inFlight,
  waitingCount: waitingPlans.length,
  waiting: waitingPlans.map((p) => ({ slug: p.slug, file: p.file, conditions: p.waits.conditions, checkedAt: p.waits.checkedAt, stale: p.waits.stale, note: p.waits.note, results: p.waits.results })),
  awaitingReview,
  needsCleanup,
  staleReports,
  dirtyPlans: [...dirtyPlans].sort(),
  recommendedBatch,
  lanes,
  overlaps,
  minorMaxShared: MINOR_MAX_SHARED,
  plans,
  excluded: excluded.map((p) => ({
    slug: p.slug,
    reason: p.runState === 'awaiting-review' ? 'verified but UNCOMMITTED in its worktree — awaiting your review; lane is OCCUPIED'
      : p.runState === 'in-flight' ? `run still going or PR not merged (branch ${p.branch})`
      : p.runState === 'shipped' ? `shipped${p.shippedCommit ? ` in ${p.shippedCommit}` : ''} — move the plan to .plans/done/`
      : p.looksHandoff ? 'handoff/tracker doc, nothing to implement'
      : p.looksRoadmap ? 'roadmap/parent plan, split into subplans first'
      : p.opsManual ? 'manual ops runbook (aws/ssm/host commands) — run by hand, never headless'
      : `names no code files under ${[...ROOT_FILES, ...HARD_DOCS, ...FOOTPRINT_ROOTS].join(', ')} — docs-only or names unresolved`,
    unresolvedNames: p.unresolvedNames,
    opsCommandHits: p.opsCommandHits,
    autoRunStatus: p.autoRunStatus,
  })),
  footprintRoots: FOOTPRINT_ROOTS,
  softFileList: [...SOFT_FILES],
  softPatterns: SOFT_PATTERNS.map(String),
  configWarnings,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`plans: ${result.planCount}  schedulable: ${result.schedulableCount}  lanes: ${result.laneCount}`
    + `  in flight/awaiting review: ${inFlight.length}  waiting: ${result.waitingCount}  done/uncleaned: ${needsCleanup.length}`
    + `  can launch in parallel now: ${result.maxParallel}  (base: ${BASE})\n`);
  if (configWarnings.length) {
    console.log('CONFIG CHECK (fine for a folder a future plan creates; else fix the CONFIG block or layout.* in .claude/bootstrap.json)');
    for (const w of [...new Set(configWarnings)]) console.log(`  ! ${w}`);
    console.log('');
  }
  if (inFlight.length) {
    console.log('IN FLIGHT / AWAITING REVIEW (lane is occupied, do not relaunch)');
    for (const r of inFlight) console.log(`  · ${r.slug}${r.hasWorktree ? ' [worktree]' : ''} — ${r.autoRunStatus ?? r.state}`);
    console.log('');
  }
  if (needsCleanup.length) {
    console.log(`DONE — NEEDS CLEANUP (shipped; lane is FREE)`);
    for (const r of needsCleanup) console.log(`  · ${r.slug}${r.shippedCommit ? ` (${r.shippedCommit})` : ''} — worktree still on disk`);
    console.log('');
  }
  if (result.waiting.length) {
    console.log('WAITING (the dashboard can start it by itself when its condition is met — not in the batch)');
    for (const w of result.waiting) {
      console.log(`  · ${w.slug} — ${w.conditions.join('; ')}`);
      if (w.note) console.log(`      ${w.note}`);
    }
    console.log('');
  }
  console.log('RECOMMENDED PARALLEL BATCH (one plan per lane)');
  for (const r of recommendedBatch) {
    const v = r.validation.rounds;
    console.log(`  · ${r.slug}  [lane ${r.lane}]`);
    console.log(`      status=${r.status ?? '—'} files=${r.hardFileCount} validation=${v ? `${r.validation.claude}c/${r.validation.codex}x/${v}r` : 'none'}`);
    console.log(`      areas: ${r.areas.join(', ')}`);
    for (const m of r.minorWith) console.log(`      ~ shares ${m.files.join(', ')} with ${m.slug} — expect a merge conflict`);
    for (const b of r.blockedByActiveRun) {
      const next = b.state === 'awaiting-review' ? 'review/commit it first' : 'let it finish and land first';
      console.log(`      !! ${b.files.length} file(s) also held by ${b.slug} (${b.state}) — ${next}: ${b.files.join(', ')}`);
    }
    for (const w of r.sharesWithWaiting) {
      console.log(`      !! shares ${w.files.length} file(s) with waiting plan ${w.slug} (${w.conditions.join('; ')}), which can start by itself when met: ${w.files.join(', ')}`);
    }
  }
  console.log('');
  console.log('LANES (connected conflict components — one plan per lane at a time)');
  for (const l of lanes) {
    console.log(`LANE ${l.lane} — ${l.label}`);
    for (const s of l.members) {
      const p = plans.find((x) => x.slug === s);
      console.log(`  · ${s}  files=${p.hardFileCount} (${p.footprintSource})${p.hasUncommittedEdits ? ' !MID-EDIT' : ''}${waitingPlans.includes(p) ? ' ⏳WAITING' : ''}`);
      console.log(`      ${p.hardFiles.join('\n      ')}`);
      if (p.unresolvedNames.length) console.log(`      ? unresolved: ${p.unresolvedNames.join(', ')}`);
    }
  }
  console.log('');
  if (result.excluded.length) {
    console.log('NOT SCHEDULABLE');
    // the count matches the aws cli pattern of the opsManual check above
    for (const e of result.excluded) console.log(`  · ${e.slug} — ${e.reason}${e.opsCommandHits ? ` (${e.opsCommandHits} aws cli refs)` : ''}`);
    console.log('');
  }
  for (const kind of ['minor', 'soft']) {
    const list = overlaps.filter((o) => o.kind === kind);
    if (!list.length) continue;
    console.log(kind === 'minor' ? `MINOR OVERLAPS (≤${MINOR_MAX_SHARED} shared code files — parallel-safe, fix the merge by hand)` : 'SOFT OVERLAPS (append-only files — parallel-safe)');
    for (const o of list) console.log(`  · ${o.a} ↔ ${o.b}: ${o.files.join(', ')}`);
    console.log('');
  }
}
