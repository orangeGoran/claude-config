// The server part of the sprint label (docs/plans-dashboard.md, "The sprint label"): the record file
// groups/<group>/sprint-labels.json and the sync that makes the label `sprint:<name>` in each GitHub repo of the group and
// puts it on the sprint's tickets, through ctx.gh() (REST `gh api`). The watcher sprint step (sprintTick() in ./routes.mjs)
// calls sync() in the dashboard that holds the watcher lock. Pure helpers: ./sprint-label.mjs
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { groupRepos, isGone } from './sprint-issue.mjs';
import { LABEL_COLOR, labelName, labelText, labelTargets, labelWork, keyRef } from './sprint-label.mjs';
import { redact } from '../../core/watch.mjs';

/** The most GitHub calls that one sync makes for one group, so a big sprint spreads its labels over a few ticks. */
export const LABEL_CALLS_MAX = 30;

/**
 * Makes the sprint label part of the sprints area from the server context `ctx` (SPRINTS_NEEDS of ./routes.mjs).
 * `dir(group)` gives the group folder. Gives `{ loadLabels, sync }`.
 * Example: the active sprint `lang-demo` of group `acme` (repos `example/acme-api`, `example/acme-web`) with the ticket
 * `#41 … @acme-api` → sync() makes `sprint:lang-demo` in both repos, puts it on example/acme-api#41 and saves
 * `{ "lang-demo": { repos: [...], tickets: ['example/acme-api#41'], error: null, at } }`. The next tick makes no call.
 */
export function sprintLabelSync(ctx, { dir }) {
  /** Gives the path of the record file of `group`. */
  const labelFile = (group) => path.join(dir(group), 'sprint-labels.json');
  /** The groups whose broken record file was logged (one log line until the file is good again). */
  const brokenLogged = new Set();

  /** Reads the records of `group`. A missing file gives {}; a file that cannot be read or is not a JSON object gives null. */
  const loadLabels = (group) => {
    let text;
    try { text = readFileSync(labelFile(group), 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? {} : null; }
    try {
      const v = JSON.parse(text);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch { return null; }
  };
  /** Writes the records `data` of `group`: first ctx.fence() (it throws LOST_LOCK), then a temp file and a rename. */
  const saveLabels = (group, data) => {
    ctx.fence();
    const f = labelFile(group), tmp = f + '.tmp.' + process.pid;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
    renameSync(tmp, f);
  };

  /**
   * Syncs the labels of the active and paused sprints (with no errors) of `list` for `group`. For each sprint it makes
   * the label in each GitHub repo of the group and in each other repo of a ticket (a GET first, a POST only when GitHub
   * says 404), puts the label on each ticket, and takes it off a ticket that left the sprint. An ended sprint keeps its
   * labels as history. Each good call is saved at once, so a failed call is the only one that the next tick repeats; an
   * issue that GitHub says is gone counts as done. At most LABEL_CALLS_MAX calls per tick. A gh failure saves the error
   * and does not throw; a lost watcher lock throws ctx.LOST_LOCK.
   */
  const sync = async (group, list) => {
    const recs = loadLabels(group);
    if (!recs) {
      if (!brokenLogged.has(group)) { brokenLogged.add(group); console.log('sprint label ' + group + ': the record file cannot be read'); }
      return;
    }
    brokenLogged.delete(group);
    const work = (list || []).filter((s) => (s.sprint.status === 'active' || s.sprint.status === 'paused') && !s.sprint.errors.length);
    if (!work.length) return;
    const reg = ctx.allProjects().filter((p) => p.group === group);
    const repos = groupRepos(reg);
    if (!repos.length) return;
    /** Gives the project to run gh in for `repo`: its group project, else the first group project with a GitHub repo. */
    const projectOf = (repo) => (repos.find((r) => r.repo.toLowerCase() === repo.toLowerCase()) || repos[0]).project;
    const data = { ...recs };
    let calls = 0;
    const call = async (repo, args, input) => { calls++; return ctx.gh(projectOf(repo), args, input); };

    for (const s of work) {
      const name = s.name, label = labelName(name), enc = encodeURIComponent(label);
      const rec = { repos: [], tickets: [], error: null, ...(data[name] && typeof data[name] === 'object' ? data[name] : {}) };
      const targets = labelTargets(s.sprint, reg);
      const all = [...repos];
      for (const t of targets) if (!all.some((r) => r.repo.toLowerCase() === t.repo.toLowerCase())) all.push({ repo: t.repo });
      const todo = labelWork(rec, all, targets);
      if (!todo.create.length && !todo.add.length && !todo.remove.length) continue;
      const save = (patch) => { Object.assign(rec, patch, { at: new Date().toISOString() }); data[name] = rec; saveLabels(group, data); };
      const fail = (out) => {
        const err = redact(ctx.ghProblem(String(out || '')));
        if (rec.error !== err) console.log('sprint label ' + group + '/' + name + ': ' + err);
        save({ error: err });
      };
      let failed = false;
      for (const r of todo.create) {
        if (calls >= LABEL_CALLS_MAX) return;
        const got = await call(r.repo, ['api', 'repos/' + r.repo + '/labels/' + enc]);
        if (!got.ok) {
          if (!isGone(got.output)) { fail(got.output); failed = true; break; }
          ctx.fence();
          const made = await call(r.repo, ['api', '-X', 'POST', 'repos/' + r.repo + '/labels', '--input', '-'],
            JSON.stringify({ name: label, color: LABEL_COLOR, description: labelText(name) }));
          if (!made.ok) { fail(made.output); failed = true; break; }
        }
        save({ repos: [...rec.repos, r.repo.toLowerCase()], error: null });
      }
      if (failed) continue;
      for (const t of todo.add) {
        if (calls >= LABEL_CALLS_MAX) return;
        ctx.fence();
        const res = await call(t.repo, ['api', '-X', 'POST', 'repos/' + t.repo + '/issues/' + t.number + '/labels', '--input', '-'],
          JSON.stringify({ labels: [label] }));
        if (!res.ok && !isGone(res.output)) { fail(res.output); failed = true; break; }
        save({ tickets: [...rec.tickets, t.key], error: null });
      }
      if (failed) continue;
      for (const k of todo.remove) {
        if (calls >= LABEL_CALLS_MAX) return;
        const ref = keyRef(k);
        if (ref) {
          ctx.fence();
          const res = await call(ref.repo, ['api', '-X', 'DELETE', 'repos/' + ref.repo + '/issues/' + ref.number + '/labels/' + enc]);
          if (!res.ok && !isGone(res.output)) { fail(res.output); break; }
        }
        save({ tickets: rec.tickets.filter((x) => x !== k), error: null });
      }
    }
  };

  /**
   * Gives the `label` field of one sprint of GET /api/ledger: `{ name, url, count, error }`, or null when the sprint has
   * no record or its record has no repo yet. `url` is a GitHub issue search for the label in the repos of the record;
   * `count` the number of labelled tickets. `recs` is a loadLabels() result (read now when not given).
   * Example: `lang-demo` with the repo `example/acme-api` gives the url
   * `https://github.com/search?type=issues&q=label%3A%22sprint%3Alang-demo%22%20repo%3Aexample%2Facme-api`.
   */
  const labelOf = (group, name, recs = loadLabels(group)) => {
    const r = recs && recs[name];
    if (!r || typeof r !== 'object' || !Array.isArray(r.repos) || !r.repos.length) return null;
    const q = 'label:"' + labelName(name) + '" ' + r.repos.map((x) => 'repo:' + x).join(' ');
    return { name: labelName(name), url: 'https://github.com/search?type=issues&q=' + encodeURIComponent(q),
      count: Array.isArray(r.tickets) ? r.tickets.length : 0, error: r.error || null };
  };

  return { loadLabels, labelOf, sync };
}
