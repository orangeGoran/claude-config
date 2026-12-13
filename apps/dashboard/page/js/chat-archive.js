// chat-archive.js — the archive icon of the page and the archive action of a project chat, shared by the chat
// title strip, the ⌘K palette, the 💬 Chats side list and the tab right-click menu. A leaf module: no DOM access.

/** The archive icon (a box with a lid and a handle), drawn in the text color at the text size. */
export const ARCHIVE_ICON = '<svg class="arcico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="4" rx="1"/>' +
  '<path d="M5 9v10h14V9M10 12.5h4"/></svg>';

/**
 * Archives (`archived` true) or unarchives the project chat `p` (a /api/state item with kind 'chat') through
 * POST /api/project-chat/archive. An archive also closes the chat's tab. `post`, `closeSession` and `refresh` are the
 * page functions. Gives true when the server took the change.
 */
export async function setChatArchived(p, archived, { post, closeSession, refresh }) {
  if (!p || p.kind !== 'chat') return false;
  const r = await post('/api/project-chat/archive', { project: p.project, slug: p.slug, archived: !!archived });
  if (!r || !r.ok) return false;
  if (archived) closeSession(p.key);
  await refresh();
  return true;
}
