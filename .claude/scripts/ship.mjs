#!/usr/bin/env node
// ship.mjs — read ship facts, mark and commit the tree, and merge the base.
// Commands: case, preflight, commit, merge and base. Each command needs --report.
// Exit 0 means done, 1 means refused, and 2 means a bad call or error.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const git = (args, cwd) => execFileSync('git', args, { cwd, env: { ...process.env, GIT_LITERAL_PATHSPECS: '1' }, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

/** Returns each status code and path, without combining renames. */
export function statusEntries(root) {
  return git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], root)
    .toString().split('\0').filter(Boolean).map((entry) => ({ xy: entry.slice(0, 2), path: entry.slice(3) }));
}

/** Runs git with input and without a shell. */
export function gitIn(args, input, cwd) {
  return execFileSync('git', args, { cwd, input, env: { ...process.env, GIT_LITERAL_PATHSPECS: '1' }, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
}

/** The env template names that ship: they hold no secrets, only the names of the values. */
export const ENV_TEMPLATES = ['.env.example', '.env.sample', '.env.template', '.env.dist'];

/** Returns the reason a path cannot ship, or null. */
export function leftOut(p, planFile) {
  const parts = p.split('/');
  if (parts.some((part, i) => part.startsWith('.env') && !(i === parts.length - 1 && ENV_TEMPLATES.includes(part)))) return 'never ships';
  if (p === '.claude/settings.local.json') return 'never ships';
  if (p.startsWith('.plans/') && p !== `.plans/${planFile}` && p !== `.plans/done/${planFile}`) return 'another plan';
  return null;
}

/** Returns the lines of the tree mark from entries and their index and work hashes. */
export function treeLines(entries, hashes) {
  return entries.map((entry, i) => `${entry.xy} ${JSON.stringify(entry.path)} ${hashes[i].index} ${hashes[i].work}`).join('\n') + (entries.length ? '\n' : '');
}

/** Returns the next step from the plan commit, timeline and tree mark. */
export function whichCase({ planCommit, timeline, mark }) {
  const all = timeline.split('\n'), start = all.findIndex((line) => line.replace(/\s+$/, '') === '## Timeline');
  const end = all.findIndex((line, i) => i > start && /^## /.test(line));
  const lines = start < 0 ? [] : all.slice(start + 1, end < 0 ? undefined : end).filter((line) => /^- \d\d:\d\d:\d\d — /.test(line)).map((line) => line.slice(13));
  const done = lines.findLastIndex((line) => line.startsWith('decision sheet: done'));
  const gate = lines.findLastIndex((line) => line.startsWith('decision sheet: gate failed'));
  if (planCommit) return done >= 0 ? 'ship' : 'after-commit';
  if (done >= 0 && lines[done].includes(`tree: ${mark})`)) return 'commit';
  if (gate > done) return 'after-gate';
  return 'before-commit';
}

import { readFileSync, lstatSync, readlinkSync, existsSync, copyFileSync, rmSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { checkReport, addTimeline, writeAtomic } from './run-report.mjs';

const OPTIONS = { case: ['report', 'base'], preflight: ['report', 'base', 'plan'], commit: ['report', 'plan', 'mark', 'message'], merge: ['report', 'base'], base: ['report'] };
const usage = 'usage: ship.mjs <case|preflight|commit|merge|base> --report <report> [options]';

const BASE_LINE = /^(\s*[-*]\s*\*\*Base\*\*:\s*)(.*?)\s*$/;
/**
 * Returns the report text with the first Base line set to the base, or null when the report has no
 * Base line or its value (with or without backticks) is not the parent branch. The new line keeps
 * the `\r` of a CRLF report. Every other line stays byte for byte (also Final base and Stacked on).
 * Example: switchedReport('- **Base**: `auto/st-a`\n- **Stacked on**: #400\n', 'auto/st-a', 'main')
 * gives '- **Base**: `main`\n- **Stacked on**: #400\n'.
 */
export function switchedReport(text, parentBranch, base) {
  const all = String(text ?? '').split('\n');
  const i = all.findIndex((l) => BASE_LINE.test(l));
  if (i < 0) return null;
  const m = all[i].match(BASE_LINE);
  if (m[2].replace(/^`(.*)`$/, '$1').trim() !== parentBranch) return null;
  all[i] = m[1] + '`' + base + '`' + (all[i].endsWith('\r') ? '\r' : '');
  return all.join('\n');
}

/** Returns the value of the first `- **<key>**:` line of a report (backticks and spaces off), or null when there is no such line. */
function reportValue(text, key) {
  const re = new RegExp(`^\\s*[-*]\\s*\\*\\*${key}\\*\\*:(.*)$`);
  for (const l of text.split('\n')) { const m = l.replace(/\r$/, '').match(re); if (m) return m[1].replace(/`/g, '').trim(); }
  return null;
}

/** Tells if a Base is a stacked base auto/<slug> (the rules of stack_problem() in auto-pipeline.sh) for a report of the slug own. */
const stackedBase = (b, own) => {
  const s = b.startsWith('auto/') ? b.slice(5) : null;
  return s !== null && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/.test(s) && !s.includes('..') && !s.endsWith('.lock') && s !== own;
};
/** Tells if a Final base can be a ref to fetch and merge: no leading dash, no auto/ branch, no "..", only [A-Za-z0-9._/-]. */
const finalOk = (f) => !!f && !f.startsWith('-') && !f.startsWith('auto/') && !f.includes('..') && /^[A-Za-z0-9._/-]+$/.test(f);

/**
 * The base command: prints `stack: <none|kept|switched|refusal>` and `base: <value>`. When the
 * stacked parent branch is gone on origin and its PR merged into the Final base after the plan
 * commit, it fetches the Final base and writes it into the Base line with one Timeline line, in one
 * write. Returns the exit code: 0 done, 1 refused. Throws on errors (no network, gh failed).
 */
function baseCommand(root, file, slug) {
  const text = readFileSync(file, 'utf8');
  const b = reportValue(text, 'Base') || '', final = reportValue(text, 'Final base'), on = reportValue(text, 'Stacked on');
  if (!b) { console.log(`stack: the report has ${final !== null ? 'a Final base but ' : ''}no Base line`); return 1; }
  const none = (value) => { console.log('stack: none'); console.log(`base: ${value}`); return 0; };
  if (!stackedBase(b, slug) || !finalOk(final) || !/^#\d{1,7}$/.test(on || '')) return none(b);
  try { git(['ls-remote', '--exit-code', '--heads', 'origin', `refs/heads/${b}`], root); console.log('stack: kept'); console.log(`base: ${b}`); return 0; }
  catch (e) { if (e.status !== 2) throw new Error('ls-remote failed'); }
  const n = on.slice(1);
  let pr;
  try { pr = execFileSync('gh', ['pr', 'view', n, '--json', 'state,mergedAt,headRefName,baseRefName'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { throw new Error('gh pr view failed'); }
  try { pr = JSON.parse(pr); } catch { pr = null; }
  if (!pr || !['MERGED', 'CLOSED', 'OPEN'].includes(pr.state)) throw new Error('gh gave no PR state');
  const again = `run the plan again from ${final}.`;
  if (pr.headRefName !== b || (pr.state === 'MERGED' && pr.baseRefName !== final)) { console.log(`stack: PR #${n} is not the merged PR of ${b} into ${final}: ${again}`); return 1; }
  if (pr.state === 'CLOSED') { console.log(`stack: PR #${n} was closed with no merge, and this run holds its code: ${again}`); return 1; }
  if (pr.state === 'OPEN') { console.log(`stack: ${b} is gone, but PR #${n} is still open: push the branch again or ${again}`); return 1; }
  try { git(['cat-file', '-e', `HEAD:.plans/done/${slug}.md`], root); } catch { console.log(`stack: PR #${n} merged before the plan commit: ${again}`); return 1; }
  try { git(['fetch', 'origin', final], root); } catch { throw new Error('fetch failed'); }
  // the run or the resume can change the report during the network calls
  const now = readFileSync(file, 'utf8');
  if (reportValue(now, 'Base') !== b) return none(reportValue(now, 'Base') || '');
  const next = switchedReport(now, b, final);
  if (next === null) return none(reportValue(now, 'Base') || '');
  writeAtomic(file, addTimeline(next, [`ship: base ${b} is gone, PR #${n} merged: base is now ${final}`], new Date()));
  console.log('stack: switched'); console.log(`base: ${final}`); return 0;
}
/** Parses the command and its options. */
export function parseArgs(argv) {
  const [cmd, ...args] = argv, names = OPTIONS[cmd], opts = {};
  if (!names) throw new Error('unknown command');
  for (let i = 0; i < args.length; i++) {
    const name = args[i].startsWith('--') ? args[i].slice(2) : '';
    if (!names.includes(name) || opts[name] !== undefined) throw new Error(`unknown or repeated option: ${args[i]}`);
    const value = args[++i];
    if (!value || /[|'`$]/.test(value)) throw new Error(`bad value for --${name}`);
    opts[name] = value;
  }
  for (const name of names) if (!opts[name]) throw new Error(`--${name} is missing`);
  if (opts.base?.startsWith('-')) throw new Error('--base is a ref');
  if (opts.plan && (!/^[^/\\]+\.md$/.test(opts.plan) || opts.plan === '..md')) throw new Error('--plan must be a file name ending in .md');
  if (cmd === 'merge' && args[args.length - 2] !== '--base') throw new Error('--base must be last');
  return { cmd, opts };
}
const out = (root, args) => git(args, root).toString('utf8').trim();
const lines = (s) => s ? s.split('\n') : [];
const list = (xs) => xs.length ? xs.join(', ') : 'none';
const short = (root, ref) => out(root, ['rev-parse', '--short', ref]);
const head = (root) => out(root, ['rev-parse', 'HEAD']);
const mergeHead = (root) => { try { return out(root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']); } catch { return ''; } };
const branch = (root) => out(root, ['branch', '--show-current']);
const conflicts = (root) => lines(out(root, ['diff', '--name-only', '--diff-filter=U']));
const statusPrint = (entries) => entries.length ? entries.forEach((e) => console.log(`status: ${e.xy} ${e.path}`)) : console.log('status: clean');
const leftPrint = (entries, plan) => entries.forEach((e) => { const reason = leftOut(e.path, plan); if (reason) console.log(`left out: ${e.path} (${reason})`); });
/** Returns the index entry and the work hash of a path. */
function pathHashes(root, p) {
  const raw = git(['ls-files', '-s', '-z', '--', p], root).toString();
  const index = raw ? raw.split('\t')[0] : '-';
  let st;
  try { st = lstatSync(path.join(root, p)); } catch (e) { if (['ENOENT', 'ENOTDIR'].includes(e.code)) return { index, work: 'deleted' }; throw e; }
  let work;
  if (st.isSymbolicLink()) work = gitIn(['hash-object', '--stdin'], readlinkSync(path.join(root, p)), root).toString().trim();
  else if (st.isDirectory()) {
    // A nested repo with no commits has no HEAD to hash.
    try { work = `commit:${out(root, ['-C', p, 'rev-parse', 'HEAD'])}`; } catch { work = 'dir:unknown'; }
  } else work = `${out(root, ['hash-object', '--', p])}:${st.mode & 0o111 ? 'x' : '-'}`;
  return { index, work };
}
/** Takes a tree mark from the index and work tree. */
function tree(root) {
  const entries = statusEntries(root), hashes = entries.map((e) => pathHashes(root, e.path));
  const text = treeLines(entries, hashes);
  return { entries, hashes, text, mark: gitIn(['hash-object', '--stdin'], text, root).toString().trim() };
}
const timeline = (file, text) => writeAtomic(file, addTimeline(readFileSync(file, 'utf8'), [text], new Date()));
const planCommit = (root, base) => out(root, ['log', '--no-merges', '-1', '--format=%h %s', `origin/${base}..HEAD`]);
/** Returns names changed on both sides of two commits. */
function both(root, a, b) {
  const mb = out(root, ['merge-base', a, b]);
  const first = new Set(lines(out(root, ['diff', '--name-only', mb, a])));
  return { mb, paths: lines(out(root, ['diff', '--name-only', mb, b])).filter((p) => first.has(p)) };
}
/** Finds the newest merge of the base. */
function baseMerge(root, base) {
  for (const sha of lines(out(root, ['rev-list', '--merges', `origin/${base}..HEAD`]))) {
    try { git(['merge-base', '--is-ancestor', `${sha}^2`, `origin/${base}`], root); return sha; } catch (e) { if (e.status !== 1) throw e; }
  }
  return '';
}
/** Prints the facts of a merge in progress. */
function progress(root, mh, label) {
  const b = both(root, 'HEAD', mh);
  console.log(`merge: ${label}`); console.log(`conflicts: ${list(conflicts(root))}`); console.log(`mb: ${b.mb}`); console.log(`both changed: ${list(b.paths)}`);
}
/** Runs one command and returns its exit code. */
export function main(argv, cwd = process.cwd()) {
  let cmd, opts;
  try { ({ cmd, opts } = parseArgs(argv)); } catch (e) { console.error(`ship: ${e.message}\n${usage}`); return 2; }
  let committed = '';
  try {
    const file = checkReport(cwd, opts.report), slug = path.basename(file, '.md');
    const root = out(cwd, ['rev-parse', '--show-toplevel']);
    if (['commit', 'merge'].includes(cmd) && branch(root) !== `auto/${slug}`) { console.log(`branch refused: ${branch(root)}`); return 1; }
    if (cmd === 'case') {
      const t = tree(root), target = path.join(path.dirname(file), `${slug}-tree.txt`);
      try { if (lstatSync(target).isSymbolicLink()) throw new Error('tree file is a symlink'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      writeAtomic(target, t.text);
      const pc = planCommit(root, opts.base);
      console.log(`mark: ${t.mark}`); console.log(`case: ${whichCase({ planCommit: pc, timeline: readFileSync(file, 'utf8'), mark: t.mark })}`);
      console.log(`plan commit: ${pc || 'none'}`); statusPrint(t.entries); leftPrint(t.entries, `${slug}.md`); return 0;
    }
    if (cmd === 'preflight') {
      const mh = mergeHead(root), entries = statusEntries(root), commits = lines(out(root, ['log', '--format=%h %s', `origin/${opts.base}..HEAD`]));
      console.log(`branch: ${branch(root)}`); console.log(`merge in progress: ${mh || 'no'}`); console.log(`conflicts: ${list(conflicts(root))}`); statusPrint(entries);
      console.log(`commits: ${commits.length}`); commits.forEach((c) => console.log(`commit: ${c}`));
      console.log(`plan done: ${existsSync(path.join(root, '.plans', 'done', opts.plan)) ? 'yes' : 'no'}`);
      console.log(`changelog entry: ${list(lines(out(root, ['diff', '--name-only', '--diff-filter=A', `origin/${opts.base}...HEAD`, '--', 'changelog.d/'])))}`);
      try { const pr = JSON.parse(execFileSync('gh', ['pr', 'view', '--json', 'number,state,url'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); console.log(`pr: ${pr.number} ${pr.state} ${pr.url}`); }
      catch (e) { const msg = String(e.stderr || e.message).trim().split('\n')[0]; console.log(/no pull requests found/i.test(msg) ? 'pr: none' : `pr: unknown (${msg})`); }
      return 0;
    }
    if (cmd === 'commit') {
      const t = tree(root), selected = t.entries.filter((e, i) => !leftOut(e.path, opts.plan) && !(e.xy === 'AD' || t.hashes[i].work === 'dir:unknown' || (e.xy === ' M' && t.hashes[i].index.startsWith('160000 ') && t.hashes[i].index.split(' ')[1] === t.hashes[i].work.slice(7))));
      if (t.mark !== opts.mark) { console.log('tree changed: run case again'); return 1; }
      const excluded = t.entries.filter((e) => e.xy[0] !== ' ' && e.xy[0] !== '?' && leftOut(e.path, opts.plan));
      if (excluded.length) { console.log(`staged before: ${list(excluded.map((e) => e.path))}`); return 1; }
      if (!selected.length) { console.log('nothing to commit'); return 1; }
      const index = path.resolve(root, out(root, ['rev-parse', '--git-path', 'index'])), backup = `${index}.ship-${process.pid}`;
      copyFileSync(index, backup, 1);
      try {
        const add = [...selected.filter((e) => e.xy[1] !== ' '), ...t.entries.filter((e) => e.xy === 'AD' && !leftOut(e.path, opts.plan))].map((e) => e.path);
        if (add.length) git(['add', '--', ...add], root);
        const parts = git(['diff', '--cached', '--no-renames', '--name-status', '-z'], root).toString().split('\0').filter(Boolean);
        const staged = []; for (let i = 0; i < parts.length; i += 2) staged.push({ type: parts[i], path: parts[i + 1] });
        let valid = staged.length === selected.length && staged.every((s) => selected.some((e) => e.path === s.path));
        for (const s of staged) {
          const h = pathHashes(root, s.path), object = h.index.split(' ')[1];
          if (s.type === 'D' ? h.index !== '-' || h.work !== 'deleted' : object !== h.work.replace(/^commit:/, '').replace(/:[x-]$/, '') || (h.work.endsWith(':x') !== h.index.startsWith('100755 ') && /^100/.test(h.index))) valid = false;
        }
        if (!valid) { copyFileSync(backup, index); console.log('tree changed: run case again'); return 1; }
        git(['commit', '-m', opts.message], root); committed = short(root, 'HEAD');
        timeline(file, `commit: ${committed} ${opts.message} (${selected.length} files)`);
        console.log(`committed: ${committed} (${selected.length} files)`); leftPrint(t.entries, opts.plan); return 0;
      } catch (e) { if (!committed) copyFileSync(backup, index); throw e; } finally { rmSync(backup, { force: true }); }
    }
    if (cmd === 'base') return baseCommand(root, file, slug);
    const mh = mergeHead(root);
    if (mh) { progress(root, mh, 'in progress'); return 0; }
    try { git(['fetch', 'origin', opts.base], root); } catch { throw new Error('fetch failed'); }
    if (!out(root, ['rev-list', `origin/${opts.base}..HEAD`])) { console.log('nothing to ship'); return 1; }
    const before = head(root), count = lines(out(root, ['rev-list', `HEAD..origin/${opts.base}`])).length;
    let failed = false; try { git(['merge', '--no-edit', `origin/${opts.base}`], root); } catch { failed = true; }
    const after = head(root), next = mergeHead(root);
    if (failed && next) { progress(root, next, 'conflicts'); timeline(file, `ship: merge origin/${opts.base} → conflicts`); return 0; }
    if (failed) {
      const changed = new Set(lines(out(root, ['diff', '--name-only', 'HEAD', `origin/${opts.base}`])));
      const refused = statusEntries(root).map((e) => e.path).filter((p) => changed.has(p));
      if (after === before && refused.length) { console.log('merge: refused'); console.log(`refused: ${list(refused)}`); timeline(file, `ship: merge origin/${opts.base} → refused`); return 1; }
      throw new Error('merge failed');
    }
    const result = after === before ? 'up to date' : `clean ${short(root, 'HEAD')} (${count} commits from origin/${opts.base})`;
    const merge = baseMerge(root, opts.base), b = merge ? both(root, `${merge}^1`, `${merge}^2`).paths : [];
    console.log(`merge: ${result}`); console.log(`merge commit: ${merge ? short(root, merge) : 'none'}`); console.log(`both changed: ${list(b)}`);
    timeline(file, `ship: merge origin/${opts.base} → ${after === before ? 'up to date' : `clean ${short(root, 'HEAD')} (${count} commits)`}`); return 0;
  } catch (e) {
    const msg = String(e.stderr || e.message || e).trim().split('\n')[0];
    console.error(`ship ${cmd}: ${cmd === 'commit' ? committed ? `committed ${committed}; timeline not written: ` : 'failed before the commit: ' : ''}${msg}`); return 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
