// dash merge-order: the conductor saves the order in which the owner merges the open PRs of a group, and the Merge
// rows of "Needs you now" follow it, so the card and the conductor's owner message show the same order.
import path from 'node:path';

/** The server context keys used by dash merge-order. */
export const MERGE_ORDER_NEEDS = ['json', 'projByName', 'conductorNow', 'ledgerNow'];

/** The file name of the merge order in the folder of a group (`groups/<group>/`). */
export const MERGE_ORDER_FILE = 'merge-order.json';
/** The most PRs in one merge order. */
export const MERGE_ORDER_MAX = 50;
/** One PR of a merge order: `<project>#<number>`. Group 1 is the project, group 2 the number. */
const REF_RE = /^([A-Za-z0-9._-]+)#([1-9]\d{0,8})$/;

/**
 * Gives the PRs of the merge order `refs` (strings `<project>#<number>`) as `[{ project, pr }]`, in order, or
 * `{ error }` for a bad ref, a PR named twice or more than MERGE_ORDER_MAX PRs. `inGroup(project)` says whether the
 * project is in the group. Example: `['acme-api#453', 'acme-web#1206']` gives
 * `[{ project: 'acme-api', pr: 453 }, { project: 'acme-web', pr: 1206 }]`.
 */
export function parseMergeOrder(refs, inGroup) {
  if (!Array.isArray(refs) || !refs.length) return { error: 'name at least one PR as <project>#<number>' };
  if (refs.length > MERGE_ORDER_MAX) return { error: 'at most ' + MERGE_ORDER_MAX + ' PRs' };
  const out = [], seen = new Set();
  for (const r of refs) {
    const m = REF_RE.exec(String(r));
    if (!m) return { error: 'bad PR ' + JSON.stringify(String(r).slice(0, 80)) + ': write <project>#<number>' };
    if (!inGroup(m[1])) return { error: m[1] + ' is not a project of the group' };
    const k = m[1] + '#' + m[2];
    if (seen.has(k)) return { error: k + ' is named twice' };
    seen.add(k);
    out.push({ project: m[1], pr: +m[2] });
  }
  return out;
}

/**
 * Gives the saved merge order of the file text `text` as `[{ project, pr }]`; an empty, bad or old-shaped file gives [].
 * The page reads it as the `mergeOrder` field of the conductor in GET /api/ledger.
 */
export function readMergeOrder(text) {
  let d;
  try { d = JSON.parse(text); } catch { return []; }
  const prs = d && Array.isArray(d.prs) ? d.prs : [];
  return prs.filter((x) => x && typeof x.project === 'string' && Number.isInteger(x.pr) && x.pr > 0)
    .slice(0, MERGE_ORDER_MAX).map((x) => ({ project: x.project, pr: x.pr }));
}

/** Builds the dash merge-order route. */
export function mergeOrderRoutes(ctx) {
  const { json, projByName, conductorNow, ledgerNow } = ctx;

  /**
   * Saves (or with `clear: true` removes) the merge order of `b.group` from `b.prs` (`<project>#<number>` strings).
   * Gives 400 for a bad group or a bad PR list; a dashboard that does not own the conductors answers `{ ok: false, output }`.
   */
  const conductorMergeOrder = (b) => {
    const ledger = ledgerNow(), main = conductorNow();
    const group = String(b.group || '').toLowerCase();
    if (!ledger.groupChatProj(group)) return { code: 400, body: { error: 'bad group' } };
    if (!main.ownsConductors()) return { code: 200, body: { ok: false, output: main.NOT_OWNER } };
    const f = path.join(ledger.LEDGER_DIR, group, MERGE_ORDER_FILE);
    if (b.clear === true) { ledger.CONDUCTOR_IO.remove(f); return { code: 200, body: { ok: true, cleared: true } }; }
    const prs = parseMergeOrder(b.prs, (name) => (projByName(name) || {}).group === group);
    if (prs.error) return { code: 400, body: { error: prs.error } };
    ledger.CONDUCTOR_IO.write(f, JSON.stringify({ at: new Date().toISOString(), prs }) + '\n');
    return { code: 200, body: { ok: true, count: prs.length } };
  };

  const routes = [
    { method: 'POST', path: '/api/conductor/merge-order', handler: async ({ res, b }) => {
      const r = conductorMergeOrder(b);
      return json(res, r.code, r.body);
    } },
  ];
  return { routes, conductorMergeOrder };
}
