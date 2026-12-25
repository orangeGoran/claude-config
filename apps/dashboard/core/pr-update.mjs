// Pure helpers of the PR update after a merge, server.mjs 'event watcher'. No imports and no side effects.
// The server merges the base into the other open auto/ PRs, sets the next version and pushes; these helpers
// read versions, conflicts and PR rows, and the tests check them. Guide: docs/plans-dashboard.md,
// "Waits for and the event watcher".

const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)$/;

/** Reads a plain `x.y.z` version. Returns `[major, minor, patch]` as numbers, or null for any other text. */
export function parseVersion(v) {
  const m = typeof v === 'string' ? v.match(VERSION_RE) : null;
  return m ? [+m[1], +m[2], +m[3]] : null;
}

/**
 * Tells which step a branch made from version `from` to version `to`: 'major', 'minor', 'patch' or 'none'.
 * Returns null when a version is not `x.y.z`, or when `to` is lower than `from`.
 */
export function stepKind(from, to) {
  const a = parseVersion(from), b = parseVersion(to);
  if (!a || !b) return null;
  if (b[0] !== a[0]) return b[0] > a[0] ? 'major' : null;
  if (b[1] !== a[1]) return b[1] > a[1] ? 'minor' : null;
  if (b[2] !== a[2]) return b[2] > a[2] ? 'patch' : null;
  return 'none';
}

/** Raises version `v` by one step of `kind` ('major', 'minor' or 'patch'). Returns null for a bad version or kind. */
export function bumpVersion(v, kind) {
  const p = parseVersion(v);
  if (!p) return null;
  if (kind === 'major') return (p[0] + 1) + '.0.0';
  if (kind === 'minor') return p[0] + '.' + (p[1] + 1) + '.0';
  if (kind === 'patch') return p[0] + '.' + p[1] + '.' + (p[2] + 1);
  return null;
}

/**
 * Gives the version of a PR after the merge of its base. Each value is a string, `undefined` (no file or no field)
 * or null (the file does not parse). The PR's step against the merge base is made again on the base's version.
 * With `by: 'release'` (from versionSetupOf()) the PR makes no step: when both sides moved the version, the base's wins.
 * Returns `{ version, kind }`, `{ keep: true }` (nothing to set) or `{ error }`; `kind` is 'base' for the base's version.
 * Example: `{ mergeBase: '1.4.0', head: '1.5.0', base: '1.5.0' }` gives `{ version: '1.6.0', kind: 'minor' }`;
 * `{ mergeBase: '1.4.0', head: '1.5.0', base: '1.6.0', by: 'release' }` gives `{ version: '1.6.0', kind: 'base' }`.
 */
export function targetVersion({ mergeBase, head, base, by = 'pr' }) {
  for (const [side, v] of [['the merge base', mergeBase], ['the PR', head], ['the base', base]])
    if (v === null) return { error: 'the version file does not parse on ' + side };
  if (head === undefined || head === mergeBase || base === mergeBase) return { keep: true };
  if (base === undefined) return { error: 'the base has no version' };
  if (by === 'release') return parseVersion(base) ? { version: base, kind: 'base' } : { error: 'version is not x.y.z: ' + base };
  if (mergeBase === undefined) return { error: 'the merge base has no version' };
  for (const v of [mergeBase, head, base]) if (!parseVersion(v)) return { error: 'version is not x.y.z: ' + v };
  const kind = stepKind(mergeBase, head);
  if (kind === null) return { error: 'version is not x.y.z: the PR version ' + head + ' is lower than ' + mergeBase };
  if (kind === 'none') return { keep: true };
  return { version: bumpVersion(base, kind), kind };
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
/** Tells if a version file path stays in the repo: no `..`, no leading `/`, only the characters A-Z a-z 0-9 . _ / -. */
const safePath = (v) => !v.includes('..') && !v.startsWith('/') && /^[A-Za-z0-9._/-]+$/.test(v);

/**
 * Reads who sets the version from the text of a project's `.claude/bootstrap.json` (`changelog.versionBy`).
 * Returns `{ by: 'pr' }` (each PR raises it; also for null = no file, and for no value), `{ by: 'release', file }`
 * (the release sets it in `file`) or `{ error }` for a damaged file, an unknown value or an unsafe version file.
 * Example: `{"changelog":{"versionBy":"release","versionFile":"package.json"}}` gives `{ by: 'release', file: 'package.json' }`.
 */
export function versionSetupOf(answersText) {
  if (answersText == null) return { by: 'pr' };
  let p;
  try { p = JSON.parse(answersText); } catch { p = null; }
  if (!isObj(p)) return { error: '.claude/bootstrap.json is not a JSON object' };
  if (p.changelog === undefined) return { by: 'pr' };
  if (!isObj(p.changelog)) return { error: 'changelog in .claude/bootstrap.json is not an object' };
  const { versionBy, versionFile } = p.changelog;
  if (versionBy === undefined || versionBy === 'pr') return { by: 'pr' };
  if (versionBy !== 'release') return { error: 'changelog.versionBy in .claude/bootstrap.json is not "pr" or "release"' };
  if (typeof versionFile !== 'string' || !safePath(versionFile))
    return { error: 'changelog.versionFile in .claude/bootstrap.json is empty or not a safe path' };
  return { by: 'release', file: versionFile };
}

/**
 * Reads `const VERSION_FILE = '<path>';` from the text of a project's changelog-validate.mjs.
 * Returns 'package.json' for no text (null) or no such line, '' for an empty value (the project raises no version),
 * and null for a path that is not safe (`..`, a leading `/`, or characters outside A-Z a-z 0-9 . _ / -).
 */
export function versionFileOf(scriptText) {
  if (scriptText == null) return 'package.json';
  const m = String(scriptText).match(/^\s*const\s+VERSION_FILE\s*=\s*(['"])(.*?)\1\s*;?/m);
  if (!m) return 'package.json';
  const v = m[2];
  if (v === '') return '';
  return safePath(v) ? v : null;
}

/**
 * Gives the version fields of a version file path (from versionFileOf()). Returns null for a bad path or a file that
 * is not a package.json, `{ none: true }` for '' (merge only), else `{ file, lock: 'package-lock.json', lockKeys }`.
 * `lockKeys` lists the objects of the lock file whose `version` follows the version file: the top level and
 * `packages[""]` for the root package.json, `packages["<dir>"]` for `<dir>/package.json`.
 */
export function versionFields(versionFile) {
  if (versionFile == null) return null;
  if (versionFile === '') return { none: true };
  // git knows only the plain spelling: './apps/./web//package.json' is 'apps/web/package.json'
  const file = versionFile.split('/').filter((s) => s !== '' && s !== '.').join('/');
  if (file !== 'package.json' && !file.endsWith('/package.json')) return null;
  const dir = file.slice(0, -'package.json'.length).replace(/\/$/, '');
  return { file, lock: 'package-lock.json', lockKeys: dir ? [['packages', dir]] : [[], ['packages', '']] };
}

const sameJson = (a, b) => {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => sameJson(x, b[i]));
  }
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && sameJson(a[k], b[k]));
};
const objAt = (root, keyPath) => {
  let o = root;
  for (const k of keyPath) { if (!isObj(o) || !Object.hasOwn(o, k)) return null; o = o[k]; }
  return isObj(o) ? o : null;
};
const withoutVersions = (parsed, keys) => {
  const copy = JSON.parse(JSON.stringify(parsed));
  for (const k of keys) { const o = objAt(copy, k); if (o) delete o.version; }
  return copy;
};

const START = /^<{7}(?: |\r?\n|$)/, MID = /^={7}\r?\n?$/, END = /^>{7}(?: |\r?\n|$)/, BASE = /^\|{7}(?: |\r?\n|$)/;
/**
 * Reads the conflict blocks (`<<<<<<< ` … `=======` … `>>>>>>> `) of a file text. Returns `{ ours, theirs, blocks }`:
 * the text with each block replaced by its first side, by its second side, and the number of blocks.
 * Returns null for a diff3 `||||||| ` line, an unclosed block or a nested marker.
 */
export function conflictSides(text) {
  const lines = String(text).split(/(?<=\n)/);
  let ours = '', theirs = '', blocks = 0, state = 0;
  for (const l of lines) {
    if (BASE.test(l)) return null;
    if (state === 0) {
      if (START.test(l)) { state = 1; blocks++; continue; }
      if (END.test(l)) return null;
      ours += l; theirs += l;
    } else if (state === 1) {
      if (START.test(l) || END.test(l)) return null;
      if (MID.test(l)) { state = 2; continue; }
      ours += l;
    } else {
      if (START.test(l) || MID.test(l)) return null;
      if (END.test(l)) { state = 0; continue; }
      theirs += l;
    }
  }
  return state === 0 ? { ours, theirs, blocks } : null;
}

/**
 * Tells what kind of merge conflict a list of files has: 'none' (no file), 'version' (only the version lines of the
 * version file and the lock file differ), or 'other' (a real conflict). `files` is `[{ path, text }]`, with `text`
 * null for a file that cannot be read; `fields` comes from versionFields().
 */
export function classifyConflicts(files, fields) {
  if (!Array.isArray(files) || !files.length) return 'none';
  if (!fields || !fields.file) return 'other';
  for (const f of files) {
    const keys = f && f.path === fields.file ? [[]] : f && f.path === fields.lock ? fields.lockKeys : null;
    if (!keys || f.text == null) return 'other';
    const s = conflictSides(f.text);
    if (!s || s.blocks < 1) return 'other';
    let a, b;
    try { a = JSON.parse(s.ours); b = JSON.parse(s.theirs); } catch { return 'other'; }
    if (!sameJson(withoutVersions(a, keys), withoutVersions(b, keys))) return 'other';
  }
  return 'version';
}

/**
 * Tells if a JSON text has a `version` field in one of the objects at `keys` (the keys of setVersion()).
 * Returns null for a text that does not parse.
 */
export function hasVersion(text, keys) {
  let parsed;
  try { parsed = JSON.parse(String(text)); } catch { return null; }
  return keys.some((k) => { const o = objAt(parsed, k); return !!o && Object.hasOwn(o, 'version'); });
}

const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * Sets `version` in the objects at `keys` of a JSON text (`[[]]`: the top level; versionFields().lockKeys for the
 * lock file). Only the quoted value of the field changes: every other byte stays. An object with no `version` is
 * skipped (the field is never added). Returns the new text, the same text when nothing changed, or null when the
 * text does not parse, no object has a `version`, or a field cannot be changed without a change of format.
 */
export function setVersion(text, version, keys) {
  let cur = String(text), parsed;
  try { parsed = JSON.parse(cur); } catch { return null; }
  let found = false;
  for (const k of keys) {
    const o = objAt(parsed, k);
    if (!o || !Object.hasOwn(o, 'version')) continue;
    found = true;
    if (o.version === version) continue;
    if (typeof o.version !== 'string') return null;
    const expected = JSON.parse(JSON.stringify(parsed));
    objAt(expected, k).version = version;
    const oldLit = JSON.stringify(o.version), newLit = JSON.stringify(version);
    const re = new RegExp('"version"\\s*:\\s*' + reEscape(oldLit), 'g');
    let done = null, m;
    while ((m = re.exec(cur))) {
      const end = m.index + m[0].length;
      const cand = cur.slice(0, end - oldLit.length) + newLit + cur.slice(end);
      let p;
      try { p = JSON.parse(cand); } catch { continue; }
      if (sameJson(p, expected)) { done = { cand, p }; break; }
    }
    if (!done) return null;
    cur = done.cand;
    parsed = done.p;
  }
  return found ? cur : null;
}

/**
 * Picks the PRs to update after the merge of `merged` (`{ number, branch, base }`) from the open-PR rows: open
 * `auto/` PRs on the same base whose head is in the same repo (not a fork), other than the merged one.
 * Returns `[{ branch, number, base, head }]`, sorted by number.
 */
export function prsToUpdate(open, merged) {
  const sameRepo = (r) => typeof r.headRepo === 'string' && typeof r.baseRepo === 'string' && r.headRepo !== ''
    && r.headRepo.toLowerCase() === r.baseRepo.toLowerCase();
  return (Array.isArray(open) ? open : [])
    .filter((r) => r && typeof r.headRefName === 'string' && r.headRefName.startsWith('auto/') && r.state === 'OPEN'
      && r.baseRefName === merged.base && sameRepo(r) && r.number !== merged.number
      && r.headRefName !== merged.branch && r.headRefName !== merged.base)
    .map((r) => ({ branch: r.headRefName, number: r.number, base: r.baseRefName, head: r.headRefOid }))
    .sort((a, b) => a.number - b.number);
}

/** The comment that the watcher posts on a stacked PR when its parent PR was closed without a merge. */
export const STACK_CLOSED_TEXT = 'The PR this one is stacked on was closed without a merge. Run the plan again from main, or move the PR by hand.';

const BASE_LINE = /^(\s*[-*]\s*\*\*Base\*\*:\s*)(.*?)\s*$/;
/**
 * Gives the run report text after the watcher moved the stacked PR of the report to `base`.
 * The value of the first `- **Base**:` line becomes `` `<base>` ``, the `- **Stacked on**:` line stays (the Merge
 * guard reads it), and every other line (also `- **Final base**:`) stays byte for byte. Returns null when the text has no `- **Base**:` line or
 * its value (in backticks or bare) is not `parentBranch`.
 * Example: `- **Base**: \`auto/st-a\`` with parentBranch `auto/st-a` and base `main` → `- **Base**: \`main\``.
 */
export function movedReport(text, parentBranch, base) {
  const lines = String(text ?? '').split('\n');
  const i = lines.findIndex((l) => BASE_LINE.test(l));
  if (i < 0) return null;
  const m = lines[i].match(BASE_LINE);
  if (m[2].replace(/^`(.*)`$/, '$1').trim() !== parentBranch) return null;
  // the line end stays: a CRLF report keeps its `\r` on the new Base line
  lines[i] = m[1] + '`' + base + '`' + (lines[i].endsWith('\r') ? '\r' : '');
  return lines.join('\n');
}

const HINTS = {
  conflict: 'Click /merge-parent in the chat',
  version: 'Set the version by hand, then push',
  git: 'The next merge tries again; to update now, click /merge-parent in the chat',
};
/** Gives the next step that a stop notification shows, for kind 'conflict', 'version' or 'git' (also any other kind). */
export function stopHint(kind) {
  return HINTS[kind] || HINTS.git;
}

/**
 * Tells if the update may move the run worktree of a plan. Returns `{ use: false }` when there is no worktree,
 * `{ skip: <reason> }` when it holds the owner's work or runs the dashboard, else `{ use: true }`.
 */
export function worktreeVerdict({ exists, isDashRepo, branch, wanted, dirty, ahead }) {
  if (!exists) return { use: false };
  if (isDashRepo) return { skip: 'the dashboard runs from this worktree' };
  if (branch !== wanted) return { skip: 'the run worktree is on ' + branch };
  if (dirty > 0) return { skip: 'the run worktree has ' + dirty + ' changed files' };
  if (ahead > 0) return { skip: 'the run worktree has ' + ahead + ' commits that are not pushed' };
  return { use: true };
}

/** Gives the commit message of the update merge: `chore: merge <base> into <branch>`, plus `, version <v>` when set. */
export function updateMessage(base, branch, version) {
  return 'chore: merge ' + base + ' into ' + branch + (version ? ', version ' + version : '');
}

/**
 * Gives what the chat shows about the PR update of one plan, or null. `pr` is the plan's PR row in /api/state (`state`,
 * `head`); `held` is true when a PR update holds the plan; `queued` is its watch.json `prUpdates` entry;
 * `stop` is its watch.json `prStops` entry. The order: 'running', then 'queued', then 'stopped'. A stop shows only
 * while the PR head is the head that the update saw: a push (for example /merge-parent) hides it.
 */
export function prUpdateView({ pr, held, queued, stop }) {
  if (!pr || pr.state !== 'OPEN') return null;
  if (held) return { state: 'running' };
  if (queued) return { state: 'queued', at: queued.at || null, reason: queued.lastReason || null };
  if (stop && stop.head && stop.head === pr.head)
    return { state: 'stopped', at: stop.at || null, kind: stop.kind || null, reason: stop.reason || null,
      files: Array.isArray(stop.files) ? stop.files.slice(0, 20) : [] };
  return null;
}
