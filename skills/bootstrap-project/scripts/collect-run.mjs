#!/usr/bin/env node
// collect-run.mjs — write the template updates that the upgrade runs found (the wave list,
// waves.mjs) into the bootstrap-project templates of claude-config, once each and in generic
// form, and end in one draft PR. The plans dashboard starts it from the "Collect template
// updates" chip.
//
//   node collect-run.mjs <repo> [--hash <templatesHash>] [--no-push]
//
// <repo> is the claude-config checkout (the collector repo). What it does, in order (the status
// file names the last step that started):
//   prepare  take the lock, fetch origin/<base>, resume the branch of the last run when its wave
//            has no `collected` line for it, refuse while any collector PR is open, pick the
//            wave (--hash, else the newest pending wave), make the worktree
//            <parent of repo>/worktrees/<repo name>/<slug> on the branch auto/<slug>, where
//            <slug> is bootstrap-collect-<hash> (round 1) or bootstrap-collect-<hash>-<k>
//   claude   copy templates/ and the rules into a run folder, write task.json (aliases, no
//            project names) and run a headless Claude session there:
//            /bootstrap-project --collect --unattended <run folder>/task.json
//   apply    check collect.json and the out/ files (checkCollect()), copy them into the worktree
//   verify   node --test on every test/bootstrap-project*.test.mjs file in the worktree, write the changelog
//            entry and run the changelog validator
//   commit   one commit
//   push, pr push the branch and open a draft PR (skipped with --no-push), then append the
//            `collected` line to the wave
//
// What it writes in <repo>/.plans/auto-runs/ (gitignored):
//   bootstrap-collect.lock     one line <pid> while the run is live
//   bootstrap-collect.json     the run status (references/contracts.md, "Collector run status")
//   bootstrap-collect.log      the output of this script and of the Claude session
//   <slug>-pr-body.md          the PR body (aliases P1, P2, … only)
//   <slug>.md                  the run report: the result, the alias table, the skipped updates
//
// The main checkout is never written, except these files. The script never pushes the base
// branch and never force-pushes.
//
// Exit code 0 when the run is done or there is nothing to do, 1 when it failed or is locked.
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, openSync, writeSync, closeSync,
  copyFileSync, cpSync, lstatSync, readdirSync, rmSync, unlinkSync, realpathSync, statSync, chmodSync } from 'node:fs';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseBranch, templatesHash, MODULES } from './render.mjs';
import { readWave, pendingWaves, appendCollected, nextRound } from './waves.mjs';
import { run, must, redactText, redactError, resumeCommand, branchPrs, claudeSession, remoteBranchSha, symlinkedPath, parsePages } from './upgrade-run.mjs';

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES_REL = 'skills/bootstrap-project/templates';
const VERIFY_TIMEOUT_MS = 10 * 60 * 1000;
const CHANGELOG_TIMEOUT_MS = 2 * 60 * 1000;
const HASH = /^[0-9a-f]{16}$/;
const COLLECT_BRANCH = /^auto\/bootstrap-collect-([0-9a-f]{16})(?:-(\d+))?$/;
const title = (hash) => `feat(bootstrap-project): template updates from upgrade wave ${hash}`;

const runsDir = (repo) => path.join(repo, '.plans', 'auto-runs');
const lockFile = (repo) => path.join(runsDir(repo), 'bootstrap-collect.lock');
const statusFile = (repo) => path.join(runsDir(repo), 'bootstrap-collect.json');
const logFile = (repo) => path.join(runsDir(repo), 'bootstrap-collect.log');
const bodyFile = (repo, slug) => path.join(runsDir(repo), `${slug}-pr-body.md`);
const bodyMark = (hash) => `<!-- bootstrap-collect ${hash} -->`;
const now = () => new Date().toISOString();

/** Gives the slug of a collector round: `bootstrap-collect-<hash>`, and `-<round>` from round 2 on. */
export const collectSlug = (hash, round) => (round > 1 ? `bootstrap-collect-${hash}-${round}` : `bootstrap-collect-${hash}`);

/** Merges `patch` into the collector status file (or replaces it when `fresh`). `error` always goes through redactError(). */
function writeStatus(repo, patch, fresh = false) {
  let cur = {};
  if (!fresh) { try { cur = JSON.parse(readFileSync(statusFile(repo), 'utf8')); } catch {} }
  const next = { ...cur, ...patch };
  if (next.error != null) next.error = redactError(next.error);
  writeFileSync(statusFile(repo), JSON.stringify(next, null, 2) + '\n');
}

const git = (cwd, ...args) => run('git', ['-C', cwd, ...args], cwd);
const listedWorktrees = (repo) => must('git', ['-C', repo, 'worktree', 'list', '--porcelain'], repo)
  .split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice('worktree '.length));
const localBranchExists = (repo, branch) => git(repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/' + branch).status === 0;

/** Removes the worktree (when git lists it) and the local branch of this run. */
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

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A pattern that finds the whole name, case-insensitive, with no letter or digit right before or after it. */
const nameRe = (name, flags = 'i') => new RegExp(`(?<![A-Za-z0-9])${escapeRe(name)}(?![A-Za-z0-9])`, flags);

/** Gives the values of the collector repo's own answers that are already public (name, title, client, short, remote parts). */
function ownValues(ownParams) {
  const p = ownParams?.project || {};
  return [p.name, p.title, p.client, p.short, ...String(p.remote || '').split('/')].map((v) => String(v ?? '').trim()).filter(Boolean);
}

/**
 * Gives the private names of a wave for the generic check, as `{ names, leftOut }`. A name shorter
 * than 3 characters, the contract default `Default` and a value of the collector repo's own answers
 * are left out (`leftOut`: `[{ name, why }]`), so a common value does not block every template edit.
 */
export function privateNameInfo(wave, ownParams) {
  const own = new Set(ownValues(ownParams).map((v) => v.toLowerCase()));
  const all = [...new Set(wave.updates.flatMap((u) => u.names || []).map((n) => String(n).trim()).filter(Boolean))];
  const names = [], leftOut = [];
  for (const n of all) {
    const why = n.length < 3 ? 'shorter than 3 characters' : n.toLowerCase() === 'default' ? 'the contract default'
      : own.has(n.toLowerCase()) ? "a value of this repo's own answers" : null;
    if (why) leftOut.push({ name: n, why });
    else names.push(n);
  }
  return { names, leftOut };
}

/** Gives the private names of a wave after the leave-outs of privateNameInfo(). */
export const privateNames = (wave, ownParams) => privateNameInfo(wave, ownParams).names;

const MARKERS = ['<project>', '<home>', '<redacted>', '<email>', '<id>', '<ip>'];
const SECRETS = [
  /\b(token|key|secret|password)\s*[=:]\s*['"]?[A-Za-z0-9_-]{12,}/i,
  /(?<![A-Za-z0-9])(sk-[A-Za-z0-9]|ghp_|gho_|xox[bp]-|AKIA[0-9A-Z])/,
  /:\/\/[^\s/@]+@/,
];

/**
 * Gives the problems of a text that must be generic: a private name (whole name, case-insensitive),
 * an email, a home path, a redaction marker or a secret. An empty list means the text is clean.
 * `allowMarkers` are markers that the same template already uses as placeholder text (for example
 * `<id>` in `comments/<id>`): they are not a hit.
 */
export function privateHits(text, names, allowMarkers = []) {
  const s = String(text ?? '');
  const hits = [];
  for (const n of names) if (nameRe(n).test(s)) hits.push(`the project name "${n}"`);
  // a domain that ends in letters: a version pin such as pkg@1.2.3 is no email
  if (/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/.test(s)) hits.push('an email address');
  if (/\/Users\/|\/home\//.test(s)) hits.push('a home path');
  for (const m of MARKERS) if (s.includes(m) && !allowMarkers.includes(m)) hits.push(`the redaction marker ${m}`);
  if (SECRETS.some((re) => re.test(s))) hits.push('a secret');
  return hits;
}

/** Replaces the private names with <project> and home paths with <home>, then runs redactText(). */
function cleanText(text, names) {
  let s = String(text ?? '');
  for (const n of [...names].sort((a, b) => b.length - a.length)) s = s.replace(nameRe(n, 'gi'), '<project>');
  s = s.replace(/\/(Users|home)\/[^/\s'"`]+/g, '<home>');
  return redactText(s);
}

/** Gives the alias of each project repo (`P1`, `P2`, …) in the order of its first update. */
export function aliasMap(updates) {
  const m = new Map();
  for (const u of [...updates].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) if (!m.has(u.repo)) m.set(u.repo, `P${m.size + 1}`);
  return m;
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Builds task.json from the pending updates: exact duplicates (the same path and feature,
 * lower case, spaces folded) become one entry with all their ids. No repo, no project and no
 * names reach it: projects are aliases, and every text is cleaned (cleanText()).
 */
export function buildTask(hash, pending, names) {
  const aliases = aliasMap(pending);
  const groups = new Map();
  for (const u of pending) {
    const key = `${norm(u.path)}\0${norm(u.feature)}`;
    if (!groups.has(key)) groups.set(key, { ids: [], projects: [], u });
    const g = groups.get(key);
    g.ids.push(u.id);
    const a = aliases.get(u.repo);
    if (!g.projects.includes(a)) g.projects.push(a);
  }
  return { hash, updates: [...groups.values()].map(({ ids, projects, u }) => ({ ids, projects,
    path: cleanText(u.path, names), repoPath: cleanText(u.repoPath, names), feature: cleanText(u.feature, names),
    why: cleanText(u.why, names), excerpt: cleanText(u.excerpt, names) })) };
}

/** Lists the files under a folder (relative paths). It throws on a symlink. */
function walkOut(dir, rel = '') {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().flatMap((name) => {
    const abs = path.join(dir, name), r = rel ? `${rel}/${name}` : name;
    const st = lstatSync(abs);
    if (st.isSymbolicLink()) throw new Error(`out/${r} is a symlink`);
    return st.isDirectory() ? walkOut(abs, r) : [r];
  });
}

const okRel = (rel) => {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.split('/').some((p) => p === '..' || p === '.' || p === '')) return false;
  const m = /^(core|partials)\/|^modules\/([^/]+)\//.exec(rel);
  return !!m && (!m[2] || MODULES.includes(m[2]));
};

/**
 * Checks collect.json and the out/ files of the run folder against the task and the worktree.
 * It gives `{ features, skipped, questions, files }`, or throws with the problem. Nothing is
 * written. Every added line of an out/ file (a line that the same template in the worktree does
 * not have), every out/ path and every text of collect.json must pass privateHits().
 */
export function checkCollect(runDir, task, wave, wt) {
  let d;
  try { d = JSON.parse(readFileSync(path.join(runDir, 'collect.json'), 'utf8')); }
  catch (e) { throw new Error(`collect.json is missing or not JSON: ${e.message}`); }
  if (!d || !Array.isArray(d.features) || !Array.isArray(d.skipped) || !Array.isArray(d.questions))
    throw new Error('collect.json needs the lists features, skipped and questions');
  const want = new Set(task.updates.flatMap((u) => u.ids));
  const seen = new Set();
  const take = (ids, where) => {
    if (!Array.isArray(ids) || !ids.length) throw new Error(`collect.json: ${where} has no ids`);
    for (const id of ids) {
      if (!want.has(id)) throw new Error(`collect.json: ${where} names the unknown id ${String(id).slice(0, 80)}`);
      if (seen.has(id)) throw new Error(`collect.json names the id ${id} twice`);
      seen.add(id);
    }
  };
  const listed = [];
  d.features.forEach((f, i) => {
    const where = `feature ${i + 1}`;
    if (!f || typeof f.title !== 'string' || !f.title.trim() || typeof f.why !== 'string') throw new Error(`collect.json: ${where} needs a title and a why`);
    if (!Array.isArray(f.files) || !f.files.length) throw new Error(`collect.json: ${where} names no file`);
    take(f.ids, where);
    for (const rel of f.files) {
      if (!okRel(rel)) throw new Error(`collect.json: ${where} names the path ${String(rel).slice(0, 120)}, which is not under core/, partials/ or modules/<module>/`);
      if (!listed.includes(rel)) listed.push(rel);
    }
  });
  d.skipped.forEach((s, i) => {
    if (!s || typeof s.reason !== 'string') throw new Error(`collect.json: skipped entry ${i + 1} needs a reason`);
    take(s.ids, `skipped entry ${i + 1}`);
  });
  for (const q of d.questions) if (typeof q !== 'string') throw new Error('collect.json: a question is not a text');
  const missing = [...want].filter((id) => !seen.has(id));
  if (missing.length) throw new Error(`collect.json does not name the ids ${missing.join(', ')}`);

  const outDir = path.join(runDir, 'out');
  let outSt = null;
  try { outSt = lstatSync(outDir); } catch {}
  if (outSt && !outSt.isDirectory()) throw new Error('out/ is not a real folder (a symlink or a file)');
  const files = walkOut(outDir);
  const extra = files.filter((f) => !listed.includes(f));
  if (extra.length) throw new Error(`out/ holds files that no feature names: ${extra.join(', ')}`);
  const absent = listed.filter((f) => !files.includes(f));
  if (absent.length) throw new Error(`a feature names files that are not in out/: ${absent.join(', ')}`);
  const tmplDir = path.join(wt, TEMPLATES_REL);
  const linked = symlinkedPath(tmplDir, files);
  if (linked) throw new Error(`the template ${linked} is a symlink or lies under one`);

  let ownParams = {};
  try { ownParams = JSON.parse(readFileSync(path.join(wt, '.claude', 'bootstrap.json'), 'utf8')); } catch {}
  const names = privateNames(wave, ownParams);
  const refuse = (where, text, allowMarkers = []) => {
    const hits = privateHits(text, names, allowMarkers);
    if (hits.length) throw new Error(`${where} is not generic: it has ${hits.join(', ')}`);
  };
  for (const rel of files) {
    refuse(`the path out/${rel}`, rel);
    const cur = path.join(tmplDir, rel);
    const curText = existsSync(cur) ? readFileSync(cur, 'utf8') : '';
    const have = new Set(curText ? curText.split('\n') : []);
    // a marker that the template already uses as placeholder text (`comments/<id>`) may stay in an edited line
    const allow = MARKERS.filter((m) => curText.includes(m));
    readFileSync(path.join(outDir, rel), 'utf8').split('\n').forEach((line, i) => {
      if (!have.has(line)) refuse(`out/${rel} line ${i + 1}`, line, allow);
    });
  }
  d.features.forEach((f, i) => { refuse(`the title of feature ${i + 1}`, f.title); refuse(`the why of feature ${i + 1}`, f.why); });
  d.skipped.forEach((s, i) => refuse(`the reason of skipped entry ${i + 1}`, s.reason));
  d.questions.forEach((q, i) => refuse(`question ${i + 1}`, q));
  return {
    features: d.features.map((f) => ({ title: f.title, why: f.why, ids: [...f.ids], files: [...new Set(f.files)] })),
    skipped: d.skipped.map((s) => ({ ids: [...s.ids], reason: s.reason })),
    questions: [...d.questions],
    files,
  };
}

const flat = (s) => String(s ?? '').replace(/\s*\n\s*/g, ' ').trim();
const cell = (s) => flat(s).replace(/\|/g, '\\|') || '—';

/** The aliases of the projects that found these ids, from the task. */
const foundIn = (task, ids) => [...new Set(task.updates.filter((u) => u.ids.some((id) => ids.includes(id))).flatMap((u) => u.projects))]
  .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));

/** Builds the collector PR body, only from texts that checkCollect() passed and from the aliases. */
export function collectBody({ hash, slug, round, task, result }) {
  const nF = result.features.length, nS = result.skipped.length, nQ = result.questions.length;
  // name the features in the TLDR: a count alone tells the owner nothing
  const shown = result.features.slice(0, 3).map((f) => `- ${flat(f.title)}`);
  const L = [bodyMark(hash), '', '## TLDR', '',
    ...(nF ? [`Every project gets ${nF === 1 ? 'this template feature' : `these ${nF} template features`} at its next upgrade:`, '',
      ...shown, ...(nF > 3 ? [`- and ${nF - 3} more (see Features)`] : []), ''] : ['No template feature in this round.', '']),
    `**You decide:** ${nQ ? `${nQ} ${nQ === 1 ? 'question' : 'questions'} for you below.` : 'No question for you.'} ${nS} ${nS === 1 ? 'update is' : 'updates are'} left out.`, '',
    `<sub>Upgrade wave \`${hash}\`, round ${round}, written into \`${TEMPLATES_REL}/\` once each and in generic form.</sub>`, '',
    'The projects are named by alias (`P1`, `P2`, …). The local run report maps each alias to its project and upgrade PR.', '',
    '## Features', '', '| Feature | Why | Template files | Found in |', '| --- | --- | --- | --- |',
    ...result.features.map((f) => `| ${cell(f.title)} | ${cell(f.why)} | ${f.files.map((p) => `\`${p}\``).join(', ')} | ${foundIn(task, f.ids).join(', ')} |`),
    '', '## Left out', '',
    ...(nS ? result.skipped.map((s) => `- ${flat(s.reason)} (${foundIn(task, s.ids).join(', ')})`) : ['None.']),
    '', '## Questions for the owner', '',
    ...(nQ ? result.questions.map((q) => `- [ ] ${flat(q)}`) : ['None.']),
    '', '## Verify', '',
    '`node --test` on every `test/bootstrap-project*.test.mjs` file passes in the worktree, and `node .claude/scripts/changelog-validate.mjs --base origin/<base>` prints PASS.',
    '', '## After the merge', '',
    `Run \`bash .claude/scripts/auto-pipeline.sh --cleanup ${slug}\`; when it cannot delete the branch after a squash merge, run \`git branch -D auto/${slug}\`.`, ''];
  return L.join('\n');
}

/** Gives the changelog entry of a collector round, only from checked texts. */
export function changelogEntry(result) {
  const block = (lines) => lines.map((l) => `  ${l}`).join('\n');
  const titles = result.features.map((f) => flat(f.title));
  return ['kind: changed', 'audience: internal', 'scope: bootstrap-project', 'summary: |',
    block([`The bootstrap-project templates get ${titles.length} ${titles.length === 1 ? 'update' : 'updates'} that the upgrade runs of the projects found: ${titles.join('; ')}.`]),
    'internal: |',
    block(result.features.map((f) => `${flat(f.title)}: ${flat(f.why)} (${f.files.join(', ')})`)), ''].join('\n');
}

/**
 * Gives the names of the failed tests in node --test output (spec "✖ <name> (<ms>)" or TAP
 * "not ok <n> - <name>"), each one time, in the order found.
 */
export function failedTestNames(out) {
  const names = [];
  for (const line of String(out).split('\n')) {
    const m = line.match(/^\s*✖ (.+?)(?: \([\d.]+m?s\))?$/) || line.match(/^\s*not ok \d+ - (.+)$/);
    if (m && m[1] !== 'failing tests:' && !names.includes(m[1])) names.push(m[1]);
  }
  return names;
}

/**
 * Gives the bootstrap-project test files of a worktree: each name in <wt>/test that matches
 * bootstrap-project.test.mjs or bootstrap-project-<part>.test.mjs, sorted, as test/<name>.
 * Throws when there is no such file or no test folder: a bare node --test runs every test of the worktree.
 */
export function bootstrapTestFiles(wt) {
  const dir = path.join(wt, 'test');
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => /^bootstrap-project(-[a-z0-9-]+)?\.test\.mjs$/.test(n)).sort() : [];
  if (!names.length) throw new Error('no test/bootstrap-project*.test.mjs file in the worktree');
  return names.map((n) => `test/${n}`);
}

/** Runs a check in the worktree with a timeout. When it fails, it throws with the names of the failed tests, or else the last 5 lines. */
function check(wt, args, timeout, what) {
  // a node --test parent (NODE_TEST_CONTEXT) makes a child node --test report to it instead of running as its own suite
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = run(process.execPath, args, wt, { timeout, env });
  if (r.status !== 0) {
    const out = (r.stdout + '\n' + r.stderr).trim();
    const names = failedTestNames(out);
    const tail = names.length
      ? `${names.length} failed test${names.length === 1 ? '' : 's'}: ${names.slice(0, 8).join('; ')}${names.length > 8 ? '; …' : ''}`
      : out.split('\n').slice(-5).join(' ');
    throw new Error(`${what} failed${r.status === null ? ' (timed out)' : ''}: ${tail}`);
  }
}

const changelogCheck = (wt, base) => {
  if (existsSync(path.join(wt, '.claude', 'scripts', 'changelog-validate.mjs')))
    check(wt, ['.claude/scripts/changelog-validate.mjs', ...(base ? ['--base', base] : [])], CHANGELOG_TIMEOUT_MS, `the changelog check${base ? ` --base ${base}` : ''}`);
};

/** The saved PR body of a resumed run must exist and name this hash. */
function checkBody(repo, slug, hash) {
  const file = bodyFile(repo, slug);
  const first = existsSync(file) ? readFileSync(file, 'utf8').split('\n')[0] : '';
  if (first !== bodyMark(hash)) throw new Error('the branch has commits but no saved PR body: open the PR by hand or delete the branch');
}

/** Gives the round of a collector branch (1 with no suffix). */
const roundOf = (branch) => { const m = COLLECT_BRANCH.exec(branch); return m && m[2] ? Number(m[2]) : 1; };

/** Appends the `collected` line of a round; `ids` that are not a list become [] (the round is used, the ids stay pending). */
function markCollected(c, pr) {
  appendCollected(c.hash, { round: c.round, branch: c.branch, collectId: c.collectId || 'unknown', pr,
    ids: Array.isArray(c.ids) && c.ids.every((x) => typeof x === 'string') ? c.ids : [] });
}

/** Runs the base-aware changelog check, pushes the branch (when `push`), opens the draft PR, writes status `pr` and the `collected` line. */
function publish(c, push) {
  const { repo, wt, branch, base, hash, slug } = c;
  writeStatus(repo, { step: 'push' });
  changelogCheck(wt, `origin/${base}`);
  if (push) must('git', ['-C', wt, 'push', '-u', 'origin', branch], wt);
  writeStatus(repo, { step: 'pr' });
  const out = must('gh', ['pr', 'create', '--draft', '--base', base, '--head', branch, '--title', title(hash), '--body-file', bodyFile(repo, slug)], repo);
  const url = out.trim().split('\n').reverse().find((l) => /^https?:\/\/\S+\/\d+$/.test(l.trim()))?.trim();
  if (!url) throw new Error('gh pr create printed no PR URL');
  const pr = { number: Number(url.split('/').pop()), url };
  writeStatus(repo, { state: 'pr', step: 'pr', pr, error: null, endedAt: now() });
  markCollected(c, pr);
  console.log(`collector PR #${pr.number}: ${url}`);
  return 0;
}

/** Publishes a branch that has its commit (local or on origin). Gives the exit code. */
function publishCommitted(c, opt, remoteSha) {
  const { repo, wt, branch, hash, slug } = c;
  if (remoteSha) {
    must('git', ['-C', repo, 'fetch', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`], repo);
    ensureWorktree(repo, wt, branch, true);
  } else ensureWorktree(repo, wt, branch, false);
  if (opt.noPush) { writeStatus(repo, { state: 'committed', error: null, endedAt: now() }); return 0; }
  checkBody(repo, slug, hash);
  const local = must('git', ['-C', repo, 'rev-parse', branch], repo).trim();
  if (local === remoteSha) return publish(c, false);
  if (!remoteSha || git(repo, 'merge-base', '--is-ancestor', remoteSha, branch).status === 0) return publish(c, true);
  throw new Error(`the local and remote branch differ: ${branch}`);
}

/** Gives the open collector PRs of the repo (head branch auto/bootstrap-collect-…, not from a fork), lowest number first. */
function openCollectPrs(repo) {
  let list;
  try { list = parsePages(must('gh', ['api', '--paginate', 'repos/{owner}/{repo}/pulls?state=open&per_page=100'], repo)); }
  catch (e) { throw new Error(`gh cannot see this repo's PRs: run gh auth status (${e.message})`); }
  return list.flatMap((p) => {
    const ref = String(p?.head?.ref || '');
    const m = COLLECT_BRANCH.exec(ref);
    const own = p?.head?.repo?.full_name && p?.base?.repo?.full_name ? p.head.repo.full_name === p.base.repo.full_name : true;
    return m && own && Number.isInteger(p.number) ? [{ number: p.number, url: p.html_url, hash: m[1], branch: ref }] : [];
  }).sort((a, b) => a.number - b.number);
}

/**
 * Resumes the branch of the last run in its own wave (the wave has no `collected` line for it).
 * Gives an exit code when the run ends here, or null when the run goes on as normal.
 */
function resumeLast(base, carry, opt) {
  const { repo, wtDir } = base;
  const slug = carry.branch.slice('auto/'.length);
  const c = { ...base, hash: carry.hash, branch: carry.branch, slug, wt: path.join(wtDir, slug), round: roundOf(carry.branch),
    collectId: carry.collectId, ids: carry.ids };
  opt.owned = true;
  writeStatus(repo, { hash: c.hash, branch: c.branch, worktree: c.wt, round: c.round });
  if (!opt.noPush) {
    const prs = branchPrs(repo, c.branch);
    const open = prs.find((p) => p.state === 'OPEN');
    if (open) {
      markCollected(c, { number: open.number, url: open.url });
      writeStatus(repo, { state: 'pr', step: 'pr', pr: { number: open.number, url: open.url }, error: null, endedAt: now() });
      console.log(`collector PR #${open.number} is open: ${open.url}`);
      return 0;
    }
    if (prs.length) {
      markCollected(c, { number: prs[0].number, url: prs[0].url });
      writeStatus(repo, { branch: null, ids: null });
      return null;
    }
  }
  let remoteSha = '';
  if (!opt.noPush) remoteSha = remoteBranchSha(repo, c.branch);
  const ahead = localBranchExists(repo, c.branch) ? Number(must('git', ['-C', repo, 'rev-list', '--count', `${base.baseSha}..${c.branch}`], repo).trim()) : 0;
  if (remoteSha || ahead > 0) return publishCommitted(c, opt, remoteSha);
  // no commit: a crash before the commit, or before the `collected` line of a `same` run
  dropWorktree(repo, c.wt, c.branch);
  writeStatus(repo, { branch: null, ids: null, worktree: null });
  return null;
}

/** Steps claude to pr in the fresh worktree. Gives the exit code. */
async function collectInWorktree(c, wave, opt) {
  const { repo, wt, branch, hash, slug, round, collectId } = c;
  let committed = false, runDir = null, claudeRan = false, ok = false;
  try {
    writeStatus(repo, { step: 'claude' });
    runDir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'bootstrap-collect-run-')));
    writeStatus(repo, { runDir });
    cpSync(path.join(wt, TEMPLATES_REL), path.join(runDir, 'templates'), { recursive: true });
    const copyHash = templatesHash(path.join(runDir, 'templates'));
    mkdirSync(path.join(runDir, 'refs'));
    for (const r of ['collect.md', 'lessons.md']) copyFileSync(path.join(SKILL_DIR, 'references', r), path.join(runDir, 'refs', r));
    let ownParams = {};
    try { ownParams = JSON.parse(readFileSync(path.join(wt, '.claude', 'bootstrap.json'), 'utf8')); } catch {}
    const task = buildTask(hash, wave.pending, privateNames(wave, ownParams));
    writeFileSync(path.join(runDir, 'task.json'), JSON.stringify(task, null, 2) + '\n');
    const ids = wave.pending.map((u) => u.id);
    c.ids = ids;
    writeStatus(repo, { collectId, ids, round, branch, hash, templatesHash: templatesHash(path.join(wt, TEMPLATES_REL)) });
    const before = must('git', ['-C', wt, 'status', '--porcelain', '--ignored'], wt);
    const sessionId = randomUUID();
    writeStatus(repo, { session: { id: sessionId, runDir, hash } });
    const fd = openSync(logFile(repo), 'a');
    writeSync(fd, `\n=== bootstrap collect, Claude session ${sessionId}, ${now()} ===\n`);
    closeSync(fd);
    claudeRan = true;
    await claudeSession({ cwd: runDir, prompt: `/bootstrap-project --collect --unattended ${path.join(runDir, 'task.json')}`, sessionId, log: logFile(repo) });
    const after = must('git', ['-C', wt, 'status', '--porcelain', '--ignored'], wt);
    if (after !== before) throw new Error('the Claude session changed the worktree: it may write only in the run folder');

    writeStatus(repo, { step: 'apply' });
    if (templatesHash(path.join(runDir, 'templates')) !== copyHash) throw new Error('the Claude session changed the templates/ copy of the run folder: it may write only out/ and collect.json');
    const result = checkCollect(runDir, task, wave, wt);
    // only an out/ file that differs from its template (or is new) is a change
    const changedFiles = result.files.filter((rel) => {
      const dest = path.join(wt, TEMPLATES_REL, rel);
      return !existsSync(dest) || !readFileSync(dest).equals(readFileSync(path.join(runDir, 'out', rel)));
    });
    if (!changedFiles.length) {
      dropWorktree(repo, wt, branch);
      markCollected(c, null);
      writeStatus(repo, { state: 'same', error: null, endedAt: now() });
      ok = true;
      console.log('nothing to collect: every update was left out, or changes no template');
      return 0;
    }
    for (const rel of changedFiles) {
      const dest = path.join(wt, TEMPLATES_REL, rel);
      const mode = existsSync(dest) ? statSync(dest).mode & 0o777 : null;
      mkdirSync(path.dirname(dest), { recursive: true });
      copyFileSync(path.join(runDir, 'out', rel), dest);
      if (mode !== null) chmodSync(dest, mode);
    }

    writeStatus(repo, { step: 'verify' });
    const files = bootstrapTestFiles(wt);
    check(wt, ['--test', ...files], VERIFY_TIMEOUT_MS, `node --test ${files.join(' ')}`);
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const entryRel = `changelog.d/${day}-${slug}.yaml`;
    if (existsSync(path.join(wt, entryRel))) throw new Error(`${entryRel} exists: the run does not overwrite a changelog entry`);
    mkdirSync(path.join(wt, 'changelog.d'), { recursive: true });
    writeFileSync(path.join(wt, entryRel), changelogEntry(result));
    changelogCheck(wt, null);
    writeFileSync(bodyFile(repo, slug), collectBody({ hash, slug, round, task, result }));

    writeStatus(repo, { step: 'commit' });
    must('git', ['-C', wt, 'add', '--', ...changedFiles.map((rel) => `${TEMPLATES_REL}/${rel}`), entryRel], wt);
    must('git', ['-C', wt, 'commit', '-m', title(hash)], wt);
    committed = true;
    if (opt.noPush) {
      writeStatus(repo, { state: 'committed', error: null, endedAt: now() });
      ok = true;
      console.log(`committed on ${branch} in ${wt}`);
      return 0;
    }
    const code = publish(c, true);
    ok = true;
    return code;
  } catch (e) {
    if (committed) throw e;
    try { dropWorktree(repo, wt, branch); } catch {}
    throw new Error(`${runDir ? runDir + ': ' : ''}${e.message}`);
  } finally {
    // the run folder stays once Claude ran in it: a continued session finds the files it saw
    if (runDir && !claudeRan) rmSync(runDir, { recursive: true, force: true });
  }
}

/** The whole run after the lock is taken. Gives the exit code. */
async function collect(repo, opt) {
  const startedAt = now();
  let prev = {};
  try { prev = JSON.parse(readFileSync(statusFile(repo), 'utf8')) || {}; } catch {}
  const q = prev.session;
  const session = q && typeof q.id === 'string' && typeof q.runDir === 'string' && typeof q.hash === 'string' ? { id: q.id, runDir: q.runDir, hash: q.hash } : null;
  // carried over: the first status write of a run keeps the round of the last run, for a resume
  const carry = {
    hash: HASH.test(String(prev.hash)) ? prev.hash : null,
    branch: typeof prev.branch === 'string' && COLLECT_BRANCH.test(prev.branch) ? prev.branch : null,
    collectId: typeof prev.collectId === 'string' ? prev.collectId : null,
    ids: Array.isArray(prev.ids) ? prev.ids : null,
    round: Number.isInteger(prev.round) ? prev.round : null,
  };
  writeStatus(repo, { state: 'running', step: 'prepare', hash: carry.hash, templatesHash: null, base: null, branch: carry.branch, worktree: null,
    runDir: null, pid: process.pid, pr: null, error: null, startedAt, endedAt: null, session, collectId: carry.collectId, ids: carry.ids, round: carry.round }, true);
  // with no branch to resume, the wave is known now: a run that fails before it picks its branch still gets its report
  if (!carry.branch && opt.hash) writeStatus(repo, { hash: opt.hash });
  try {
    let params;
    try { params = JSON.parse(readFileSync(path.join(repo, '.claude', 'bootstrap.json'), 'utf8')); }
    catch (e) { throw new Error(`cannot read .claude/bootstrap.json: ${e.message}`); }
    const base = baseBranch(params);
    if (base.startsWith('-')) throw new Error(`git.base "${base}" is not a branch name`);
    writeStatus(repo, { base });
    must('git', ['-C', repo, 'fetch', 'origin', base], repo);
    const baseSha = must('git', ['-C', repo, 'rev-parse', '--verify', `origin/${base}^{commit}`], repo).trim();
    must('git', ['-C', repo, 'worktree', 'prune'], repo);
    const wtDir = path.join(path.dirname(repo), 'worktrees', path.basename(repo));
    mkdirSync(wtDir, { recursive: true });
    const ctx = { repo, base, baseSha, wtDir };

    if (carry.branch && carry.hash && !readWave(carry.hash).collected.some((l) => l.branch === carry.branch)) {
      const code = resumeLast(ctx, carry, opt);
      if (code !== null) return code;
    }

    if (!opt.noPush) {
      const [open] = openCollectPrs(repo);
      if (open) {
        const msg = `collector PR #${open.number} is open: merge or close it first`;
        writeStatus(repo, { state: 'pr', step: 'pr', pr: { number: open.number, url: open.url }, hash: open.hash, branch: open.branch,
          round: roundOf(open.branch), error: msg, endedAt: now(),
          // the ids of this run do not belong to that PR
          ...(open.branch === carry.branch ? {} : { ids: null, collectId: null }) });
        console.log(msg);
        return 0;
      }
    }

    const hash = opt.hash || pendingWaves()[0]?.hash || null;
    if (!hash) {
      writeStatus(repo, { state: 'same', hash: null, branch: null, error: null, endedAt: now() });
      console.log('nothing to collect');
      return 0;
    }
    const wave = readWave(hash);
    const round = nextRound(wave);
    const slug = collectSlug(hash, round), branch = `auto/${slug}`, wt = path.join(wtDir, slug);
    const c = { ...ctx, hash, round, slug, branch, wt, collectId: randomUUID(), ids: branch === carry.branch ? carry.ids : null };
    opt.owned = true;
    writeStatus(repo, { hash, round, branch, worktree: wt, collectId: c.collectId, ids: c.ids });

    let remoteSha = '';
    if (!opt.noPush) {
      const prs = branchPrs(repo, branch);
      const open = prs.find((p) => p.state === 'OPEN');
      if (open) {
        markCollected(c, { number: open.number, url: open.url });
        writeStatus(repo, { state: 'pr', step: 'pr', pr: { number: open.number, url: open.url }, error: null, endedAt: now() });
        console.log(`collector PR #${open.number} is already open: ${open.url}`);
        return 0;
      }
      if (prs.length) {
        markCollected(c, { number: prs[0].number, url: prs[0].url });
        writeStatus(repo, { state: 'same', error: null, endedAt: now() });
        console.log(`collector PR #${prs[0].number} of ${branch} is ${prs[0].state.toLowerCase()}: its round is used`);
        return 0;
      }
      remoteSha = remoteBranchSha(repo, branch);
    }
    const hasLocal = localBranchExists(repo, branch);
    const ahead = hasLocal ? Number(must('git', ['-C', repo, 'rev-list', '--count', `${baseSha}..${branch}`], repo).trim()) : 0;
    if (remoteSha || ahead > 0) {
      if (branch !== carry.branch) throw new Error(`the branch ${branch} has commits but the run status does not name it: open the PR by hand or delete the branch`);
      return publishCommitted(c, opt, remoteSha);
    }
    if (!wave.pending.length) {
      // no branch was made: a kept branch name would read as a branch to resume
      writeStatus(repo, { state: 'same', branch: null, worktree: null, ids: null, error: null, endedAt: now() });
      console.log('nothing to collect');
      return 0;
    }
    if (hasLocal || existsSync(wt)) {
      const listed = listedWorktrees(repo).includes(wt);
      if (existsSync(wt) && !listed) throw new Error(`the folder ${wt} is not a worktree of this repo: look at it and remove it by hand`);
      if (listed) {
        const s = git(wt, 'status', '--porcelain');
        if (s.status !== 0 || s.stdout.trim()) throw new Error(`the worktree ${wt} has uncommitted changes: look at them, then run git worktree remove --force ${wt}`);
        must('git', ['-C', repo, 'worktree', 'remove', '--force', wt], repo);
      }
      if (localBranchExists(repo, branch)) must('git', ['-C', repo, 'branch', '-D', branch], repo);
    }
    must('git', ['-C', repo, 'worktree', 'add', '--no-track', '-b', branch, wt, baseSha], repo);
    return await collectInWorktree(c, wave, opt);
  } catch (e) {
    writeStatus(repo, { state: 'failed', error: e.message, endedAt: now() });
    console.error('collect-run: ' + redactError(e.message));
    return 1;
  }
}

/**
 * Writes the run report <slug>.md from the status file: the result, the wave hash and the
 * template hash, the alias table (alias → project folder → upgrade PR), the skipped updates,
 * the names left out of the generic check, the resume command and the saved PR body. It does
 * nothing when the status has no wave hash, and, with `keep`, when the report of that slug exists.
 * The report is local (gitignored): it may name projects.
 */
export function writeCollectReport(repo, { keep = false } = {}) {
  const s = JSON.parse(readFileSync(statusFile(repo), 'utf8'));
  if (!HASH.test(String(s.hash))) return;
  // a run that failed before it picked its branch reports under the round-1 slug of its wave
  const hasBranch = typeof s.branch === 'string' && COLLECT_BRANCH.test(s.branch);
  const slug = hasBranch ? s.branch.slice('auto/'.length) : collectSlug(s.hash, 1);
  if (keep && existsSync(path.join(runsDir(repo), `${slug}.md`))) return;
  const result = {
    pr: s.pr ? `draft PR [#${s.pr.number}](${s.pr.url})${s.error ? ` (${s.error})` : ''}` : 'draft PR',
    committed: `committed on \`${s.branch}\`, not pushed`,
    same: 'nothing to collect (no pending update, or every update was left out)',
    failed: `failed at step \`${s.step}\`: ${s.error || 'no reason given'}`,
  }[s.state] || `state \`${s.state}\``;
  let wtHash = 'unknown';
  try { if (s.worktree && existsSync(s.worktree)) wtHash = templatesHash(path.join(s.worktree, TEMPLATES_REL)); } catch {}
  const L = [`# Template updates collector (${slug})`, '',
    `- **Result**: ${result}`, `- **Branch**: ${hasBranch ? `\`${s.branch}\`` : 'none yet'} from \`${s.base}\``, `- **Worktree**: ${s.worktree ? `\`${s.worktree}\`` : 'none yet'}`,
    `- **Log**: \`${logFile(repo)}\``, `- **Wave**: \`${s.hash}\` (round ${s.round ?? roundOf(s.branch)})`,
    `- **Templates of the worktree**: \`${s.templatesHash || wtHash}\` (it differs from the wave hash when the templates changed after the wave)`,
    `- **Ended**: ${s.endedAt || now()}`, ''];
  let wave = { updates: [], collected: [] };
  try { wave = readWave(s.hash); } catch {}
  const ids = Array.isArray(s.ids) ? s.ids : [];
  const mine = wave.updates.filter((u) => ids.includes(u.id));
  const aliases = aliasMap(mine);
  L.push('## Projects', '');
  if (aliases.size) {
    L.push('| Alias | Project | Upgrade PR |', '| --- | --- | --- |');
    for (const [repoPath, a] of aliases) {
      const pr = mine.find((u) => u.repo === repoPath && u.pr)?.pr;
      L.push(`| ${a} | \`${path.basename(repoPath)}\` | ${pr ? `[#${pr.number}](${pr.url})` : '—'} |`);
    }
  } else L.push('No update of this run.');
  L.push('');
  let result2 = null;
  try { if (s.runDir) result2 = JSON.parse(readFileSync(path.join(s.runDir, 'collect.json'), 'utf8')); } catch {}
  const skipped = Array.isArray(result2?.skipped) ? result2.skipped : [];
  L.push('## Left out', '', ...(skipped.length ? skipped.map((x) => `- ${flat(x?.reason)} (${(Array.isArray(x?.ids) ? x.ids : []).join(', ')})`) : ['None.']), '');
  let ownParams = {};
  try { ownParams = JSON.parse(readFileSync(path.join(repo, '.claude', 'bootstrap.json'), 'utf8')); } catch {}
  const { leftOut } = privateNameInfo({ updates: mine }, ownParams);
  L.push('## Names left out of the generic check', '', ...(leftOut.length ? leftOut.map((x) => `- \`${x.name}\`: ${x.why}`) : ['None.']), '');
  L.push('## A closed PR', '',
    `The ids of a closed collector PR count as collected (closing is a no). To take them back, set \`ids\` of its \`collected\` line to \`[]\` in \`~/.claude/pipeline-dashboard/bootstrap-waves/${s.hash}.jsonl\`. The round stays, so the next run uses a new branch.`, '');
  L.push('## Continue the Claude session', '');
  const q = s.session && s.session.hash === s.hash ? s.session : null;
  if (q) L.push('```', resumeCommand(q.runDir, q.id), '```', '');
  else L.push('No Claude session ran in this run.', '');
  const body = bodyFile(repo, slug);
  if (existsSync(body)) L.push('## PR body', '', ...readFileSync(body, 'utf8').split('\n').slice(1).join('\n').replace(/^## /gm, '### ').split('\n'));
  writeFileSync(path.join(runsDir(repo), `${slug}.md`), L.join('\n').trimEnd() + '\n');
}

/** The CLI. Gives the exit code; it never calls process.exit(). */
export async function main(argv) {
  const usage = 'usage: node collect-run.mjs <repo> [--hash <templatesHash>] [--no-push]';
  const noPush = argv.includes('--no-push');
  const hi = argv.indexOf('--hash');
  const hash = hi >= 0 ? argv[hi + 1] : null;
  const rest = argv.filter((a, i) => !(hi >= 0 && (i === hi || i === hi + 1)) && a !== '--no-push');
  if (rest.some((a) => a.startsWith('--')) || rest.length !== 1 || (hi >= 0 && !HASH.test(String(hash)))) { console.error(usage); return 1; }
  let repo;
  try { repo = realpathSync(path.resolve(rest[0])); } catch { console.error(`collect-run: no folder ${rest[0]}`); return 1; }
  mkdirSync(runsDir(repo), { recursive: true });
  const lock = lockFile(repo);
  let fd;
  try { fd = openSync(lock, 'wx'); } catch (e) {
    if (e.code === 'EEXIST') { console.error(`collect-run: a collect run is already live, or a stale lock is left: ${lock}`); return 1; }
    throw e;
  }
  writeSync(fd, String(process.pid) + '\n');
  closeSync(fd);
  try {
    const opt = { noPush, hash, owned: false };
    const code = await collect(repo, opt);
    // a run that stopped before it took up a branch itself (a prepare failure, an open collector PR)
    // keeps the report of the earlier run that the 📄 button shows
    try { writeCollectReport(repo, { keep: !opt.owned }); } catch (e) { console.error('collect-run: no report: ' + redactError(e.message)); }
    return code;
  } finally {
    try { if (readFileSync(lock, 'utf8').trim() === String(process.pid)) unlinkSync(lock); } catch {}
  }
}

// realpath: the skill is usually called through the ~/.claude/skills symlink
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; },
    (e) => { console.error('collect-run: ' + redactError(e.message)); process.exitCode = 1; });
}
