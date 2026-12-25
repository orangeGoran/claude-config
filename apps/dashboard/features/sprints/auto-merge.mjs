// The pure rules of the merge setting of a sprint (docs/plans-dashboard.md, "The merge setting of a sprint"): which PRs
// are candidates, and the reasons that hold a PR. No file, network or clock access, and no feature import: the server
// part (./auto-merge-sync.mjs) gives the reader functions in. Each hold function gives a reason text, or null.
import { sprintBranchName } from './sprints.mjs';

/** The fields of `gh pr view --json` that parsePrView() needs. */
export const PR_VIEW_FIELDS = 'number,url,title,body,state,isDraft,isCrossRepository,baseRefName,headRefName,headRefOid,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup';

const lower = (s) => String(s ?? '').toLowerCase();

/**
 * Tells if the dashboard may merge PRs into the branch of the sprint `s` (a loadSprints() item): the sprint is active,
 * has no errors and has a branch, and that branch is not the project base `base`. An unknown base gives false.
 */
export function sprintOk(s, base) {
  const sp = s && s.sprint;
  return !!sp && sp.status === 'active' && Array.isArray(sp.errors) && !sp.errors.length && sp.kind === 'long'
    && typeof base === 'string' && !!base && sprintBranchName(s.name) !== base;
}

/**
 * Gives the PRs that the PR list lets through. `projects` are the /api/state project objects of the group, `sprints` the
 * loadSprints() list, `repoOf(issuesUrl)` gives `owner/repo` or null, and `baseOf(project)` gives the project base.
 * The plan names a sprint with sprintOk(), its run is not live and has the status `PR OPEN`, and its PR is open. A PR
 * whose finish step is not done stays in the list: localHold() gives that reason.
 * Gives `[{ key: '<repo>#<n>', repo, number, url, sprint, project, plan, finishDone }]`.
 */
export function mergeCandidates(projects, sprints, repoOf, baseOf) {
  const out = [];
  for (const proj of projects || []) {
    const repo = repoOf(proj && proj.issuesUrl);
    if (!repo) continue;
    const base = baseOf(proj);
    const ok = new Set((sprints || []).filter((s) => sprintOk(s, base)).map((s) => s.name));
    for (const p of proj.plans || []) {
      if (!p || !p.sprint || !ok.has(p.sprint) || p.live) continue;
      if (!p.run || !/^PR OPEN/.test(String(p.run.status || ''))) continue;
      if (!p.pr || p.pr.state !== 'OPEN' || !Number.isInteger(p.pr.number)) continue;
      out.push({ key: repo + '#' + p.pr.number, repo, number: p.pr.number, url: p.pr.url || null,
        sprint: p.sprint, project: proj.name, plan: p.slug, finishDone: !!p.run.finishDone });
    }
  }
  return out;
}

const URL_RE = /^https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/(?:issues|pull)\/\d+(?:#[\w-]+)?/i;
/** The result of a PO question that has no ticket (`/skill-6-finish` writes it). */
const IN_BODY = 'in the PR body (no ticket)';

/**
 * Gives the `q<n>` lines of the `## Finish` section of the run report as `[{ id, result }]`. The result is only the text
 * after the last ` | `: the question text can hold a URL or a ` | ` too.
 */
const finishQuestions = (report) => {
  const out = [];
  let inside = false;
  for (const raw of String(report || '').split('\n')) {
    const l = raw.trimEnd();
    if (/^## /.test(l)) { inside = /^## Finish$/.test(l); continue; }
    const m = inside && l.match(/^- (q\d+):(.*)$/);
    if (!m) continue;
    const at = m[2].lastIndexOf(' | ');
    out.push({ id: m[1], result: at < 0 ? '' : m[2].slice(at + 3).trim() });
  }
  return out;
};

/** Gives the GitHub URLs of the PO questions in the `## Finish` section of the run report. */
export function questionUrls(report) {
  return finishQuestions(report).map((q) => (q.result.match(URL_RE) || [])[0]).filter(Boolean);
}

/**
 * Gives the reason that the local files hold the PR, or null. `report` and `planText` are file texts, `finishDone` and
 * `fast` tell if the finish step is done and if the run is a fast run (which has no finish step), and `readers` is
 * `{ ownerQuestions, poQuestions }`.
 */
export function localHold({ finishDone, fast, report, planText, readers }) {
  if (!report) return 'the run report cannot be read';
  if (typeof planText !== 'string') return 'the plan cannot be read';
  if (!finishDone && !fast) return 'the finish step of the run is not done';
  if (readers.ownerQuestions(planText).length) return 'the plan has an open question for the owner';
  if (readers.poQuestions(planText).length) return 'the plan has an open question for the PO';
  for (const q of finishQuestions(report)) {
    if (q.result === IN_BODY) return 'a PO question is only in the PR: merge it yourself';
    if (!URL_RE.test(q.result)) return 'the PO question ' + q.id + ' is not on GitHub';
  }
  return null;
}

/**
 * Gives the reason that a PO question holds the PR of `plan` in `project`, or null. `state` is the questionsState()
 * answer, `reads` all tickets of the project (ticketsToRead()), `limit` how many of them questionsState() reads,
 * `lists` the ticket cache (`ctx.questionLists`), `urls` the questionUrls() of the report, and `since` the least time
 * (ms) of a good read. A ticket that is not known holds. A plan with no ticket and no question URL passes.
 */
export function questionHold({ project, plan, state, reads, limit, lists, urls, since }) {
  const items = (state && state.items) || [];
  const mine = (reads || []).map((t, i) => ({ t, i })).filter(({ t }) => (t.slugs || []).includes(plan));
  for (const { t, i } of mine) {
    if (i >= limit) return 'the questions of ticket ' + t.key + ' are not read: the project has too many tickets';
    const c = (lists || {})[t.key];
    if (!c || !(c.at > 0) || c.error) return 'cannot read the questions of ticket ' + t.key;
    if (c.at < since) return 'waits for a new read of the questions of ticket ' + t.key;
    if (c.noSubs || c.held) return 'the questions of ticket ' + t.key + ' are not known';
  }
  const open = items.filter((q) => q.project === project && q.plan === plan && (q.state === 'open' || q.state === 'unclear'));
  if (open.length) return open.length === 1 ? 'a PO question is open' : open.length + ' PO questions are open';
  const known = new Map(items.filter((q) => q.url).map((q) => [lower(q.url), q]));
  for (const u of urls || []) {
    const q = known.get(lower(u));
    if (!q) return 'a PO question of the run report is not known: ' + u;
    if (q.state === 'open' || q.state === 'unclear') return 'a PO question is open';
  }
  return null;
}

/**
 * Reads the output `out` of `gh pr view <n> --json PR_VIEW_FIELDS`. Gives the PR object, or null when the text is not
 * JSON, a field is missing or has a wrong type, or `url` is not the PR `number` of `repo`.
 */
export function parsePrView(out, repo) {
  let pr;
  try { pr = JSON.parse(out); } catch { return null; }
  if (!pr || typeof pr !== 'object' || Array.isArray(pr)) return null;
  for (const k of ['url', 'title', 'body', 'state', 'baseRefName', 'headRefName', 'headRefOid', 'mergeable', 'mergeStateStatus'])
    if (typeof pr[k] !== 'string') return null;
  if (!Number.isInteger(pr.number) || typeof pr.isDraft !== 'boolean' || typeof pr.isCrossRepository !== 'boolean') return null;
  // gh gives an empty text for a PR with no review decision; GitHub's own value is null
  if (pr.reviewDecision !== null && typeof pr.reviewDecision !== 'string') return null;
  if (pr.statusCheckRollup !== null && !Array.isArray(pr.statusCheckRollup)) return null;
  if (lower(pr.url) !== lower('https://github.com/' + repo + '/pull/' + pr.number)) return null;
  return pr;
}

const RUNNING = new Set(['QUEUED', 'IN_PROGRESS', 'WAITING', 'PENDING', 'REQUESTED', 'EXPECTED']);
const WORSE = { success: 0, skipped: 1, running: 2, failed: 3 };

/** Gives `success`, `skipped`, `running` or `failed` for one entry of statusCheckRollup; an unknown state is `failed`. */
const checkResult = (c) => {
  const status = String((c && c.status) || ''), conclusion = String((c && c.conclusion) || ''), state = String((c && c.state) || '');
  if (c && c.__typename === 'StatusContext') return state === 'SUCCESS' ? 'success' : RUNNING.has(state) ? 'running' : 'failed';
  if (RUNNING.has(status)) return 'running';
  if (status !== 'COMPLETED') return 'failed';
  return conclusion === 'SUCCESS' ? 'success' : conclusion === 'SKIPPED' || conclusion === 'NEUTRAL' ? 'skipped' : 'failed';
};

/**
 * Gives one entry `{ name, result }` per check of `rollup`. GitHub lists every run of a check on the commit, also the
 * cancelled and failed ones before a new run, so the run with the latest `startedAt` counts. Of runs with the same time
 * the worse one counts, and a run with no time (GitHub gives year 1 for a run that waits) counts when it is worse.
 * A run with no workflow name comes from an app that the answer does not name, so two apps can use the same check name:
 * the worst of these runs counts, whatever their time.
 */
export function newestChecks(rollup) {
  const byKey = new Map();
  for (const c of rollup || []) {
    const ctx = !!c && c.__typename === 'StatusContext';
    const name = String((c && (ctx ? c.context : c.name)) || 'unknown check');
    const workflow = (!ctx && c && c.workflowName) || '';
    const key = JSON.stringify(ctx ? ['context', name] : ['run', workflow, name]);
    const t = ctx || workflow ? Date.parse((c && c.startedAt) || '') : NaN;
    const e = { name, result: checkResult(c), at: t > 0 ? t : null };
    const k = byKey.get(key) || byKey.set(key, { timed: null, untimed: null }).get(key);
    const slot = e.at == null ? 'untimed' : 'timed', old = k[slot];
    if (!old || e.at > old.at || (e.at === old.at && WORSE[e.result] > WORSE[old.result])) k[slot] = e;
  }
  return [...byKey.values()].map(({ timed, untimed }) => {
    const e = !timed || (untimed && WORSE[untimed.result] > WORSE[timed.result]) ? untimed : timed;
    return { name: e.name, result: e.result };
  });
}

/**
 * Gives `{ lines, sheets }`: the lines of `body` outside code fences and HTML comments, and the decision sheets as line
 * ranges `[from, to]` of `lines`. A sheet has a start marker and an end marker; a start with no end is no sheet.
 */
const visible = (body) => {
  const lines = [], sheets = [];
  let fence = false, comment = false, from = -1;
  for (const raw of String(body || '').split('\n')) {
    let l = raw.trimEnd(), text = '';
    if (!comment && /^\s*```/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    if (!comment && l.startsWith('<!-- decision-sheet:start v1')) from = lines.length;
    if (!comment && from >= 0 && l === '<!-- decision-sheet:end -->') { sheets.push([from, lines.length]); from = -1; }
    while (l) {
      if (comment) {
        const e = l.indexOf('-->');
        if (e < 0) break;
        comment = false; l = l.slice(e + 3); continue;
      }
      const s = l.indexOf('<!--');
      if (s < 0) { text += l; break; }
      text += l.slice(0, s); comment = true; l = l.slice(s + 4);
    }
    lines.push(text.trimEnd());
  }
  return { lines, sheets };
};

/**
 * Gives the reason that the PR text holds the merge, or null. `boxes` are the visible task boxes of `body` (taskLines()
 * of the pr feature), `reportAsks` tells if the run report has questions for the owner. A box with no tick holds. A
 * decision sheet around `## Needs you` must have the line `Needs you: none.` or a box in that section; with no sheet the
 * section may say only `None`, because a plain-text question has no place for an answer.
 */
export function needsYouHold(body, boxes, reportAsks) {
  const raw = String(body || '').split('\n');
  const open = (boxes || []).filter((b) => !/[xX]/.test((raw[b.line] || '')[b.at + 1] || ''));
  if (open.length) return open.length === 1 ? '1 box in the PR has no tick' : open.length + ' boxes in the PR have no tick';
  const { lines, sheets } = visible(body);
  const at = lines.indexOf('## Needs you');
  if (at < 0) return 'the PR has no "Needs you" section';
  const sheet = sheets.find(([from, to]) => from < at && at < to);
  const next = lines.findIndex((l, i) => i > at && /^## /.test(l));
  // a line after the end marker is not part of the sheet
  const section = lines.slice(at + 1, Math.min(next < 0 ? lines.length : next, sheet ? sheet[1] : lines.length)).map((l) => l.trim()).filter(Boolean);
  if (sheet) {
    if (section.includes('Needs you: none.') || section.some((l) => /^(?:[-*]|\d+[.)])\s+\[[xX]\]/.test(l))) return null;
    return 'the "Needs you" section of the PR is not complete';
  }
  if (!reportAsks && section.length === 1 && /^(?:None|Needs you: none\.)$/.test(section[0])) return null;
  return 'questions with no decision sheet: merge it yourself';
}

/**
 * Gives the first reason that holds the PR `pr` (parsePrView()), or null when it can go into `sprint/<sprint>`. `base`
 * is the project base, `boxes` and `reportAsks` go to needsYouHold(). A draft with no other reason gives null: the
 * caller marks it ready first. Example: a PR to `main` gives `its base is main, not sprint/try-out`.
 */
export function prHold(pr, { sprint, plan, base, boxes, reportAsks }) {
  const into = sprintBranchName(sprint);
  if (pr.state !== 'OPEN') return 'the PR is not open';
  if (pr.isCrossRepository) return 'the PR comes from a fork';
  if (into === base) return 'the sprint branch is the base branch';
  if (pr.baseRefName !== into) return 'its base is ' + pr.baseRefName + ', not ' + into;
  if (pr.headRefName !== 'auto/' + plan) return 'its branch is not auto/' + plan;
  if (!/^[0-9a-f]{40}$/.test(pr.headRefOid)) return 'its last commit is not known';
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'a reviewer asks for changes';
  const needs = needsYouHold(pr.body, boxes, reportAsks);
  if (needs) return needs;
  const checks = newestChecks(pr.statusCheckRollup), named = (r) => checks.filter((c) => c.result === r).map((c) => c.name);
  const failed = named('failed'), running = named('running');
  if (failed.length) return 'failed checks: ' + failed.slice(0, 5).join(', ') + (failed.length > 5 ? ' and ' + (failed.length - 5) + ' more' : '');
  if (running.length) return running.length === 1 ? 'a check runs' : running.length + ' checks run';
  if (!checks.length) return 'the PR has no check';
  if (!named('success').length) return 'no check has passed';
  if (pr.mergeable === 'CONFLICTING') return 'the PR has a conflict';
  if (pr.mergeable !== 'MERGEABLE') return 'GitHub still checks for a conflict';
  if (!pr.isDraft && pr.mergeStateStatus !== 'CLEAN' && pr.mergeStateStatus !== 'HAS_HOOKS')
    return 'GitHub does not allow the merge now (' + lower(pr.mergeStateStatus) + ')';
  return null;
}
