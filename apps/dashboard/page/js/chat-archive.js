// chat-archive.js — the archive icon of the page and the archive action of a project chat, shared by the chat
// title strip, the ⌘K palette, the 💬 Chats side list and the tab right-click menu. A leaf module: no DOM access.

import { icon } from './icons.js';

/** The archive icon (a box with a lid and a handle) of icons.js, drawn in the text color at the text size. */
export const ARCHIVE_ICON = icon('archive');

/** How long a local archive pick wins over a /api/state answer that does not show it yet (ms). */
const LOCAL_MS = 15000;

/**
 * The archive picks of this page that the server state does not show yet: chat key → { on, at }. setChatArchived()
 * writes it, applyArchiveLocal() reads it on each state answer. Tests reset it with clearArchiveLocal().
 */
export const archiveLocal = {};
/** Removes every local archive pick (for tests). */
export const clearArchiveLocal = () => { for (const k of Object.keys(archiveLocal)) delete archiveLocal[k]; };

/**
 * Puts the local archive picks into the /api/state list `projects` (each project chat gets `archived` as picked), so a
 * state answer that started before the pick does not move the row back. It removes from `local` each pick that is older
 * than 15 s at `now`, whose chat is gone, or that the answer already shows.
 */
export function applyArchiveLocal(projects, local, now) {
  for (const [key, m] of Object.entries(local)) {
    const proj = projects.find((s) => key.startsWith(s.name + '/') && (s.chats || []).some((c) => s.name + '/' + c.slug === key));
    const c = proj && proj.chats.find((x) => proj.name + '/' + x.slug === key);
    if (now - m.at > LOCAL_MS || !c || !!c.archived === m.on) { delete local[key]; continue; }
    if (m.on) c.archived = true; else delete c.archived;
  }
}

/**
 * Archives (`archived` true) or unarchives the project chat `p` (a /api/state item with kind 'chat') through
 * POST /api/project-chat/archive. The row moves at once (the page item and archiveLocal change before the post, and
 * `paint`, when given, draws the list); an archive also closes the chat's tab at once. A refused answer puts the old
 * value back. `post`, `closeSession`, `refresh` and `paint` are the page functions. Gives true when the server took the change.
 */
export async function setChatArchived(p, archived, { post, closeSession, refresh, paint }) {
  if (!p || p.kind !== 'chat') return false;
  const on = !!archived, was = !!p.archived;
  const set = (v) => { if (v) p.archived = true; else delete p.archived; };
  set(on);
  archiveLocal[p.key] = { on, at: Date.now() };
  if (paint) paint();
  if (on) closeSession(p.key);
  let r = null;
  try { r = await post('/api/project-chat/archive', { project: p.project, slug: p.slug, archived: on }); } catch { r = null; }
  if (!r || !r.ok) {
    set(was);
    delete archiveLocal[p.key];
    if (paint) paint();
    return false;
  }
  await refresh();
  return true;
}
