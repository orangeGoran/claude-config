import { existsSync, readdirSync, readFileSync, statSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { planStamp } from '../contracts-jump/contracts-jump.mjs';
import { makeTitleQueue } from './chat-titles.mjs';
import { makeChatSearch, isLeadRead } from './chat-search.mjs';

/** The server context keys used by project chats. */
export const PROJECT_CHAT_NEEDS = ['chatNow', 'chatMessage', 'transcriptDirFor', 'tilde', 'redact', 'json', 'pngBytes', 'copyDir', 'clipboardImageJxa', 'SUMMARY_MODEL', 'ENV', 'NO_SUMMARY', 'allProjects'];

/** Makes the project chat functions and routes from the server context. */
export function projectChatRoutes(ctx) {
  const { transcriptDirFor, tilde, redact, json } = ctx;
  // the short titles of the summary model (DASH_NO_SUMMARY turns them off, as the plan summaries)
  const titles = makeTitleQueue({ chatNow: ctx.chatNow, transcriptDirFor, SUMMARY_MODEL: ctx.SUMMARY_MODEL, ENV: ctx.ENV });
  // --- project chats (the ⌘N sheet): a root chat with no plan file, docs/plans-dashboard.md "New session" ---
  /** The slug of a project chat: `chat-` and the stamp of its start. A plan slug starts with a digit, so they never meet. */
  const PROJECT_CHAT = /^chat-\d{8}-\d{6}$/;
  // the text search of the Chats side view: one object, so its text cache lives as long as the server
  const chatSearch = makeChatSearch({ chatNow: ctx.chatNow, transcriptDirFor, allProjects: () => ctx.allProjects(), PROJECT_CHAT });
  const NO_PLAN_SKILL = 'This project has no /skill-1-plan. Set it up with /bootstrap-project first.';
  /** Gives true when the project has the project skill /skill-1-plan, which a "New plan" chat sends. */
  const hasPlanSkill = (proj) => existsSync(path.join(proj.root, '.claude', 'skills', 'skill-1-plan', 'SKILL.md'));
  /**
   * Gives every project chat of `proj`, archived ones too, newest first, with only the small fields
   * that the page needs: `{ slug, type, title, asked, createdAt, lastActive, archived, pinned, ids, chatting, chatWaits }`.
   * `ids` holds the Claude session ids of the chat (its own sessions, the current one and its base, a lead session), for the search.
   * `title` is the title of the summary model (`aiTitle`), else the first line of the first message; `asked` is that first line.
   * `lastActive` is the time of the last write to the chat's transcript (one stat per chat), else `createdAt`.
   * A chat with no `aiTitle` that does not work goes into the title queue.
   */
  const projectChatsOf = (proj) => {
    const pins = new Set(loadPins(proj));
    let names = [];
    try { names = readdirSync(path.join(proj.stateDir, 'ask')); } catch { return []; }
    const dir = transcriptDirFor(proj.root);
    const out = [];
    for (const n of names) {
      const slug = n.endsWith('.json') ? n.slice(0, -5) : '';
      if (!PROJECT_CHAT.test(slug)) continue;
      const a = ctx.chatNow().loadChat(proj, slug);
      if (a.chat !== 'ask' && a.chat !== 'plan') continue;
      const ch = ctx.chatNow().chats.get(proj.name + '/' + slug);
      let lastActive = a.createdAt || null;
      const id = ch?.session || a.current?.id;
      let seen = false;
      if (id) try { lastActive = statSync(path.join(a.dir ? transcriptDirFor(a.dir) : dir, id + '.jsonl')).mtime.toISOString(); seen = true; } catch {}
      const chatting = !!(ch?.busy || ch?.bg.size || ctx.chatNow().parkedWorking(proj.name + '/' + slug));
      // the title is made from the first question and its answer: the transcript of the first session of the chat
      const first = (Array.isArray(a.own) && a.own[0]) || a.current?.base || id;
      if (!a.aiTitle && !chatting && seen && !ctx.NO_SUMMARY) titles.want(proj, slug, first, lastActive);
      // fromLead: a past lead session opened from Lead history (checklist/lead-history.mjs): its row gets the lead icon;
      // leadRead: no message was sent in it yet (no session of its own), so it was only read and gets no Chats row
      const ids = [...new Set([...(Array.isArray(a.own) ? a.own : []), id, a.current?.base, a.fromLead?.session].filter((x) => typeof x === 'string' && x))];
      out.push({ slug, type: a.chat, title: a.aiTitle || a.title || slug, asked: a.title || '', createdAt: a.createdAt || null, lastActive, archived: !!a.archived, pinned: pins.has(slug), ids,
        fromLead: !!(a.fromLead && a.fromLead.session), leadRead: isLeadRead(a),
        chatting, chatWaits: ch?.waits.size || 0 });
    }
    return out.sort((x, y) => (x.slug < y.slug ? 1 : x.slug > y.slug ? -1 : 0));
  };
  /**
   * Starts a project chat in the repo root of `proj` with `b = { type: 'ask' | 'plan', text, mode, model }`.
   * The chat starts in `b.mode` (the mode the page last used); a missing or unknown mode gives "Ask before edits" (`default`). A `plan` chat sends
   * `/skill-1-plan <text>`. `own` (only from server code, never from a request) holds more fields of the chat file: `title`, and
   * `dir`, the folder of the chat in place of the repo root (the merge session of a sprint worktree). Gives `{ ok: true, slug }` or `{ ok: false, output }`; a failed start leaves no chat file.
   */
  const projectChatStart = async (proj, b, own = {}) => {
    const type = b.type;
    let text = String(b.text || '').trim();
    // a question can be only a pasted picture; a new plan needs words for /skill-1-plan
    const pics = Array.isArray(b.images) && b.images.length > 0;
    if (!text && (type === 'plan' || !pics)) return { ok: false, output: 'Type a message first.' };
    if (type === 'plan') {
      if (!hasPlanSkill(proj)) return { ok: false, output: NO_PLAN_SKILL };
      // the owner may type the command out of habit: it is sent once (only the whole command, so /skill-1-planner stays)
      text = text.replace(/^\/skill-1-plan(?:\s+|$)/, '');
      if (!text) return { ok: false, output: 'Type a message first.' };
    }
    const slug = 'chat-' + planStamp(new Date());
    const title = text ? text.split('\n').find((l) => l.trim()).trim().slice(0, 80) : 'Question about an image';
    const file = ctx.chatNow().chatFile(proj, slug);
    try {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ root: true, current: null, fork: false, chat: type, title, createdAt: new Date().toISOString(), ...own }, null, 2), { flag: 'wx' });
    } catch (e) {
      if (e && e.code === 'EEXIST') return { ok: false, output: 'A chat with this name exists. Try again in one second.' };
      return { ok: false, output: 'Cannot write ' + tilde(file) + ': ' + ((e && e.code) || 'unknown') };
    }
    let r;
    try {
      // the chat starts in the mode the page last used; chatMessage makes an unknown mode "Ask before edits"
      r = await ctx.chatMessage(proj, slug, { text: type === 'plan' ? '/skill-1-plan ' + text : text, images: b.images, mode: b.mode, model: b.model });
    } catch (e) {
      try { rmSync(file, { force: true }); } catch (e2) { console.log('project chat ' + proj.name + ': cannot remove ' + redact(String(e2.code || e2))); }
      console.log('project chat ' + proj.name + ': ' + redact(String(e.message || e)));
      return { ok: false, output: 'The chat could not start (' + ((e && e.code) || 'error') + '). The server log has the details.' };
    }
    if (!r.ok) { rmSync(file, { force: true }); return r; }
    return { ok: true, slug };
  };
  /**
   * Sets `archived` of a project  Gives null when the chat file is missing or is not a project
   * chat, `{ ok: false, output }` while the agent works (a turn or a background task), else `{ ok: true }`.
   */
  const projectChatArchive = (proj, slug, archived) => {
    const a = ctx.chatNow().loadChat(proj, slug);
    if (!a.chat) return null;
    const ch = ctx.chatNow().chats.get(proj.name + '/' + slug);
    if ((ch && (ch.busy || ch.bg.size)) || ctx.chatNow().parkedWorking(proj.name + '/' + slug)) return { ok: false, output: 'The agent is still working. Stop it or wait for the answer first.' };
    ctx.chatNow().saveChat(proj, slug, { ...a, archived });
    return { ok: true };
  };
  /** The file of the pinned project chats of `proj`: a JSON list of slugs. Not the chat file: a turn saves that file from an old copy. */
  const pinsFile = (proj) => path.join(proj.stateDir, 'chat-pins.json');
  /** Gives the slugs of the pinned project chats of `proj`; a missing or bad file gives []. */
  const loadPins = (proj) => {
    try {
      const v = JSON.parse(readFileSync(pinsFile(proj), 'utf8'));
      return Array.isArray(v) ? v.filter((s) => typeof s === 'string' && PROJECT_CHAT.test(s)) : [];
    } catch { return []; }
  };
  /**
   * Pins (`pinned` true) or unpins the project chat `slug` of `proj`. A pin also works while the agent works.
   * Gives null when the chat file is missing, `{ ok: false, output }` when the pin file cannot be written, else `{ ok: true }`.
   */
  const projectChatPin = (proj, slug, pinned) => {
    if (!ctx.chatNow().loadChat(proj, slug).chat) return null;
    const pins = loadPins(proj).filter((s) => s !== slug);
    if (pinned) pins.push(slug);
    try {
      mkdirSync(proj.stateDir, { recursive: true });
      writeFileSync(pinsFile(proj), JSON.stringify(pins));
    } catch (e) { return { ok: false, output: 'Cannot write ' + tilde(pinsFile(proj)) + ': ' + ((e && e.code) || 'unknown') }; }
    return { ok: true };
  };
  const routes = [
  // the ⌘N sheet: a project chat has no slug before it starts (docs/plans-dashboard.md, "New session")
  { method: 'POST', path: '/api/project-chat', handler: async ({ res, b, proj }) => {
    if (!proj) return json(res, 400, { error: 'bad project' });
    if (b.type !== 'ask' && b.type !== 'plan') return json(res, 400, { error: 'bad type' });
    return json(res, 200, await projectChatStart(proj, b));
  } },
  { method: 'POST', path: '/api/project-chat/archive', handler: async ({ res, b, proj }) => {
    if (!proj || !PROJECT_CHAT.test(String(b.slug || '')) || typeof b.archived !== 'boolean') return json(res, 400, { error: 'bad request' });
    const r = projectChatArchive(proj, b.slug, b.archived);
    return r === null ? json(res, 404, { error: 'not a project chat' }) : json(res, 200, r);
  } },
  { method: 'POST', path: '/api/project-chat/pin', handler: async ({ res, b, proj }) => {
    if (!proj || !PROJECT_CHAT.test(String(b.slug || '')) || typeof b.pinned !== 'boolean') return json(res, 400, { error: 'bad request' });
    const r = projectChatPin(proj, b.slug, b.pinned);
    return r === null ? json(res, 404, { error: 'not a project chat' }) : json(res, 200, r);
  } },
  // Copy image of a sprint table: the page draws the PNG; the server puts it on the macOS clipboard, because a page
  // on http://shipyard.test is not a secure context and cannot write an image to the clipboard itself
  { method: 'POST', path: '/api/clipboard-image', handler: async ({ res, b }) => {
    const png = ctx.pngBytes(b.png);
    if (!png) return json(res, 400, { error: 'bad png' });
    const file = path.join(ctx.copyDir(), 'shipyard-share.png');
    try { mkdirSync(ctx.copyDir(), { recursive: true }); writeFileSync(file, png); } catch { return json(res, 500, { error: 'cannot write the image' }); }
    const err = await new Promise((r) => execFile('osascript', ['-l', 'JavaScript', '-e', ctx.clipboardImageJxa(), file], (e) => r(e)));
    return err ? json(res, 500, { error: 'the clipboard refused the image' }) : json(res, 200, { ok: true });
  } },
  // the Chats side view search: the chats with every word in one question or answer (docs/plans-dashboard.md, "Chats side view").
  // projects: a comma list of names; no parameter searches every project, an empty value none
  { method: 'GET', path: '/api/chat-search', handler: async ({ res, url }) => {
    const p = url.searchParams;
    const names = p.has('projects') ? String(p.get('projects') || '').split(',').map((s) => s.trim()).filter(Boolean) : null;
    try {
      return json(res, 200, { hits: await chatSearch.search(p.get('q') || '', names) });
    } catch (e) {
      // a fixed answer: the error text can hold a path
      console.log('chat search: ' + redact(String((e && e.message) || e)));
      return json(res, 500, { error: 'The chat search failed.' });
    }
  } },
  ];
  return { routes, PROJECT_CHAT, hasPlanSkill, projectChatsOf, projectChatStart, projectChatArchive, projectChatPin };
}
