// The follow-ups of a sprint (#242): the tickets that a lead chat or a pipeline run created, read from the `tickets`,
// `origin` and `sprint` fields of the `lead-reply` and `run-outcome` events in the events.jsonl files of the group.
// No store file of its own: the event is the record. Guide: docs/plans-dashboard.md, "Sprints".
import { parseRef } from './sprints.mjs';

const FOLLOW_UP_TYPES = ['lead-reply', 'run-outcome'];

/**
 * Gives the follow-ups of the events `events` (events.jsonl lines, oldest first): one item per ticket of each
 * `lead-reply` or `run-outcome` event with a non-empty `tickets` array: `{ ref, project, originProject, origin, sprint,
 * from, at }`. `project` is the ticket's project, `originProject` the event's project, `origin` the event's origin refs
 * (or []), `sprint` the event's sprint (or null), `from` is `run <slug>` for a run event, else the lead slot (or
 * `lead`). A ref that came before keeps its first item (D13). Other events give nothing.
 */
export function followUpsOf(events) {
  const out = [];
  const seen = new Set();
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || typeof e !== 'object' || !FOLLOW_UP_TYPES.includes(e.type) || !Array.isArray(e.tickets)) continue;
    for (const t of e.tickets) {
      if (!t || typeof t.ref !== 'string' || !t.ref || seen.has(t.ref)) continue;
      seen.add(t.ref);
      out.push({
        ref: t.ref, project: t.project || null, originProject: e.project || null,
        origin: Array.isArray(e.origin) ? e.origin.filter((r) => typeof r === 'string') : [],
        sprint: typeof e.sprint === 'string' && e.sprint ? e.sprint : null,
        from: e.type === 'run-outcome' ? 'run ' + e.slug : (e.lead || 'lead'),
        at: e.at || null,
      });
    }
  }
  return out;
}

// tells if the origin ref `o` (parseRef()) of a follow-up of the project `originProject` matches the sprint ticket `t`
// (parseSprint(): `{ repo, number, projects }`) by the D6 rule: both name a repo → the same repo and number; only the
// origin names one → the same number and the project rule; only the ticket names one → no match; neither → the same
// number and the project rule (the ticket has no `@project` names, or one of them is `originProject`)
const originMatches = (o, t, originProject) => {
  if (o.number !== t.number) return false;
  const inProject = !(t.projects || []).length || t.projects.includes(originProject);
  if (o.repo && t.repo) return o.repo.toLowerCase() === t.repo.toLowerCase();
  if (t.repo) return false;
  return inProject;
};

/**
 * Gives the follow-ups of the sprint `name` (its parseSprint() value `sprint`) from the followUpsOf() items `items`:
 * the items whose `sprint` is `name`, and the items with no sprint whose origin ref matches a ticket of the sprint by
 * the D6 rule (originMatches()). Each result is `{ ref, url, project, origin, from, at, planned }`: `url` is the GitHub
 * issue link of the ref (null when the ref names no repo), `planned` is true when a row of `rows` (planRows()) has the
 * ref in its `keys`. Newest first.
 */
export function sprintFollowUps(name, sprint, items, rows) {
  const tickets = (sprint && Array.isArray(sprint.tickets)) ? sprint.tickets : [];
  const planned = new Set((rows || []).flatMap((r) => r.keys || []).map((k) => String(k).toLowerCase()));
  const mine = (Array.isArray(items) ? items : []).filter((it) => {
    if (it.sprint) return it.sprint === name;
    return (it.origin || []).some((ref) => {
      const o = parseRef(ref);
      return !!o && tickets.some((t) => originMatches(o, t, it.originProject));
    });
  });
  return mine.map((it) => {
    const r = parseRef(it.ref);
    return {
      ref: it.ref, url: r && r.repo ? 'https://github.com/' + r.repo + '/issues/' + r.number : null,
      project: it.project, origin: it.origin, from: it.from, at: it.at, planned: planned.has(String(it.ref).toLowerCase()),
    };
  }).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}

/**
 * Gives the follow-up reader `{ items(files) }`. `read(f)` gives the text of a file (or ''), `stat(f)` its stat (or
 * null). `items(files)` reads the events.jsonl files `files`, parses only the lines that hold `"tickets"` (bad lines
 * are skipped), and gives followUpsOf() of all their events sorted by `at`. It keeps one cache entry per file by its
 * size and modify time, so an unchanged file is not read again.
 */
export function followUpReader({ read, stat }) {
  const cache = new Map();
  const eventsOf = (f) => {
    const s = stat(f);
    if (!s) { cache.delete(f); return []; }
    const c = cache.get(f);
    if (c && c.size === s.size && c.mtimeMs === s.mtimeMs) return c.events;
    const events = [];
    for (const line of String(read(f) || '').split('\n')) {
      if (!line.includes('"tickets"')) continue;
      try { const e = JSON.parse(line); if (e && typeof e === 'object') events.push(e); } catch {}
    }
    cache.set(f, { size: s.size, mtimeMs: s.mtimeMs, events });
    return events;
  };
  return {
    items: (files) => followUpsOf((files || []).flatMap(eventsOf)
      .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))),
  };
}
