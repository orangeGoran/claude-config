// The chat for all project groups: its chat project, its start arguments, its state and the one path that passes the owner's
// words to the group conductors (`dash tell`). The /api/chat paths take the chat with `all=1` (chatKind() of the checklist
// feature). Guide: docs/plans-dashboard.md, "The chat for all groups".
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMIT_SLACK_MS, redact } from '../../core/watch.mjs';
import { CHAT_COMMANDS, GLOBAL_NAME, GLOBAL_SLUG, TELL_MAX, TURN_GAP_MS, dashPrefix, globalIntroText } from './global-chat.mjs';
import { addOwnerText, endOwnerTurn, pickOwnerText, textStart } from './owner-text.mjs';

/** The server context keys used by the chat for all groups. */
export const GLOBAL_CHAT_NEEDS = ['CENTRAL', 'DASH_REPO', 'PORT', 'allProjects', 'chatNow', 'json', 'addEvents', 'holdsLock',
  'ledgerNow', 'conductorNow', 'conductorSoon', 'loadConductor', 'loadChat', 'CONDUCTOR_SLUG'];

/** The hook script that refuses each tool call that is not a command of the chat. */
const GUARD = fileURLToPath(new URL('./guard.mjs', import.meta.url));
/** The fields that the body of a `tell` can have. A text is not one of them: the server adds the owner's own words. */
const TELL_FIELDS = ['groups', 'all', 'message'];

/** Makes the helpers and the route of the chat for all groups from the server context. */
export function globalChatRoutes(ctx) {
  const { CENTRAL, DASH_REPO, PORT, allProjects, json } = ctx;
  const dashCmd = dashPrefix(DASH_REPO, PORT);

  /**
   * Gives the chat "project" of the chat for all groups (`isAll: true`), with the fields of a conductor's one, or null when
   * no registered project has a group. Its folder is not below `groups/`, because a group can have any name.
   */
  const proj = () => {
    if (!allProjects().some((p) => p.group)) return null;
    const d = path.join(CENTRAL, 'all-groups');
    return { name: GLOBAL_NAME, isAll: true, root: d, plansDir: d + '/no-plans', doneDir: d + '/no-plans',
      stateDir: d, logsDir: d + '/logs', hasPipeline: false, launchers: [] };
  };

  /** Gives the intro of a session, with the groups of the registry as they are now. */
  const intro = () => {
    const groups = new Map();
    for (const p of allProjects()) if (p.group) groups.set(p.group, [...(groups.get(p.group) || []), p.name]);
    return globalIntroText({ dashCmd, groups: [...groups].map(([group, projects]) => ({ group, projects: projects.sort() }))
      .sort((a, b) => a.group.localeCompare(b.group)) });
  };

  /**
   * Gives the start arguments of the chat's claude: `{ args, allow }`. Only the tool Bash, no MCP server of the settings, a
   * hook for every tool and one allow rule per command of the chat. A hook that cannot start ends with exit code 2, which
   * blocks the tool; `disableAllHooks: false` keeps the hook on when a user setting turns the hooks off.
   */
  const startArgs = () => {
    const q = (x) => "'" + String(x).replace(/'/g, "'\\''") + "'";
    const hook = { type: 'command', command: [process.execPath, GUARD, dashCmd].map(q).join(' ') + ' || exit 2' };
    const settings = { disableAllHooks: false, hooks: { PreToolUse: [{ matcher: '*', hooks: [hook] }] } };
    return { args: ['--tools', 'Bash', '--strict-mcp-config', '--settings', JSON.stringify(settings)],
      allow: CHAT_COMMANDS.map((c) => 'Bash(' + dashCmd + ' ' + c + ':*)') };
  };

  /** Gives the live chat, or undefined. */
  const live = () => ctx.chatNow().chats.get(GLOBAL_NAME + '/' + GLOBAL_SLUG);

  /** Gives the state of the chat for the page: `{ live, busy, asks }`. A background task counts as busy, as for a conductor. */
  const state = () => {
    const c = live();
    return { live: !!c, busy: !!(c && (c.busy || (c.bg && c.bg.size > 0))), asks: !!(c && c.waits.size > 0) };
  };

  /**
   * Keeps the owner's words `text` of a send to the live chat `ch`, before the send makes it busy. `images` is the number of
   * pictures. The number of a message is the time in seconds, or the last one plus 1. The saved chat state keeps the last
   * number (never a text), so also after a restart or New chat a number never names another message.
   */
  const said = (ch, { text, images }) => {
    const { loadChat, saveChat } = ctx.chatNow(), a = loadChat(ch.proj, GLOBAL_SLUG);
    const now = Date.now(), n = Math.max(Math.floor(now / 1000), (a.ownerLast || 0) + 1);
    saveChat(ch.proj, GLOBAL_SLUG, { ...a, ownerLast: n });
    ch.ownerOpen = addOwnerText(ch.ownerOpen, { n, text, images, busy: ch.busy, gap: now - (ch.ownerEndedAt || 0) < TURN_GAP_MS });
  };
  /** Closes the owner's messages of the turn that ended now in the live chat `ch` (endOwnerTurn()). */
  const turnEnd = (ch) => {
    ch.ownerOpen = endOwnerTurn(ch.ownerOpen, { background: ch.bg.size > 0 || !!ch.ownerBackground });
    ch.ownerBackground = ch.bg.size > 0;
    ch.ownerEndedAt = Date.now();
  };
  /** Notes that the background tasks of the live chat `ch` changed: claude can start a turn of its own after one. */
  const background = (ch) => { ch.ownerBackground = true; };

  /** Tells why a new line waits in the queue of `group`, whose conductor has the settings `s`: `paused`, `limit` or null. */
  const waitsFor = (gp, s) => {
    const a = ctx.loadChat(gp, ctx.CONDUCTOR_SLUG);
    // a switch off and on ends the pause and the limit, at the next delivery
    if (a.gen !== s.gen) return null;
    if (a.paused) return 'paused';
    return Number.isFinite(a.limitUntil) && Date.now() < a.limitUntil + LIMIT_SLACK_MS ? 'limit' : null;
  };

  /** Puts `message` into the queue of the conductor of `group`. Gives `{ group, result, waits }`. */
  const tellGroup = (group, message) => {
    const s = ctx.loadConductor(group), gp = ctx.ledgerNow().groupChatProj(group);
    if (!s.on) return { group, result: 'off', waits: null };
    if (message.sent.includes(group)) return { group, result: 'already', waits: waitsFor(gp, s) };
    let queued = false;
    const event = { type: 'owner-message', group, text: message.text, ...(message.images ? { images: message.images } : {}), by: 'owner' };
    try { ctx.addEvents(gp, [event], { onQueued: () => { queued = true; message.sent.push(group); } }); } catch (e) {
      console.log('tell ' + group + ': ' + redact(String((e && e.message) || e)));
    }
    if (!queued) return { group, result: 'failed', waits: null };
    ctx.conductorSoon(group);
    return { group, result: 'sent', waits: waitsFor(gp, s) };
  };

  /**
   * Passes one open message of the owner to the conductors of the groups in the body `b` (`groups` or `all: true`, and
   * `message`, its number). The text comes only from the live chat, never from the body. Returns `{ code, body }`.
   */
  const tell = (b) => {
    const wrong = (error) => ({ code: 400, body: { error } }), no = (output) => ({ code: 200, body: { ok: false, output } });
    if (!b || typeof b !== 'object' || Object.keys(b).some((k) => !TELL_FIELDS.includes(k))) return wrong('bad request');
    if ((b.groups === undefined) === (b.all === undefined) || (b.all !== undefined && b.all !== true)) return wrong('bad request');
    if (b.groups !== undefined && !(Array.isArray(b.groups) && b.groups.length && b.groups.every((g) => typeof g === 'string'))) return wrong('bad request');
    if (b.message !== undefined && !(Number.isSafeInteger(b.message) && b.message >= 1)) return wrong('bad request');
    const groups = [...new Set(b.all ? allProjects().map((p) => p.group).filter(Boolean).sort() : b.groups.map((g) => g.toLowerCase()))];
    if (!groups.every((g) => ctx.ledgerNow().groupChatProj(g))) return wrong('bad group');
    if (!ctx.holdsLock()) return no(ctx.conductorNow().NOT_OWNER);
    // from here to the writes there is no await, so a new message of the owner cannot come in between
    const ch = live();
    const { message, error } = pickOwnerText(ch && ch.busy && !ch.closing ? ch.ownerOpen : [], b.message);
    if (error) return no(error);
    if (message.text.length > TELL_MAX) {
      return no('Nothing was sent. The message has ' + message.text.length + ' characters, and at most ' + TELL_MAX + ' can go to a conductor. Ask the owner to send a shorter one.');
    }
    return { code: 200, body: { ok: true, text: textStart(message.text), groups: groups.map((g) => tellGroup(g, message)) } };
  };

  const routes = [{ method: 'POST', path: '/api/global-chat/tell', handler: async ({ res, b }) => {
    const r = tell(b);
    return json(res, r.code, r.body);
  } }];

  return { routes, slug: GLOBAL_SLUG, proj, intro, startArgs, state, said, turnEnd, background };
}
