// ck-tab.js — the checklist of a group (its sprints and its conductor chat) as a tab, as plans and project chats are.
// The tab key is `ck:<group>`. A plan key is always `<project>/<slug>`, and a key with ':' and no '/' is no plan key,
// so the two cannot collide. tabsPrune() keeps such a key while the state has no item for it (its first part is no
// project name), so a saved checklist tab survives the start of the page before the first state.

/** The start of every checklist tab key. */
export const CK_TAB = 'ck:';
/** Tells if `key` is the key of a checklist tab. */
export const isCkKey = (key) => typeof key === 'string' && key.startsWith(CK_TAB);
/** Gives the tab key of the checklist of group `g`. */
export const ckTabKey = (g) => CK_TAB + g;

/**
 * Gives the tab item of the checklist key `key`, or undefined when the key is no checklist key or the group has no
 * project in `projects` (the /api/state list). The item has the fields that the tab strip and the pick read: `project`
 * is the first project of the group (the tab shows while the pick holds it), `ckGroup` is the group. The field is not
 * named `group`: a chat item with `group` is a conductor chat (features/chat/panel.js hasChat()).
 * Example: ckTabItem('ck:shop', [{ name: 'shop-api', group: 'shop' }]) gives
 * { key: 'ck:shop', kind: 'ck', ckGroup: 'shop', project: 'shop-api', title: 'shop', slug: 'shop', file: 'Checklist of shop (shop-api)' }.
 */
export function ckTabItem(key, projects) {
  if (!isCkKey(key) || !Array.isArray(projects)) return undefined;
  const g = key.slice(CK_TAB.length);
  const own = projects.filter((s) => s && s.group === g);
  if (!g || !own.length) return undefined;
  return { key, kind: 'ck', ckGroup: g, project: own[0].name, client: own[0].client, title: g, slug: g,
    file: 'Checklist of ' + g + ' (' + own.map((s) => s.name).join(', ') + ')' };
}

/** Tells if the pick `scope` shows the checklist tab of group `g`: all projects, the group, or a project of the group. */
export function ckTabInScope(scope, g, projects) {
  if (!scope || scope === 'group:' + g) return true;
  return projects.some((s) => s.name === scope && s.group === g);
}
