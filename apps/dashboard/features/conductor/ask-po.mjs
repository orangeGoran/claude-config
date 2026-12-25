// dash ask-po: the conductor posts the questions for the PO of a plan as sub-issues of its ticket
// (plan 4c-2: .plans/20261212-224014-po-blocking-questions.md, D1–D7), also the questions of a run that stopped with
// NEEDS DECISION; dash resume writes their PO answers into the worktree plan and resumes the run
// (plan 4c-3: .plans/20261212-230310-po-run-questions-resume.md, D4–D9). It also resumes a blocked or failed run
// (core/resume-blocked.mjs).
import path from 'node:path';
import { readFileSync, existsSync, writeFileSync, appendFileSync } from 'node:fs';
import { parseMarker, GITHUB_LOGIN_RE, QUESTION_KINDS } from '../checklist/questions.mjs';
import { poQuestions, parsePoQuestion, BULLETS_MAX } from './conductor.mjs';
import { parseTickets, ticketKey, MEMBER_ASSOCIATIONS } from '../../core/groups.mjs';
import { hasMasterMarker } from '../../core/plan-tree.mjs';
import { stopOf, ownerOnly, diagnosisOf, noteLine, triesOf, addTry, NOTE_MAX } from '../../core/resume-blocked.mjs';

/** The server context keys used by dash ask-po. */
export const ASK_PO_NEEDS = ['json', 'safeName', 'projByName', 'gh', 'ghProblem', 'listSubIssues', 'loadJson', 'writeJsonFile', 'notifyMac', 'redact', 'conductorNow',
  'launchNow', 'questionsFor', 'loadMeta', 'worktreeOf', 'ledgerNow', 'chats', 'parkedWorking', 'PR_UPDATE_BUSY', 'sprintsNow', 'listPlans', 'queueOn'];

/**
 * The refusal for a run report with BULLETS_MAX or more PO bullets: poQuestions() reads only the first BULLETS_MAX, so
 * a later question could be lost (plan 4c-3 D3).
 */
const TOO_MANY_RUN_QUESTIONS = 'the run has ' + BULLETS_MAX + ' or more questions for the PO: answer them in the plan, then resume by hand';

/** The most questions for the PO that one plan can post (D2). */
const PO_QUESTIONS_MAX = 20;
/** The kind of the marker of a question that blocks its plan (D3). */
const BLOCKING = QUESTION_KINDS.find((k) => k === 'blocking');

/** Gives the id of the question `n` of the plan `slug`: `<slug>-blocking-q<n>` (D3). */
const questionId = (slug, n) => slug + '-blocking-q' + n;
/** Gives the id of the question `n` of the stopped run of the plan `slug`: `<slug>-run-q<n>` (plan 4c-3 D4). */
const runQuestionId = (slug, n) => slug + '-run-q' + n;

/** The heading of the plan section that holds the answers (the decision policy reads it as `decided in the plan`). */
const DECISIONS_HEAD = '## Decisions taken for the owner';
/** A PO answer line of a plan: `- **PO (<url>):** <id token> …`; group 1 is the id token (plan 4c-3 D8). */
const PO_LINE_RE = /^- \*\*PO \(.*?\):\*\* (\S+)/;

/**
 * Gives `{ head, end }` of the first `## Decisions taken for the owner` section of the plan lines `lines`, outside ```
 * fences (any case, a colon at its end, as sectionBullets() of conductor.mjs reads it): `head` is the heading line,
 * `end` the next `## ` heading outside fences or the line count. Gives null when the section is missing.
 */
function decisionsRange(lines) {
  const heads = [];
  let fence = false;
  lines.forEach((l, i) => { if (/^\s*```/.test(l)) fence = !fence; else if (!fence && /^## /.test(l)) heads.push(i); });
  const want = DECISIONS_HEAD.toLowerCase();
  const at = heads.findIndex((i) => lines[i].trim().replace(/\s*:$/, '').replace(/\s+/g, ' ').toLowerCase() === want);
  if (at < 0) return null;
  return { head: heads[at], end: at + 1 < heads.length ? heads[at + 1] : lines.length };
}

/**
 * Gives the id tokens of the PO answer lines of the plan text `text` (plan 4c-3 D8): only the bullets of the first
 * `## Decisions taken for the owner` section outside ``` fences (the lines the decision policy reads), and the whole
 * token after `**PO (<url>):** `, never a part of it. A quoted example elsewhere in the plan counts as no answer.
 * Example: a line `- **PO (u):** s1-run-q10 (Q10: …): A — …` in that section gives `s1-run-q10`.
 */
function poDecisionIds(text) {
  const lines = String(text).split('\n');
  const r = decisionsRange(lines);
  const ids = new Set();
  if (!r) return ids;
  let fence = false;
  for (let i = r.head + 1; i < r.end; i++) {
    if (/^\s*```/.test(lines[i])) { fence = !fence; continue; }
    const id = fence ? null : PO_LINE_RE.exec(lines[i])?.[1];
    if (id) ids.add(id);
  }
  return ids;
}

/**
 * Adds the PO answer line `line` of the question id `key` to the plan text `text` (plan 4c-3 D8). Gives null when a
 * line with the id token `key` is there already. Else the line goes at the end of the first `## Decisions taken for the
 * owner` section outside ``` fences (any case, a colon at its end), or a new section with the line goes at the end of
 * the text when the section is missing.
 * Example: a plan with no such section → `<text>\n## Decisions taken for the owner\n\n<line>\n`.
 */
function addPoDecision(text, line, key) {
  if (poDecisionIds(text).has(key)) return null;
  const lines = String(text).split('\n');
  // the line never goes into a quoted example or into a second section
  const r = decisionsRange(lines);
  if (!r) return String(text).replace(/\n*$/, '\n') + '\n' + DECISIONS_HEAD + '\n\n' + line + '\n';
  let end = r.end;
  while (end - 1 > r.head && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, line);
  return lines.join('\n');
}

/** An owner question heading of a run report: `## Questions` or `## Questions for the owner`, in any case, with an optional colon. */
const OWNER_HEAD_RE = /^## questions( for the owner)?\s*:?$/i;
/** A line that only says there is no question: `None`, `- none.`, `N/A`, `-` (as NO_QUESTION_RE of conductor.mjs). */
const NO_OWNER_LINE_RE = /^([-*+]\s*)?(none|n\/a|-+)\.?$/i;

/**
 * Tells if an owner question section of the run report `report` (`## Questions`, also `## Questions:` or
 * `## Questions for the owner`, in any case) holds a question for the owner (plan 4c-3 D4, D6): any line other than an
 * empty one or `None` / `N/A` (a heading, a list line or prose counts). A heading inside a ``` fence neither opens
 * nor ends such a section. No such section → false.
 * Example: `## Questions:` with `### Question 1: Which tax rate?` → true; `## Questions` with `- None` → false.
 */
export function hasOwnerQuestions(report) {
  const lines = String(report).split('\n');
  let fence = false, inside = false;
  for (const l of lines) {
    if (/^\s*```/.test(l)) { fence = !fence; if (inside) return true; continue; }
    if (!fence && /^## /.test(l)) { inside = OWNER_HEAD_RE.test(l.trim().replace(/\s+/g, ' ')); continue; }
    const s = l.trim();
    if (inside && s && !NO_OWNER_LINE_RE.test(s)) return true;
  }
  return false;
}

/** Gives the sub-issue title of the question `q` with the id `id`: `PO question <id>: <what cut to 80 characters>` (D3). */
export function poTitle(id, q) {
  return 'PO question ' + id + ': ' + Array.from(q.what).slice(0, 80).join('');
}

/**
 * Gives the sub-issue body of the question `q` (parsePoQuestion() shape) of the plan `slug` (D3): the What line,
 * the Why line when given, one line per option, the reply line that names every letter, and the po-q marker with
 * the kind `blocking`. For a question of a stopped run, `run` is true: the id is `<slug>-run-q<n>` and the reply line
 * says "blocks the run of plan <slug>" (plan 4c-3 D4).
 */
export function poBody(slug, q, run = false) {
  const id = run ? runQuestionId(slug, q.n) : questionId(slug, q.n);
  const letters = q.options.map((o) => q.n + o.letter);
  const reply = letters.length > 2 ? letters.slice(0, -1).join(', ') + ' or ' + letters.at(-1) : letters.join(' or ');
  // the plan text can quote a ticket: an HTML comment in it would hide text, or put a po-q marker before the real one
  const safe = (s) => String(s).replace(/<!--/g, '&lt;!--');
  return [
    '**What:** ' + safe(q.what),
    ...(q.why ? ['**Why:** ' + safe(q.why)] : []),
    ...q.options.map((o) => '**' + o.letter + (o.recommended ? ' (recommended)' : '') + ':** ' + safe(o.text)),
    '',
    'This question blocks ' + (run ? 'the run of plan ' : 'plan ') + slug + ' until you answer. Reply with ' + reply + ' (for example ' + letters[0] + '), then close this issue.',
    '',
    '<!-- po-q id=' + id + ' plan=' + slug + ' kind=' + BLOCKING + ' -->',
  ].join('\n');
}

/** Gives the dash ask-po route and its handler. */
export function askPoRoutes(ctx) {
  const { json, safeName, projByName, gh, ghProblem, listSubIssues, loadJson, writeJsonFile, notifyMac, redact, conductorNow,
    launchNow, questionsFor, loadMeta, worktreeOf, ledgerNow, chats, parkedWorking, PR_UPDATE_BUSY, sprintsNow, listPlans, queueOn } = ctx;

  /** The plans (`<project>/<slug>`) whose ask-po or resume call runs now (D4; plan 4c-3: one busy set for both). */
  const askPoBusy = new Set();

  /** Gives the path of the plan `slug` in its run's worktree: `<worktree>/<plans dir below the root>/<slug>.md` (4c-3 D6). */
  const worktreePlan = (proj, slug) => path.join(worktreeOf(proj, slug), path.relative(proj.root, proj.plansDir), slug + '.md');

  /** Gives the run report text of the plan `slug` when the run stopped with `NEEDS DECISION`, else null (4c-3 D4). */
  const runSource = (proj, slug) => {
    if (!proj.autoRunsDir) return null;
    let text;
    try { text = readFileSync(path.join(proj.autoRunsDir, slug + '.md'), 'utf8'); } catch { return null; }
    // the first `## Status:` line, as parseReport() of features/plans/project-plans.mjs reads it
    const status = ((text.match(/^## Status:\s*(.+)$/m) || [])[1] || '').trim();
    return status.startsWith('NEEDS DECISION') ? text : null;
  };

  /** Gives the ids of the run questions of `slug` whose answer line is in the worktree plan (4c-3 D8); a missing file gives none. */
  const appliedIds = (proj, slug) => {
    try { return poDecisionIds(readFileSync(worktreePlan(proj, slug), 'utf8')); } catch { return new Set(); }
  };

  /** Gives the parsed questions of the bullets `bullets`, or `{ error }` for a bad bullet or a number used twice (D2). */
  const parseAll = (bullets) => {
    const qs = [];
    for (const [i, bullet] of bullets.entries()) {
      const q = parsePoQuestion(bullet);
      if (!q) return { error: 'bad question for the PO: ' + (i + 1) };
      if (qs.some((o) => o.n === q.n)) return { error: 'two questions for the PO have number ' + q.n };
      qs.push(q);
    }
    return { qs };
  };

  /** Gives `{ key, url, repo, number }` of the first GitHub ticket of the plan text `text`, or null (D1). */
  const ticketOf = (proj, text) => {
    const first = parseTickets(text)[0];
    const tk = first ? ticketKey(first, proj.issuesUrl, proj.name) : null;
    const um = tk && tk.url ? tk.url.match(/^https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)$/) : null;
    return um ? { key: tk.key, url: tk.url, repo: um[1], number: +um[2] } : null;
  };

  /**
   * Reads the pending file `file` of the plan `slug` (D4a). Returns `{ ok: true, rec }` (a missing file is `{}`), or
   * `{ ok: false }` when the file cannot be read or holds no JSON object.
   */
  const readPending = (file) => {
    if (!existsSync(file)) return { ok: true, rec: {} };
    try {
      const v = JSON.parse(readFileSync(file, 'utf8'));
      return v && typeof v === 'object' && !Array.isArray(v) ? { ok: true, rec: v } : { ok: false };
    } catch { return { ok: false }; }
  };

  /** Gives the PO login of `proj` (`policy.po.assignee` of its `.claude/bootstrap.json`), or null when it names no good login (D5). */
  const poLogin = (proj) => {
    const v = loadJson(path.join(proj.root, '.claude', 'bootstrap.json'), {})?.policy?.po?.assignee;
    return typeof v === 'string' && GITHUB_LOGIN_RE.test(v) ? v : null;
  };

  /**
   * Looks on `repo` for an issue titled `PO question <id>:` (D4a). Returns its URL, null for no hit, or false for a
   * failed search (a gh failure, or an answer that is not a JSON array).
   */
  const searchCreated = async (proj, repo, id) => {
    const r = await gh(proj, ['issue', 'list', '--repo', repo, '--state', 'all', '--limit', '100', '--search', id + ' in:title', '--json', 'number,title,url']);
    if (!r.ok) return false;
    let arr;
    try { arr = JSON.parse(r.out); } catch { return false; }
    if (!Array.isArray(arr)) return false;
    const hit = arr.find((x) => x && typeof x.title === 'string' && x.title.startsWith('PO question ' + id + ':') && typeof x.url === 'string');
    return hit ? hit.url : null;
  };

  /**
   * Posts the questions under `## Questions for the PO` of the plan `b.slug` of the project `b.project` as sub-issues
   * of the plan's first ticket (POST /api/conductor/ask-po, D1–D7). A question that is a member sub-issue with the same
   * marker id already is `exists`; a create whose result is not known stops the call until a sub-issue read finds it or
   * the owner runs `--forget q<n>` (`b.forget`, which removes only that pending record). Returns `{ code, body }`;
   * on success the body is `{ ok: true, ticket, posted: [{ n, id, url, assignee }], exists: [{ n, id, url }] }`.
   * When the plan's run report says `NEEDS DECISION`, the run is the source (plan 4c-3 D4): its `## Questions for the
   * PO` bullets whose id `<slug>-run-q<n>` has no answer line in the worktree plan yet, and the body gets two counts:
   * `ownerQuestions` (1 when the report's `## Questions` holds a question, else 0) and `open` (the open run questions).
   * Example: a report with Q1 (answered in the plan) and Q2 → one create for `<slug>-run-q2`, `open: 1`.
   */
  const conductorAskPo = async (b) => {
    const no = (code, error) => ({ code, body: { error } });
    if (!conductorNow().ownsConductors()) return { code: 200, body: { ok: false, output: conductorNow().NOT_OWNER } };
    const proj = safeName(b.project) ? projByName(String(b.project)) : null;
    if (!proj || !proj.group) return no(400, 'bad project');
    if (!proj.hasPipeline) return no(400, 'not a pipeline project');
    const slug = String(b.slug || '');
    const planFile = path.join(proj.plansDir, slug + '.md');
    if (!safeName(slug) || slug.startsWith('.') || !existsSync(planFile)) return no(404, 'plan not found');
    // the po-q marker reader takes an id of at most 160 characters: a longer id is never read back
    if (questionId(slug, 99).length > 160) return no(409, 'the plan name is too long for a PO question id');
    const forget = b.forget;
    if (forget != null && !(Number.isInteger(forget) && forget >= 1 && forget <= 99)) return no(400, 'bad forget');
    const pendingFile = path.join(proj.stateDir, 'ask-po-' + slug + '.json');
    const badPending = () => no(409, 'the ask-po state file of ' + slug + ' is bad: ' + pendingFile);
    const key = proj.name + '/' + slug;
    const busy = { code: 200, body: { ok: false, output: 'an ask-po call of ' + slug + ' runs now: try again' } };
    // a stopped run is the source of the questions (4c-3 D4), also for --forget
    const report = runSource(proj, slug);
    const idOf = (n) => (report ? runQuestionId(slug, n) : questionId(slug, n));
    if (forget != null) {
      // the reservation: checked and added with no await between
      if (askPoBusy.has(key)) return busy;
      askPoBusy.add(key);
      try {
        const p = readPending(pendingFile);
        if (!p.ok) return badPending();
        // the report status can change after the record was made (a resume sets RUNNING): the other id kind is tried too
        const id = [idOf(forget), report ? questionId(slug, forget) : runQuestionId(slug, forget)].find((x) => Object.hasOwn(p.rec, x));
        if (!id) return no(409, 'no pending record for q' + forget);
        const rest = { ...p.rec };
        delete rest[id];
        writeJsonFile(pendingFile, rest);
        return { code: 200, body: { ok: true, forgot: id } };
      } finally { askPoBusy.delete(key); }
    }
    let text;
    try { text = readFileSync(planFile, 'utf8'); } catch { return no(404, 'plan not found'); }
    if (hasMasterMarker(text)) return no(409, 'a parent plan has no questions for the PO');
    const bullets = poQuestions(report ?? text);
    if (!bullets.length) return no(409, 'the plan has no questions for the PO');
    // answered run bullets stay in the report: past the reader's limit a new question would be lost (4c-3 D3)
    if (report && bullets.length >= BULLETS_MAX) return no(409, TOO_MANY_RUN_QUESTIONS);
    const parsed = parseAll(bullets);
    if (parsed.error) return no(409, parsed.error);
    let qs = parsed.qs;
    // a run question with an answer line in the worktree plan is applied: it is not asked again (4c-3 D4)
    if (report) { const applied = appliedIds(proj, slug); qs = qs.filter((q) => !applied.has(idOf(q.n))); }
    if (qs.length > PO_QUESTIONS_MAX) return no(409, 'more than ' + PO_QUESTIONS_MAX + ' questions for the PO');
    const t = ticketOf(proj, text);
    if (!t) return no(409, 'the plan has no GitHub ticket');
    const { repo, number } = t;
    const counts = report ? { open: qs.length, ownerQuestions: hasOwnerQuestions(report) ? 1 : 0 } : {};
    if (!qs.length) return { code: 200, body: { ok: true, ticket: t.key, posted: [], exists: [], ...counts } };
    // the reservation: checked and added with no await between
    if (askPoBusy.has(key)) return busy;
    askPoBusy.add(key);
    const posted = [], exists = [];
    /** A stop of the loop: `{ ok: false, output }` that names the questions posted before it. */
    const stop = (line) => ({ code: 200, body: { ok: false, output: [line, ...posted.map((p) => 'posted: q' + p.n + ' ' + p.url)].join('\n'), posted, exists } });
    try {
      const subs = await listSubIssues(proj, t);
      if (!subs.ok) return no(409, 'cannot read the sub-issues of ' + t.key + ': ' + ghProblem(String(subs.output || '')));
      const p = readPending(pendingFile);
      if (!p.ok) return badPending();
      const rec = { ...p.rec };
      const login = poLogin(proj);
      const notLinked = (n, url) => stop('q' + n + ': ' + url + ' is not a sub-issue of ' + t.key + ': link it to the ticket, or delete it and run dash ask-po ' + proj.name + ' ' + slug + ' --forget q' + n);
      for (const q of qs) {
        const id = idOf(q.n);
        const hit = subs.rows.find((r) => MEMBER_ASSOCIATIONS.includes(r.association) && parseMarker(r.body)?.id === id);
        if (hit) {
          exists.push({ n: q.n, id, url: hit.url });
          if (Object.hasOwn(rec, id)) { delete rec[id]; writeJsonFile(pendingFile, rec); }
          continue;
        }
        const old = rec[id];
        if (old && typeof old.url === 'string' && old.url) return notLinked(q.n, old.url);
        if (old) {
          const found = await searchCreated(proj, repo, id);
          if (found) return notLinked(q.n, found);
          return stop('q' + q.n + ': the create result is not known: look for an issue titled PO question ' + id + ' on ' + repo + '; link it, or when there is none run dash ask-po ' + proj.name + ' ' + slug + ' --forget q' + q.n);
        }
        // the record proves that a create was tried (D4a): written before the create
        rec[id] = { at: new Date().toISOString(), ticket: t.key };
        writeJsonFile(pendingFile, rec);
        const c = await gh(proj, ['issue', 'create', '--repo', repo, '--parent', String(number), '--title', poTitle(id, q), '--body', poBody(slug, q, !!report)]);
        if (!c.ok) {
          const out = String(c.output || '');
          const cause = /unknown flag: --parent/.test(out) ? 'gh is too old for sub-issues: update gh' : ghProblem(out);
          // a failure that surely made no request: the record goes
          if (cause === 'gh is too old for sub-issues: update gh' || cause === 'gh is not installed' || cause === 'gh is not logged in') {
            delete rec[id];
            writeJsonFile(pendingFile, rec);
            if (cause.startsWith('gh is too old')) return no(409, cause);
            return stop('q' + q.n + ': ' + cause);
          }
          return stop('q' + q.n + ': the create failed: ' + cause);
        }
        const last = String(c.out || '').trim().split('\n').at(-1).trim();
        const m = last.match(/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/(\d+)$/);
        if (!m) return stop('q' + q.n + ': gh gave no issue URL');
        rec[id] = { ...rec[id], url: last };
        writeJsonFile(pendingFile, rec);
        let assignee = 'none';
        if (login) {
          const e = await gh(proj, ['issue', 'edit', m[1], '--repo', repo, '--add-assignee', login]);
          assignee = e.ok ? 'ok' : 'failed';
        }
        posted.push({ n: q.n, id, url: last, assignee });
        // notifyMac can throw LOST_LOCK: the posted questions must still come back in the answer
        try {
          notifyMac(proj, { title: [proj.short || proj.name, 'PO question', '#' + number].join(' · '),
            subtitle: redact(q.what.replace(/\s*https?:\/\/\S+/g, '').trim()), message: 'blocks ' + (report ? 'the run of plan ' : 'plan ') + slug + ' until the PO answers' }, last);
        } catch {}
      }
      return { code: 200, body: { ok: true, ticket: t.key, posted, exists, ...counts } };
    } finally { askPoBusy.delete(key); }
  };

  /** Gives the run and the stop (stopOf()) of the plan `slug` now. The plan rows know a lost session, the report does not. */
  const stopNow = async (proj, slug) => {
    const run = (await listPlans(proj)).find((p) => p.slug === slug)?.run ?? null;
    return { run, stop: stopOf(run) };
  };
  const reportFile = (proj, slug) => path.join(proj.autoRunsDir, slug + '.md');

  /** `dash resume --why`: why the run of `slug` stopped, its diagnosis, and `owner`: why only the owner can resume it, or null. */
  const whyStopped = async (proj, slug, no) => {
    const { run, stop } = await stopNow(proj, slug);
    if (!stop) return no(409, 'the run is not blocked: ' + (run ? run.status : 'no run'));
    let report = '';
    try { report = readFileSync(reportFile(proj, slug), 'utf8'); } catch {}
    const tries = triesOf(proj, slug);
    return { code: 200, body: { ok: true, slug, kind: stop.kind, reason: redact(stop.reason), diagnosis: redact(diagnosisOf(report)), tries: tries.length, owner: ownerOnly(stop, tries) } };
  };

  /**
   * Resumes the blocked, failed, ended or lost run of `slug` for the conductor. It refuses a stop that only the owner can
   * resume (ownerOnly()) and a plan with a start hold. It writes `note` into the run report, counts the try, and puts the
   * run into the line of the runs to resume, so it starts when the launch gate is open. With the launch line off, it
   * starts at once. Returns `{ code, body }`; on success `{ ok: true, slug, queued }`.
   * Example: a run blocked by a used port, note `Use port 3103` → one report line, and `--resume <slug>` at the next free slot.
   */
  const resumeBlocked = async (proj, slug, note, { no, okNo, planFile, key, working }) => {
    const { run, stop } = await stopNow(proj, slug);
    if (run?.limitStop) return no(409, 'a usage limit stopped the run: it resumes by itself');
    if (!stop) return no(409, 'the run is not blocked: ' + (run ? run.status : 'no run'));
    const why = ownerOnly(stop, triesOf(proj, slug));
    if (why) return no(409, why);
    if (!existsSync(worktreeOf(proj, slug))) return no(409, 'the run has no worktree: run dash launch to start the plan again');
    const planText = readFileSync(planFile, 'utf8');
    const hold = conductorNow().sprintBaseHold(proj.group, planText) || sprintsNow().mergeWait(proj.name, slug);
    if (hold) return no(409, hold);
    const launch = launchNow();
    const inLine = () => launch.pause.load().runs.some((r) => r.project === proj.name && r.slug === slug);
    // the checks and the writes, with no await between them
    const before = () => {
      if (working()) return 'the plan\'s chat is working: try again later';
      if (loadMeta(proj)[slug]?.hold) return 'held by you';
      if (inLine()) return 'the resume waits in the launch line already';
      if (note) appendFileSync(reportFile(proj, slug), noteLine(note.replace(/\s+/g, ' ').trim()));
      addTry(proj, slug, stop);
      return null;
    };
    if (queueOn()) {
      const stopped = before();
      if (stopped) return okNo(stopped);
      launch.pause.add(proj.name, slug);
      launch.queueTick();
      return { code: 200, body: { ok: true, slug, queued: true } };
    }
    const r = await launch.resumeRun(proj, slug, undefined, before);
    if (r.busy === 'pr-update') return { code: 200, body: PR_UPDATE_BUSY };
    if (r.busy) return okNo(launch.RESUME_BUSY[r.busy] || r.output);
    return { code: 200, body: { ok: true, slug, queued: false } };
  };

  /**
   * Writes the PO answers of the stopped run of the plan `b.slug` of the project `b.project` into the plan in the
   * run's worktree and resumes the run (POST /api/conductor/resume, plan 4c-3 D6–D9). It checks first: the owner,
   * the project and the plan, the plan's chat, the owner's hold, ⏸ Pause all, the Claude usage hold, a report with `NEEDS DECISION`, no question for the
   * owner, PO questions that parse (fewer than BULLETS_MAX), the worktree plan, the start holds of the plan (its own
   * PO questions, sprintBaseHold(), mergeWait()), and an answer in the watcher's question cache for each open
   * question. Then `resumeRun()` of the launch feature writes the lines (in `before`) and starts the launcher.
   * Returns `{ code, body }`; on success `{ ok: true, slug, written }` (`written` counts the new plan lines).
   * Example: Q1 answered `A` on its sub-issue → one line `- **PO (<url>):** <slug>-run-q1 (Q1: …): A — …. Decided by
   * the owner.` and `auto-pipeline.sh --resume <slug> <mode flag>`.
   * A run that stopped with another status goes to resumeBlocked(). `b.why` true only reads the stop (whyStopped()).
   */
  const conductorResume = async (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const okNo = (output) => ({ code: 200, body: { ok: false, output } });
    if (!conductorNow().ownsConductors()) return okNo(conductorNow().NOT_OWNER);
    const proj = safeName(b.project) ? projByName(String(b.project)) : null;
    if (!proj || !proj.group) return no(400, 'bad project');
    if (!proj.hasPipeline) return no(400, 'not a pipeline project');
    const slug = String(b.slug || '');
    const planFile = path.join(proj.plansDir, slug + '.md');
    if (!safeName(slug) || slug.startsWith('.') || !existsSync(planFile)) return no(404, 'plan not found');
    if (b.note !== undefined && (typeof b.note !== 'string' || !b.note.trim() || b.note.length > NOTE_MAX)) return no(400, 'bad note');
    if (b.why === true) return whyStopped(proj, slug, no);
    const key = proj.name + '/' + slug;
    // the launcher ends the plan's chat (runLauncher() calls chatEnd()): never lose a chat turn that works now
    const working = () => { const c = chats.get(key); return !!(c && (c.busy || c.waits.size || c.bg.size)) || !!parkedWorking(key); };
    const CHAT_BUSY = 'the plan\'s chat is working: try again later';
    if (working()) return okNo(CHAT_BUSY);
    if (loadMeta(proj)[slug]?.hold) return no(409, 'held by you');
    // a start outside the launch gate checks the Claude usage hold itself (apps/dashboard/AGENTS.md)
    const paused = launchNow()?.pause?.reason() ?? null;
    if (paused) return okNo(paused);
    const quota = launchNow()?.quotaHoldNow?.() ?? null;
    if (quota) return okNo('the Claude usage hold is on: ' + quota.reason);
    const report = runSource(proj, slug);
    if (!report) return resumeBlocked(proj, slug, b.note, { no, okNo, planFile, key, working });
    if (b.note !== undefined) return no(409, 'a run with NEEDS DECISION takes no note: answer its questions');
    if (hasOwnerQuestions(report)) return no(409, 'the run has questions for the owner: answer them in the plan, then resume by hand');
    const bullets = poQuestions(report);
    if (!bullets.length) return no(409, 'the run has no questions for the PO');
    if (bullets.length >= BULLETS_MAX) return no(409, TOO_MANY_RUN_QUESTIONS);
    const parsed = parseAll(bullets);
    if (parsed.error) return no(409, parsed.error);
    const wtPlan = worktreePlan(proj, slug);
    if (!existsSync(wtPlan)) return no(409, 'the run has no worktree');
    let planText;
    try { planText = readFileSync(planFile, 'utf8'); } catch { return no(404, 'plan not found'); }
    // the start holds of a group plan (apps/dashboard/AGENTS.md): plan PO questions, the long-sprint base, the merge wait
    const pq = poQuestions(planText).length;
    if (pq) return no(409, 'the plan waits for the PO: ' + pq + (pq === 1 ? ' question' : ' questions'));
    const baseWhy = conductorNow().sprintBaseHold(proj.group, planText);
    if (baseWhy) return no(409, baseWhy);
    const mergeWhy = sprintsNow().mergeWait(proj.name, slug);
    if (mergeWhy) return no(409, mergeWhy);
    const applied = appliedIds(proj, slug);
    const open = parsed.qs.filter((q) => !applied.has(runQuestionId(slug, q.n)));
    const lines = [];
    if (open.length) {
      const t = ticketOf(proj, planText);
      if (!t) return no(409, 'the plan has no GitHub ticket');
      const cache = questionsFor({ key: t.key, url: t.url }, ledgerNow().loadQuestionSettings(proj.group).trustedLogins);
      // old rows next to a failed read never start a run (D7)
      if (cache.error) return no(409, 'the PO answers cannot be read now: ' + cache.error);
      const missing = [];
      for (const q of open) {
        const id = runQuestionId(slug, q.n);
        const item = cache.items.find((i) => i.id === id);
        const opt = item && item.state === 'answered' && item.answer ? q.options.find((o) => o.letter === item.answer.choice) : null;
        const url = item && (item.answer?.url || item.url);
        if (!opt || !url) { missing.push('q' + q.n); continue; }
        lines.push({ id, line: '- **PO (' + url + '):** ' + id + ' (Q' + q.n + ': ' + q.what + '): ' + opt.letter + ' — ' + opt.text.replace(/\.+$/, '') + '. Decided by the owner.' });
      }
      if (missing.length) return no(409, 'no PO answer yet: ' + missing.join(', '));
    }
    // the reservation: checked and added with no await between (one busy set with ask-po)
    if (askPoBusy.has(key)) return okNo('an ask-po call of ' + slug + ' runs now: try again');
    askPoBusy.add(key);
    try {
      let written = 0;
      // runs with no await after the live check of resumeRun(): the chat can have started a turn during its awaits
      const before = () => {
        if (working()) return CHAT_BUSY;
        // the owner can press ⏸ Hold during the awaits of resumeRun(): the hold wins
        if (loadMeta(proj)[slug]?.hold) return 'held by you';
        let text = readFileSync(wtPlan, 'utf8');
        for (const l of lines) {
          const next = addPoDecision(text, l.line, l.id);
          if (next != null) { text = next; written++; }
        }
        if (written) writeFileSync(wtPlan, text);
        return null;
      };
      const r = await launchNow().resumeRun(proj, slug, undefined, before);
      if (r.busy === 'pr-update') return { code: 200, body: PR_UPDATE_BUSY };
      if (r.busy) return okNo(launchNow().RESUME_BUSY[r.busy] || r.output);
      return { code: 200, body: { ok: true, slug, written } };
    } finally { askPoBusy.delete(key); }
  };

  const routes = [
    // dash ask-po: the questions for the PO of a plan as sub-issues of its ticket (plan 4c-2 D1)
    { method: 'POST', path: '/api/conductor/ask-po', handler: async ({ res, b }) => { const r = await conductorAskPo(b); return json(res, r.code, r.body); } },
    // dash resume: the PO answers of a stopped run into its worktree plan, then the resume (plan 4c-3 D1, D6–D9)
    { method: 'POST', path: '/api/conductor/resume', handler: async ({ res, b }) => { const r = await conductorResume(b); return json(res, r.code, r.body); } },
  ];
  return { routes, conductorAskPo, conductorResume };
}
