// The store of the slot shares: the group order and the weight of each group, and their two endpoints for ⚙ Settings.
// Pure helpers: ./group-share.js. Guide: docs/plans-dashboard.md, "Slot shares of the groups".
import path from 'node:path';
import { redact } from '../../core/watch.mjs';
import { goodWeight, groupList, shareSlots } from './group-share.js';

/**
 * Makes the store from the server context `ctx`. The file is `<CENTRAL>/group-shares.json`: `{ groups: [{ group, weight }] }`
 * in the group order. A missing or bad file gives the start values of `groupList()`. Each call reads the file, so all
 * dashboards see the same shares. `loadMaxRuns()` gives the run limit. Gives:
 * - `list(projects)`: the groups of `projects` in their order with their weights.
 * - `answer()`: the shares now, as GET /api/group-shares gives them: `{ maxRuns, groups: [{ group, weight, slots }] }`.
 * - `routes`: GET and POST /api/group-shares. A bad POST body saves nothing.
 * Example: a POST of `{ groups: [{ group: 'beta', weight: 5 }, { group: 'acme', weight: 5 }] }` → `beta` is first, and
 * each group has 5 of 10 slots.
 */
export function shareStore(ctx, loadMaxRuns) {
  const SHARES_FILE = path.join(ctx.CENTRAL, 'group-shares.json');
  const list = (projects) => groupList((ctx.loadJson(SHARES_FILE, null) || {}).groups, projects);
  const answer = () => {
    const maxRuns = loadMaxRuns(), groups = list(ctx.allProjects()), slots = shareSlots(groups, maxRuns);
    return { maxRuns, groups: groups.map((g) => ({ ...g, slots: slots[g.group] })) };
  };
  const failed = (res, e) => {
    console.log('group shares: ' + redact(e.message || e));
    return ctx.json(res, 500, { error: 'group shares error' });
  };
  const routes = [
    { method: 'GET', path: '/api/group-shares', handler: async ({ res }) => {
      let body;
      try { body = answer(); } catch (e) { return failed(res, e); }
      return ctx.json(res, 200, body);
    } },
    { method: 'POST', path: '/api/group-shares', handler: async ({ res, b }) => {
      const { groups } = b;
      let body;
      try {
        const known = new Set(list(ctx.allProjects()).map((g) => g.group));
        const names = Array.isArray(groups) ? groups.map((g) => g?.group) : [];
        // each group of the GET answer exactly one time: another window can have added or removed a group
        if (!Array.isArray(groups) || names.length !== known.size || new Set(names).size !== names.length || !names.every((n) => known.has(n)))
          return ctx.json(res, 400, { error: 'the groups changed: open Settings again' });
        if (!groups.every((g) => goodWeight(g.weight))) return ctx.json(res, 400, { error: 'weight must be 0 to 100' });
        const clean = groups.map(({ group, weight }) => ({ group, weight }));
        ctx.writeJsonFile(SHARES_FILE, { groups: [...clean.filter((g) => g.group), ...clean.filter((g) => !g.group)] });
        body = { ok: true, ...answer() };
      } catch (e) { return failed(res, e); }
      return ctx.json(res, 200, body);
    } },
  ];
  return { list, answer, routes };
}
