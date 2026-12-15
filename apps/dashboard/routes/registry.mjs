import { readFileSync, readdirSync, existsSync, writeFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { safeGroup } from '../core/groups.mjs';
import { parseSubPaths } from '../features/contracts-jump/contracts-jump.mjs';

/** The server context keys used by these routes. */
export const REGISTRY_NEEDS = ['REG_FILE', 'CENTRAL', 'ENV', 'loadJson', 'expand', 'safeName', 'json'];

/** Gives registry routes and shared helpers. */
export function registryRoutes(ctx) {
  const { REG_FILE, CENTRAL, ENV, loadJson, expand, safeName, json } = ctx;
// ---------- registry ----------

const loadRegistry = () => {
  const reg = loadJson(REG_FILE, null);
  return reg && Array.isArray(reg.projects) ? reg.projects : [];
};
const saveRegistry = (projs) =>
  writeFileSync(REG_FILE, JSON.stringify({ projects: projs }, null, 2) + '\n');

const issuesCache = {};
const issuesUrlFor = (root) => {
  if (!(root in issuesCache)) {
    try {
      const out = execFileSync('git', ['-C', root, 'remote', 'get-url', 'origin'],
        { timeout: 5000 }).toString();
      const m = out.trim().match(/github\.com[:/]([^/]+\/[^/\s]+?)(?:\.git)?$/);
      issuesCache[root] = m ? `https://github.com/${m[1]}/issues/` : '';
    } catch { issuesCache[root] = ''; }
  }
  return issuesCache[root];
};

// resolve one registry entry into full per-project config (paths, flavor, state files)
const resolveProject = (p) => {
  const root = expand(p.root);
  const plansDir = expand(p.plansDir) || path.join(root, '.plans');
  const stateDir = path.join(CENTRAL, 'state', p.name);
  const autoRunsDir = path.join(plansDir, 'auto-runs');
  const pipeSummaries = path.join(autoRunsDir, 'plan-summaries.json');
  const launcherScript = path.join(root, '.claude/scripts/auto-pipeline.sh');
  return {
    name: p.name, client: p.client || 'Default', root, plansDir,
    color: /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? p.color : '', short: p.short ? String(p.short).slice(0, 12) : '',
    group: safeGroup(p.group) ? p.group.toLowerCase() : '',
    mute: p.mute === true,
    watchSubmodules: parseSubPaths(p.watchSubmodules).paths,
    autoUpdatePrs: p.autoUpdatePrs !== false,
    testWorkers: p.testWorkers === true,
    launchers: Array.isArray(p.launchers) ? p.launchers : [],
    hasPipeline: existsSync(launcherScript), launcherScript,
    hasLanes: existsSync(path.join(root, '.claude/scripts/plan-lanes.mjs')),
    worktrees: path.join(path.dirname(root), 'worktrees', path.basename(root)),
    legacyWorktrees: path.join(path.dirname(root), 'worktrees'),
    doneDir: expand(p.doneDir) || path.join(plansDir, 'done'),
    validDir: path.join(plansDir, '.validations'),
    autoRunsDir,
    metaFile: path.join(stateDir, 'plan-meta.json'),
    summaryFile: existsSync(pipeSummaries) ? pipeSummaries : path.join(stateDir, 'plan-summaries.json'),
    summaryStyleFile: path.join(stateDir, 'summary-style.json'),
    stateDir,
    logsDir: path.join(CENTRAL, 'logs', p.name),
    runsFile: path.join(stateDir, 'runs.json'),
    issuesUrl: issuesUrlFor(root),
  };
};
// Pipeline modes. A script that handles `--describe)` prints its own modes as JSON:
//   { "default": "pr", "modes": [ { "id": "verify", "flag": "--stop-at-verify", "label": "..." }, ... ] }
// `id` is what the report's `**Mode**:` line holds, `flag` what launch and resume pass.
// `default` (optional) is the mode a new plan starts on; without it, the first mode.
// Without it, the two modes every auto-pipeline.sh has. The script is only run when its
// text has the case, so a script that would read --describe as a plan file never sees it.
const DEFAULT_MODES = [
  { id: 'verify', flag: '--stop-at-verify', label: 'stop at verify — I review by hand', default: true },
  { id: 'commit', flag: '--full', label: 'full — through local commit' },
];
const modesCache = {}; // script path -> { key: mtime, modes }
const pipelineModes = (proj) => {
  if (!proj.hasPipeline) return [];
  let key;
  try { key = statSync(proj.launcherScript).mtimeMs; } catch { return DEFAULT_MODES; }
  const hit = modesCache[proj.launcherScript];
  if (hit && hit.key === key) return hit.modes;
  let modes = DEFAULT_MODES;
  try {
    if (/^\s*--describe\)/m.test(readFileSync(proj.launcherScript, 'utf8'))) {
      const out = execFileSync('bash', [proj.launcherScript, '--describe'],
        { cwd: proj.root, env: ENV, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
      const spec = JSON.parse(out);
      const list = (spec.modes || []).filter((m) => m && safeName(m.id)
        && /^--[a-z0-9-]+$/.test(m.flag || '') && typeof m.label === 'string');
      const def = list.some((m) => m.id === spec.default) ? spec.default : list[0]?.id;
      if (list.length) modes = list.map(({ id, flag, label }) =>
        ({ id, flag, label: label.slice(0, 80), ...(id === def ? { default: true } : {}) }));
    }
  } catch (e) { console.log(`--describe failed for ${proj.name}: ${e.message || e}`); }
  modesCache[proj.launcherScript] = { key, modes };
  return modes;
};
const allProjects = () => loadRegistry().map(resolveProject);
const projByName = (name) => allProjects().find((p) => p.name === name);

// launcher discovery for the setup dialog: the repo's skills and scripts
const discover = (proj) => {
  // each option ships with a one-line description scraped from its own docs,
  // so the setup dialog can explain what the user is picking
  const skillDesc = (d) => {
    try {
      const raw = readFileSync(path.join(proj.root, '.claude/skills', d, 'SKILL.md'), 'utf8').slice(0, 2000);
      const m = raw.match(/^description:\s*(.+)$/m);
      return m ? m[1].trim().replace(/^["']|["']$/g, '').slice(0, 180) : '';
    } catch { return ''; }
  };
  const scriptDesc = (f) => {
    try {
      const lines = readFileSync(path.join(proj.root, '.claude/scripts', f), 'utf8').split('\n').slice(0, 12);
      for (const l of lines) {
        if (l.startsWith('#!')) continue;
        const m = l.match(/^\s*(?:#|\/\/)\s*(.+)$/);
        if (m && m[1].trim()) return m[1].trim().slice(0, 180);
      }
      return '';
    } catch { return ''; }
  };
  const skills = [];
  try {
    for (const d of readdirSync(path.join(proj.root, '.claude/skills')).sort())
      if (existsSync(path.join(proj.root, '.claude/skills', d, 'SKILL.md')))
        skills.push({ name: d, desc: skillDesc(d) });
  } catch {}
  const scripts = [];
  try {
    for (const f of readdirSync(path.join(proj.root, '.claude/scripts')).sort())
      if (/\.(sh|mjs|js)$/.test(f)) scripts.push({ name: f, desc: scriptDesc(f) });
  } catch {}
  return { skills, scripts, hasPipeline: proj.hasPipeline };
};
const saveLaunchers = (name, launchers) => {
  const reg = loadRegistry();
  const entry = reg.find((p) => p.name === name);
  if (!entry) return { ok: false, output: 'Unknown project.' };
  entry.launchers = launchers
    .filter((l) => l && typeof l.cmd === 'string' && l.cmd.trim())
    .map((l) => ({ label: String(l.label || '').slice(0, 60), cmd: String(l.cmd).slice(0, 2000) }))
    .slice(0, 12);
  saveRegistry(reg);
  return { ok: true };
};
/** The most project names that one POST /api/mute takes; the page (MUTE_MAX in main.js) sends larger groups in parts. */
const MUTE_MAX = 100;
/**
 * Sets `mute: true` (when `on`) or removes `mute` on each registry entry named in `names`, and saves the registry.
 * The read and the write have no await between them, so two requests do not mix.
 */
const saveMute = (names, on) => {
  const reg = loadRegistry();
  const set = new Set(names);
  for (const entry of reg) {
    if (!set.has(entry.name)) continue;
    if (on) entry.mute = true;
    else delete entry.mute;
  }
  saveRegistry(reg);
};

// one registry entry as the settings panel and onboarding submit it → stored shape
const cleanEntry = (e) => {
  if (!e || !safeName(e.name) || !e.root || typeof e.root !== 'string')
    return { warning: 'Skipped an entry with a missing/invalid name or root.' };
  const entry = {
    name: e.name,
    client: String(e.client || 'Default').slice(0, 40),
    root: String(e.root).slice(0, 500),
    launchers: Array.isArray(e.launchers) ? e.launchers : [],
  };
  if (e.plansDir && String(e.plansDir).trim()) entry.plansDir = String(e.plansDir).slice(0, 500);
  if (e.doneDir && String(e.doneDir).trim()) entry.doneDir = String(e.doneDir).slice(0, 500);
  // optional look: a CSS hex color and a short tag; without them the dashboard picks both
  if (/^#[0-9a-f]{3,8}$/i.test(e.color || '')) entry.color = e.color;
  if (e.short && String(e.short).trim()) entry.short = String(e.short).trim().slice(0, 12);
  // optional group: repos that share work get one ledger; lower case, because it is also a folder name
  const g = String(e.group || '').trim().toLowerCase();
  if (safeGroup(g)) entry.group = g;
  // optional: false turns off the PR update after a merge (on by default)
  if (e.autoUpdatePrs === false) entry.autoUpdatePrs = false;
  // optional: true lets a waiting test part of this project run on a test worker (docs/plans-dashboard.md, "Test workers")
  if (e.testWorkers === true) entry.testWorkers = true;
  let warning;
  if (!existsSync(expand(entry.root)))
    warning = entry.name + ': root does not exist: ' + entry.root;
  else if (entry.plansDir && !existsSync(expand(entry.plansDir)))
    warning = entry.name + ': plansDir does not exist: ' + entry.plansDir;
  // a typed group that is not a good name is not kept: say so, else "Settings saved" hides the loss
  if (g && !entry.group)
    warning = (warning ? warning + '\n' : '') + entry.name + ': group not kept (use 1 to 40 of A-Z a-z 0-9 . _ -): ' + g.slice(0, 60);
  // optional watched submodules (docs/plans-dashboard.md, "Contracts jump"): bad paths are dropped with a warning
  const ws = parseSubPaths(e.watchSubmodules);
  if (ws.paths.length) entry.watchSubmodules = ws.paths;
  if (ws.dropped.length)
    warning = (warning ? warning + '\n' : '') + entry.name + ': submodule path not kept: ' + ws.dropped.join(', ').slice(0, 120);
  return { entry, warning };
};


const mutedNow = (name) => loadRegistry().some((e) => e.name === name && e.mute === true);

  const routes = [
  { method: 'GET', path: '/api/registry', handler: async ({ res }) =>
    json(res, 200, loadRegistry().map((e) => ({
      ...e, _hasPipeline: resolveProject(e).hasPipeline,
    }))) },
  { method: '*', path: '/api/discover', handler: async ({ res, getProj }) => {
    const proj = getProj();
    if (!proj) return json(res, 400, { error: 'bad project' });
    return json(res, 200, discover(proj));
  } },
  { method: 'POST', path: '/api/registry', handler: async ({ res, b }) => {
    if (!Array.isArray(b.projects)) return json(res, 400, { error: 'bad registry' });
    const seen = new Set(); const cleaned = []; const warnings = [];
    const was = new Map(loadRegistry().map((e) => [e.name, e]));
    for (const e of b.projects) {
      const { entry, warning } = cleanEntry(e);
      if (!entry) { warnings.push(warning); continue; }
      // the mute changes only through POST /api/mute, so a Settings panel opened before a bell click does not undo it
      if (was.get(e._orig || e.name)?.mute === true) entry.mute = true;
      if (seen.has(entry.name)) { warnings.push('Duplicate name skipped: ' + entry.name); continue; }
      seen.add(entry.name);
      if (warning) warnings.push(warning);
      cleaned.push(entry);
    }
    saveRegistry(cleaned);
    return json(res, 200, { ok: true, warnings,
      output: warnings.length ? warnings.join('\n') : 'Settings saved — ' + cleaned.length + ' project(s).' });
  } },
  { method: 'POST', path: '/api/launchers', handler: async ({ res, b, proj }) => {
    if (!proj) return json(res, 400, { error: 'bad project' });
    return json(res, 200, saveLaunchers(proj.name, Array.isArray(b.launchers) ? b.launchers : []));
  } },
  // the 🔔 of the project picker: changes only the `mute` key of the named registry entries
  { method: 'POST', path: '/api/mute', handler: async ({ res, b }) => {
    const names = b.projects, known = new Set(loadRegistry().map((e) => e.name));
    if (!(Array.isArray(names) && names.length >= 1 && names.length <= MUTE_MAX
      && names.every((n) => typeof n === 'string' && safeName(n) && known.has(n)) && typeof b.mute === 'boolean'))
      return json(res, 400, { error: 'bad mute' });
    saveMute(names, b.mute);
    return json(res, 200, { ok: true });
  } },
  ];
  return { routes, loadRegistry, saveRegistry, issuesUrlFor, resolveProject, pipelineModes, allProjects, projByName, cleanEntry, mutedNow };
}
