import path from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, unlinkSync, renameSync, statSync, appendFileSync, linkSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { capLines, redact } from '../../core/watch.mjs';
import { conductorSkips } from '../conductor/conductor.mjs';
import { NOTIFIERS, SHIPYARD_NOTIFIER, notifyFirst } from '../../../scout/scout.mjs';

export const WATCHER_NOTIFY_NEEDS = ['CENTRAL', 'PORT', 'WATCH_LOCK', 'loadJson', 'pidAlive', 'mutedNow', 'ledgerNow', 'chatNow', 'telegramNow'];
export const LOST_LOCK = new Error('lost the watcher lock');
export const ASK_BUTTONS = new Set(['Bash']);

export function watcherNotifyRoutes(ctx) {
const { CENTRAL, PORT, WATCH_LOCK, loadJson, pidAlive, mutedNow } = ctx;
const EVENTS_KEPT = 5000;
const watchFile = (proj) => path.join(proj.stateDir, 'watch.json');
const eventsFile = (proj) => path.join(proj.stateDir, 'events.jsonl');
const loadWatch = (proj) => {
  const w = loadJson(watchFile(proj), null);
  const blank = { prs: null, outcomes: null, runTickets: null, launched: {}, met: {}, waits: {}, errors: {}, subs: {}, triage: null, upgradeStale: null, questions: null,
    prBases: {}, prUpdates: {}, prStops: {}, pushWaits: {}, stacks: {}, lostRung: {}, since: new Date().toISOString(), checkedAt: null };
  return w && typeof w === 'object' ? { ...blank, ...w, since: w.since || blank.since } : blank;
};

// The lock: one JSON file that names the server that runs the watcher. Each side effect of a
// tick checks it first (fence), so a server that lost the lock stops at once.
const psCommand = (pid) => {
  try { return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', timeout: 5000 }).trim(); }
  catch { return null; }
};
let ownCommand = null;
const holdsLock = () => { try { return JSON.parse(readFileSync(WATCH_LOCK, 'utf8')).pid === process.pid; } catch { return false; } };
const fence = () => { if (!holdsLock()) throw LOST_LOCK; };
// link() fails when the file exists, so only one server gets it, and the lock is never half written
const linkLock = () => {
  const tmp = WATCH_LOCK + '.' + process.pid;
  ownCommand ??= psCommand(process.pid);
  // a lock with no command line could be judged stale by a server whose ps works: try next tick
  if (!ownCommand) return false;
  writeFileSync(tmp, JSON.stringify({ pid: process.pid, port: PORT, startedAt: new Date().toISOString(), cmd: ownCommand }));
  try { linkSync(tmp, WATCH_LOCK); return true; } catch { return false; } finally { try { unlinkSync(tmp); } catch {} }
};
// stale: unreadable and older than 10 s, a dead PID, or a PID that another program has now
const lockState = () => {
  let raw;
  try { raw = readFileSync(WATCH_LOCK, 'utf8'); } catch { return { gone: true }; }
  let l = null;
  try { l = JSON.parse(raw); } catch {}
  if (!l || typeof l !== 'object') {
    try { return { stale: Date.now() - statSync(WATCH_LOCK).mtimeMs > 10000, pid: null }; } catch { return { gone: true }; }
  }
  const pid = l.pid ?? null;
  if (!pid || !pidAlive(pid)) return { stale: true, pid };
  // a ps call that fails (load, timeout) says nothing: a live holder is never judged stale on it
  const cmd = psCommand(pid);
  if (cmd != null && cmd !== l.cmd) return { stale: true, pid };
  return { stale: false };
};
/** Takes the watcher lock when it is free or stale. Returns true when this server holds it now. */
const takeLock = () => {
  mkdirSync(CENTRAL, { recursive: true });
  if (linkLock()) return true;
  const s = lockState();
  if (s.gone) return linkLock();
  if (!s.stale) return false;
  // only one server can move the stale file away; the others get ENOENT and stop
  const moved = WATCH_LOCK + '.stale.' + process.pid;
  try { renameSync(WATCH_LOCK, moved); } catch { return false; }
  let m = null;
  try { m = JSON.parse(readFileSync(moved, 'utf8')); } catch {}
  const movedPid = m && typeof m === 'object' ? m.pid ?? null : null;
  if (movedPid !== s.pid) {   // another server replaced the lock in between: put it back
    try { linkSync(moved, WATCH_LOCK); } catch {}
    try { unlinkSync(moved); } catch {}
    return false;
  }
  try { unlinkSync(moved); } catch {}
  return linkLock();
};
const saveWatch = (proj, w) => {
  fence();
  mkdirSync(proj.stateDir, { recursive: true });
  const f = watchFile(proj);
  writeFileSync(f + '.tmp', JSON.stringify(w, null, 2) + '\n');
  renameSync(f + '.tmp', f);
};
/**
 * Appends events to the project's events.jsonl, one JSON line each. The file keeps its last 5000 lines.
 * When the conductor of the project's group is on, the same lines go to its queue first. `onQueued` is called directly
 * after the queue has the lines, so a caller knows it also when the later write of events.jsonl throws.
 */
const addEvents = (proj, list, { onQueued } = {}) => {
  if (!list.length) return;
  fence();
  mkdirSync(proj.stateDir, { recursive: true });
  const f = eventsFile(proj), at = new Date().toISOString();
  const lines = list.map((e) => JSON.stringify({ at, project: proj.name, ...e }) + '\n').join('');
  // the conductor's queue first, so a crash between the two writes repeats an event and never loses one (D5)
  // a queue that cannot be written loses the events for the conductor only: the event log and the later watcher steps go on
  // a run that only says it is running and an in-between lead reply are not news for the conductor (conductorSkips())
  const news = list.filter((e) => !conductorSkips(e));
  if (proj.group && news.length && ctx.ledgerNow().loadConductor(proj.group).on) {
    const qf = ctx.ledgerNow().conductorQueueFile(proj.group);
    try {
      mkdirSync(path.dirname(qf), { recursive: true });
      appendFileSync(qf, news.map((e) => JSON.stringify({ at, project: proj.name, ...e }) + '\n').join(''));
      if (onQueued) onQueued();
    } catch (e) { console.log('conductor ' + proj.group + ': cannot queue ' + news.length + ' events (' + redact(String(e.message || e)) + ')'); }
  }
  appendFileSync(f, lines);
  // the owner's Telegram rules (plan done, run failed): after the event log, so a Telegram error never loses an event
  try { ctx.telegramNow()?.onEvents(proj, list); } catch (e) { console.log('telegram ' + proj.name + ': ' + redact(String(e.message || e))); }
  let t = '';
  try { t = readFileSync(f, 'utf8'); } catch {}
  if (t.split('\n').length - 1 > EVENTS_KEPT) {
    writeFileSync(f + '.tmp', capLines(t, EVENTS_KEPT));
    renameSync(f + '.tmp', f);
  }
};
// the address a click opens: the domain setup-macos.sh gave Caddy, else the local port (the scout's dashUrl)
const dashUrl = () => {
  let host = '';
  try { host = (readFileSync(path.join(CENTRAL, 'caddy-site.caddy'), 'utf8').match(/^([^\s{]+)\s*\{/m) || [])[1] || ''; } catch {}
  return host ? 'https://' + host : 'http://127.0.0.1:' + PORT;
};
/**
 * Gives { title, subtitle, message } of a plan notification, read like a dashboard tab: the project
 * label, what happened and the PR number in the title, the plan title under it, and the detail
 * without links (a click on the notification opens the plan).
 */
const notifyParts = (proj, slug, plan, what, detail) => {
  const pr = plan && plan.pr && plan.pr.number;
  const name = String(plan && plan.title && plan.title !== slug ? plan.title : slug).replace(/^\d{8}-\d{6}-/, '');
  const msg = String(detail || '').replace(/\s*[—–-]?\s*https?:\/\/\S+/g, '').trim();
  return { title: [proj.short || proj.name, what, pr ? 'PR #' + pr : ''].filter(Boolean).join(' · '), subtitle: name, message: msg || what };
};
/** True when this server can send macOS notifications: DASH_NO_NOTIFY is not set, and it runs on macOS or has a DASH_NOTIFIER. */
const canNotify = () => !process.env.DASH_NO_NOTIFY && (!!process.env.DASH_NOTIFIER || process.platform === 'darwin');
/** Gives the flags of one notifier file: `extra` only for Shipyard and the custom DASH_NOTIFIER, never for terminal-notifier. */
const notifierArgsFor = (file, args, extra, custom) => (file === SHIPYARD_NOTIFIER || (!!custom && file === custom) ? [...args, ...extra] : args);
/**
 * Shows a macOS notification of notifyParts() with the first notifier that works (NOTIFIERS: Shipyard with its icon,
 * then terminal-notifier), else osascript. A click opens `query` on the dashboard (not with osascript).
 * `extra` are flags that only Shipyard and a custom DASH_NOTIFIER get (terminal-notifier does not know them);
 * `group` replaces the default group `plans-<query>`. It does not check the watcher lock: notifyMac does.
 */
const notifySend = ({ title, subtitle, message }, query, { extra = [], group } = {}) => {
  if (!canNotify()) return;
  const custom = process.env.DASH_NOTIFIER;
  const msg = redact(message);
  // a query that is a whole https link (a PO answer on GitHub) opens that page, else a page of the dashboard
  const open = /^https:\/\//.test(query) ? query : dashUrl() + '/' + query;
  const args = ['-title', title, '-subtitle', subtitle, '-message', msg, '-open', open, '-group', group || 'plans-' + query];
  notifyFirst(custom ? [custom] : NOTIFIERS, (f) => notifierArgsFor(f, args, extra, custom)).then((sent) => {
    if (!sent) execFile('osascript', ['-e', `display notification ${JSON.stringify(msg)} with title ${JSON.stringify(title)} subtitle ${JSON.stringify(subtitle)}`], () => {});
  });
};
/**
 * Tells if the registry entry `name` has `mute: true`. It reads the registry file at send time, so a mute that is
 * saved while a watcher tick runs counts for the notifications of that tick.
 */
/**
 * Shows a watcher notification (notifySend) for the project `proj` only while this server holds the watcher lock
 * (fence). Sends nothing for a muted project (registry `mute`). `opts` (optional) goes to notifySend, for example
 * `{ group: 'plans-quota' }` to replace the default group.
 */
const notifyMac = (proj, parts, query, opts) => {
  // canNotify() first: with notifications off, no registry read
  if (!proj || !canNotify() || mutedNow(proj.name)) return;
  fence();
  notifySend(parts, query, opts);
};
const selQuery = (proj, slug) => '?sel=' + encodeURIComponent(proj.name + '/' + slug);
// the tools whose ask shows its target, and the input field that holds it (as toolSummary reads it)
const ASK_TARGET = { Bash: 'command', Edit: 'file_path', Write: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' };
// the tools whose target is the whole input, so Allow / Deny approves only what the notification shows. A file tool
// shows its path, but Allow would approve the new content too, which nobody saw: no buttons.
const ASK_RUNG_KEPT = 20;
/**
 * Rings one notification for a chat permission ask, once per request id (the chat file keeps the last 20 rung ids
 * in `rung`, saved before the notifier runs: at most once, also across a restart). The ask gets Allow / Deny
 * (the Shipyard flags -askProject, -askSlug, -askId) only when the notification shows its whole input unchanged:
 * an ASK_BUTTONS tool (Bash), 1 to 120 printable ASCII characters with no space at the start or the end, no link,
 * and nothing that redact() hides.
 * A file tool ask shows the tool and the path, with no buttons. Every other ask shows the tool name alone. A conductor's or a lead chat's ask never gets the buttons (its answer needs `group` or `lead`), and its click opens the group's checklist. An ask of the chat for all groups gets no buttons, and its click opens the dashboard. No watcher lock: only the server that owns the chat sees its ask.
 * A muted project (registry `mute`, mutedNow()) rings nothing.
 */
const noteAsk = (ch, id, request) => {
  try {
    if (!canNotify() || !id) return;
    const { proj, slug } = ch;
    // a muted project (registry `mute`) gets no server notification, also for an ask; the id is not marked as rung
    if (!proj.isGroup && mutedNow(proj.name)) return;
    const a = ctx.chatNow().loadChat(proj, slug);
    const rung = Array.isArray(a.rung) ? a.rung : [];
    if (rung.includes(id)) return;
    ctx.chatNow().saveChat(proj, slug, { ...a, rung: [...rung, id].slice(-ASK_RUNG_KEPT) });
    const tool = String(request?.tool_name || 'a tool');
    const field = Object.hasOwn(ASK_TARGET, tool) ? ASK_TARGET[tool] : null;
    const target = field ? request?.input?.[field] : undefined;
    // the notification must show the target exactly: notifyParts() trims the text and removes links, redact() hides secrets
    const full = typeof target === 'string' && /^[\x20-\x7e]{1,120}$/.test(target) && target.trim() === target
      && !/https?:\/\//.test(target) && redact(target) === target;
    const detail = full ? tool + ': ' + target : tool;
    // a conductor's chat (group project "group:<name>") is answered with `group`, a lead chat ("lead:<name>") with
    // `lead`, and the chat for all groups with `all`, not `project`: no buttons
    const extra = full && ASK_BUTTONS.has(tool) && !proj.isGroup && !proj.isLead && !proj.isAll ? ['-askProject', proj.name, '-askSlug', slug, '-askId', String(id)] : [];
    // a click opens the chat: a conductor's chat shows beside its group's checklist, as the other group notifications
    // open; a lead chat shows there too (its lead line has Open); the chat for all groups has no link: it opens the dashboard
    const query = proj.isAll ? '' : proj.isGroup || proj.isLead ? '?checklist=' + encodeURIComponent(proj.group) : selQuery(proj, slug);
    notifySend(notifyParts(proj, slug, null, 'asks for permission', detail), query, { extra, group: 'plans-ask-' + id });
  } catch (e) { console.log('ask notification of ' + ch.key + ': ' + redact(String(e.message || e))); }
};

  return { routes: [], watchFile, eventsFile, loadWatch, psCommand, holdsLock, fence, lockState, takeLock, saveWatch, addEvents, dashUrl, notifyParts, canNotify, notifyMac, selQuery, noteAsk, ensureOwnCommand: () => (ownCommand ??= psCommand(process.pid)) };
}
