#!/usr/bin/env node
// render.mjs — render the bootstrap-project templates for one repo.
//
//   node render.mjs <repo> [--params <file>] [--stage <dir>] [--upgrade] [--json]
//   node render.mjs <repo> --apply new|all|<path,path,...> [--params <file>] [--upgrade]
//   node render.mjs <repo> --status   print {hash, saved, counts, pending} as JSON; writes nothing
//   node render.mjs <repo> --rehash   store the hash of the answers now in bootstrap.json; writes no other file
//   node render.mjs <repo> --set <key>=<value> [--set …]   write an owner value and the files it changes
//   node render.mjs <repo> --gaps            print the empty "find yourself" values with a suggestion (JSON); writes nothing
//   node render.mjs <repo> --take <keys>     write the suggested values of these keys into bootstrap.json only
//   node render.mjs <repo> --decline <keys>  add these keys to pipeline.suggestDeclined in bootstrap.json only
//   node render.mjs <repo> --line-free [--tickets-only] [--wait <s>]   is the machine free for a timed test run (JSON)
//   node render.mjs --vars            list every placeholder name and exit
//
// <repo>        the target repo. The answers are in <repo>/.claude/bootstrap.json
//               (or --params <file>). Shape: references/contracts.md, "bootstrap.json".
// (no --apply)  render into the stage folder and print one line per file:
//               new | same | changed | config | merge (.gitignore) | orphan.
//               Writes nothing in <repo>, except that the first render records
//               "firstPlanTs" in bootstrap.json, so the preview and --apply give the
//               same first-plan file name (that write also saves the MCP fields of the
//               rules (MCP_FIELDS) that main() took from .claude/settings.json).
//   config      only the CONFIG block differs: the repo keeps its block, and the
//               differing lines are printed. --reset-config --apply <path> takes the new block.
//   orphan      a file of a module that is now off. Shown only; never deleted. Or a file
//               of a retired module (retired: true): the upgrade run deletes it.
// --apply new   write the new files and merge .gitignore. Never replaces a file.
// --apply all   also replace the changed files. Use only after the owner said yes.
// --apply <list>  write only these repo paths (comma separated).
// --upgrade     skip the first plan (a re-render of an existing setup).
// --reset-config  also replace the CONFIG block of .claude/scripts/* files. Without it,
//               a script that exists keeps its own CONFIG block (hand-tuned values),
//               and each line that differs from the answers is printed.
// --status      for the plans dashboard: "hash" is what the templates make from the answers
//               now (renderHash), "saved" is the hash the last --apply stored in
//               bootstrap.json, "counts" the file statuses of an upgrade. hash != saved means
//               the templates or the answers changed since the last apply.
// --rehash      after a hand edit of bootstrap.json whose effect is already in the repo files
//               (for example an allow-list entry removed from settings.json too): store the
//               new hash as "saved", so the dashboard stops showing "bootstrap update".
// owner values  a part the answers ask for can need a second value that the file lacks (OWNER_VALUES,
//               for example changelog.noEntry "body" needs changelog.validateCmd). --upgrade,
//               --status, --rehash, --set, --gaps, --take, --decline and --line-free go on with
//               that part off (partsOff());
//               the answers file keeps the part asked for. --json and --status give "pending",
//               and the text output prints one "owner value missing" line per value. Every other
//               mode stops on the missing value.
// --set <key>=<value>  write an owner value the answers ask for, then the repo files it changes:
//               a file that equals the render without the value gets the new text ("written"),
//               a file with other text is listed in "mergeByHand" (with "before"/"after" stages),
//               a CONFIG-only change of a script in "config". The hash is stored only when no
//               file waits and the setup was current. "rehash": run --rehash after the hand work
//               (only when the setup was current); "outdated": a template update is still open.
//               Prints JSON. Refuses a symlink on a write path, and a value checkParams() refuses.
// --unused      print the parts these answers leave out (modules off, registrations off,
//               missing commands, empty settings, things the skill never makes), numbered,
//               each with the bootstrap.json change that turns it on. Writes nothing.
//               With --json: the list as JSON.
//
// Template syntax (only in templates/, never in the output). templates/partials/*.md are
// shared blocks, rendered once and used as a value (reporting-rules.md -> REPORTING_RULES).
//   @@NAME@@                a value from the variables below
//   @@IF NAME@@ … @@END@@   keep the lines when NAME is true (directive on its own line)
//   @@IFNOT NAME@@ … @@END@@
// Template paths: a "dot-" segment prefix becomes "." (dot-claude -> .claude), and a
// ".tmpl" suffix is removed (AGENTS.md.tmpl -> AGENTS.md). The prefix and suffix stop
// Claude Code from loading the templates as live skills or instructions in this repo.
//
// The render fails on an unknown placeholder, an unclosed block, a leftover "@@"
// directive in the output, an invalid params file, or settings.json that is not JSON.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, lstatSync, chmodSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findGaps, SUGGEST_FIELDS, waitFree } from './suggest.mjs';

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES = path.join(SKILL_DIR, 'templates');

export const MODULES = ['codex', 'changelog', 'decision-sheet', 'test-review', 'step-gate',
  'post-edit-lint', 'plans-parallel', 'run-skill', 'contracts-jump'];
/**
 * The modules that the templates no longer have, each with the repo paths it rendered.
 * A bootstrap.json can still name such a module: checkParams() accepts the name, the render
 * ignores it, and --apply removes it. The upgrade run deletes the files of a retired module.
 */
export const RETIRED_MODULES = { 'pr-feedback': ['.claude/skills/pr-feedback/SKILL.md'] };
export const MODES = ['verify', 'commit', 'pr'];
// the plan headings the skills, validators and plan-lanes.mjs read (rules.planSections)
export const PLAN_SECTION_KEYS = ['goal', 'context', 'steps', 'tests', 'verify'];
export const PLAN_SECTION_DEFAULTS = { goal: 'Goal', context: 'Context', steps: 'Steps', tests: 'Tests', verify: 'How to verify' };
// the plan sections a repo can leave out (rules.planSections.<key> = false): the plan template,
// the validators and their checks then skip them. Unset or true keeps the section.
export const PLAN_SECTION_SWITCHES = ['reference', 'wiring', 'migrations', 'endpointAccess'];
/**
 * The proposed risky paths of pipeline.fastLane.riskyPaths (R6 of lane-check.mjs), per role of the
 * repo. A monorepo takes backend plus frontend. Each pattern starts with "(^|/)" or matches a name
 * part, so it also matches below an app folder. The interview proposes the list of the role and the
 * owner edits it; the render never fills pipeline.fastLane by itself (missing = every plan is full).
 */
export const FAST_LANE_DEFAULTS = {
  backend: ['(^|/)(auth|guards?|permissions?)(/|\\.)', '\\.(guard|controller|entity)\\.[^/]+$', '(^|/)migrations?/', '(^|/)config/',
    '(^|/)[^/]*\\.config\\.[^/]+$', '(^|/)\\.env'],
  frontend: ['(^|/)(auth|session)(/|\\.)', '(^|/)(router|routes)(/|\\.)', '(^|/)([^/]*[.-])?(router|routes?)\\.[cm]?[jt]sx?$', '(^|/)(api|api-client)(/|\\.)',
    '(^|/)[^/]*(api|Api|API)[-_.]?(client|Client)[^/]*$'],
  e2e: ['(^|/)(fixtures|helpers|support)/', '(^|/)(playwright|cypress|jest|vitest)[^/]*\\.config\\.', '(^|/)global[-.]?(setup|teardown)',
    '(^|/)(auth|storage-?state)(/|\\.)'],
};
// the changelog fields every entry has; changelog.extraLists adds repo list fields next to them
const CHANGELOG_KEYS = ['kind', 'audience', 'scope', 'pr', 'summary', 'internal', 'customer'];
// the two ways a PR says that it needs no changelog entry (changelog.noEntry)
export const CHANGELOG_NO_ENTRY = ['label', 'body'];
// who raises the version of the project: each PR (default), or the release commit (changelog.versionBy)
export const CHANGELOG_VERSION_BY = ['pr', 'release'];
// the lane settings of plan-lanes.mjs (layout.lanes): two heading lists and two pattern lists
const LANES_DEFAULT_IGNORE = ['(^|/)(dist|build|coverage|node_modules|\\.build)/'];
const LANES_DEFAULT_LABELS = ['^((?:apps|packages|services|libs|native|src/domains|src/modules)/[^/]+)', '^([^/]+)/'];

const die = (msg) => { console.error('render: ' + msg); process.exit(1); };
const isSafeName = (s) => typeof s === 'string' && /^[A-Za-z0-9._-]+$/.test(s);
const str = (v, d = '') => (typeof v === 'string' && v.trim() ? v.trim() : d);
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined && x !== '') : []);
const NA = 'not available yet';
const code = (s) => '`' + s + '`';
const jsList = (xs) => '[' + xs.map((x) => `'${String(x).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`).join(', ') + ']';
// A rule with $HOME goes in double quotes, so bash expands it when the script runs: a
// permission rule does not expand "~" or "$HOME" itself, and the session sees full paths.
const bashWord = (x) => (String(x).includes('$HOME')
  ? `"${String(x).replace(/["\\`]/g, '\\$&').replace(/\$(?!HOME\b)/g, '\\$')}"`
  : `'${String(x).replace(/'/g, `'\\''`)}'`);
const bashWords = (xs) => xs.map(bashWord).join(' ');
const pad2 = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;

// ---------------------------------------------------------------------------
// params -> variables
// ---------------------------------------------------------------------------

/** Returns true when the value is an MCP server name: 1 to 64 letters, digits, ".", "_" or "-". */
const isMcpName = (x) => typeof x === 'string' && /^[\w.-]{1,64}$/.test(x);

/** The MCP settings that the owner decides: the answers field (`rules.<field>`), its key in .claude/settings.json and its kind. */
const MCP_FIELDS = [
  { field: 'enabledMcpServers', key: 'enabledMcpjsonServers', kind: 'list' },
  { field: 'disabledMcpServers', key: 'disabledMcpjsonServers', kind: 'list' },
  { field: 'enableAllMcpServers', key: 'enableAllProjectMcpServers', kind: 'boolean' },
];

/** Checks the answers and returns a list of problems (empty when valid). */
export function checkParams(p) {
  const errs = [];
  if (!p || typeof p !== 'object') return ['params is not a JSON object'];
  if (p.version !== 1) errs.push('version must be 1');
  const pr = p.project || {};
  if (!isSafeName(pr.name)) errs.push('project.name must use only letters, digits, ".", "_" and "-"');
  if (!str(pr.summary)) errs.push('project.summary is required (one sentence)');
  if (pr.short && String(pr.short).length > 12) errs.push('project.short is longer than 12 characters');
  if (pr.client && String(pr.client).length > 40) errs.push('project.client is longer than 40 characters');
  if (pr.remote && !/^[\w.-]+\/[\w.-]+$/.test(pr.remote)) errs.push('project.remote must be "<owner>/<repo>" or empty');
  const g = p.git || {};
  for (const k of ['base', 'prod', 'staging']) {
    // a name that starts with "-" reads as an option to git
    if (g[k] && (!/^[\w./-]+$/.test(g[k]) || g[k].startsWith('-'))) errs.push(`git.${k} is not a valid branch name`);
  }
  if (g.mergeStyle && !['squash', 'merge'].includes(g.mergeStyle)) errs.push('git.mergeStyle must be "squash" or "merge"');
  const r = p.rules || {};
  const hard = arr(r.hard);
  if (hard.length < 1) errs.push('rules.hard needs at least one rule');
  const strList = (v) => v === undefined || (Array.isArray(v) && v.every((x) => typeof x === 'string'));
  hard.forEach((h, i) => {
    if (!str(h.title) || !str(h.rule)) errs.push(`rules.hard[${i}] needs "title" and "rule"`);
    if (!strList(h.details)) errs.push(`rules.hard[${i}].details must be a list of texts`);
    if (!strList(h.tests)) errs.push(`rules.hard[${i}].tests must be a list of texts`);
  });
  if (!strList(r.validatorLimits)) errs.push('rules.validatorLimits must be a list of texts');
  for (const { field, kind } of MCP_FIELDS) {
    const v = r[field];
    if (v === undefined) continue;
    if (kind === 'boolean') { if (typeof v !== 'boolean') errs.push(`rules.${field} must be true or false`); }
    else if (!(Array.isArray(v) && v.every(isMcpName))) errs.push(`rules.${field} must be a list of MCP server names (letters, digits, ".", "_", "-")`);
  }
  if (r.planSections !== undefined) {
    const ps = r.planSections;
    if (!ps || typeof ps !== 'object' || Array.isArray(ps)) errs.push('rules.planSections must be an object');
    else for (const [k, v] of Object.entries(ps)) {
      if (PLAN_SECTION_SWITCHES.includes(k)) { if (typeof v !== 'boolean') errs.push(`rules.planSections.${k} must be true or false`); }
      else if (!PLAN_SECTION_KEYS.includes(k)) errs.push(`rules.planSections.${k} is unknown (use ${[...PLAN_SECTION_KEYS, ...PLAN_SECTION_SWITCHES].join(', ')})`);
      else if (typeof v !== 'string' || !v.trim()) errs.push(`rules.planSections.${k} must be a heading text`);
    }
  }
  if (!str(r.parentPlan)) errs.push('rules.parentPlan is required (for example ".plans/20261109-205757-parent.md" or "docs/PLAN.md")');
  const mode = p.pipeline?.defaultMode ?? 'pr';
  if (!MODES.includes(mode)) errs.push(`pipeline.defaultMode must be one of ${MODES.join(', ')}`);
  const civ = p.pipeline?.codexInVerify;
  if (civ !== undefined && typeof civ !== 'boolean') errs.push('pipeline.codexInVerify must be true or false');
  else if (civ === true && p.modules?.codex === false) errs.push('pipeline.codexInVerify needs modules.codex');
  for (const k of Object.keys(p.modules || {})) {
    if (!MODULES.includes(k) && !Object.hasOwn(RETIRED_MODULES, k)) errs.push(`modules.${k} is not a known module (${MODULES.join(', ')})`);
  }
  // these values go into double-quoted bash strings and single prefix rules:
  // one bare command each, no shell operators, quotes or expansions
  const preflight = p.pipeline?.preflight;
  if (preflight !== undefined && !(Array.isArray(preflight) && preflight.every((x) => typeof x === 'string'))) errs.push('pipeline.preflight must be a list of commands');
  const cmds = [...Object.values(p.stack?.commands || {}), p.stack?.installCmd, p.stack?.postEditLint?.fix, p.stack?.postEditLint?.format, p.stack?.postEditLint?.typecheck,
    p.changelog?.validateCmd, ...arr(preflight),
    // a repo row that runs may use becomes a prefix rule: one bare command, like the rest
    ...arr(p.stack?.extraCommands).filter((x) => x?.run === true).map((x) => x.cmd)];
  for (const c of cmds) {
    // "<file>" is a placeholder, not a redirection
    // a line break ends a command too (a CI `run:` line, a settings.json rule)
    if (c && /[;&|<>`$"'\\\n\r]/.test(String(c).replace(/<[a-z-]+>/g, ''))) errs.push(`command "${c}" has a shell operator, a quote or a "$"; give one bare command`);
  }
  // check-slot.mjs (the test line): the suite commands may hold <workers>, <shard> and <shards>,
  // testScoped only <workers> and <file>, the other commands none of <workers>, <shard>, <shards>
  const SLOT_MARKS = ['<workers>', '<shard>', '<shards>'];
  const LINE_MARKS = { test: SLOT_MARKS, testE2e: SLOT_MARKS, testScoped: ['<workers>', '<file>'] };
  const SLOT_KEYS = { full: 'test', e2e: 'testE2e' };
  const sc = p.stack?.commands || {};
  for (const [k, c] of Object.entries(sc)) {
    if (typeof c !== 'string') continue;
    const marks = c.match(/<[a-z-]+>/g) || [];
    if (Object.hasOwn(LINE_MARKS, k)) {
      if (marks.some((m) => !LINE_MARKS[k].includes(m))) errs.push(`stack.commands.${k} may use only the marks ${LINE_MARKS[k].join(', ')}`);
      if (c.includes('check-slot.mjs')) errs.push(`stack.commands.${k} may not call check-slot.mjs`);
    } else if (marks.some((m) => SLOT_MARKS.includes(m))) errs.push(`stack.commands.${k} may not use <workers>, <shard> or <shards> (only test, testScoped and testE2e)`);
  }
  const shards = p.pipeline?.shards;
  if (shards !== undefined) {
    if (!shards || typeof shards !== 'object' || Array.isArray(shards)) errs.push('pipeline.shards must be an object');
    else for (const [suite, n] of Object.entries(shards)) {
      if (!Object.hasOwn(SLOT_KEYS, suite)) { errs.push(`pipeline.shards.${suite} is not a suite (full, e2e)`); continue; }
      if (!Number.isInteger(n) || n < 1 || n > 16) { errs.push(`pipeline.shards.${suite} must be a whole number from 1 to 16`); continue; }
      const key = SLOT_KEYS[suite];
      if (n > 1 && !String(sc[key] ?? '').includes('<shard>')) errs.push(`pipeline.shards.${suite} is ${n}, but stack.commands.${key} has no <shard> mark`);
    }
  }
  if (p.firstPlanTs !== undefined && !/^\d{8}-\d{6}$/.test(p.firstPlanTs)) errs.push('firstPlanTs must look like 20261111-150200');
  const services = p.pipeline?.services;
  if (services !== undefined && !Array.isArray(services)) errs.push('pipeline.services must be a list');
  arr(services).forEach((s, i) => {
    if (!str(s?.name) || (!str(s?.url) === !str(s?.container))) errs.push(`pipeline.services[${i}] needs "name" and exactly one of "url" or "container"`);
    if (str(s?.url) && !/^https?:\/\/[\w.:/-]+$/.test(s.url)) errs.push(`pipeline.services[${i}].url must be a plain http(s) URL`);
    if (str(s?.container) && !/^[\w.-]+$/.test(s.container)) errs.push(`pipeline.services[${i}].container must be a container name`);
  });
  const cl = p.changelog;
  if (cl !== undefined) {
    if (!cl || typeof cl !== 'object') errs.push('changelog must be an object');
    else {
      if (cl.locales !== undefined && !(Array.isArray(cl.locales) && cl.locales.length && cl.locales.every((l) => /^[a-z]{2}(-[A-Z]{2})?$/.test(l)))) {
        errs.push('changelog.locales must be a list of language codes, for example ["en", "de"]');
      }
      if (cl.versionFile !== undefined && cl.versionFile !== '' && !/^[\w./-]+$/.test(cl.versionFile)) errs.push('changelog.versionFile must be a repo path, for example "package.json", or empty');
      if (cl.validateCmd !== undefined && typeof cl.validateCmd !== 'string') errs.push('changelog.validateCmd must be one bare command, for example "pnpm changelog:validate", or empty');
      if (cl.summary !== undefined && typeof cl.summary !== 'boolean') errs.push('changelog.summary must be true or false');
      if (cl.extraLists !== undefined && !(Array.isArray(cl.extraLists) && cl.extraLists.every((k) => typeof k === 'string' && /^[a-z_]+$/.test(k) && !CHANGELOG_KEYS.includes(k)))) {
        errs.push(`changelog.extraLists must be a list of field names in lower case (letters and "_"), other than ${CHANGELOG_KEYS.join(', ')}`);
      }
      if (cl.noEntry !== undefined && !CHANGELOG_NO_ENTRY.includes(cl.noEntry)) errs.push(`changelog.noEntry must be one of ${CHANGELOG_NO_ENTRY.join(', ')}`);
      if (cl.versionBy !== undefined && !CHANGELOG_VERSION_BY.includes(cl.versionBy)) errs.push(`changelog.versionBy must be one of ${CHANGELOG_VERSION_BY.join(', ')}`);
      if (cl.versionBy === 'release') {
        if (!str(cl.versionFile)) errs.push('changelog.versionBy "release" needs changelog.versionFile: the file whose version the release sets');
        // the merges refuse such a path too (versionSetupOf() in apps/dashboard/core/pr-update.mjs)
        else if (cl.versionFile.includes('..') || cl.versionFile.startsWith('/') || !/^[A-Za-z0-9._/-]+$/.test(cl.versionFile)) errs.push('changelog.versionBy "release" needs a changelog.versionFile inside the repo, with no ".." and no "/" at the start, and only letters, digits and "." "_" "/" "-"');
        if (!str(cl.validateCmd)) errs.push('changelog.versionBy "release" needs changelog.validateCmd: the rendered changelog-validate.mjs knows only the one-step raise of each PR');
        if (!moduleOn(p, 'changelog')) errs.push('changelog.versionBy "release" needs modules.changelog: the release calculates the version from the changelog.d/ entries');
      }
    }
  }
  const extra = p.stack?.extraCommands;
  if (extra !== undefined && !(Array.isArray(extra) && extra.every((x) => x && str(x.label) && str(x.cmd) && (x.note === undefined || typeof x.note === 'string')
    && (x.run === undefined || typeof x.run === 'boolean')))) {
    errs.push('stack.extraCommands must be a list of {label, cmd, note?, run?} (run: true or false)');
  }
  // a run command becomes the rule Bash(<cmd>*): a placeholder or a second line never matches the real command
  for (const x of arr(extra)) {
    if (x?.run !== true || typeof x.cmd !== 'string') continue;
    if (/<[^>]*>|\{[A-Za-z_-]+\}/.test(x.cmd)) errs.push(`stack.extraCommands: the run command "${x.cmd}" has a placeholder; give the command exactly as a run types it`);
    if (/[\r\n]/.test(x.cmd)) errs.push(`stack.extraCommands: the run command "${x.cmd}" must be one line`);
    // a "*" in the rule is a wildcard: it would allow other text inside the command
    if (x.cmd.includes('*')) errs.push(`stack.extraCommands: the run command "${x.cmd}" has a "*"; a rule reads it as any text, so give the command without it`);
  }
  if (p.stack?.nodeVersionFile !== undefined && p.stack.nodeVersionFile !== '' && !/^[\w./-]+$/.test(p.stack.nodeVersionFile)) errs.push('stack.nodeVersionFile must be a repo path, for example ".nvmrc", or empty');
  if (p.layout?.migrationHints !== undefined && !strList(p.layout.migrationHints)) errs.push('layout.migrationHints must be a list of texts');
  const lanes = p.layout?.lanes;
  if (lanes !== undefined) {
    if (!lanes || typeof lanes !== 'object' || Array.isArray(lanes)) errs.push('layout.lanes must be an object');
    else {
      for (const k of Object.keys(lanes)) if (!['scopeSections', 'skipSections', 'ignorePatterns', 'labelPatterns'].includes(k)) errs.push(`layout.lanes.${k} is unknown (use scopeSections, skipSections, ignorePatterns, labelPatterns)`);
      for (const k of ['scopeSections', 'skipSections', 'ignorePatterns', 'labelPatterns']) if (!strList(lanes[k])) errs.push(`layout.lanes.${k} must be a list of texts`);
      for (const k of ['ignorePatterns', 'labelPatterns']) for (const x of arr(lanes[k])) {
        let re = null;
        try { re = new RegExp(x); } catch { errs.push(`layout.lanes.${k}: "${x}" is not a valid regular expression`); continue; }
        // the label is the first capture group of the pattern
        if (k === 'labelPatterns' && new RegExp(re.source + '|').exec('').length < 2) errs.push(`layout.lanes.labelPatterns: "${x}" needs a capture group, for example "^(src/[^/]+)/"`);
      }
    }
  }
  // suite-mark.mjs reads these lists when it runs (covers, scope full and flaky full)
  for (const key of ['e2ePaths', 'unitPaths', 'unitTestFiles']) {
    const list = p.pipeline?.[key];
    if (list === undefined) continue;
    if (!strList(list)) { errs.push(`pipeline.${key} must be a list of texts`); continue; }
    for (const x of list) {
      if (x === '') { errs.push(`pipeline.${key}: an empty pattern matches every path`); continue; }
      try { new RegExp(x); } catch { errs.push(`pipeline.${key}: "${x}" is not a valid regular expression`); }
    }
  }
  // the "find yourself" values the owner declined (suggest.mjs): a text that is not a key is ignored there
  if (!strList(p.pipeline?.suggestDeclined)) errs.push('pipeline.suggestDeclined must be a list of texts');
  // suite-mark.mjs counts a submodule of this list by its commit only (the repo writes its files)
  const generated = p.pipeline?.generatedSubmodules;
  if (generated !== undefined) {
    if (!strList(generated)) errs.push('pipeline.generatedSubmodules must be a list of texts');
    else for (const x of generated) if (x.replace(/\/+$/, '') === '') errs.push('pipeline.generatedSubmodules: an empty path names no submodule');
  }
  // lane-check.mjs reads this answer when it runs; null is the same as missing (off)
  const fastLane = p.pipeline?.fastLane;
  if (fastLane !== undefined && fastLane !== null) {
    if (typeof fastLane !== 'object' || Array.isArray(fastLane)) errs.push('pipeline.fastLane must be an object');
    else {
      for (const k of Object.keys(fastLane)) if (!['riskyPaths', 'maxFiles', 'maxLines'].includes(k)) errs.push(`pipeline.fastLane.${k} is unknown (use riskyPaths, maxFiles, maxLines)`);
      const rp = fastLane.riskyPaths;
      if (!Array.isArray(rp) || !rp.length || !rp.every((x) => typeof x === 'string')) errs.push('pipeline.fastLane.riskyPaths must be a list of one or more texts');
      else for (const x of rp) {
        if (x === '') { errs.push('pipeline.fastLane.riskyPaths: an empty pattern matches every path'); continue; }
        try { new RegExp(x); } catch { errs.push(`pipeline.fastLane.riskyPaths: "${x}" is not a valid regular expression`); }
      }
      const okInt = (v, lo, hi) => v === undefined || v === null || (Number.isInteger(v) && v >= lo && v <= hi);
      if (!okInt(fastLane.maxFiles, 1, 50)) errs.push('pipeline.fastLane.maxFiles must be a whole number from 1 to 50');
      if (!okInt(fastLane.maxLines, 1, 5000)) errs.push('pipeline.fastLane.maxLines must be a whole number from 1 to 5000');
    }
  }
  const rut = p.pipeline?.reposUnderTest;
  if (rut !== undefined && !Array.isArray(rut)) errs.push('pipeline.reposUnderTest must be a list');
  arr(rut).forEach((x, i) => {
    if (!str(x?.name) || !str(x?.path)) errs.push(`pipeline.reposUnderTest[${i}] needs "name" and "path"`);
    if (str(x?.path) && !/^[~\w./-]+$/.test(x.path)) errs.push(`pipeline.reposUnderTest[${i}].path must be a folder path (letters, digits, "~", ".", "_", "-", "/")`);
    if (x?.branch !== undefined && x.branch !== '' && (!/^[\w./-]+$/.test(x.branch) || x.branch.startsWith('-'))) errs.push(`pipeline.reposUnderTest[${i}].branch is not a valid branch name`);
    if (x?.branchEnv !== undefined && x.branchEnv !== '' && !/^[A-Z][A-Z0-9_]*$/.test(x.branchEnv)) errs.push(`pipeline.reposUnderTest[${i}].branchEnv must be an env variable name, for example "APP_BRANCH"`);
  });
  const btp = p.registry?.browserTestProject;
  if (btp !== undefined && btp !== '' && !isSafeName(btp)) errs.push('registry.browserTestProject must use only letters, digits, ".", "_" and "-"');
  const kt = p.git?.keepTracked;
  if (kt !== undefined && !(Array.isArray(kt) && kt.every((x) => KEEP_TRACKABLE.includes(x)))) {
    errs.push(`git.keepTracked must be a list of these run-state folders: ${KEEP_TRACKABLE.join(', ')}`);
  }
  const board = p.git?.tickets?.board;
  if (board !== undefined && (!str(board.owner) || !/^\d+$/.test(String(board.number ?? '')) || !str(board.status))) {
    errs.push('git.tickets.board needs "owner", a numeric "number" and "status"');
  }
  if (board !== undefined && board.reviewStatus !== undefined) {
    if (!str(board.reviewStatus)) errs.push('git.tickets.board.reviewStatus must be a column name, for example "In review"');
    else if (str(board.reviewStatus) === str(board.status)) errs.push('git.tickets.board.reviewStatus must differ from "status" (for example "Next review" and "In review")');
  }
  // a part the answers ask for, with a value missing (OWNER_VALUES): partsOff() turns it off in an upgrade
  for (const e of OWNER_VALUES) if (e.when(p)) errs.push(e.error);
  // the decision policy: the PO login and where a backend gap goes (all optional)
  const login = (v) => v === undefined || v === '' || (typeof v === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(v));
  const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const pol = p.policy;
  if (pol !== undefined && !isObj(pol)) errs.push('policy must be an object');
  else {
    const P = pol ?? {};
    if (P.po !== undefined && !isObj(P.po)) errs.push('policy.po must be an object');
    else if (!login(P.po?.assignee)) errs.push('policy.po.assignee must be a GitHub login, for example "ana-po", or empty');
    if (P.backend !== undefined && !isObj(P.backend)) errs.push('policy.backend must be an object');
    else {
      const be = P.backend || {};
      if (be.repo !== undefined && (typeof be.repo !== 'string' || (be.repo !== '' && be.repo !== 'self' && !/^[\w.-]+\/[\w.-]+$/.test(be.repo)))) {
        errs.push('policy.backend.repo must be "self" or "<owner>/<repo>", or empty');
      }
      // no "@" either, so no @@NAME@@ can reach the render
      if (be.labels !== undefined && !(Array.isArray(be.labels) && be.labels.every((x) => typeof x === 'string' && x.trim() && /^[^"'`$\\;&|<>,@\r\n]{1,50}$/.test(x)))) {
        errs.push('policy.backend.labels must be a list of label names (max 50 characters, no quotes, commas or shell characters)');
      }
      if (!login(be.assignee)) errs.push('policy.backend.assignee must be a GitHub login, or empty');
      if (be.board !== undefined && (!isObj(be.board) || typeof be.board.owner !== 'string' || !/^[\w.-]+$/.test(be.board.owner) || !/^\d+$/.test(String(be.board.number ?? '')))) {
        errs.push('policy.backend.board needs "owner" and a numeric "number"');
      }
      // a backtick or "@@" would break the code span or the render of the policy file
      if (be.status !== undefined && (typeof be.status !== 'string' || /[\r\n`]|@@/.test(be.status))) {
        errs.push('policy.backend.status must be "same-as-ticket" or a column name');
      }
      if ((arr(be.labels).length || str(be.assignee) || be.board || str(be.status)) && !str(be.repo)) {
        errs.push('policy.backend.labels, assignee, board and status need policy.backend.repo');
      }
      if (str(be.status) && !be.board && !p.git?.tickets?.board) errs.push('policy.backend.status needs a board: policy.backend.board or git.tickets.board');
      // "same-as-ticket" copies the column of the plan's ticket, which is only on git.tickets.board
      else if (str(be.status) === 'same-as-ticket' && !p.git?.tickets?.board) errs.push('policy.backend.status "same-as-ticket" needs git.tickets.board: the plan\'s ticket has a Status column only there');
    }
  }
  return errs;
}

// a dotted answers path (`changelog.validateCmd`): read, set and remove
const getPath = (o, key) => key.split('.').reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), o);
const setPath = (o, key, value) => {
  const ks = key.split('.');
  let x = o;
  for (const k of ks.slice(0, -1)) {
    if (!x[k] || typeof x[k] !== 'object' || Array.isArray(x[k])) x[k] = {};
    x = x[k];
  }
  x[ks.at(-1)] = value;
};
const delPath = (o, key) => {
  const ks = key.split('.');
  const x = getPath(o, ks.slice(0, -1).join('.'));
  if (x && typeof x === 'object') delete x[ks.at(-1)];
};
// the staging review gate is asked for: a reviewStatus that differs from status (an equal one stays a hard error)
const reviewAsked = (p) => {
  const b = p?.git?.tickets?.board;
  return Boolean(b && typeof b === 'object' && str(b.reviewStatus) && str(b.reviewStatus) !== str(b.status));
};
const REVIEW_PART = 'the staging review gate and /staging-review (git.tickets.board.reviewStatus)';

/**
 * The values that a part of the templates needs and that only the owner can give. Each entry:
 * `key` (the missing answers field), `asked(p)` (the answers ask for the part), `when(p)` (asked,
 * and the field is empty), `part`, `question`, `example`, `error` (the checkParams() text) and
 * `off(p)` (turns the part off in the given answers object). Every `key` has a checkParams() rule
 * that refuses quotes and shell characters. A template update that needs a new value adds one entry.
 */
export const OWNER_VALUES = [
  {
    key: 'changelog.validateCmd',
    asked: (p) => p?.changelog?.noEntry === 'body',
    when: (p) => p?.changelog?.noEntry === 'body' && !str(p?.changelog?.validateCmd),
    part: 'the `Changelog: none — <reason>` line in the PR body (changelog.noEntry "body"); until then the PRs use the no-changelog label',
    question: 'The command that checks the changelog entries of a PR and reads the `Changelog: none — <reason>` line in its body (the rendered gate reads only the no-changelog label).',
    example: 'pnpm changelog:validate',
    error: 'changelog.noEntry "body" needs changelog.validateCmd: the rendered Changelog Gate reads only the no-changelog label',
    off: (p) => { p.changelog.noEntry = 'label'; },
  },
  {
    key: 'git.staging',
    asked: reviewAsked,
    when: (p) => reviewAsked(p) && !str(p?.git?.staging),
    part: REVIEW_PART,
    question: 'The staging branch: a ticket moves to the review column only when its work is on this branch.',
    example: 'staging',
    error: 'git.tickets.board.reviewStatus needs git.staging: a ticket moves to it only when its work is on staging',
    off: (p) => { delete p.git.tickets.board.reviewStatus; },
  },
  {
    key: 'project.remote',
    asked: reviewAsked,
    when: (p) => reviewAsked(p) && !str(p?.project?.remote),
    part: REVIEW_PART,
    question: 'The GitHub repo as `<owner>/<repo>`: /staging-review reads the PRs there.',
    example: 'acme-co/acme-api',
    error: 'git.tickets.board.reviewStatus needs project.remote (owner/repo): /staging-review reads the PRs on GitHub',
    off: (p) => { delete p.git.tickets.board.reviewStatus; },
  },
];

const isAnswers = (p) => Boolean(p) && typeof p === 'object' && !Array.isArray(p);

/** Gives the owner values that the answers ask for and do not have: `[{ key, part, question, example }]`. Empty for a non-object. */
export function ownerValues(p) {
  if (!isAnswers(p)) return [];
  return OWNER_VALUES.filter((e) => e.when(p)).map(({ key, part, question, example }) => ({ key, part, question, example }));
}

/**
 * Gives a copy of the answers with each part off whose owner value is missing (OWNER_VALUES), so the
 * render of an existing setup goes on. The given object does not change. A non-object comes back unchanged.
 */
export function partsOff(p) {
  if (!isAnswers(p)) return p;
  const c = structuredClone(p);
  for (const e of OWNER_VALUES) if (e.when(p)) e.off(c);
  return c;
}

/**
 * Run-state folders a project may commit instead of ignore (git.keepTracked), for example
 * Codex reviews the team reads later. Run reports and settings.local.json are never in it.
 */
export const KEEP_TRACKABLE = ['.plans/.workflow-state/', '.plans/.test-review/', '.plans/.decision-sheets/', '.plans/.code-reviews/'];

/** The modules that are off unless the answers turn them on. */
export const DEFAULT_OFF = ['contracts-jump'];

/**
 * Returns true when a module is on. Every module is on unless the answers turn it off, except the DEFAULT_OFF
 * modules, which are on only when the answers turn them on.
 */
export const moduleOn = (p, m) => (DEFAULT_OFF.includes(m) ? p.modules?.[m] === true : p.modules?.[m] !== false);

// What each module does for the owner, in plain words (the "not used" list of the hand-off)
const MODULE_INFO = {
  codex: 'Codex checks the plan a second time with another AI, and the finished code in each verify round (unless pipeline.codexInVerify is false), and can run the implement and test steps of a pipeline run (.codex/skills/validate-plan, validate-implementation, pipeline-implement, pipeline-test)',
  changelog: 'a changelog entry for each PR, the changelog-entry skill and a GitHub check that blocks a PR without an entry (changelog.d/)',
  'decision-sheet': 'a PR decision sheet: the items only a person can decide (at most 5), the items the decision policy decided, and what the machines already checked, and the finish step after the PR opened (skill-6-finish)',
  'test-review': 'an independent review of the tests of a change, with revert checks (test-review skill, test-reviewer agent)',
  'step-gate': 'a hook that blocks "git commit" until the plan steps (implement, test, verify, document) are done',
  'post-edit-lint': 'a hook that runs the lint fixer and the formatter on each file Claude edits',
  'plans-parallel': 'a report of which plans can run at the same time and which must wait (plans-parallel skill)',
  'run-skill': 'a manual launcher that runs one plan skill headless in the current checkout (run-skill.sh)',
  'contracts-jump': 'a project rule and a skill for the contracts jump plans that the plans dashboard proposes for a watched submodule (contracts-jump skill)',
};
const COMMAND_INFO = {
  test: 'run all tests', testScoped: 'run the tests of one file', testE2e: 'run the end-to-end tests',
  lint: 'lint and fix', lintCheck: 'lint without changing files', format: 'format the code',
  typecheck: 'type check', build: 'build',
};

/**
 * Lists the parts the skill can set up but that these answers leave out, so the hand-off can
 * offer them. Each item: {group, key, what, turnOn}. "turnOn" is the bootstrap.json change.
 */
export function unusedParts(p, repo = null) {
  const out = [];
  for (const m of MODULES) {
    if (!moduleOn(p, m)) out.push({ group: 'module', key: m, what: MODULE_INFO[m], turnOn: `modules["${m}"] = true` });
  }
  const reg = p.registry || {};
  if (reg.dashboard === false) out.push({ group: 'registration', key: 'dashboard', what: 'the project on the plans dashboard (launch plans, see runs and PRs)', turnOn: 'registry.dashboard = true' });
  if (reg.browserTest !== true) {
    out.push({ group: 'registration', key: 'browserTest', what: 'a browser-usability-test profile, so runs can click through the app', turnOn: 'registry.browserTest = true (and registry.appUrl for a web UI)' });
  } else if (reg.role !== 'backend' && !str(reg.appUrl)) {
    out.push({ group: 'registration', key: 'appUrl', what: 'the browser-test step and ship gate of each run (needs the dev server link)', turnOn: 'registry.appUrl = "<dev server URL>"' });
  }
  const cmds = p.stack?.commands || {};
  for (const [k, what] of Object.entries(COMMAND_INFO)) {
    if (!str(cmds[k])) out.push({ group: 'command', key: k, what: `the command to ${what} (the skills say "not available yet")`, turnOn: `stack.commands.${k} = "<command>"` });
  }
  const pel = p.stack?.postEditLint || {};
  if (moduleOn(p, 'post-edit-lint') && !str(pel.fix) && !str(pel.format) && !str(pel.typecheck)) {
    out.push({ group: 'setting', key: 'postEditLint', what: 'the lint, format and type check commands for the post-edit hook (the hook does nothing without them)', turnOn: 'stack.postEditLint.fix / .format / .typecheck / .extensions' });
  }
  const t = p.git?.tickets || {};
  if (t.evidence !== true) out.push({ group: 'setting', key: 'tickets.evidence', what: 'a comment with the run evidence on the GitHub issue of each PR', turnOn: 'git.tickets.evidence = true' });
  if (moduleOn(p, 'codex') && p.pipeline?.codexInVerify === false) {
    out.push({ group: 'setting', key: 'codexInVerify', what: 'a Codex review in each verify round, next to the Claude code review (more tokens per run)', turnOn: 'pipeline.codexInVerify = true' });
  }
  if (!t.board) out.push({ group: 'setting', key: 'tickets.board', what: 'move the issue to a status on a GitHub project board when the PR opens', turnOn: 'git.tickets.board = {owner, number, status}' });
  if (!arr(p.pipeline?.services).length) out.push({ group: 'setting', key: 'services', what: 'check that the services a run needs (API, database container) are up before it starts', turnOn: 'pipeline.services = [{name, url | container}]' });
  if (!arr(p.pipeline?.preflight).length) out.push({ group: 'setting', key: 'preflight', what: 'commands every run needs first (for example a generator whose output is gitignored)', turnOn: 'pipeline.preflight = ["<command>"]' });
  if (!str(p.git?.staging)) out.push({ group: 'setting', key: 'staging', what: 'a staging branch between the base branch and production', turnOn: 'git.staging = "<branch>"' });
  if (!p.pipeline?.fastLane) {
    out.push({ group: 'setting', key: 'fastLane', what: 'the fast lane: a small plan that touches no risky path runs a shorter pipeline (without it, every plan is full)', turnOn: 'pipeline.fastLane = {riskyPaths: [...]} (propose FAST_LANE_DEFAULTS of the role, plus the risky folders of the repo)' });
  }
  // never made by the skill: the owner adds them in a plan. Left out when the repo has them.
  const has = (rel) => Boolean(repo) && existsSync(path.join(repo, rel));
  const ours = new Set(['changelog-gate.yml', 'decision-sheet.yml']);
  const ci = has('.github/workflows') && readdirSync(path.join(repo, '.github/workflows')).some((f) => /\.ya?ml$/.test(f) && !ours.has(f));
  const nested = Boolean(repo) && readdirSync(repo, { withFileTypes: true })
    .some((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'changelog.d' && d.name !== 'node_modules' && existsSync(path.join(repo, d.name, 'AGENTS.md')));
  const node = str(p.stack?.manifest) === 'package.json';
  for (const [key, what, present] of [
    ['ci', 'a CI workflow that runs the tests and lint on each PR', ci],
    ['dependabot', 'dependabot updates for the dependencies', has('.github/dependabot.yml') || has('.github/dependabot.yaml')],
    ['git-hooks', 'git hooks (husky or similar)', has('.husky') || has('lefthook.yml') || has('.pre-commit-config.yaml')],
    ['node-version', 'a .nvmrc file that pins the Node version', !node || has('.nvmrc') || has('.node-version')],
    ['nested-agents', 'an AGENTS.md per big folder with the rules of that folder', nested],
  ]) if (!present) out.push({ group: 'plan', key, what, turnOn: 'write a plan: /skill-1-plan' });
  return out;
}

// Codex is found on PATH or in ~/.local/bin (installer default). The skills call it as
// `codex` or as `~/.local/bin/codex` (with the tilde), so these rules match both.
const CODEX_ALLOW = ['Bash(command -v codex)', 'Bash(test -x ~/.local/bin/codex)',
  'Bash(codex exec*)', 'Bash(codex login status*)',
  'Bash(~/.local/bin/codex exec*)', 'Bash(~/.local/bin/codex login status*)'];
// A headless session often writes the full path (/Users/<me>/.local/bin/codex), and a rule
// does not expand "~": the run overlay also gets the $HOME form (expanded by bash).
const CODEX_RUN_ALLOW = [...CODEX_ALLOW, 'Bash($HOME/.local/bin/codex exec*)', 'Bash($HOME/.local/bin/codex login status*)'];
// the suite-mark commands of a run: in the shared allow list and in the run overlay
const SUITE_MARK_RULE = 'Bash(node .claude/scripts/suite-mark.mjs *)';
// the run-report commands of finish and ship: in the shared allow list and in the run overlay
const RUN_REPORT_RULE = 'Bash(node .claude/scripts/run-report.mjs *)';
// Read the ship facts and tree mark in every run.
const SHIP_READ_RULES = ['Bash(node .claude/scripts/ship.mjs preflight *)', 'Bash(node .claude/scripts/ship.mjs case *)'];
// the three test rows run through the test line (check-slot.mjs): in the shared allow list and in the run overlay
const CHECK_SLOT_RULE = 'Bash(node .claude/scripts/check-slot.mjs *)';
// the fast-lane check of /skill-1-plan and /skill-auto-validate-plan (chats): in the shared allow list only
const LANE_CHECK_RULE = 'Bash(node .claude/scripts/lane-check.mjs *)';
// the patch file of the lean reviewer of /skill-4-verify (--code-review-engine=claude-lean): in the shared allow list and in the run overlay
const REVIEW_PATCH_RULE = 'Bash(node .claude/scripts/review-patch.mjs *)';
// the sort and open calls of the Claude test sessions: in the shared allow list, because the upgrade keeps the CONFIG block of auto-pipeline.sh
const CODEX_STEP_RULES = ['Bash(node .claude/scripts/codex-step.mjs sort *)', 'Bash(node .claude/scripts/codex-step.mjs open *)'];
// the revert checks of the test-review module (one call runs them all): in the shared allow list, which every run reads
const REVERT_CHECKS_RULE = 'Bash(node .claude/scripts/revert-checks.mjs *)';
/** The Commands row of the revert-checks script of the test-review module. */
const REVERT_CHECKS_ROW = '| Revert checks (test review) | `node .claude/scripts/revert-checks.mjs --checks <checks .json> --report <report .md>` (option: --baseline) |';

// Bash rule `inner` is covered by prefix rule `pat` ("x*"): the same match as Claude Code.
const ruleCovers = (pat, inner) => pat.endsWith('*') && inner !== pat && inner.startsWith(pat.slice(0, -1));
/** Drops exact duplicates and each Bash rule that a broader prefix rule in the list covers. */
export function dedupeRules(rules) {
  const list = [...new Set(rules)];
  const bash = list.map((r) => r.match(/^Bash\((.*)\)$/)?.[1] ?? null);
  return list.filter((r, i) => bash[i] === null || !bash.some((b, j) => j !== i && b !== null && ruleCovers(b, bash[i])));
}

// The generic "Never" lines of a validator template: its own text in the
// @@IFNOT HAS_VALIDATOR_LIMITS@@ block (else every "Never" line), so they follow template edits.
const genericLines = (tmpl) => {
  const m = tmpl.match(/^@@IFNOT HAS_VALIDATOR_LIMITS@@\n([\s\S]*?)^@@END@@/m);
  return (m ? m[1] : tmpl).split('\n').filter((l) => /^- \*\*Never\b/.test(l));
};
const genericLimits = (tmpl) => genericLines(tmpl).join(' ');
const STOP = new Set(['a', 'an', 'the', 'to', 'or', 'and', 'any', 'in', 'of', 'on', 'from', 'no', 'other', 'never', 'it', 'its', 'by', 'with', 'for', 'outside']);
const words = (s) => String(s).toLowerCase().replace(/[`*()[\]:;.,"']/g, ' ').split(/\s+/)
  .map((w) => w.replace(/s$/, '')).filter((w) => w && !STOP.has(w));
/**
 * The project limits that a validator template does not already print: exact duplicates
 * and limits whose words all appear in the template's own "Never" lines are dropped,
 * so each limit shows once.
 */
export function extraLimits(limits, tmpl) {
  const have = new Set(words(genericLimits(tmpl)));
  const seen = new Set();
  return limits.filter((l) => {
    const key = words(l).join(' ');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return !words(l).every((w) => have.has(w));
  });
}

const SECRET_RE = /secret|token|password|credential|\bkeys?\b/i;
/**
 * The complete "Never" lines of one validator: its generic lines (in the template's
 * @@IFNOT HAS_VALIDATOR_LIMITS@@ block) with the project limits they lack appended,
 * secret limits to the secrets line and the others to the first "Never" line.
 * Returns [] when no project limit is left, so the template prints its generic lines.
 */
export function mergeLimits(limits, tmpl) {
  const extra = extraLimits(limits, tmpl);
  if (!extra.length) return [];
  const lines = genericLines(tmpl);
  const secretAt = lines.findIndex((l) => /^- \*\*Never read or print\b/.test(l));
  const actionAt = lines.findIndex((l, i) => i !== secretAt);
  const add = (i, xs) => {
    if (!xs.length) return;
    if (i < 0) { lines.push(...xs.map((x) => '- **Never:** ' + x)); return; }
    lines[i] = lines[i].replace(/\.?\s*$/, '.') + ' Also never: ' + xs.join('; ') + '.';
  };
  const secret = extra.filter((x) => SECRET_RE.test(x)), action = extra.filter((x) => !SECRET_RE.test(x));
  add(secretAt >= 0 ? secretAt : actionAt, secret);
  add(actionAt, action);
  return lines;
}

/** Gives the base branch of the answers: `git.base`, or `develop` when it is not set. */
export const baseBranch = (p) => str(p?.git?.base, 'develop');

/** Turns the interview answers into the placeholder values. */
/**
 * Gives the allow rules for the git submodules of the repo: read commands and the pointer
 * move (`checkout`, `switch --detach`) inside each submodule, as `git -C <path> …`. A plan
 * may write the checkout with or without `--detach`, so the checkout rule takes both.
 * No grep: git grep -O starts a program.
 */
export function submoduleAllow(paths) {
  const verbs = ['fetch', 'status', 'rev-parse', 'log', 'show', 'diff', 'merge-base', 'cat-file', 'ls-tree', 'checkout', 'switch --detach'];
  return arr(paths).flatMap((sp) => verbs.map((v) => `Bash(git -C ${sp} ${v}*)`));
}

/** Builds the template variables from the answers: texts, switches and the allow rules (also the run rules of the rows with "run": true). */
export function buildVars(p, now = new Date(), { submodules = [] } = {}) {
  const pr = p.project, g = p.git || {}, st = p.stack || {}, r = p.rules || {}, ly = p.layout || {};
  const cmd = st.commands || {};
  const base = baseBranch(p), prod = str(g.prod, 'main'), staging = str(g.staging);
  // details: the project's own checks for a rule (what to look for, which values pass);
  // tests: the tests a change that touches the rule must have. Both are kept on every
  // re-render, so project text never needs a hand merge.
  const hard = arr(r.hard).map((h) => ({ title: str(h.title), rule: str(h.rule), check: str(h.check),
    details: arr(h.details).map((x) => str(x)).filter(Boolean), tests: arr(h.tests).map((x) => str(x)).filter(Boolean) }));
  const sub = (xs) => xs.map((x) => '\n  - ' + x).join('');
  const contract = r.contracts || {};
  const contractSource = str(contract.source);
  const contractsRule = contractSource
    ? `Types and enum values come from ${code(contractSource)}${contract.direction ? ` (${contract.direction})` : ''}. Do not duplicate them or hardcode their values.`
    : 'The project has no shared contract source yet. When one exists, add it here and take types and enum values only from it.';
  const parent = str(r.parentPlan);
  // plan headings: a repo with its own names keeps them on every upgrade
  const ps = Object.fromEntries(PLAN_SECTION_KEYS.map((k) => [k, str(r.planSections?.[k], PLAN_SECTION_DEFAULTS[k])]));
  const low = (s) => s.toLowerCase();
  // a plan section a repo leaves out (rules.planSections.<key> = false)
  const section = (k) => r.planSections?.[k] !== false;
  // layout.lanes: the repo's own lists; an empty list keeps the default
  const lanes = ly.lanes || {};
  const lanesList = (k) => arr(lanes[k]).map((x) => str(x)).filter(Boolean);
  const lanesScope = lanesList('scopeSections').length ? [...new Set(lanesList('scopeSections').map(low))]
    : [...new Set(['implementation steps', 'steps', low(ps.steps)])];
  const lanesSkip = lanesList('skipSections').length ? [...new Set(lanesList('skipSections').map(low))]
    : [...new Set([low(ps.context), 'reference implementation', 'out of scope', 'follow-ups', low(ps.verify), 'open questions'])];
  const reList = (xs) => '[' + xs.map((x) => String(new RegExp(x))).join(', ') + ']';
  const lanesIgnore = reList(lanesList('ignorePatterns').length ? lanesList('ignorePatterns') : LANES_DEFAULT_IGNORE);
  const lanesLabels = reList(lanesList('labelPatterns').length ? lanesList('labelPatterns') : LANES_DEFAULT_LABELS);
  const rulesDocs = [...new Set(['AGENTS.md', parent, ...arr(r.rulesDocs)])];

  // changelog: the project's own validator command, when it has one (else the rendered script)
  const clValidateCmd = str(p.changelog?.validateCmd);
  const changelogValidate = clValidateCmd || `node .claude/scripts/changelog-validate.mjs --base origin/${base}`;

  const commandRows = [
    ['Install', st.installCmd], ['Refresh (after a merge)', cmd.refresh], ['Test (full)', cmd.test], ['Test (one file)', cmd.testScoped],
    ['Test (end to end)', cmd.testE2e], ['Lint', cmd.lint],
    // a check-only lint row only when the stack has one (for example a lint:check script)
    ...(str(cmd.lintCheck) ? [['Lint (check only)', cmd.lintCheck]] : []),
    ['Format', cmd.format], ['Type check', cmd.typecheck], ['Build', cmd.build],
  ];
  // the repo's own rows (dev server, services, contract export), kept on every upgrade
  const extraRows = arr(st.extraCommands).map((x) => `| ${str(x.label)} | ${code(str(x.cmd))}${str(x.note) ? ' ' + str(x.note) : ''} |`);
  // the core run-usage, suite-mark, run-report, ship, check-slot, lane-check, review-patch and codex-step scripts (and revert-checks of the test-review module): fixed rows, not project commands
  const usageRows = ['| Run usage (one pipeline run) | `node .claude/scripts/run-usage.mjs <run .log>` |',
    '| Test run-usage.mjs | `node --test .claude/scripts/run-usage.selftest.mjs` |',
    '| Suite mark: start (pipeline runs) | `node .claude/scripts/suite-mark.mjs start <suite> --report <report .md> --base <ref>` |',
    '| Suite mark: record (pipeline runs) | `node .claude/scripts/suite-mark.mjs record <suite> --report <report .md>` |',
    '| Suite mark: check (pipeline runs) | `node .claude/scripts/suite-mark.mjs check <suite> --report <report .md>` |',
    '| Suite mark: covers e2e (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers e2e --report <report .md>` |',
    '| Suite mark: covers full (pipeline runs) | `node .claude/scripts/suite-mark.mjs covers full --report <report .md> --base <ref>` |',
    '| Suite mark: scope (pipeline runs) | `node .claude/scripts/suite-mark.mjs scope full --base <ref>` |',
    '| Suite mark: flaky (pipeline runs) | `node .claude/scripts/suite-mark.mjs flaky full --base <ref> --file <path>` |',
    '| Test suite-mark.mjs | `node --test .claude/scripts/suite-mark.selftest.mjs` |',
    '| Run report: lines and finish PR body (pipeline runs) | `node .claude/scripts/run-report.mjs <timeline or edit or finish or map or pr-body or sheet> --report <report .md>` |',
    '| Test run-report.mjs | `node --test .claude/scripts/run-report.selftest.mjs` |',
    '| Ship: git facts, tree mark, commit, merge and stacked base (pipeline runs) | `node .claude/scripts/ship.mjs <preflight or case or commit or merge or base> --report <report .md>` |',
    '| Test ship.mjs | `node --test .claude/scripts/ship.selftest.mjs` |',
    '| Test compact-hooks.mjs | `node --test .claude/scripts/compact-hooks.selftest.mjs` |',
    '| Test big-file-guard.mjs | `node --test .claude/scripts/big-file-guard.selftest.mjs` |',
    '| Test test-line-guard.mjs | `node --test .claude/scripts/test-line-guard.selftest.mjs` |',
    '| Test check-slot.mjs | `node --test .claude/scripts/check-slot.selftest.mjs` |',
    '| Lane check: plan | `node .claude/scripts/lane-check.mjs plan <plan .md>` |',
    '| Lane check: diff (pipeline runs) | `node .claude/scripts/lane-check.mjs diff --base <ref>` |',
    '| Test lane-check.mjs | `node --test .claude/scripts/lane-check.selftest.mjs` |',
    '| Review patch (lean reviewer of verify) | `node .claude/scripts/review-patch.mjs --base <ref> --out <.plans/ file>` |',
    '| Test review-patch.mjs | `node --test .claude/scripts/review-patch.selftest.mjs` |',
    '| Codex step: mark, check, stays, finish, sort and open (pipeline runs) | `node .claude/scripts/codex-step.mjs <mark or check or stays or finish or sort or open>` |',
    '| Test codex-step.mjs | `node --test .claude/scripts/codex-step.selftest.mjs` |',
    ...(moduleOn(p, 'test-review') ? [REVERT_CHECKS_ROW] : [])];
  // the three test rows run their command in the machine-wide test line; the note shows the real command
  const slotSuite = { 'Test (full)': 'full', 'Test (one file)': 'one <file>', 'Test (end to end)': 'e2e' };
  const cell = (k, v) => {
    if (!str(v)) return NA;
    return slotSuite[k] ? `${code(`node .claude/scripts/check-slot.mjs ${slotSuite[k]}`)} (runs ${code(str(v))} in the test line)` : code(str(v));
  };
  const commandsMd = '| What | Command |\n| --- | --- |\n' +
    [...commandRows.map(([k, v]) => `| ${k} | ${cell(k, v)} |`), ...usageRows, ...extraRows].join('\n');

  // allow rules: one prefix rule per real command
  const allowCmds = [...new Set([st.installCmd, ...Object.values(cmd)].map((c) => str(c)).filter(Boolean)
    .map((c) => c.replace(/\s*<[^>]*>.*$/, '').replace(/\s+"?\{?file\}?"?$/, '')))];
  // never a push or a PR write rule here: those live only in the "to PR" overlay of
  // auto-pipeline.sh (lesson 1; verify.mjs checks it). The read-only PR and git commands
  // stay, so a chat that continues a run (/merge-parent) does not ask for each one.
  // git remote get-url and git rev-list are read only (/merge-parent, the GitHub
  // link rule). No git grep rule: git grep -O starts a program.
  const allow = [
    'Read(./**)', 'Edit(./**)',
    'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)', 'Bash(git show*)',
    'Bash(git branch --show-current)', 'Bash(git ls-files*)', 'Bash(git merge-base*)', 'Bash(git check-ignore*)',
    // the test-review revert check compares file hashes before and after (every mode)
    'Bash(git hash-object*)',
    'Bash(git fetch*)', 'Bash(git ls-tree*)', 'Bash(git rev-parse*)', 'Bash(git cat-file*)',
    'Bash(git remote get-url*)', 'Bash(git rev-list*)',
    'Bash(gh pr view*)', 'Bash(gh pr diff*)', 'Bash(gh pr list*)',
    'Bash(grep *)', 'Bash(ls *)', 'Bash(diff *)', 'Bash(cp .plans/*)', 'Bash(mkdir -p .plans/*)',
    // gh issue list: skill-1-plan reads the open from-pipeline tickets (read only; issue writes are in the "to PR" overlay)
    'Bash(gh issue view*)', 'Bash(gh issue list*)', 'Bash(gh run view*)',
    'Bash(node .claude/scripts/run-usage.mjs *)', 'Bash(node --test .claude/scripts/run-usage.selftest.mjs)',
    SUITE_MARK_RULE, 'Bash(node --test .claude/scripts/suite-mark.selftest.mjs)',
    RUN_REPORT_RULE, 'Bash(node --test .claude/scripts/run-report.selftest.mjs)',
    ...SHIP_READ_RULES, 'Bash(node --test .claude/scripts/ship.selftest.mjs)',
    'Bash(node --test .claude/scripts/compact-hooks.selftest.mjs)',
    'Bash(node --test .claude/scripts/big-file-guard.selftest.mjs)',
    'Bash(node --test .claude/scripts/test-line-guard.selftest.mjs)',
    CHECK_SLOT_RULE, 'Bash(node --test .claude/scripts/check-slot.selftest.mjs)',
    LANE_CHECK_RULE, 'Bash(node --test .claude/scripts/lane-check.selftest.mjs)',
    REVIEW_PATCH_RULE, 'Bash(node --test .claude/scripts/review-patch.selftest.mjs)',
    'Bash(node --test .claude/scripts/codex-step.selftest.mjs)',
    ...CODEX_STEP_RULES,
    ...allowCmds.map((c) => `Bash(${c}*)`),
    ...(moduleOn(p, 'codex') ? CODEX_ALLOW : []),
    ...(moduleOn(p, 'step-gate') ? ['Bash(bash .claude/scripts/workflow-complete-step.sh*)'] : []),
    ...(moduleOn(p, 'test-review') ? [REVERT_CHECKS_RULE] : []),
    ...(moduleOn(p, 'changelog') ? [clValidateCmd ? `Bash(${clValidateCmd})` : 'Bash(node .claude/scripts/changelog-validate.mjs*)'] : []),
    ...submoduleAllow(submodules),
    ...arr(r.extraAllow),
  ];
  // deny: destructive commands only. Never a plain push or PR rule: deny beats every
  // allow rule, also the per-run --allowedTools overlay of the "to PR" mode (lesson 1).
  // A force push and a new repo are destructive and no skill uses them, so they stay denied.
  const deny = [
    'Bash(git reset --hard*)', 'Bash(git clean*)', 'Bash(rm -rf*)',
    // options and neighbours of the allowed git read commands that write a file (--output,
    // also shortened), start a program (--ext-diff, difftool, --upload-pack)
    'Bash(git *log*--ou*)', 'Bash(git *diff*--ou*)', 'Bash(git *show*--ou*)', 'Bash(git *rev-list*--ou*)',
    'Bash(git *--ext*)', 'Bash(git *difftool*)', 'Bash(git *--upl*)',
    'Bash(git push --force*)', 'Bash(git push -f*)', 'Bash(gh repo create*)', 'Bash(gh repo delete*)',
    ...arr(r.protectedPaths).flatMap((pp) => [`Edit(${pp})`, `Write(${pp})`]),
  ];
  // the test-line hook is in every project: it blocks a test runner command outside the test line
  // (check-slot.mjs) in chats and pipeline runs. With step-gate on, the commit guard comes second.
  const TEST_LINE_HOOK = { type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.claude/scripts/test-line-guard.mjs"' };
  const WORKFLOW_HOOK = { type: 'command', command: 'bash "$CLAUDE_PROJECT_DIR/.claude/scripts/workflow-guard.sh"' };
  const hooks = {};
  hooks.PreToolUse = [{ matcher: 'Bash', hooks: [TEST_LINE_HOOK, ...(moduleOn(p, 'step-gate') ? [WORKFLOW_HOOK] : [])] }];
  if (moduleOn(p, 'post-edit-lint')) {
    hooks.PostToolUse = [{ matcher: 'Edit|Write|NotebookEdit', hooks: [{ type: 'command', command: 'bash "$CLAUDE_PROJECT_DIR/.claude/scripts/post-edit-lint.sh"' }] }];
  }

  // run overlay extras for auto-pipeline.sh (install step + owner extras)
  const installWords = str(st.installCmd).split(/\s+/).slice(0, 2).join(' ');
  const runExtra = [...(installWords ? [`Bash(${installWords}*)`] : []), ...arr(p.pipeline?.runAllow)];
  // the suite marks of a run (skill-3-test, skill-auto-pipeline, skill-5-ship); the launch preflight checks it
  runExtra.push(SUITE_MARK_RULE);
  // the report lines and the finish PR body of a run (skill-6-finish, skill-5-ship)
  runExtra.push(RUN_REPORT_RULE);
  runExtra.push(...SHIP_READ_RULES);
  // the test line of the three test rows; the launch preflight checks it
  runExtra.push(CHECK_SLOT_RULE);
  // the guard of the fast run (phase-fast.md, skill-5-ship Step 6); the launch preflight checks it
  runExtra.push(LANE_CHECK_RULE);
  // the patch file of the lean reviewer (skill-4-verify, --code-review-engine=claude-lean)
  runExtra.push(REVIEW_PATCH_RULE);
  if (moduleOn(p, 'step-gate')) runExtra.push('Bash(bash .claude/scripts/workflow-complete-step.sh*)');
  if (moduleOn(p, 'codex')) runExtra.push(...CODEX_RUN_ALLOW);

  // service check before a run (skill-auto-pipeline Step 0)
  const services = arr(p.pipeline?.services).map((s) => ({ name: str(s.name), url: str(s.url), container: str(s.container) }));
  const servicesMd = services.map((s) => s.url
    ? `   - ${s.name}: \`curl -sf -o /dev/null ${s.url}\` exits with 0.`
    : `   - ${s.name}: \`docker inspect -f {{.State.Running}} ${s.container}\` prints \`true\`.`).join('\n');
  if (services.some((s) => s.url)) runExtra.push('Bash(curl -sf -o /dev/null *)');
  if (services.some((s) => s.container)) runExtra.push('Bash(docker inspect -f {{.State.Running}} *)');

  // commands every run needs (generators the checks or the browser test read): the
  // launcher runs each once in the new worktree before the session starts (preflight)
  const preflight = arr(p.pipeline?.preflight).map((c) => str(c)).filter(Boolean);
  runExtra.push(...preflight.map((c) => `Bash(${c})`));
  // the repo's own Commands rows with "run": true (a dev server, a test server): a prefix rule,
  // so extra arguments still match; the launch preflight reads them from bootstrap.json and checks it
  const runRows = [...new Set(arr(st.extraCommands).filter((x) => x?.run === true).map((x) => str(x.cmd)).filter(Boolean))];
  runExtra.push(...runRows.map((c) => `Bash(${c}*)`));

  // browser test of a web UI (skill-1-plan section, skill-3-test step, skill-5-ship gate)
  const reg = p.registry || {};
  const hasBrowserTest = reg.browserTest === true && reg.role !== 'backend' && Boolean(str(reg.appUrl));
  if (hasBrowserTest) {
    // the session writes the full path (/Users/<me>/.claude/...), and a rule does not expand
    // "~": keep the "~" rules for a typed "~" and add the $HOME ones (expanded by bash)
    const bt = '.claude/skills/browser-usability-test';
    runExtra.push(`Read(~/${bt}/**)`, 'Read(~/.claude/browser-usability-test/**)',
      `Bash(node ~/${bt}/scripts/*)`, `Bash(QA_*=* node ~/${bt}/scripts/*)`,
      `Bash(node $HOME/${bt}/scripts/*)`, `Bash(QA_*=* node $HOME/${bt}/scripts/*)`,
      // the evidence step checks that each picture link loads (HTTP status only)
      'Bash(curl -s -o /dev/null -w *)');
  }

  // tickets: evidence comment and board status (skill-5-ship)
  const tickets = g.tickets || {};
  const hasTickets = tickets.evidence === true || Boolean(tickets.board);
  const board = tickets.board || null;
  // the decision policy (.claude/decision-policy.md): the PO and where a backend gap goes
  const pol = (p.policy && typeof p.policy === 'object') ? p.policy : {};
  const po = pol.po || {}, be = pol.backend || {};
  const beRepo = str(be.repo);
  const beBoard = be.board || board;
  // the evidence step reads its comment back (gh api); the board step reopens a closed ticket
  if (hasTickets) runExtra.push('Bash(gh issue view*)', 'Bash(gh issue comment*)', 'Bash(gh api repos/*/issues/comments/*)');
  if (board) runExtra.push('Bash(gh issue reopen*)', 'Bash(gh project field-list*)', 'Bash(gh project item-list*)', 'Bash(gh project item-edit*)', 'Bash(gh project view*)');
  // a backend board of the policy without a project board: the finish step reads it and sets the Status (skill-auto-pipeline item 7.5.5b)
  else if (beRepo && beBoard && moduleOn(p, 'decision-sheet')) runExtra.push('Bash(gh project field-list*)', 'Bash(gh project item-edit*)', 'Bash(gh project view*)');

  // hard-rule blocks
  const hardMd = hard.map((h) => `- **${h.title}.** ${h.rule}` + sub(h.details)).join('\n');
  const huntMd = hard.map((h) => `- **${h.title}:** the plan breaks or skips the rule "${h.rule}"` + sub(h.details)).join('\n');
  const checklistMd = hard.map((h) => `- [ ] ${h.title} respected`).join('\n');
  const planCheckMd = hard.map((h) => `- **${h.title}.** ${h.rule} How does the plan keep this rule?` + sub(h.details)).join('\n');
  const ruleTestsMd = hard.filter((h) => h.tests.length).map((h) => `- **${h.title}:**` + sub(h.tests)).join('\n');
  // one level under the "A reviewer's fine is INVALID when …" bullet (apply-validation)
  const ruleDetailsMd = hard.filter((h) => h.details.length).map((h) => `  - **${h.title}:**` + h.details.map((x) => '\n    - ' + x).join('')).join('\n');
  const limits = arr(r.validatorLimits).map((x) => str(x)).filter(Boolean);
  let n = 2;
  // check-only: an audit that fixes files proves nothing
  const lintRow = str(cmd.lintCheck)
    ? `${code(str(cmd.lintCheck))} (AGENTS.md, Commands, "Lint (check only)") and a format command that only checks, on the changed files. Never a \`--fix\` command. Error and warning counts.`
    : 'The check-only lint and format commands of AGENTS.md, Commands, on the changed files. Never a `--fix` command; with only a fixing command, report "check-only command not available yet". Error and warning counts.';
  const auditRows = [`| ${n} | Lint and format | ${lintRow} |`];
  // the rows that may be N/A before the step is complete (AUDIT_NA_RULE); all others must pass
  const naRows = [], neverNa = ['1 (Code review)', `${n} (Lint and format)`];
  const firstRule = n + 1;
  for (const h of hard) {
    const how = [h.check, ...h.details].filter(Boolean).map((x) => x.replace(/\|/g, '\\|'));
    auditRows.push(`| ${++n} | ${h.title} | ${h.rule.replace(/\|/g, '\\|')}${how.length ? ' Check: ' + how.join(' ') : ''} Name the file:line of each place you checked. |`);
  }
  if (hard.length) naRows.push(`${hard.length > 1 ? `rows ${firstRule}–${n}` : `row ${n}`} (the hard rules), only when the scope has nothing the rule checks, with that reason`);
  // a hard rule about contracts already covers this row (no duplicate rule)
  const contractInRules = hard.some((h) => /contract/i.test(h.title));
  if (!contractInRules) {
    auditRows.push(`| ${++n} | Contracts | ${contractsRule} |`);
    naRows.push(`row ${n} (Contracts), when the change does not touch a contract`);
  }
  auditRows.push(`| ${++n} | JSDoc | Every new or changed public function has a doc comment in ASD-STE100. Report only what the diff added or changed. |`);
  neverNa.push(`${n} (JSDoc)`);
  auditRows.push(`| ${++n} | Tests | Every test in the plan's **${ps.tests}** list exists, and each rule above that the change touches has a test that fails when the rule breaks. |`);
  neverNa.push(`${n} (Tests)`);
  // typed end-to-end tests: request and response bodies keep their types (HTTP API only)
  if (st.httpApi !== false) {
    auditRows.push(`| ${++n} | E2E type safety | When the end-to-end tests are written in a typed language: each valid request body that a changed test sends is checked against its request type (for example \`satisfies <RequestDto>\`), and each response body is cast to its response type before the test reads a field. A test that sends an invalid body on purpose is exempt. List each violation with file:line and the fix. |`);
    naRows.push(`row ${n} (E2E type safety), when the change adds or changes no end-to-end test, or the tests are not typed`);
  }
  // a missing migration and a drifted schema are two different failures (migrations only)
  if (st.migrations !== false) {
    auditRows.push(`| ${++n} | Migrations | Each new or changed model, entity, table, column, enum or index in the change has a migration in the change. Name the model file and its migration file. |`);
    naRows.push(`row ${n} (Migrations), when the change touches no model or schema`);
    auditRows.push(`| ${++n} | Migration drift | The migration drift check of AGENTS.md, **Commands**, run in this step after the last fix: the models and the migrations give the same schema. Read the whole output; drift SQL in it is a Fail. No such command → "not available yet" and the row is N/A. |`);
    naRows.push(`row ${n} (Migration drift), when the change touches no model or migration, or the repo has no drift check yet`);
  }
  // a hard rule about secrets already covers this row (no duplicate row)
  const secretsInRules = hard.some((h) => /secret/i.test(h.title));
  if (!secretsInRules) {
    auditRows.push(`| ${++n} | Secrets | No keys, passwords, tokens or private paths in the code or fixtures. Fixtures use made-up data only. Evidence: the secrets scan of Step 2 (files scanned, findings or "clean"). |`);
    neverNa.push(`${n} (Secrets)`);
  }
  auditRows.push(`| ${++n} | Security | No \`confirmed\` finding from the security pass of Step 2. Evidence: the checklists used, the files reviewed, and each finding with its attacker, victim and result. A \`needs_validation\` item does not fail the row. |`);
  naRows.push(`row ${n} (Security), only when no changed path matches the table of the security pass`);
  auditRows.push(`| ${++n} | Plan scope | Every plan step is done. No file outside **Affected files** changed without a reason in the summary. No open owner decision taken silently. |`);
  naRows.push(`row ${n} (Plan scope), only when there is no plan file`);
  const auditNaRule = `These rows may be N/A: ${naRows.join('; ')}. Rows ${neverNa.join(', ')} are never N/A.`;

  // layout
  const layoutRows = arr(ly.folders).map((f) => `| ${code(str(f.path))} | ${str(f.what)} |`);
  const layoutMd = layoutRows.length ? '| Path | What |\n| --- | --- |\n' + layoutRows.join('\n')
    : 'No code yet. Add one row per top-level folder when the first code lands.';
  const roots = [...new Set([...arr(ly.folders).map((f) => str(f.path).replace(/^\.\//, '').replace(/\/?$/, '/')), 'docs/', 'scripts/', '.github/'])];
  const rootFiles = [...new Set([...arr(ly.rootFiles), 'AGENTS.md', 'CLAUDE.md', 'README.md', '.gitignore',
    ...(str(st.manifest) ? [str(st.manifest)] : []), ...(parent.includes('/') ? [] : [parent])])];
  const softFiles = [...new Set([...arr(ly.softFiles), '.gitignore', ...(str(st.manifest) ? [str(st.manifest)] : []), ...arr(st.lockfiles)])];

  // the repos a run tests as they are (pipeline.reposUnderTest), for the verify report
  const reposUnderTest = arr(p.pipeline?.reposUnderTest).map((x) => ({ name: str(x.name), path: str(x.path), branch: str(x.branch), branchEnv: str(x.branchEnv) }));
  const envFilesMd = (arr(ly.envFiles).length ? arr(ly.envFiles) : ['.env']).map(code).join(' or ');

  // the verify step reads the branch, commit and uncommitted files of each repo under test
  const rutCmds = reposUnderTest.flatMap((x) => ['branch --show-current', 'rev-parse --short HEAD', 'status --short'].map((c) => `git -C ${x.path} ${c}`));
  allow.push(...rutCmds.map((c) => `Bash(${c})`));
  // a "~" path: the session may write the full path, and a rule does not expand "~" (bash expands $HOME)
  runExtra.push(...rutCmds.filter((c) => c.includes(' ~/')).map((c) => `Bash(${c.replace(' ~/', ' $HOME/')})`));

  // changelog: the customer-note languages and the file whose version each PR raises
  const clLocales = arr(p.changelog?.locales).length ? arr(p.changelog.locales) : ['en'];
  const clVersionFile = str(p.changelog?.versionFile);
  const versionByRelease = Boolean(clVersionFile) && p.changelog?.versionBy === 'release';

  // base and prod can be one branch (PRs go straight to main): name it once
  const branchList = [...new Set([base, staging, prod].filter(Boolean))];
  const branchChain = branchList.length > 1 ? branchList.join(' → ') : `${base} only`;
  const protectedBranches = base === prod ? `\`${base}\`` : `\`${base}\` or \`${prod}\``;
  const merge = str(g.mergeStyle, 'squash');
  const pel = st.postEditLint || {};
  const exts = arr(pel.extensions).map((e) => String(e).replace(/^\*?\.?/, ''));
  // oxfmt and prettier fail on a file they ignore (a gitignored or .prettierignore path);
  // the flag keeps such a file from failing the hook
  const fmtCmd = str(pel.format);
  const formatFileCmd = /(^|[\s/])(oxfmt|prettier)(\s|$)/.test(fmtCmd) && !fmtCmd.includes('--no-error-on-unmatched-pattern')
    ? `${fmtCmd} --no-error-on-unmatched-pattern` : fmtCmd;

  // the pipeline order in AGENTS.md: the same as skill-auto-pipeline
  const chain = ['`/skill-2-implement`', '`/skill-3-test`',
    `\`/skill-4-verify\` (\`/code-review\` loop + rule audit${moduleOn(p, 'test-review') ? ', then `/test-review --fix`' : ''})`,
    'plan to `.plans/done/`',
    ...(moduleOn(p, 'decision-sheet') ? ['`/decision-sheet` ("to PR" mode)'] : []),
    'one commit for the whole plan', '`/skill-5-ship` (draft PR)',
    ...(moduleOn(p, 'decision-sheet') ? ['`/skill-6-finish`'] : [])].join(' → ');

  // a migration that a generator writes has no file name in the plan: these words count too
  const migrationHints = arr(ly.migrationHints).length ? arr(ly.migrationHints).map((x) => str(x)).filter(Boolean) : ['migration:generate'];

  // the CI steps the changelog gate needs before a project command (package manager, node, install)
  const pm = str(st.packageManager);
  const clCiSetup = [];
  if (clValidateCmd && ['pnpm', 'npm', 'yarn'].includes(clValidateCmd.split(/\s+/)[0])) {
    if (pm === 'pnpm') clCiSetup.push('      - uses: pnpm/action-setup@v6');
    clCiSetup.push('      - uses: actions/setup-node@v7', '        with:',
      str(st.nodeVersionFile) ? `          node-version-file: ${str(st.nodeVersionFile)}` : '          node-version: lts/*',
      ...(['pnpm', 'npm', 'yarn'].includes(pm) ? [`          cache: ${pm}`] : []));
    const ciInstall = { pnpm: 'pnpm install --frozen-lockfile', npm: 'npm ci', yarn: 'yarn install --frozen-lockfile' }[pm];
    if (ciInstall) clCiSetup.push(`      - run: ${ciInstall}`);
  }
  // the MCP servers of .mcp.json that the project enables or disables: a key renders only for a list that is not empty
  const mcp = arr(r.enabledMcpServers).map((x) => str(x)).filter(Boolean);
  const mcpOff = arr(r.disabledMcpServers).map((x) => str(x)).filter(Boolean);

  const vars = {
    PROJECT_NAME: pr.name,
    PROJECT_TITLE: str(pr.title, pr.name),
    PROJECT_SUMMARY: str(pr.summary),
    CLIENT: str(pr.client, 'Default'),
    SHORT: str(pr.short),
    GITHUB_REMOTE: str(pr.remote),
    GITHUB_URL: pr.remote ? `https://github.com/${pr.remote}` : '',
    BASE_BRANCH: base,
    PROD_BRANCH: prod,
    BRANCH_CHAIN: branchChain,
    PROTECTED_BRANCHES: protectedBranches,
    PACKAGE_RULE: str(st.installCmd) ? 'Use the latest package versions: install them with the package manager, never type a version by hand.'
      : 'Add a package only with the owner\'s yes. Then install its latest version with the package manager, never type a version by hand.',
    MERGE_STYLE: merge,
    MERGE_HINT: merge === 'squash' ? `a squash merge keeps ${base} to one commit per PR` : 'use a merge commit, so the branch history stays as it was',
    PARENT_PLAN: parent,
    RULES_DOCS: rulesDocs.map(code).join(', '),
    STACK_SUMMARY: str(st.summary, 'Not decided yet.'),
    MANIFESTS: (arr(st.manifests).length ? arr(st.manifests) : [str(st.manifest, 'package.json')]).map(code).join(' and '),
    COMMANDS_TABLE: commandsMd,
    INSTALL_CMD: str(st.installCmd),
    INSTALL_MANIFEST: str(st.manifest, 'package.json'),
    // auto-pipeline.sh prewarm: pnpm builds a newly pinned version once, before parallel installs
    INSTALL_PREWARM_CMD: pm === 'pnpm' ? 'pnpm --version' : '',
    INSTALL_PREWARM_FIX: pm === 'pnpm'
      ? 'remove the *_tmp_* folders in the pnpm tools folder (~/Library/pnpm/.tools on macOS, ~/.local/share/pnpm/.tools on Linux), then run pnpm --version'
      : '',
    ENV_FILES_BASH: bashWords(arr(ly.envFiles).length ? arr(ly.envFiles) : ['.env']),
    RUN_EXTRA_ALLOW_BASH: bashWords([...new Set(runExtra)]),
    DEFAULT_MODE: p.pipeline?.defaultMode ?? 'pr',
    HARD_RULES: hardMd,
    // titles keep their case: "SSE", "E2E" and names stay readable
    HARD_RULE_TITLES: hard.map((h) => h.title).join('; '),
    PLAN_GOAL: ps.goal,
    PLAN_CONTEXT: ps.context,
    PLAN_STEPS: ps.steps,
    PLAN_TESTS: ps.tests,
    PLAN_VERIFY: ps.verify,
    LANES_SCOPE_SECTIONS: jsList(lanesScope),
    LANES_SKIP_SECTIONS: jsList(lanesSkip),
    LANES_IGNORE_PATTERNS: lanesIgnore,
    LANES_LABEL_PATTERNS: lanesLabels,
    VALIDATOR_HUNT: huntMd,
    VALIDATOR_RULE_CHECKS: checklistMd,
    PLAN_RULE_CHECKS: planCheckMd,
    RULE_TESTS: ruleTestsMd,
    RULE_DETAILS: ruleDetailsMd,
    VALIDATOR_LIMITS: limits.map((x) => '- **Never:** ' + x).join('\n'),
    HAS_RULE_TESTS: Boolean(ruleTestsMd),
    HAS_RULE_DETAILS: Boolean(ruleDetailsMd),
    HAS_VALIDATOR_LIMITS: limits.length > 0,
    AUDIT_ROWS: auditRows.join('\n'),
    AUDIT_LAST: String(n),
    AUDIT_NA_RULE: auditNaRule,
    CONTRACTS_RULE: contractsRule,
    CONTRACT_SOURCE: contractSource || 'none yet',
    // a hard rule titled "Test data" already holds the rule: AGENTS.md prints it once
    TEST_DATA_IN_RULES: hard.some((h) => /test data/i.test(h.title)),
    TEST_DATA_RULE: str(r.testData, 'Use made-up test data only. Never put real customer data, real names, real addresses or real secrets in a test or a fixture. Example: `"Ana Example"`, `ana@example.test`, a fake key `sk-test-0000`.'),
    QUESTION_ACTOR: str(r.exampleActor, 'Ana (the owner)'),
    LAYOUT_TABLE: layoutMd,
    LANES_ROOTS: jsList(roots),
    LANES_ROOT_FILES: jsList(rootFiles),
    LANES_HARD_DOCS: jsList(parent && !parent.startsWith('.plans/') ? [parent] : []),
    LANES_SOFT_FILES: jsList(softFiles),
    SETTINGS_ALLOW: JSON.stringify(dedupeRules(allow), null, 2).replace(/\n/g, '\n    '),
    SETTINGS_DENY: JSON.stringify(deny, null, 2).replace(/\n/g, '\n    '),
    SETTINGS_HOOKS: JSON.stringify(hooks, null, 2).replace(/\n/g, '\n  '),
    HAS_ENABLED_MCP_SERVERS: mcp.length > 0,
    ENABLED_MCP_SERVERS: JSON.stringify(mcp, null, 2).replace(/\n/g, '\n  '),
    HAS_DISABLED_MCP_SERVERS: mcpOff.length > 0,
    DISABLED_MCP_SERVERS: JSON.stringify(mcpOff, null, 2).replace(/\n/g, '\n  '),
    // false is a choice of the owner too: only a missing field renders no key
    HAS_ENABLE_ALL_MCP: typeof r.enableAllMcpServers === 'boolean',
    ENABLE_ALL_MCP: String(r.enableAllMcpServers === true),
    LINT_FIX_FILE_CMD: str(pel.fix),
    SECRETS_IN_RULES: secretsInRules,
    FORMAT_FILE_CMD: formatFileCmd,
    PIPELINE_CHAIN: chain,
    // optional stack facts: unset keeps the generic "when the project has ..." text
    HAS_HTTP_API: st.httpApi !== false,
    HAS_MIGRATIONS: st.migrations !== false,
    HAS_LINT_CHECK: Boolean(str(cmd.lintCheck)),
    LINT_CHECK_CMD: str(cmd.lintCheck),
    HAS_TEST_HARNESS_DOC: Boolean(str(ly.testHarnessDoc)),
    TEST_HARNESS_DOC: str(ly.testHarnessDoc),
    HAS_SOFT_FILES: arr(ly.softFiles).length > 0,
    SOFT_FILES_MD: arr(ly.softFiles).map((f) => `- ${code(str(f))}`).join('\n'),
    LINT_CHECK_STEP: str(cmd.lintCheck) ? `then the "Lint (check only)" row (${code(str(cmd.lintCheck))}).` : 'then the "Lint (check only)" row when the table has one.',
    LINT_CHECK_USE: str(cmd.lintCheck) ? `Use the "Lint (check only)" row of the \`AGENTS.md\` **Commands** table (${code(str(cmd.lintCheck))}),`
      : 'Use the "Lint (check only)" row of the `AGENTS.md` **Commands** table when it has one,',
    TEST_HARNESS_READ: str(ly.testHarnessDoc) ? `Read ${code(str(ly.testHarnessDoc))} and the nested \`AGENTS.md\` of the test folder first.`
      : 'Read the nested `AGENTS.md` of the test folder first, if there is one.',
    // the per-file lint and format commands (stack.postEditLint) for test-review
    FILE_LINT_HINT: (str(pel.fix) || formatFileCmd)
      ? 'the per-file commands: ' + [str(pel.fix), formatFileCmd].filter(Boolean).map((c) => code(`${c} <file>`)).join(' and ')
      : 'for example the per-file commands of the post-edit lint hook, when the repo has one',
    MIGRATIONS_GAP: st.migrations === false || !section('migrations') ? '' : 'Migrations, ',
    REFERENCE_GAP: section('reference') ? 'Reference implementation, ' : '',
    WIRING_GAP: section('wiring') ? 'Wiring & registration, ' : '',
    WIRING_RESULT: section('wiring') ? ' Write the result in **Wiring & registration**.' : '',
    // the plan sections of the plan template and the validator checks (rules.planSections.<key> = false leaves one out)
    PLAN_HAS_REFERENCE: section('reference'),
    PLAN_HAS_WIRING: section('wiring'),
    PLAN_HAS_MIGRATIONS: st.migrations !== false && section('migrations'),
    PLAN_HAS_ENDPOINT_ACCESS: st.httpApi !== false && section('endpointAccess'),
    ENDPOINT_GAP: st.httpApi === false || !section('endpointAccess') ? '' : 'a new endpoint without an Endpoint access row, when the project has an HTTP API; end-to-end tests that do not cover success, validation error, 401/403, 404 (and another tenant, when the project is multi-tenant) for each endpoint; ',
    LANES_MIGRATION_HINTS: jsList(migrationHints),
    CHANGELOG_VALIDATE: changelogValidate,
    HAS_CHANGELOG_CMD: Boolean(clValidateCmd),
    CHANGELOG_CI_SETUP: clCiSetup.join('\n'),
    HAS_CHANGELOG_CI_SETUP: clCiSetup.length > 0,
    HAS_MAKEFILE: false, // set by renderAll from the repo files
    // the project type check of the post-edit hook (stack.postEditLint.typecheck); empty: no type check
    TYPECHECK_CMD: str(pel.typecheck),
    LINT_EXTENSIONS_CASE: exts.length ? exts.map((e) => `*.${e}`).join('|') : '*.__none__',
    // the setup date: from firstPlanTs (saved on the first render), so an upgrade keeps it
    TODAY: p.firstPlanTs
      ? `${p.firstPlanTs.slice(0, 4)}-${p.firstPlanTs.slice(4, 6)}-${p.firstPlanTs.slice(6, 8)}`
      : now.toISOString().slice(0, 10),
    FIRST_PLAN_TS: p.firstPlanTs || stamp(now),
    // switches for @@IF@@ blocks
    HAS_REMOTE: Boolean(pr.remote),
    HAS_STAGING: Boolean(staging),
    STAGING_BRANCH: staging,
    HAS_INSTALL: Boolean(str(st.installCmd)),
    // the "Refresh (after a merge)" step of skill-5-ship (stack.commands.refresh)
    HAS_REFRESH: Boolean(str(cmd.refresh)),
    HAS_CONTRACTS: Boolean(contractSource),
    CONTRACT_IN_RULES: contractInRules,
    MOD_CODEX: moduleOn(p, 'codex'),
    // Codex in the verify bug hunt (on unless pipeline.codexInVerify is false); plan validation and the decision sheet use MOD_CODEX
    CODEX_IN_VERIFY: moduleOn(p, 'codex') && p.pipeline?.codexInVerify !== false,
    // the engine options of the skill-4-verify argument-hint: code-review with the Codex review in verify,
    // test-review with the codex and test-review modules
    VERIFY_ENGINE_HINT: (moduleOn(p, 'codex') && p.pipeline?.codexInVerify !== false ? ' [--code-review-engine=claude|codex|claude-lean]' : ' [--code-review-engine=claude|claude-lean]') +
      (moduleOn(p, 'codex') && moduleOn(p, 'test-review') ? ' [--test-review-engine=claude|codex]' : ''),
    MOD_CHANGELOG: moduleOn(p, 'changelog'),
    // the rendered validator always accepts `summary`; a project validator
    // (changelog.validateCmd) has its own field list, so it says so with changelog.summary
    CHANGELOG_SUMMARY: typeof p.changelog?.summary === 'boolean' ? p.changelog.summary : !clValidateCmd,
    MOD_DECISION_SHEET: moduleOn(p, 'decision-sheet'),
    MOD_TEST_REVIEW: moduleOn(p, 'test-review'),
    MOD_STEP_GATE: moduleOn(p, 'step-gate'),
    MOD_POST_EDIT_LINT: moduleOn(p, 'post-edit-lint'),
    MOD_PLANS_PARALLEL: moduleOn(p, 'plans-parallel'),
    MOD_RUN_SKILL: moduleOn(p, 'run-skill'),
    MOD_CONTRACTS_JUMP: moduleOn(p, 'contracts-jump'),
    HAS_SERVICES: services.length > 0,
    SERVICES_CHECKS: servicesMd,
    HAS_BROWSER_TEST: hasBrowserTest,
    APP_URL: str(reg.appUrl),
    HAS_TICKETS: hasTickets,
    HAS_BOARD: Boolean(board),
    BOARD_OWNER: board ? str(board.owner) : '',
    BOARD_NUMBER: board ? String(board.number) : '',
    BOARD_STATUS: board ? str(board.status) : '',
    // the decision policy: display text (a code span or "none"), read by a model
    HAS_PO: Boolean(str(po.assignee)),
    POLICY_PO: str(po.assignee),
    HAS_BACKEND_ROUTE: Boolean(beRepo),
    HAS_BACKEND_BOARD: Boolean(beRepo && beBoard),
    POLICY_BACKEND_REPO_MD: beRepo === 'self' ? 'this repo (`self`)' : (beRepo ? code(beRepo) : 'none'),
    POLICY_BACKEND_LABELS_MD: arr(be.labels).length ? arr(be.labels).map((l) => code(str(l))).join(', ') : 'none',
    POLICY_BACKEND_ASSIGNEE_MD: str(be.assignee) ? code(str(be.assignee)) : 'none',
    POLICY_BACKEND_BOARD_MD: beRepo && beBoard ? `${code(str(beBoard.owner))} project ${beBoard.number}` : 'none',
    POLICY_BACKEND_STATUS_MD: str(be.status) === 'same-as-ticket' ? "the same Status column as the plan's ticket" : (str(be.status) ? code(str(be.status)) : 'none'),
    // the staging gate: ship sets BOARD_STATUS, /staging-review moves a ticket on to BOARD_REVIEW_STATUS
    HAS_REVIEW_GATE: Boolean(board && str(board.reviewStatus) && staging && pr.remote),
    BOARD_REVIEW_STATUS: board ? str(board.reviewStatus) : '',
    PREFLIGHT_BASH: bashWords(preflight),
    CHANGELOG_LOCALES: clLocales.map(code).join(', '),
    CHANGELOG_LOCALES_JS: jsList(clLocales),
    CHANGELOG_LOCALES_YAML: clLocales.map((l, i) => (i ? `  ${l}: <the ${clLocales[0]} text, translated to ${l}>` : `  ${l}: You can now add a note to an order. The note shows on the order page and in the order email.`)).join('\n'),
    CHANGELOG_VERSION_FILE: clVersionFile,
    CHANGELOG_EXTRA_LISTS_JS: jsList(arr(p.changelog?.extraLists)),
    // how a PR says it needs no entry: the no-changelog label (default) or a PR body line
    CHANGELOG_NO_ENTRY_BODY: p.changelog?.noEntry === 'body',
    CHANGELOG_NO_ENTRY_RULE: p.changelog?.noEntry === 'body'
      ? 'says `Changelog: none — <reason>` in the PR body' : 'carries the `no-changelog` label',
    CHANGELOG_NO_ENTRY_SHORT: p.changelog?.noEntry === 'body' ? 'a "Changelog: none — <reason>" line in its body' : 'the no-changelog label',
    CHANGELOG_NO_ENTRY_HOW: p.changelog?.noEntry === 'body'
      ? 'Tell the owner that the PR body needs the line `Changelog: none — <reason>`.'
      : 'Tell the owner to put the label `no-changelog` on the PR. The check runs again by itself when a label changes.',
    // the repos a run tests as they are (skill-4-verify "Versions" header)
    HAS_REPOS_UNDER_TEST: reposUnderTest.length > 0,
    REPOS_UNDER_TEST_CMDS: reposUnderTest.map((x) => ['branch --show-current', 'rev-parse --short HEAD', 'status --short']
      .map((c) => `  git -C ${x.path} ${c}`).join('\n')).join('\n'),
    REPOS_UNDER_TEST_EXPECTED: reposUnderTest.map((x) => `   - ${x.name} (${code(x.path)}): ${x.branch ? `expected branch ${code(x.branch)}` : ''}${x.branch && x.branchEnv ? ', or ' : ''}${x.branchEnv ? `the branch in ${code(x.branchEnv)} of ${envFilesMd}` : ''}${!x.branch && !x.branchEnv ? 'no expected branch; record what it is' : ''}`).join('\n'),
    REPOS_UNDER_TEST_HEADER: reposUnderTest.map((x) => `${x.name} \`<branch>\` \`<hash>\` + <n> uncommitted files`).join('; '),
    // who sets the version: each PR by one step (HAS_VERSION_BUMP) or the release commit (VERSION_BY_RELEASE)
    HAS_VERSION_FILE: Boolean(clVersionFile),
    VERSION_BY_RELEASE: versionByRelease,
    HAS_VERSION_BUMP: Boolean(clVersionFile) && !versionByRelease,
    VERSION_FILE_ITEM_NOTE: versionByRelease ? 'A plan does not change the version file for its version: the release does.'
      : 'For the version file, write the item as ``- `<version file>` — modified: the version raise`` when only the version changes; name any other change of it (a dependency, a script).',
    WITH_VERSION_RAISE: versionByRelease ? '' : ' (with its version raise)',
    VERSION_FILE_MERGE_NOTE: versionByRelease ? '' : ', and a version file changes on every PR',
    // the browser-usability-test profile name (default: the project name)
    BROWSER_TEST_PROJECT: hasBrowserTest ? str(reg.browserTestProject, pr.name) : '',
  };
  // one shared block for every skill that reports (templates/partials/reporting-rules.md)
  vars.REPORTING_RULES = renderText(readFileSync(path.join(TEMPLATES, 'partials', 'reporting-rules.md'), 'utf8'),
    vars, 'templates/partials/reporting-rules.md').replace(/\n+$/, '');
  // the "after the PR opened" rules: only for the skills that run after a PR opened
  vars.REPORTING_RULES_AFTER_PR = renderText(readFileSync(path.join(TEMPLATES, 'partials', 'reporting-rules-after-pr.md'), 'utf8'),
    vars, 'templates/partials/reporting-rules-after-pr.md').replace(/\n+$/, '');
  return vars;
}

// ---------------------------------------------------------------------------
// template engine
// ---------------------------------------------------------------------------

/** Renders one template text. Throws with the line number on any problem. */
export function renderText(text, vars, where = 'template') {
  const out = [];
  const stack = []; // each: { keep, line }
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const at = `${where}:${i + 1}`;
    const dir = line.match(/^\s*(?:#|\/\/|<!--)?\s*@@(IF|IFNOT|END)(?:\s+([A-Z0-9_]+))?@@\s*(?:-->)?\s*$/);
    if (dir) {
      const [, kind, name] = dir;
      if (kind === 'END') {
        if (!stack.length) throw new Error(`${at}: @@END@@ without @@IF@@`);
        stack.pop();
        return;
      }
      if (!name || !(name in vars)) throw new Error(`${at}: unknown switch "${name}"`);
      if (typeof vars[name] !== 'boolean') throw new Error(`${at}: "${name}" is not a switch`);
      stack.push({ keep: kind === 'IF' ? vars[name] : !vars[name], line: i + 1 });
      return;
    }
    if (stack.some((s) => !s.keep)) return;
    out.push(line.replace(/@@([A-Z0-9_]+)@@/g, (m, name) => {
      if (!(name in vars)) throw new Error(`${at}: unknown placeholder @@${name}@@`);
      if (typeof vars[name] === 'boolean') throw new Error(`${at}: @@${name}@@ is a switch, not a value`);
      return vars[name];
    }));
  });
  if (stack.length) throw new Error(`${where}:${stack.at(-1).line}: @@IF@@ without @@END@@`);
  const result = out.join('\n');
  const left = result.match(/@@[A-Z][A-Z0-9_ ]*@@/);
  if (left) throw new Error(`${where}: leftover ${left[0]} after render`);
  return result;
}

/** Maps a template path to its repo path. */
export const repoPath = (rel) => rel.split('/').map((s) => s.replace(/^dot-/, '.')).join('/').replace(/\.tmpl$/, '');

function walk(dir, rel = '') {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().flatMap((name) => {
    const abs = path.join(dir, name), r = rel ? rel + '/' + name : name;
    return statSync(abs).isDirectory() ? walk(abs, r) : [{ abs, rel: r }];
  });
}

/** Gives true when the repo path is a script in .claude/scripts/ (.sh or .mjs) that must be executable. */
export const isExecutable = (p) => /^\.claude\/scripts\/.*\.(sh|mjs)$/.test(p);

/** Renders every enabled template. Returns [{ path, content, kind }]. */
export function renderAll(params, { upgrade = false, now = new Date(), repo = null } = {}) {
  const vars = buildVars(params, now, { submodules: repo ? submodulePaths(repo) : [] });
  if (repo) vars.HAS_MAKEFILE = hasMakefile(repo);
  const limits = arr(params.rules?.validatorLimits).map((x) => str(x)).filter(Boolean);
  const sources = [
    ...walk(path.join(TEMPLATES, 'core')),
    ...MODULES.filter((m) => moduleOn(params, m)).flatMap((m) => walk(path.join(TEMPLATES, 'modules', m))),
  ];
  const files = new Map();
  for (const s of sources) {
    let p = repoPath(s.rel);
    let kind = 'file';
    if (p === 'gitignore.fragment') { p = '.gitignore'; kind = 'merge'; }
    if (p === 'editorconfig') p = '.editorconfig';
    if (p === 'parent-plan.md') {
      // a skeleton, only when the parent plan does not exist (never a pattern like .plans/*-parent.md)
      if (/[*?]/.test(vars.PARENT_PLAN)) continue;
      p = vars.PARENT_PLAN;
      kind = 'once';
    }
    if (p === '.claude/scripts/changelog-validate.mjs' && vars.HAS_CHANGELOG_CMD) {
      // the project has its own validator (changelog.validateCmd): no second one
      files.set(p, { path: p, content: '', kind: 'orphan', note: 'changelog.validateCmd is set, so this script is unused; delete by hand' });
      continue;
    }
    if (p === '.claude/skills/staging-review/SKILL.md' && !vars.HAS_REVIEW_GATE) {
      // only with git.tickets.board.reviewStatus and git.staging
      files.set(p, { path: p, content: '', kind: 'orphan', note: 'git.tickets.board.reviewStatus is not set, so this skill is unused; delete by hand' });
      continue;
    }
    if (p === '.codex/skills/test-review/SKILL.md' && !vars.MOD_CODEX) {
      // only with the codex module: skill-4-verify runs it with --test-review-engine=codex
      files.set(p, { path: p, content: '', kind: 'orphan', note: 'the codex module is off, so this skill is unused; delete by hand' });
      continue;
    }
    if (p === '.plans/first-plan.md') {
      if (upgrade) continue;
      p = `.plans/${vars.FIRST_PLAN_TS}-check-the-pipeline-end-to-end.md`;
      kind = 'first-plan';
    }
    let content;
    const tmpl = readFileSync(s.abs, 'utf8');
    // a validator prints each limit once: drop the project limits its own "Never" lines cover
    let fileVars = vars;
    if (tmpl.includes('@@VALIDATOR_LIMITS@@')) {
      const merged = mergeLimits(limits, tmpl);
      fileVars = { ...vars, VALIDATOR_LIMITS: merged.join('\n'), HAS_VALIDATOR_LIMITS: merged.length > 0 };
    }
    try { content = renderText(tmpl, fileVars, path.relative(SKILL_DIR, s.abs)); } catch (e) { die(e.message); }
    if (p.endsWith('.json')) {
      try { JSON.parse(content); } catch (e) { die(`${s.rel}: rendered JSON is not valid: ${e.message}`); }
    }
    if (files.has(p) && kind !== 'merge') die(`two templates write ${p}`);
    // git.keepTracked: run-state folders the project commits; their ignore line is left out
    if (kind === 'merge') {
      const keep = new Set(arr(params.git?.keepTracked));
      content = content.split('\n').filter((l) => !keep.has(l.trim())).join('\n');
    }
    if (kind === 'merge' && files.has(p)) {
      files.get(p).content += '\n' + content;
      continue;
    }
    files.set(p, { path: p, content, kind });
  }
  // files of modules that are off: reported as orphans when the repo still has them
  for (const m of MODULES.filter((x) => !moduleOn(params, x))) {
    for (const s of walk(path.join(TEMPLATES, 'modules', m))) {
      const p = repoPath(s.rel);
      if (p !== 'gitignore.fragment' && !files.has(p)) files.set(p, { path: p, content: '', kind: 'orphan', module: m });
    }
  }
  // files of retired modules (no template any more): one row for every project, whatever its
  // answers say, so the render hash is the same with or without the old module key
  for (const [m, paths] of Object.entries(RETIRED_MODULES)) {
    for (const p of paths) {
      if (!files.has(p)) files.set(p, { path: p, content: '', kind: 'orphan', module: m, retired: true, note: `the ${m} module was removed from the templates; the upgrade deletes this file` });
    }
  }
  return [...files.values()];
}

/**
 * Gives the submodule paths from the repo's .gitmodules. A path with a space or another
 * special character is left out, because it cannot go into a Bash(...) rule safely.
 */
export function submodulePaths(repo) {
  if (!existsSync(path.join(repo, '.gitmodules'))) return [];
  try {
    return execFileSync('git', ['config', '-f', '.gitmodules', '--get-regexp', '^submodule\\..*\\.path$'], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\n').map((l) => l.split(' ').slice(1).join(' ').trim()).filter((x) => /^[\w.\/-]+$/.test(x)).sort();
  } catch { return []; }
}

/**
 * Reads the MCP keys (MCP_FIELDS) of the repo's .claude/settings.json whose field is missing in `rules`, so a
 * render keeps the choices of the owner. Returns the answers fields with the values as they are; `{}` when the
 * file is missing, has none of the keys, or `rules` has all the fields (then it does not read the file). Throws a
 * fixed text that never quotes the file when the file cannot be read, is not JSON, is not a JSON object, or has a
 * value of the wrong kind. Example: `rules` has only enabledMcpServers and the file has
 * `"enableAllProjectMcpServers": true` → `{ enableAllMcpServers: true }`.
 */
export function mcpSettingsFromRepo(repo, rules = {}) {
  const missing = MCP_FIELDS.filter((f) => rules[f.field] === undefined);
  if (!missing.length) return {};
  const prefix = 'cannot read .claude/settings.json';
  let text;
  try { text = readFileSync(path.join(repo, '.claude', 'settings.json'), 'utf8'); } catch (e) {
    if (e?.code === 'ENOENT') return {};
    throw new Error(`${prefix}: ${e?.code || 'read error'}`);
  }
  let data;
  // the parser message can quote file text: give a fixed text only
  try { data = JSON.parse(text); } catch { throw new Error(`${prefix}: it is not valid JSON`); }
  if (!isAnswers(data)) throw new Error(`${prefix}: it is not a JSON object`);
  const out = {};
  for (const { field, key, kind } of missing) {
    if (!Object.hasOwn(data, key)) continue;
    const v = data[key];
    if (kind === 'list' && !Array.isArray(v)) throw new Error(`.claude/settings.json: ${key} must be a list of server names`);
    if (kind === 'boolean' && typeof v !== 'boolean') throw new Error(`.claude/settings.json: ${key} must be true or false`);
    out[field] = v;
  }
  return out;
}

/** Returns true when the repo has a Makefile (any folder), so .editorconfig gets its tab block. */
function hasMakefile(repo) {
  if (['Makefile', 'makefile', 'GNUmakefile'].some((f) => existsSync(path.join(repo, f)))) return true;
  try {
    return execFileSync('git', ['ls-files', '--', '*Makefile', '*makefile', '*.mk'], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== '';
  } catch { return false; }
}

/** Merges the .gitignore lines: keeps the repo file and appends the missing lines. */
export function mergeGitignore(existing, fragment) {
  const have = new Set(existing.split('\n').map((l) => l.trim()));
  const missing = [];
  let header = null;
  for (const line of fragment.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith('#')) { header = line; continue; }
    if (!have.has(t)) {
      if (header) { missing.push('', header); header = null; }
      missing.push(line);
      have.add(t);
    }
  }
  if (!missing.length) return existing;
  return existing.replace(/\n*$/, '\n') + missing.join('\n').replace(/^\n/, existing.trim() ? '\n' : '') + '\n';
}

/** Compares the rendered files with the repo. */
// The CONFIG block of a repo script holds project values the owner may have tuned by
// hand. A re-render keeps the repo's block and replaces only the generic code.
const CONFIG_START = /^(?:\/\/|#) =+ CONFIG \(.*\) =+$/;
const CONFIG_END = /^(?:\/\/|#) =+$/;
/** Returns [start, end] line indexes of the CONFIG block, or null. */
export function configBlock(lines) {
  const a = lines.findIndex((l) => CONFIG_START.test(l));
  if (a < 0) return null;
  const b = lines.findIndex((l, i) => i > a && CONFIG_END.test(l));
  return b < 0 ? null : [a, b];
}
/** Puts the CONFIG block of `current` into `rendered`. Returns null when either has none. */
/** Returns the lines that differ between two CONFIG blocks ("- yours", "+ answers"). */
export function configDiff(current, rendered) {
  const c = current.split('\n'), r = rendered.split('\n');
  const cb = configBlock(c), rb = configBlock(r);
  if (!cb || !rb) return [];
  const a = c.slice(cb[0] + 1, cb[1]), b = r.slice(rb[0] + 1, rb[1]);
  return [...a.filter((l) => !b.includes(l)).map((l) => '- ' + l), ...b.filter((l) => !a.includes(l)).map((l) => '+ ' + l)];
}
// one definition of a CONFIG block: a setting `NAME=…` (bash) or `const NAME = …` (JS), or a JS
// helper `const name = …` / `function name(` (for example areaOf in plan-lanes.mjs)
const settingName = (l) => l.match(/^([A-Z][A-Z0-9_]*)=/)?.[1]
  ?? l.match(/^const ([A-Za-z_$][\w$]*) =/)?.[1] ?? l.match(/^function ([A-Za-z_$][\w$]*)\(/)?.[1] ?? null;
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * The definitions of the rendered block that the repo block lacks (a template update added
 * them), each with its comment lines, so a kept block still defines every name the generic
 * code reads. A definition is added only when something reads it: the generic code
 * (`outside`, the rendered lines outside the block), the kept block, or another added
 * definition. Example: a kept block with its own areaOf() gets no LABEL_PATTERNS (nothing
 * would read it, and a lint rule fails on an unused constant), and a kept block with
 * LABEL_PATTERNS but no areaOf() gets areaOf(), because the generic code calls it.
 * A JS definition runs to the line that ends with ";"; one whose first line ends with "{"
 * runs to its closing "}" or "};" at the start of a line.
 */
export function newSettings(currentBlock, renderedBlock, outside = null) {
  const have = new Set(currentBlock.map(settingName).filter(Boolean));
  const missing = [];
  let comments = [];
  for (let i = 0; i < renderedBlock.length; i++) {
    const l = renderedBlock[i], name = settingName(l);
    if (/^\s*(#|\/\/)/.test(l)) { comments.push(l); continue; }
    if (!name) { comments = []; continue; }
    const lines = [l];
    const js = l.startsWith('const ') || l.startsWith('function ');
    const body = js && l.trimEnd().endsWith('{');
    const done = () => (body ? lines.length > 1 && /^\};?\s*$/.test(lines.at(-1)) : lines.at(-1).trimEnd().endsWith(';'));
    while (js && !done() && i + 1 < renderedBlock.length) lines.push(renderedBlock[++i]);
    if (!have.has(name)) missing.push({ name, lines: [...comments, ...lines] });
    comments = [];
  }
  // no `outside` given: every missing definition is added, as before
  if (outside === null) return missing.flatMap((m) => m.lines);
  const readers = [outside.join('\n'), currentBlock.join('\n')];
  const take = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const m of missing) {
      if (take.has(m) || !readers.some((t) => new RegExp('\\b' + escRe(m.name) + '\\b').test(t))) continue;
      take.add(m); readers.push(m.lines.join('\n')); grew = true;
    }
  }
  return missing.filter((m) => take.has(m)).flatMap((m) => m.lines);
}
export function keepConfig(current, rendered) {
  const c = current.split('\n'), r = rendered.split('\n');
  const cb = configBlock(c), rb = configBlock(r);
  if (!cb || !rb) return null;
  const added = newSettings(c.slice(cb[0] + 1, cb[1]), r.slice(rb[0] + 1, rb[1]), [...r.slice(0, rb[0]), ...r.slice(rb[1] + 1)]);
  return [...r.slice(0, rb[0]), ...c.slice(cb[0], cb[1]), ...added, c[cb[1]], ...r.slice(rb[1] + 1)].join('\n');
}

/**
 * Returns true when the folder `dir` loads its AGENTS.md: a CLAUDE.md that is only `@AGENTS.md`,
 * or a `.claude/CLAUDE.md` that is only `@../AGENTS.md`. Claude Code reads both locations as
 * project instructions (code.claude.com/docs/en/memory).
 */
export function hasShim(dir, read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null)) {
  return (read(path.join(dir, 'CLAUDE.md')) || '').trim() === '@AGENTS.md'
    || (read(path.join(dir, '.claude', 'CLAUDE.md')) || '').trim() === '@../AGENTS.md';
}

export function plan(repo, files, { resetConfig = false } = {}) {
  // only open plans count: an adopted repo with finished plans in .plans/done/ still
  // gets the end-to-end check plan for its first pipeline run
  const planHasPlans = (() => {
    const d = path.join(repo, '.plans');
    return existsSync(d) && readdirSync(d).some((f) => f.endsWith('.md'));
  })();
  return files.flatMap((f) => {
    const abs = path.join(repo, f.path);
    if (f.kind === 'first-plan' && planHasPlans) return [];
    if (f.kind === 'once' && existsSync(abs)) return [];
    if (f.kind === 'orphan' && f.retired) {
      // a dangling symlink is there too (lstat), so the upgrade sees it and does not delete through it
      try { lstatSync(abs); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []; throw e; }
      const note = symlinkedPath(repo, [f.path])
        ? `the ${f.module} module was removed from the templates; this path is a symlink or lies under one: delete it by hand`
        : f.note;
      return [{ ...f, status: 'orphan', note }];
    }
    if (f.kind === 'orphan') return existsSync(abs) ? [{ ...f, status: 'orphan', note: f.note || `module "${f.module}" is off; delete by hand if unused` }] : [];
    // the root CLAUDE.md has another job (for example global rules linked into ~/.claude/), and
    // .claude/CLAUDE.md loads AGENTS.md instead: leave the root file alone
    if (f.path === 'CLAUDE.md' && existsSync(abs) && readFileSync(abs, 'utf8').trim() !== '@AGENTS.md'
      && (existsSync(path.join(repo, '.claude', 'CLAUDE.md')) ? readFileSync(path.join(repo, '.claude', 'CLAUDE.md'), 'utf8') : '').trim() === '@../AGENTS.md') return [];
    const ensureNl = (s) => (s === '' || s.endsWith('\n') ? s : s + '\n');
    if (f.kind === 'merge') {
      const cur = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
      const next = mergeGitignore(cur, f.content);
      return [{ ...f, content: next, status: cur === next ? 'same' : existsSync(abs) ? 'merge' : 'new' }];
    }
    let content = ensureNl(f.content);
    if (!existsSync(abs)) return [{ ...f, content, status: 'new' }];
    const cur = readFileSync(abs, 'utf8');
    let note = '', diff = [];
    if (!resetConfig && /^\.claude\/scripts\//.test(f.path)) {
      const kept = keepConfig(cur, content);
      if (kept !== null) content = kept;
      // the lines that still differ after the new settings moved in
      diff = configDiff(kept ?? cur, f.content);
      if (diff.length) note = 'CONFIG differs: yours is kept (new settings added); --reset-config --apply <path> takes the answers';
      else if (kept !== null && configDiff(cur, kept).length) note = 'CONFIG: new settings added to yours';
    }
    const status = cur !== content ? 'changed' : diff.length ? 'config' : 'same';
    return [{ ...f, content, note, diff, status }];
  });
}

/**
 * A fingerprint of what the templates make from these answers, before the repo's own files
 * are mixed in (no kept CONFIG blocks, no .gitignore merge), so a file the owner edited on
 * purpose does not change it. A fixed date keeps it the same from day to day. One exception: while the
 * answers miss an MCP field of the rules (MCP_FIELDS), main() takes its value from the repo's settings.json, so
 * a change of that value changes the hash until an answers write saves the field.
 */
export function renderHash(params, repo) {
  const h = createHash('sha256');
  const files = renderAll(params, { upgrade: true, now: new Date(0), repo })
    .sort((a, b) => a.path.localeCompare(b.path));
  for (const f of files) h.update(`${f.path}\0${f.kind}\0${f.content}\0`);
  return h.digest('hex').slice(0, 16);
}

/**
 * A fingerprint of the template files themselves (path and content of each file under `dir`),
 * the same for every project. The upgrade waves use it as their key: a new template hash starts
 * a new wave. Gives 16 hex characters, like renderHash().
 */
export function templatesHash(dir = TEMPLATES) {
  const h = createHash('sha256');
  const files = walk(dir).sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  for (const f of files) {
    h.update(`${f.rel}\0`);
    h.update(readFileSync(f.abs));
    h.update('\0');
  }
  return h.digest('hex').slice(0, 16);
}

function writeFile(root, f) {
  const abs = path.join(root, f.path);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, f.content);
  if (isExecutable(f.path)) chmodSync(abs, 0o755);
}

/**
 * Gives the first repo path that a write would reach through a symlink (the file itself, or a folder
 * above it inside the repo), or null. upgrade-run.mjs and collect-run.mjs use it too.
 */
export function symlinkedPath(root, paths) {
  for (const p of paths) {
    const parts = p.split('/');
    for (let i = parts.length; i > 0; i--) {
      let st = null;
      try { st = lstatSync(path.join(root, ...parts.slice(0, i))); } catch {}
      if (st && st.isSymbolicLink()) return p;
    }
  }
  return null;
}

// the text of a file without its CONFIG block, or null when it has none
const outsideConfig = (text) => {
  const l = String(text).replace(/\n?$/, '\n').split('\n'), b = configBlock(l);
  return b ? [...l.slice(0, b[0]), ...l.slice(b[1] + 1)].join('\n') : null;
};

/**
 * Returns the stage folder of `--set` for one repo: `<tmp>/bootstrap-set-<12 hex of the repo's real
 * path>`. The same repo always gets the same folder, so the next --set can clear it.
 */
export function setStageRoot(repo) {
  const id = createHash('sha256').update(realpathSync(repo)).digest('hex').slice(0, 12);
  return path.join(tmpdir(), `bootstrap-set-${id}`);
}

/**
 * The --set mode: writes owner values (`<key>=<value>`, keys of OWNER_VALUES that the answers ask
 * for) into the answers file and the repo files that the values change. A repo file that equals the
 * render without the values gets the new text; a file with other text goes to `mergeByHand` and is
 * not written; a CONFIG-only change of a script goes to `config`. The hash is stored only when no
 * file waits for a hand merge and the setup was current. Prints the JSON result. It stops (exit 1)
 * with no write on a bad argument, a value that checkParams() refuses, or a symlink on a write path.
 */
function setValues(repo, paramsFile, answers, args) {
  const pairs = [];
  for (const a of args) {
    const i = a.indexOf('=');
    if (i < 0) die(`--set needs <key>=<value>, got "${a}"`);
    const key = a.slice(0, i).trim(), value = a.slice(i + 1).trim();
    if (!value) die(`--set ${key}: the value is empty`);
    if (pairs.some((p) => p.key === key)) die(`--set names ${key} twice`);
    pairs.push({ key, value });
  }
  const asked = OWNER_VALUES.filter((e) => e.asked(answers)).map((e) => e.key);
  for (const { key } of pairs) if (!asked.includes(key)) die(`not a value the upgrade asks for: ${key} (asked: ${asked.join(', ') || 'none'})`);
  const prev = structuredClone(answers), next = structuredClone(answers);
  for (const { key, value } of pairs) {
    // "before" is the render the repo files have now: without the value when it is missing, or on a
    // retry (the same value, so the files that are not done show again); with the old value when it changes
    const old = str(getPath(answers, key));
    if (!old || old === value) delPath(prev, key);
    setPath(next, key, value);
  }
  const nOff = partsOff(next), pOff = partsOff(prev);
  const errs = checkParams(nOff);
  if (errs.length) die('the values have problems:\n  - ' + errs.join('\n  - '));

  // one date for both renders, so only the values make a difference
  const now = new Date();
  const tBefore = renderAll(pOff, { upgrade: true, now, repo }), tAfter = renderAll(nOff, { upgrade: true, now, repo });
  const rBefore = plan(repo, tBefore), rAfter = plan(repo, tAfter);
  const tmap = (xs) => new Map(xs.map((f) => [f.path, f]));
  const tb = tmap(tBefore), ta = tmap(tAfter), rb = tmap(rBefore), ra = tmap(rAfter);
  const res = { written: [], done: [], mergeByHand: [], config: [], orphans: [] };
  const writes = [];
  for (const p of [...new Set([...tb.keys(), ...ta.keys()])].sort()) {
    const b = tb.get(p), a = ta.get(p);
    if (b && a && b.kind === a.kind && b.content === a.content) continue;
    const abs = path.join(repo, p);
    const cur = existsSync(abs) ? readFileSync(abs, 'utf8') : null;
    if (!a || a.kind === 'orphan') { if (cur !== null) res.orphans.push(p); continue; }
    const after = ra.get(p);
    // the repo keeps this file as it is (a parent plan that exists, a root CLAUDE.md with another job)
    if (!after) continue;
    const before = rb.get(p)?.status === 'orphan' ? null : rb.get(p);
    if (cur === null) { res.written.push(p); writes.push(after); continue; }
    // the change lies only in the CONFIG block of a script: the repo keeps its block, as plan() does
    if (/^\.claude\/scripts\//.test(p) && b && b.kind !== 'orphan') {
      const ob = outsideConfig(b.content), oa = outsideConfig(a.content);
      if (ob !== null && ob === oa) { res.config.push(p); continue; }
    }
    if (cur === after.content) res.done.push(p);
    else if (before && cur === before.content) { res.written.push(p); writes.push(after); }
    else res.mergeByHand.push(p);
  }
  const relParams = path.relative(repo, paramsFile);
  const inside = relParams && relParams !== '..' && !relParams.startsWith('..' + path.sep) && !path.isAbsolute(relParams);
  const linked = symlinkedPath(repo, [...res.written, ...(inside ? [relParams.split(path.sep).join('/')] : [])])
    || (!inside && lstatSync(paramsFile).isSymbolicLink() ? paramsFile : null);
  if (linked) die(`${linked} is a symlink or lies under one: --set does not write through a symlink`);

  for (const f of writes) writeFile(repo, f);
  const saved = answers.renderHash || null;
  const current = saved !== null && (saved === renderHash(pOff, repo) || saved === renderHash(nOff, repo));
  const waiting = res.mergeByHand.length > 0 || res.config.length > 0;
  if (current && !waiting) next.renderHash = renderHash(nOff, repo);
  // --rehash after the hand work only when the setup was current: else it would hide an open template update
  const rehash = current && waiting;
  writeFileSync(paramsFile, JSON.stringify(next, null, 2) + '\n');
  // one stage folder per repo: each --set clears the folder of the last one, so no old stages pile up
  const stageRoot = setStageRoot(repo);
  rmSync(stageRoot, { recursive: true, force: true });
  let stages = { before: null, after: null };
  if (res.mergeByHand.length) {
    stages = { before: path.join(stageRoot, 'before'), after: path.join(stageRoot, 'after') };
    mkdirSync(stages.before, { recursive: true });
    mkdirSync(stages.after, { recursive: true });
    for (const f of rBefore.filter((r) => r.status !== 'orphan')) writeFile(stages.before, f);
    for (const f of rAfter.filter((r) => r.status !== 'orphan')) writeFile(stages.after, f);
  }
  console.log(JSON.stringify({ set: pairs.map((p) => p.key), ...res, pending: ownerValues(next).map((v) => v.key),
    rehash, outdated: !current, ...stages }, null, 2));
}

/**
 * The --take and --decline modes: write the suggested values (findGaps() of suggest.mjs) of the given keys, or add
 * the keys to `pipeline.suggestDeclined`, into the answers file only; no rendered file changes and `renderHash`
 * stays, so the normal diff step shows their effect. --take refuses a key that is not a gap now, a gap with no
 * suggestion and a gap whose `needs` keys are not in the same call; --decline refuses a key outside SUGGEST_FIELDS
 * and leaves a key that is already declined as it is. It stops (exit 1) with no write on a refusal, a result that
 * checkParams() refuses or a symlinked answers file. Prints `{ take, before }` or `{ decline }` as JSON.
 */
function takeValues(repo, paramsFile, answers, keys, { decline = false, mustWrite = false } = {}) {
  const mode = decline ? '--decline' : '--take';
  if (!keys.length) die(`${mode} needs one or more keys, comma separated`);
  if (new Set(keys).size !== keys.length) die(`${mode} names a key twice`);
  const next = structuredClone(answers);
  const out = {};
  if (decline) {
    const known = SUGGEST_FIELDS.map((f) => f.key);
    for (const k of keys) if (!known.includes(k)) die(`not a value the upgrade suggests: ${k} (suggested: ${known.join(', ')})`);
    const list = Array.isArray(next.pipeline?.suggestDeclined) ? [...next.pipeline.suggestDeclined] : [];
    for (const k of keys) if (!list.includes(k)) list.push(k);
    setPath(next, 'pipeline.suggestDeclined', list);
    out.decline = keys;
  } else {
    const gaps = findGaps(answers, repo);
    out.take = {};
    out.before = {};
    for (const k of keys) {
      const g = gaps.find((x) => x.key === k);
      if (!g) die(`not a gap: ${k} (already set or declined)`);
      if (g.suggested === null) die(`no suggestion for ${k}: ${g.reason}`);
      const missing = g.needs.filter((n) => !keys.includes(n));
      if (missing.length) die(`${k} needs ${missing.join(', ')} in the same --take`);
    }
    for (const k of keys) {
      const g = gaps.find((x) => x.key === k);
      const old = getPath(answers, k);
      out.before[k] = old === undefined ? null : old;
      out.take[k] = g.suggested;
      setPath(next, k, g.suggested);
    }
  }
  const errs = checkParams(partsOff(next));
  if (errs.length) die('the values have problems:\n  - ' + errs.join('\n  - '));
  const relParams = path.relative(repo, paramsFile);
  const inside = relParams && relParams !== '..' && !relParams.startsWith('..' + path.sep) && !path.isAbsolute(relParams);
  const linked = inside ? symlinkedPath(repo, [relParams.split(path.sep).join('/')]) : (lstatSync(paramsFile).isSymbolicLink() ? paramsFile : null);
  if (linked) die(`${linked} is a symlink or lies under one: ${mode} does not write through a symlink`);
  // a decline of keys that are all declined already: nothing to write, unless main() took
  // an MCP field of the rules (MCP_FIELDS) from .claude/settings.json (mustWrite): the write saves that field
  if (mustWrite || JSON.stringify(next) !== JSON.stringify(answers)) writeFileSync(paramsFile, JSON.stringify(next, null, 2) + '\n');
  console.log(JSON.stringify(out, null, 2));
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function main(argv) {
  const opt = { apply: null, stage: null, params: null, upgrade: false, json: false, set: [] };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') opt.apply = argv[++i];
    else if (a === '--set') opt.set.push(argv[++i] ?? '');
    else if (a === '--stage') opt.stage = argv[++i];
    else if (a === '--params') opt.params = argv[++i];
    else if (a === '--upgrade') opt.upgrade = true;
    else if (a === '--reset-config') opt.resetConfig = true;
    else if (a === '--json') opt.json = true;
    else if (a === '--vars') opt.vars = true;
    else if (a === '--status') opt.status = true;
    else if (a === '--rehash') opt.rehash = true;
    else if (a === '--unused') opt.unused = true;
    else if (a === '--gaps') opt.gaps = true;
    else if (a === '--take') opt.take = argv[++i] ?? '';
    else if (a === '--decline') opt.decline = argv[++i] ?? '';
    else if (a === '--line-free') opt.lineFree = true;
    else if (a === '--tickets-only') opt.ticketsOnly = true;
    else if (a === '--wait') opt.wait = argv[++i] ?? '';
    else if (a.startsWith('--')) die('unknown option ' + a);
    else pos.push(a);
  }
  // the suggest modes write only bootstrap.json or nothing: one mode per call
  const suggestModes = [opt.take !== undefined, opt.decline !== undefined, Boolean(opt.gaps), Boolean(opt.lineFree)].filter(Boolean).length;
  if (suggestModes + (opt.set.length ? 1 : 0) > 1
    || (suggestModes && (opt.apply || opt.upgrade || opt.json || opt.status || opt.rehash || opt.unused || opt.resetConfig))) {
    die('one mode per call: --take, --decline, --set, --gaps and --line-free go alone (not with --apply, --upgrade, --json, --status, --rehash, --unused or --reset-config)');
  }
  if ((opt.wait !== undefined || opt.ticketsOnly) && !opt.lineFree) die('--wait and --tickets-only need --line-free');
  if (opt.wait !== undefined && !(/^\d+$/.test(opt.wait) && Number(opt.wait) <= 900)) die('--wait needs whole seconds from 0 to 900');
  const keyList = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
  if (opt.vars) {
    const sample = JSON.parse(readFileSync(path.join(SKILL_DIR, 'references', 'bootstrap.example.json'), 'utf8'));
    for (const [k, v] of Object.entries(buildVars(sample))) console.log(`${k}\t${typeof v === 'boolean' ? 'switch' : 'value'}`);
    return;
  }
  const repo = pos[0] ? path.resolve(pos[0]) : die('usage: render.mjs <repo> [--apply new|all|<paths>]');
  if (!existsSync(path.join(repo, '.git'))) die(`${repo} is not a git repository`);
  const paramsFile = opt.params ? path.resolve(opt.params) : path.join(repo, '.claude', 'bootstrap.json');
  if (!existsSync(paramsFile)) die(`no answers file at ${paramsFile}; run the interview first`);
  // `answers` is the file as written; `params` is what the templates render. The modes of an existing
  // setup render with a part off when its owner value is missing (partsOff()); the file never changes for it
  let answers;
  try { answers = JSON.parse(readFileSync(paramsFile, 'utf8')); } catch (e) { die(`${paramsFile}: ${e.message}`); }
  // a missing MCP field of the rules is "not answered": take the repo's current value, so no render drops it;
  // the next write of the answers saves it
  let mcpTaken = false;
  if (isAnswers(answers) && isAnswers(answers.rules)) {
    let taken;
    try { taken = mcpSettingsFromRepo(repo, answers.rules); } catch (e) { die(e.message); }
    // a bad name came from settings.json, not from the answers file: name that file
    for (const { field, key, kind } of MCP_FIELDS) {
      if (kind === 'list' && taken[field] && !taken[field].every(isMcpName)) {
        die(`.claude/settings.json: ${key} has a name that is not an MCP server name (letters, digits, ".", "_", "-"); rules.${field} takes the list from there while bootstrap.json has no such field`);
      }
    }
    Object.assign(answers.rules, taken);
    mcpTaken = Object.keys(taken).length > 0;
  }
  const lenient = opt.upgrade || opt.status || opt.rehash || opt.set.length > 0 || suggestModes > 0;
  const params = lenient ? partsOff(answers) : answers;
  const errs = checkParams(params);
  if (errs.length) die('the answers file has problems:\n  - ' + errs.join('\n  - '));
  const writeAnswers = (obj) => writeFileSync(paramsFile, JSON.stringify(obj, null, 2) + '\n');

  // an unquoted value with a space splits into a second argument: the value would be cut at the space
  if (opt.set.length && pos.length > 1) die(`--set: unexpected argument "${pos[1]}"; quote each pair: --set '<key>=<value>'`);
  if (opt.set.length) return setValues(repo, paramsFile, answers, opt.set);
  // the same for a key list: "a, b" splits at the space, and the second key would be left out with no word
  if (suggestModes && pos.length > 1) die(`unexpected argument "${pos[1]}"; give the keys as one comma list with no space: --take <key>,<key>`);
  if (opt.gaps) { console.log(JSON.stringify(findGaps(params, repo), null, 2)); return; }
  if (opt.take !== undefined) return takeValues(repo, paramsFile, answers, keyList(opt.take), { mustWrite: mcpTaken });
  if (opt.decline !== undefined) return takeValues(repo, paramsFile, answers, keyList(opt.decline), { decline: true, mustWrite: mcpTaken });
  if (opt.lineFree) {
    // exit 0 also when the machine is not free: the JSON says it
    return waitFree(process.env, { waitS: Number(opt.wait ?? 0), ticketsOnly: Boolean(opt.ticketsOnly) })
      .then((s) => console.log(JSON.stringify(s, null, 2)));
  }

  if (opt.unused) {
    const items = unusedParts(params, repo);
    if (opt.json) { console.log(JSON.stringify(items, null, 2)); return; }
    const titles = { module: 'Modules that are off', registration: 'Registrations that are off', command: 'Commands not found', setting: 'Settings left empty', plan: 'Not made by this skill (add them in a plan)' };
    let n = 0;
    for (const [g, title] of Object.entries(titles)) {
      const rows = items.filter((i) => i.group === g);
      if (!rows.length) continue;
      console.log(`${title}:`);
      for (const i of rows) console.log(`  ${++n}. ${i.key}: ${i.what}\n       to turn on: ${i.turnOn}`);
    }
    if (!n) console.log('Everything the skill can set up is in use.');
    return;
  }
  if (opt.status) {
    const counts = {};
    for (const f of plan(repo, renderAll(params, { upgrade: true, repo }))) counts[f.status] = (counts[f.status] || 0) + 1;
    console.log(JSON.stringify({ hash: renderHash(params, repo), saved: answers.renderHash || null, counts,
      pending: ownerValues(answers).map((v) => v.key) }));
    return;
  }
  if (opt.rehash) {
    // the owner already put the effect of the answers into the repo files: only the hash changes
    answers.renderHash = renderHash(params, repo);
    writeAnswers(answers);
    console.log(`renderHash ${answers.renderHash} stored in ${path.relative(repo, paramsFile) || paramsFile}`);
    return;
  }
  if (!answers.firstPlanTs && !opt.upgrade) {
    // record the timestamp once, so the preview and --apply name the first plan the same
    // (only a non-lenient mode gets here: params is the answers object itself)
    answers.firstPlanTs = params.firstPlanTs = stamp(new Date());
    writeAnswers(answers);
  }
  const rows = plan(repo, renderAll(params, { upgrade: opt.upgrade, repo }), { resetConfig: opt.resetConfig });
  // a fresh stage each time, so files of a module that was turned off do not linger
  const stage = path.resolve(opt.stage || path.join(tmpdir(), `bootstrap-${params.project.name}`));
  const marker = path.join(stage, '.bootstrap-stage');
  if (existsSync(stage) && readdirSync(stage).length && !existsSync(marker)) die(`stage folder ${stage} is not empty and is not a bootstrap stage; pick another --stage`);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  writeFileSync(marker, '');
  for (const f of rows.filter((r) => r.status !== 'orphan')) writeFile(stage, f);

  let applied = [];
  if (opt.apply) {
    const pick = opt.apply === 'new' ? rows.filter((f) => f.status === 'new' || f.status === 'merge')
      : opt.apply === 'all' ? rows.filter((f) => f.status === 'new' || f.status === 'merge' || f.status === 'changed')
      : (() => {
        const want = opt.apply.split(',').map((s) => s.trim()).filter(Boolean);
        const unknown = want.filter((w) => !rows.some((f) => f.path === w));
        if (unknown.length) die('not a rendered file: ' + unknown.join(', '));
        const orphan = want.filter((w) => rows.find((f) => f.path === w)?.status === 'orphan');
        if (orphan.length) die('an orphan file is never written: ' + orphan.join(', '));
        return rows.filter((f) => want.includes(f.path));
      })();
    for (const f of pick) writeFile(repo, f);
    applied = pick.map((f) => f.path);
    // the owner has decided about this render (files not taken are kept on purpose), so the
    // dashboard stops showing "update available" until the templates or the answers change
    // the hash of the render (parts off), the file as read (a part that is off stays asked for)
    answers.renderHash = renderHash(params, repo);
    // a retired module key has no effect any more: the apply removes it from the answers
    if (answers.modules && typeof answers.modules === 'object') {
      for (const m of Object.keys(RETIRED_MODULES)) delete answers.modules[m];
    }
    writeAnswers(answers);
  }

  const pending = ownerValues(answers);
  if (opt.json) {
    // a gap error must not break the readers of --json (upgrade-run.mjs)
    let gaps = [];
    try { gaps = findGaps(params, repo); } catch { gaps = []; }
    console.log(JSON.stringify({ repo, stage, files: rows.map(({ path: p, status, kind, note, diff, retired }) => ({ path: p, status, kind, note, diff, retired })), applied, pending, gaps }, null, 2));
    return;
  }
  // quoted: a value with a space (a command) must stay one --set argument
  for (const v of pending) console.log(`owner value missing: ${v.key}: ${v.part} (off until set: render.mjs "${repo}" --set '${v.key}=<value>')`);
  const order = { changed: 0, config: 1, orphan: 2, merge: 3, new: 4, same: 5 };
  for (const f of [...rows].sort((a, b) => order[a.status] - order[b.status] || a.path.localeCompare(b.path))) {
    console.log(`${f.status.padEnd(8)} ${f.path}${f.note ? `   (${f.note})` : ''}${applied.includes(f.path) ? '   (written)' : ''}`);
    for (const d of f.diff || []) console.log(`           ${d}`);
  }
  const count = (s) => rows.filter((f) => f.status === s).length;
  console.log(`\n${rows.length} files: ${count('new')} new, ${count('changed')} changed, ${count('config')} config, ${count('merge')} merge, ${count('orphan')} orphan, ${count('same')} same`);
  console.log(`stage: ${stage}`);
  if (!opt.apply && count('changed')) console.log(`compare one file: diff -u "${repo}/<path>" "${stage}/<path>"`);
}

// realpath: the skill is usually called through the ~/.claude/skills symlink
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
