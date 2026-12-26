import path from 'node:path';
import { readdirSync, mkdirSync, writeFileSync, statSync, readFileSync, openSync, fstatSync, readSync, closeSync } from 'node:fs';
import { runLimit, runLimitStop } from '../../core/watch.mjs';
import { lastDenial } from '../../core/blocked.mjs';
import { settled, fileStamp } from '../../core/row-memory.mjs';
import { reportLane } from '../fast-lane/fast-lane.mjs';
import { openedTickets } from '../conductor/conductor.mjs';
import { runMinutes, planUsage } from '../../insights.mjs';

export const PROJECT_PLANS_NEEDS = ['loadJson'];

export function projectPlansRoutes(ctx) {
const planFiles = (proj) => {
  try { return readdirSync(proj.plansDir).filter((f) => f.endsWith('.md')).sort(); }
  catch { return []; }
};
const doneFiles = (proj) => {
  try { return readdirSync(proj.doneDir).filter((f) => f.endsWith('.md')).sort(); }
  catch { return []; }
};
const loadMeta = (proj) => { const { loadJson } = ctx; return loadJson(proj.metaFile); };
const saveMeta = (proj, m) => {
  mkdirSync(path.dirname(proj.metaFile), { recursive: true });
  writeFileSync(proj.metaFile, JSON.stringify(m, null, 2) + '\n');
};
const loadSummaries = (proj) => { const { loadJson } = ctx; return loadJson(proj.summaryFile); };
// slug -> SUMMARY_STYLE the summary was written with. Kept apart from plan-summaries.json
// (which can live in the project repo) so that file stays a plain slug -> text map.
const loadSummaryStyles = (proj) => { const { loadJson } = ctx; return loadJson(proj.summaryStyleFile); };
const saveSummaries = (proj, s) => {
  mkdirSync(path.dirname(proj.summaryFile), { recursive: true });
  writeFileSync(proj.summaryFile, JSON.stringify(s, null, 2));
};

const planTitle = (content) => {
  const m = content.match(/^#\s*(?:Plan:\s*)?(.+)$/m);
  return m ? m[1].trim() : null;
};
// A plan may name its branch ("- **Branch**: fix/case-overview") when its PR is not on the
// pipeline's auto/<slug>, for example a PR opened before the plan was written. Such a plan
// gets that branch's PR and the worktree on that branch.
const planBranch = (content) => {
  const m = content.match(/^\s*[-*]\s*\*\*Branch\*\*:\s*`?([\w./-]+)`?\s*$/m);
  return m ? m[1] : null;
};
// The base branch a plan names ("- **Base**: main"). A value that starts with "-" does not
// match, so it can never reach `git fetch` as an option.
const planBase = (content) => {
  const m = content.match(/^\s*[-*]\s*\*\*Base\*\*:\s*`?([\w./][\w./-]*)`?\s*$/m);
  return m ? m[1] : null;
};
// root -> { slug: branch named in the plan }. listPlans() fills its own map and puts it here only at its end,
// so two builds that overlap never read a map that the other build has only started.
const planBranches = {};
// the branch a plan names, when it is not the pipeline's own auto/<slug>
const ownBranch = (proj, slug, map = planBranches[proj.root] || {}) => {
  const b = map[slug];
  return b && b !== 'auto/' + slug ? b : null;
};
// Counts the rounds of a plan that have at least one validator report, with the new
// (`validation-claude`, `validation-codex`) and old (`validation`, `codex-raw`) names.
// A report name belongs to one plan only, so no list of plans is needed.
// An empty report (only blank lines, for example a Codex run that stopped early) does not count.
// The folder is read once for each change of its mtime, and each report once for each change of its mtime or size
// (only after the mtime is settled; before that, each build reads them again, the folder once per build).
const VALIDATOR_REPORT = /^(?:validation-claude|validation-codex|validation|codex-raw)-(\d+)\.md$/;
// goes up at the start of each listPlans(): a folder index that is not settled holds for that pass only
let indexPass = 0;
// file path -> { key: 'mtimeMs:size', text }; the same pattern as sessionIdCache
const textCache = new Map();
const hasText = (file) => {
  try {
    const st = statSync(file);
    const key = st.mtimeMs + ':' + st.size;
    const hit = textCache.get(file);
    if (hit && hit.key === key) return hit.text;
    const text = readFileSync(file, 'utf8').trim() !== '';
    if (settled(st.mtimeMs)) textCache.set(file, { key, text });
    else textCache.delete(file);
    return text;
  } catch { return false; }
};
// folder path -> { mtime, bySlug: Map(slug -> [{ file, round }]) }
const validIndexes = new Map();
/**
 * Gives the validator reports of a project, grouped by the plan slug that owns them.
 * It reads the folder again only when the folder mtime changes. A missing folder gives an empty Map.
 */
const validationIndex = (proj) => {
  const dir = proj.validDir;
  let st;
  try { st = statSync(dir); } catch {
    // only a folder that had an index can have cached files: no scan of the cache for each plan of a project with no folder
    if (validIndexes.delete(dir)) for (const f of textCache.keys()) if (path.dirname(f) === dir) textCache.delete(f);
    return new Map();
  }
  const hit = validIndexes.get(dir);
  // a settled index holds until the folder changes; one that is not settled holds for the rest of this
  // listPlans() pass only (validationIndex runs once for each plan), so the next pass reads the folder again
  if (hit && hit.mtime === st.mtimeMs && (hit.settled || hit.pass === indexPass)) return hit.bySlug;
  let names;
  try { names = readdirSync(dir); } catch { return new Map(); }
  const bySlug = new Map();
  for (const f of names) {
    for (let i = f.indexOf('-', 1); i > 0; i = f.indexOf('-', i + 1)) {
      const m = f.slice(i + 1).match(VALIDATOR_REPORT);
      if (!m) continue;
      const slug = f.slice(0, i);
      if (!bySlug.has(slug)) bySlug.set(slug, []);
      bySlug.get(slug).push({ file: f, round: m[1] });
    }
  }
  const present = new Set(names);
  for (const f of textCache.keys()) if (path.dirname(f) === dir && !present.has(path.basename(f))) textCache.delete(f);
  validIndexes.set(dir, { mtime: st.mtimeMs, bySlug, settled: settled(st.mtimeMs), pass: indexPass });
  return bySlug;
};
const validationRounds = (proj, slug) => {
  const rounds = new Set();
  for (const { file, round } of validationIndex(proj).get(slug) || []) {
    if (!rounds.has(round) && hasText(path.join(proj.validDir, file))) rounds.add(round);
  }
  return rounds.size;
};
/**
 * Gives the newest modify time (ms) of the validator reports of plan `slug` that have no text yet, or null when there is
 * none. A new empty report tells that a validator still writes it.
 */
const emptyReportAt = (proj, slug) => {
  let at = null;
  for (const { file } of validationIndex(proj).get(slug) || []) {
    const full = path.join(proj.validDir, file);
    if (hasText(full)) continue;
    const mtimeMs = fileStamp(full)?.mtimeMs;
    if (mtimeMs != null && (at == null || mtimeMs > at)) at = mtimeMs;
  }
  return at;
};

// Where a run stands, for the strips and buttons: 'running' | 'needs-you' | 'failed'.
// A report that has no `**Outcome**:` line is judged by its status words.
const OUTCOMES = ['running', 'needs-you', 'failed'];
const outcomeOf = (status) =>
  /^(VERIFIED|REVIEWED|COMMITTED|FINISHED|PR OPEN)/i.test(status) ? 'needs-you'
  : /^(BLOCKED|FAILED|ENDED)/i.test(status) ? 'failed' : 'running';

// The run-report lines both flavors read: `## Status:`, `- **Outcome**:`, `- **Mode**:`
// and `- **Link**: <label> | <url>` (one button each in the strip and the plan view).
// Missing lines come back as null / [].
const parseReport = (content) => {
  const outcome = ((content.match(/^- \*\*Outcome\*\*:\s*(\S+)/m) || [])[1] || '').toLowerCase();
  return {
    status: ((content.match(/^## Status:\s*(.+)$/m) || [])[1] || '').trim() || null,
    outcome: OUTCOMES.includes(outcome) ? outcome : null,
    mode: (content.match(/^- \*\*Mode\*\*:\s*([\w-]+)/m) || [])[1] || null,
    // the lane the run took (features/fast-lane/fast-lane.mjs): the launcher writes it, and a guard fall back rewrites it
    lane: reportLane(content),
    links: [...content.matchAll(/^- \*\*Link\*\*:\s*(.+?)\s*\|\s*(https?:\/\/\S+)\s*$/gm)]
      .map((m) => ({ label: m[1].slice(0, 40), url: m[2] })).slice(0, 5),
  };
};

/**
 * Gives the start of the last pipeline session of a run report as an ISO time, or null.
 * The last "pipeline session started" line wins (a relaunch adds one); else the `**Launched**` line.
 * auto-pipeline.sh writes local time (`date '+%Y-%m-%d %H:%M:%S'`), so the time is read as local time.
 */
const reportStartedAt = (content) => {
  const at = [...content.matchAll(/^- (20\d\d-\d\d-\d\d \d\d:\d\d:\d\d) — pipeline session started/gm)].at(-1)?.[1]
    || (content.match(/^- \*\*Launched\*\*:\s*(20\d\d-\d\d-\d\d \d\d:\d\d:\d\d)/m) || [])[1];
  const t = at ? new Date(at.replace(' ', 'T')) : null;
  return t && !isNaN(t) ? t.toISOString() : null;
};
// The phases of a pipeline run per mode, and the status that closes each one
// (the status chain of skill-auto-pipeline: RUNNING → IMPLEMENTED → TESTED → VERIFIED → DOCUMENTED → …).
const PHASES_OF_MODE = {
  verify: ['Implement', 'Test', 'Verify'],
  commit: ['Implement', 'Test', 'Verify', 'Document', 'Commit'],
  pr: ['Implement', 'Test', 'Verify', 'Document', 'Ship'],
};
const PHASE_DONE_STATUS = ['IMPLEMENTED', 'TESTED', 'VERIFIED', 'DOCUMENTED'];
/**
 * Gives the phase a pipeline run is in: { name, n, of } (n counts from 1), from its report.
 * The status names the last phase that ended. A resumed run sets the status back to RUNNING,
 * so a later "<Phase> starts" line of the timeline wins over it.
 */
const reportPhase = (content, status, mode) => {
  const names = PHASES_OF_MODE[mode] || PHASES_OF_MODE.pr;
  // the finish step (skill-6-finish) runs after the PR is open and sets the status back to RUNNING
  if (/^- .*\bfinish part \d/m.test(content)) return { name: 'Finish', n: names.length, of: names.length };
  const doneAt = (s) => PHASE_DONE_STATUS.findIndex((w) => new RegExp('^' + w + '\\b').test(s)) + 1;
  let i = doneAt(status);
  // a resume sets the status back to RUNNING, so the furthest "status <X>" line of the timeline counts too
  for (const m of content.matchAll(/^- .*\bstatus ([A-Z][A-Z ]*[A-Z])\b/gm)) i = Math.max(i, /^PR OPEN/.test(m[1]) ? names.length - 1 : doneAt(m[1]));
  const said = [...content.matchAll(new RegExp('^- .*\\b(' + names.join('|') + ') starts', 'gm'))].at(-1);
  if (said) i = Math.max(i, names.indexOf(said[1]));
  i = Math.min(i, names.length - 1);
  return { name: names[i], n: i + 1, of: names.length };
};
// the last LOG_TAIL bytes of a run log, or '' when there is no log
const LOG_TAIL = 256 * 1024;
const logTail = (f) => {
  let fd;
  try {
    fd = openSync(f, 'r');
    const size = fstatSync(fd).size, len = Math.min(size, LOG_TAIL), buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    return buf.toString('utf8');
  } catch { return ''; } finally { if (fd !== undefined) closeSync(fd); }
};
// log path -> { sig, report, value, stop, denial }: a failed run's log is read again only when its size or time or the report changed
const limitMemo = new Map();
/**
 * Gives `{ value, stop, denial }` of a run: `value` is the usage limit note (runLimit() of core/watch.mjs) or null, `stop`
 * is the Claude limit stop (runLimitStop() of core/watch.mjs, plus `stoppedAt`: the log's modify time in ms, null with no
 * log) or null, and `denial` is the last permission denial of the last Claude session (lastDenial() of core/blocked.mjs,
 * for example `Bash: git`) or null. The log tail is read only for a failed run, and the result is kept while the log
 * (path, size, modify time) and the report text stay the same. A run that is not failed gives `stop: null, denial: null`.
 */
const runLimitOf = (logFile, content, outcome) => {
  if (outcome !== 'failed') return { value: runLimit({ report: content, logTail: '', outcome }), stop: null, denial: null };
  let sig = '-';
  let stoppedAt = null;
  try { const s = statSync(logFile); sig = s.size + ':' + s.mtimeMs; stoppedAt = s.mtimeMs; } catch {}
  const hit = limitMemo.get(logFile);
  if (hit && hit.sig === sig && hit.report === content) return { value: hit.value, stop: hit.stop, denial: hit.denial };
  const tail = sig === '-' ? '' : logTail(logFile);
  const value = runLimit({ report: content, logTail: tail, outcome });
  const s = runLimitStop({ logTail: tail, outcome });
  const stop = s ? { ...s, stoppedAt } : null;
  const denial = lastDenial(tail);
  if (limitMemo.size >= 500) limitMemo.clear();
  limitMemo.set(logFile, { sig, report: content, value, stop, denial });
  return { value, stop, denial };
};
// report path -> { key, content, r, status, outcome, lastEvent, startedAt, phase, finishDone, opened }
const reportCache = new Map();
/**
 * Gives the parsed parts of the run report `file` that come from its text only, or null when it is missing. It reads the
 * file again only when its stamp changes (and only after the mtime is settled). The caller must not change the result.
 */
const reportFacts = (file) => {
  const stamp = fileStamp(file);
  if (!stamp) { reportCache.delete(file); return null; }
  const hit = reportCache.get(file);
  if (hit && hit.key === stamp.key) return hit;
  const content = readFileSync(file, 'utf8');
  const r = parseReport(content);
  const status = r.status || 'unknown';
  const timeline = [...content.matchAll(/^- (20\d\d[^\n]+)$/gm)].map((m) => m[1]);
  // the launcher writes Outcome only after its own sessions; a chat that later fixes
  // the run moves the status on (e.g. to "PR OPEN") and leaves a stale "failed" behind
  const stale = r.outcome === 'failed' && outcomeOf(status) !== 'failed';
  const facts = { key: stamp.key, content, r, status, outcome: !stale && r.outcome || outcomeOf(status),
    lastEvent: timeline.at(-1) || '', startedAt: reportStartedAt(content), phase: reportPhase(content, status, r.mode),
    finishDone: timeline.some((l) => /\bfinish part 4: done\b/.test(l)), opened: openedTickets(content) };
  if (settled(stamp.mtimeMs)) {
    if (reportCache.size >= 500) reportCache.clear();
    reportCache.set(file, facts);
  } else reportCache.delete(file);
  return facts;
};
// pipeline flavor: report lives in <plansDir>/auto-runs/<slug>.md
/**
 * Gives the run of plan `slug` of `proj` from its run report, or null when the plan has no report. `finishDone` is true
 * when the Timeline has the line `finish part 4: done` (the finish step of a "to PR" run ended: the PR body is final).
 * The run also has three fields that are not enumerable, so `/api/state` does not send them: `content` (the report
 * text), `denial` (the last permission denial of a failed run, see runLimitOf()) and `reportOutcome` (the report's own
 * Outcome line, or null). The plan row reads them to find a blocked run (core/blocked.mjs).
 * Each call gives a new run object, so a caller can change it (markBlocked() of routes/project-runs.mjs does).
 */
const pipelineRunInfo = (proj, slug) => {
  const facts = reportFacts(path.join(proj.autoRunsDir, slug + '.md'));
  if (!facts) return null;
  const { content, r, status, outcome, lastEvent, startedAt, phase, finishDone, opened } = facts;
  const lim = runLimitOf(path.join(proj.autoRunsDir, slug + '.log'), content, outcome);
  const run = { ...r, links: r.links.map((l) => ({ ...l })), status, lastEvent, startedAt,
    phase: { ...phase }, outcome, finishDone,
    limit: lim.value, limitStop: lim.stop,
    opened: [...opened], minutes: runMinutes(proj.name + '/' + slug), usage: planUsage(proj.name + '/' + slug) };
  for (const [k, value] of [['content', content], ['denial', lim.denial], ['reportOutcome', r.outcome]])
    Object.defineProperty(run, k, { value, enumerable: false, writable: true, configurable: true });
  return run;
};
  return { routes: [], planFiles, doneFiles, loadMeta, saveMeta, loadSummaries, loadSummaryStyles, saveSummaries, planTitle, planBranch, planBase, ownBranch, validationIndex, validationRounds, emptyReportAt, outcomeOf, parseReport, pipelineRunInfo, planBranches, textCache, validIndexes, get indexPass() { return indexPass; }, set indexPass(value) { indexPass = value; } };
}
