// dash ask-po: the conductor posts the questions for the PO of a plan as sub-issues of its ticket
// (plan 4c-2: .plans/20261212-224014-po-blocking-questions.md, D1–D7).
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { parseMarker, GITHUB_LOGIN_RE, QUESTION_KINDS } from '../checklist/questions.mjs';
import { poQuestions, parsePoQuestion } from './conductor.mjs';
import { parseTickets, ticketKey, MEMBER_ASSOCIATIONS } from '../../core/groups.mjs';
import { hasMasterMarker } from '../../core/plan-tree.mjs';

/** The server context keys used by dash ask-po. */
export const ASK_PO_NEEDS = ['json', 'safeName', 'projByName', 'gh', 'ghProblem', 'listSubIssues', 'loadJson', 'writeJsonFile', 'notifyMac', 'redact', 'conductorNow'];

/** The most questions for the PO that one plan can post (D2). */
const PO_QUESTIONS_MAX = 20;
/** The kind of the marker of a question that blocks its plan (D3). */
const BLOCKING = QUESTION_KINDS.find((k) => k === 'blocking');

/** Gives the id of the question `n` of the plan `slug`: `<slug>-blocking-q<n>` (D3). */
const questionId = (slug, n) => slug + '-blocking-q' + n;

/** Gives the sub-issue title of the question `q` with the id `id`: `PO question <id>: <what cut to 80 characters>` (D3). */
export function poTitle(id, q) {
  return 'PO question ' + id + ': ' + Array.from(q.what).slice(0, 80).join('');
}

/**
 * Gives the sub-issue body of the question `q` (parsePoQuestion() shape) of the plan `slug` (D3): the What line,
 * the Why line when given, one line per option, the reply line that names every letter, and the po-q marker with
 * the kind `blocking`.
 */
export function poBody(slug, q) {
  const id = questionId(slug, q.n);
  const letters = q.options.map((o) => q.n + o.letter);
  const reply = letters.length > 2 ? letters.slice(0, -1).join(', ') + ' or ' + letters.at(-1) : letters.join(' or ');
  // the plan text can quote a ticket: an HTML comment in it would hide text, or put a po-q marker before the real one
  const safe = (s) => String(s).replace(/<!--/g, '&lt;!--');
  return [
    '**What:** ' + safe(q.what),
    ...(q.why ? ['**Why:** ' + safe(q.why)] : []),
    ...q.options.map((o) => '**' + o.letter + (o.recommended ? ' (recommended)' : '') + ':** ' + safe(o.text)),
    '',
    'This question blocks plan ' + slug + ' until you answer. Reply with ' + reply + ' (for example ' + letters[0] + '), then close this issue.',
    '',
    '<!-- po-q id=' + id + ' plan=' + slug + ' kind=' + BLOCKING + ' -->',
  ].join('\n');
}

/** Gives the dash ask-po route and its handler. */
export function askPoRoutes(ctx) {
  const { json, safeName, projByName, gh, ghProblem, listSubIssues, loadJson, writeJsonFile, notifyMac, redact, conductorNow } = ctx;

  /** The plans (`<project>/<slug>`) whose ask-po call runs now (D4). */
  const askPoBusy = new Set();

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
    if (forget != null) {
      // the reservation: checked and added with no await between
      if (askPoBusy.has(key)) return busy;
      askPoBusy.add(key);
      try {
        const p = readPending(pendingFile);
        if (!p.ok) return badPending();
        const id = questionId(slug, forget);
        if (!Object.hasOwn(p.rec, id)) return no(409, 'no pending record for q' + forget);
        const rest = { ...p.rec };
        delete rest[id];
        writeJsonFile(pendingFile, rest);
        return { code: 200, body: { ok: true, forgot: id } };
      } finally { askPoBusy.delete(key); }
    }
    let text;
    try { text = readFileSync(planFile, 'utf8'); } catch { return no(404, 'plan not found'); }
    if (hasMasterMarker(text)) return no(409, 'a parent plan has no questions for the PO');
    const bullets = poQuestions(text);
    if (!bullets.length) return no(409, 'the plan has no questions for the PO');
    if (bullets.length > PO_QUESTIONS_MAX) return no(409, 'more than ' + PO_QUESTIONS_MAX + ' questions for the PO');
    const qs = [];
    for (const [i, bullet] of bullets.entries()) {
      const q = parsePoQuestion(bullet);
      if (!q) return no(409, 'bad question for the PO: ' + (i + 1));
      if (qs.some((o) => o.n === q.n)) return no(409, 'two questions for the PO have number ' + q.n);
      qs.push(q);
    }
    const first = parseTickets(text)[0];
    const tk = first ? ticketKey(first, proj.issuesUrl, proj.name) : null;
    const um = tk && tk.url ? tk.url.match(/^https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)$/) : null;
    if (!um) return no(409, 'the plan has no GitHub ticket');
    const repo = um[1], number = +um[2];
    const t = { key: tk.key, repo, number };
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
        const id = questionId(slug, q.n);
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
        const c = await gh(proj, ['issue', 'create', '--repo', repo, '--parent', String(number), '--title', poTitle(id, q), '--body', poBody(slug, q)]);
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
            subtitle: redact(q.what.replace(/\s*https?:\/\/\S+/g, '').trim()), message: 'blocks plan ' + slug + ' until the PO answers' }, last);
        } catch {}
      }
      return { code: 200, body: { ok: true, ticket: t.key, posted, exists } };
    } finally { askPoBusy.delete(key); }
  };

  const routes = [
    // dash ask-po: the questions for the PO of a plan as sub-issues of its ticket (plan 4c-2 D1)
    { method: 'POST', path: '/api/conductor/ask-po', handler: async ({ res, b }) => { const r = await conductorAskPo(b); return json(res, r.code, r.body); } },
  ];
  return { routes, conductorAskPo };
}
