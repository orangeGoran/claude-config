import path from 'node:path';
import { mkdirSync, existsSync, openSync, readSync, closeSync, statSync, readFileSync } from 'node:fs';
import { leadPlanRequest } from '../../core/groups.mjs';
import { leadWorkOrigin } from '../conductor/lead-origin.mjs';
import { fileURLToPath } from 'node:url';
import { grantOwnerCommit, dropOwnerCommit } from './owner-commit.mjs';
import { commitRequest, commitOffer } from './commit-offer.js';

/** The absolute path of the script that runs a granted commit and its push in one call. */
const COMMIT_PUSH = fileURLToPath(new URL('./commit-push.mjs', import.meta.url));

/** The server context keys used by chat actions. */
export const CHAT_ACTIONS_NEEDS = ['chatNow', 'chatSessionNow', 'historyNow', 'conductorNow', 'ledgerNow', 'localLocks', 'prUpdateHeld', 'tilde', 'pipelineLive', 'genericRunInfo', 'redact', 'json', 'safeName', 'globalChatNow'];

/** Makes chat actions and routes from the server context. */
export function chatActionsRoutes(ctx) {
  const { localLocks, prUpdateHeld, tilde, pipelineLive, genericRunInfo, redact, json, safeName } = ctx;
  /**
   * Puts the text `intro` before the message `q` of a conductor or the chat for all groups when the session needs it: a new
   * session, or a session whose rules changed. Saves that in the chat state. Gives `{ q, a }`: the text to send and the chat
   * state as it is saved now, so a later save of the caller keeps `introHash` and `introOwed`.
   */
  const withIntro = (proj, slug, ch, q, intro) => {
    let a = ctx.chatNow().loadChat(proj, slug);
    // a new session gets the intro first, also before an owner message (D9); a second message
    // sent before claude reports the session id (a.current) must not get it again
    if ((!a.current && !ch.introSent) || a.introOwed) {
      ch.introSent = true;
      // a slash command (/model, /compact) must be the start of its message: it goes alone, and the
      // next message of the session carries the intro (introOwed is in the chat state, so it outlives a restart)
      const owed = q.startsWith('/');
      if (!owed) q = intro + '\n\n' + q;
      const h = owed ? a.introHash : ctx.conductorNow().introHash(intro);
      if (owed !== !!a.introOwed || h !== a.introHash) { a = { ...a, introOwed: owed, introHash: h }; ctx.chatNow().saveChat(proj, slug, a); }
    } else if (a.current && !q.startsWith('/') && a.introHash !== ctx.conductorNow().introHash(intro)) {
      // a session that started before the dashboard changed its rules gets the new rules once
      q = ctx.conductorNow().INTRO_CHANGED + '\n' + intro + '\n\n' + q;
      a = { ...a, introHash: ctx.conductorNow().introHash(intro) }; ctx.chatNow().saveChat(proj, slug, a);
    }
    return { q, a };
  };
  const chatMessage = async (proj, slug, b, opts = {}) => {
    const key = proj.name + '/' + slug;
    let q = String(b.text || '').trim().slice(0, 20000);
    const imgs = chatImages(b.images);
    if (imgs.error) return { ok: false, output: imgs.error };
    if (!q && !imgs.length) return { ok: false, output: 'Type a message first.' };
    const locked = () => (localLocks.has(key) || prUpdateHeld(proj, slug)
      ? { ok: false, output: 'A Push, Discard or PR update is running in this plan. Send it when that has finished.' } : null);
    const no = locked();
    if (no) return no;
    // the conductor runs in its group folder and the chat for all groups in its own, made at the first message
    if (proj.isGroup || proj.isAll) mkdirSync(proj.root, { recursive: true });
    const { wtPath } = ctx.chatNow().planSessions(proj, slug);
    let ch = ctx.chatNow().chats.get(key);
    // it is being closed (idle, a run starting, Stop, an account switch): let it go, then open the session again
    const letGo = async () => {
      if (!ch || !ch.closing) return;
      await new Promise((r) => { ch.child.once('exit', r); setTimeout(r, 5000); });
      if (ctx.chatNow().chats.get(key) === ch) ctx.chatNow().chats.delete(key);
      ch = ctx.chatNow().chats.get(key);
    };
    await letGo();
    // the open tab's claude may still run as a tab that is not open: it takes the message
    if (!ch) { chatTakeParked(proj, slug); ch = ctx.chatNow().chats.get(key); }
    // an idle claude of the account before a switch closes, and the session goes on with the account in use
    if (ch) { await ctx.chatSessionNow().chatAccountCheck(ch); await letGo(); }
    if (!ch) {
      if (!existsSync(wtPath)) return { ok: false, output: 'The folder ' + tilde(wtPath) + ' is gone, so the session cannot run there.' };
      if (existsSync(path.join(proj.plansDir, slug + '.md'))
        && (proj.hasPipeline ? await pipelineLive(proj, slug) : genericRunInfo(proj, slug).live))
        return { ok: false, output: 'A run or another chat is working in this plan right now. Send it when that has stopped.' };
    }
    // a Discard can take the lock while the checks above wait, and it resets the worktree. No await from here to chatSend()
    const late = locked();
    if (late) return late;
    if (!ch) {
      ch = ctx.chatSessionNow().chatStart(proj, slug, b);
      if (ch.error) return { ok: false, output: ch.error };
    } else ctx.chatSessionNow().applyModeModel(ch, b, false);   // the pickers change the open session, as the extension's do
    if (proj.isAll) q = withIntro(proj, slug, ch, q, ctx.globalChatNow().intro()).q;
    if (proj.isGroup) {
      const w = withIntro(proj, slug, ch, q, ctx.conductorNow().conductorIntro(proj.group)), a = w.a;
      q = w.q;
      // an owner message ends a pause (D11) and a wait for a usage limit (the owner may have switched the subscription)
      if (!opts.fromConductor && (a.paused || a.fails || a.limitUntil)) ctx.chatNow().saveChat(proj, slug, { ...a, paused: false, fails: 0, limitUntil: null });
      // an owner message closes the conductor's open owner message (plan 3b D11); a slash command (/model, /compact)
      // is no answer, so the message stays open
      if (!opts.fromConductor && !String(b.text || '').trim().startsWith('/')) try { ctx.ledgerNow().CONDUCTOR_IO.remove(ctx.conductorNow().askFile(proj.group)); } catch (e) { console.log('conductor ' + proj.group + ': ' + redact(String(e.message || e))); }
    }
    if (proj.isLead) {
      const la = ctx.chatNow().loadChat(proj, slug), intro = ctx.conductorNow().leadIntro(proj, slug);
      if (!ch.introSent && !la.current) {
        // a new lead session gets the intro first, also before a slash command: a lead never sends one alone (D9)
        ch.introSent = true;
        q = intro + '\n\n' + q;
        ctx.chatNow().saveChat(proj, slug, { ...la, introHash: ctx.conductorNow().introHash(intro) });
      } else if (la.current && !q.startsWith('/') && la.introHash !== ctx.conductorNow().introHash(intro)) {
        // a lead session that started before the dashboard changed its rules gets the new rules once
        q = ctx.conductorNow().INTRO_CHANGED + '\n' + intro + '\n\n' + q;
        ctx.chatNow().saveChat(proj, slug, { ...la, introHash: ctx.conductorNow().introHash(intro) });
      }
      // the plan request of the slot, for the "Planning now" group of the run strip (ctx.conductorNow().leadPlanning)
      const lb = ctx.chatNow().loadChat(proj, slug), planReq = leadPlanRequest(b.text, lb.planReq, !!lb.current);
      // the origin of the slot's work: the tickets and the sprint of each ticket the lead creates (#242 D6), from
      // each request, also one that does not run /skill-1-plan (a replan of a plan file)
      const readPlan = (name) => {
        for (const dir of ['.plans', '.plans/done']) try { return readFileSync(path.join(proj.root, dir, name + '.md'), 'utf8'); } catch {}
        return '';
      };
      const workOrigin = leadWorkOrigin(b.text, lb.workOrigin, !!lb.current, readPlan);
      if (JSON.stringify(planReq || null) !== JSON.stringify(lb.planReq || null) || JSON.stringify(workOrigin || null) !== JSON.stringify(lb.workOrigin || null))
        ctx.chatNow().saveChat(proj, slug, { ...lb, planReq, workOrigin });
    }
    const content = [];
    // a group chat, a lead chat and the chat for all groups have no plan file and no worktree: they take no selected lines (D10)
    const sel = proj.isGroup || proj.isLead || proj.isAll ? '' : selectionTag(proj, slug, wtPath, b.selection);
    if (sel) content.push({ type: 'text', text: sel });
    content.push(...imgs);
    if (q) content.push({ type: 'text', text: q });
    // the batch is carried from the send on, with no await in between, so no result can come before it (D5)
    if (proj.isGroup && opts.carry) ch.carrying = { kind: opts.carry, gen: opts.gen };
    // the shadow compare (conductor/shadow-run.mjs): a batch with a shadow id, or an owner message of the conductor while
    // its shadow is on. Only a send to an idle conductor gets a turn that collects its Bash commands; an owner message
    // sent during a turn still goes to the shadow (its context), with no compare
    const said = String(b.text || '').trim();
    const own = proj.isGroup && !opts.fromConductor && said && !said.startsWith('/') ? ctx.conductorNow().shadow.ownerId(proj.group, slug) : null;
    const shadowId = opts.shadow || own, claudeBusy = !!(ch.busy || ch.shadowTurn);
    if (shadowId && !claudeBusy) ch.shadowTurn = { id: shadowId, cmds: [] };
    // the owner's own words, without the intro that `q` can hold: `dash tell` can pass only these to the conductors
    if (proj.isAll) ctx.globalChatNow().said(ch, { text: String(b.text || '').trim().slice(0, 20000), images: imgs.length });
    ctx.chatSessionNow().chatSend(ch, { type: 'user', session_id: '', parent_tool_use_id: null, message: { role: 'user', content } });
    ch.busy = true;
    ch.partial = '';
    ctx.chatSessionNow().chatIdle(ch);
    ctx.chatSessionNow().chatEmitState(proj, slug);
    if (own) try { ctx.conductorNow().shadow.started(proj.group, own, said + (imgs.length ? '\n(' + imgs.length + ' pictures, not shown to the shadow)' : ''), 'owner', claudeBusy); }
    catch (e) { console.log('shadow ' + proj.group + ': ' + redact(String(e.message || e))); }
    return { ok: true };
  };
  // pasted pictures, as the image blocks the VS Code extension sends; the page scales them down first
  const CHAT_IMG_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
  const chatImages = (list) => {
    if (!Array.isArray(list) || !list.length) return [];
    if (list.length > 10) return { error: 'Send at most 10 images in one message.' };
    const out = [];
    for (const x of list) {
      const type = String(x?.media_type || ''), data = String(x?.data || '');
      if (!CHAT_IMG_TYPES.has(type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
        return { error: 'An image is not a PNG, JPEG, GIF or WebP picture.' };
      if (data.length > 7e6) return { error: 'An image is larger than 5 MB.' };
      out.push({ type: 'image', source: { type: 'base64', media_type: type, data } });
    }
    return out;
  };
  // lines picked in the diff or the plan, in the words the VS Code extension uses for them
  const selectionTag = (proj, slug, wtPath, s) => {
    if (!s || typeof s.text !== 'string' || !s.text.trim()) return '';
    const file = String(s.file || '');
    if (file && (file.startsWith('/') || file.split('/').some((x) => x === '..'))) return '';
    const abs = s.side === 'plan' ? ctx.chatNow().planPathOf(proj, slug) : file ? path.join(wtPath, file) : '';
    const where = !abs ? 'the dashboard' : s.side === 'old' ? 'the version before this pull request of ' + abs : abs;
    const lines = +s.start > 0 && +s.end >= +s.start ? 'the lines ' + +s.start + ' to ' + +s.end + ' from ' : 'this text ' + (abs ? 'from ' : 'in ');
    return '<ide_selection>The user selected ' + lines + where + ':\n' + s.text.slice(0, 20000) +
      '\n\nThis may or may not be related to the current task.</ide_selection>';
  };
  const chatAnswer = (proj, slug, b) => {
    // the ask can come from the claude of a tab that is not open (an Allow in a notification)
    const key = proj.name + '/' + slug;
    const ch = [ctx.chatNow().chats.get(key), ...ctx.chatNow().parkedOf(key)].find((c) => c && c.waits.has(b.id)), req = ch && ch.waits.get(b.id);
    if (!req) return { ok: false, output: 'The agent no longer waits for this answer.' };
    ch.waits.delete(b.id);
    // "for this chat": the rules claude suggested, kept for this session only
    const rules = (req.permission_suggestions || []).filter((s) => s.type === 'addRules')
      .map((s) => ({ ...s, destination: 'session' }));
    // "all edits": the session switches to acceptEdits, as the extension's "allow all edits" does
    const edits = b.edits && (req.permission_suggestions || []).some((s) => s.type === 'setMode' && s.mode === 'acceptEdits');
    if (edits) ch.mode = 'acceptEdits';
    // an approved plan ends Plan mode; the next turn's init says which mode claude went on in
    if (b.allow && req.tool_name === 'ExitPlanMode' && ch.mode === 'plan') ch.mode = 'default';
    // AskUserQuestion: the answers go into the tool's input, keyed by the question text, as the
    // extension's question form sends them
    let input = req.input || {};
    if (b.allow && req.tool_name === 'AskUserQuestion' && b.answers && typeof b.answers === 'object') {
      const asked = new Set((input.questions || []).map((q) => q.question));
      const answers = Object.fromEntries(Object.entries(b.answers)
        .filter(([q, a]) => asked.has(q) && typeof a === 'string' && a.trim()).map(([q, a]) => [q, a.trim().slice(0, 4000)]));
      if (!Object.keys(answers).length) { ch.waits.set(b.id, req); return { ok: false, output: 'Pick an answer first.' }; }
      input = { ...input, answers };
    }
    const response = b.allow
      ? { behavior: 'allow', updatedInput: input, ...(edits ? { updatedPermissions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] }
        : b.always && rules.length ? { updatedPermissions: rules } : {}) }
      : { behavior: 'deny', message: String(b.message || 'The user said no. Wait for their next message.').slice(0, 2000) };
    ctx.chatSessionNow().chatSend(ch, { type: 'control_response', response: { subtype: 'success', request_id: b.id, response } });
    ctx.chatSessionNow().chatEmitState(proj, slug);
    return { ok: true };
  };
  const chatStop = (proj, slug) => {
    const ch = ctx.chatNow().chats.get(proj.name + '/' + slug);
    if (!ch) return { ok: true };
    // a Stop during a delivered conductor turn pauses the delivery, whatever result follows (D11)
    if (ch.carrying) ch.stoppedByOwner = true;
    for (const id of ch.waits.keys())
      ctx.chatSessionNow().chatSend(ch, { type: 'control_response', response: { subtype: 'success', request_id: id,
        response: { behavior: 'deny', message: 'The user stopped this.', interrupt: true } } });
    ch.waits.clear();
    ctx.chatSessionNow().chatControl(ch, { subtype: 'interrupt' });
    // a turn that does not end on the interrupt ends with the process. A turn that did end may
    // be followed at once by a new one for the queued messages, and that one stays.
    const turns = ch.turnsEnded;
    setTimeout(() => { if (ctx.chatNow().chats.get(ch.key) === ch && ch.busy && ch.turnsEnded === turns) ctx.chatSessionNow().chatKill(ch); }, 8000);
    return { ok: true };
  };
  /**
   * Moves one running tool call of the chat (a Bash command or an Agent) to the background, as Ctrl+B does in the
   * terminal and "Run in background" does in the VS Code extension. It sends the control request background_tasks with
   * the tool_use_id `b.id`; claude then goes on with the turn while the task runs. Gives { ok } and a message when
   * the call was not moved (it ended, it already runs in the background, or the session turns background tasks off).
   */
  const chatBackground = async (proj, slug, b) => {
    const ch = ctx.chatNow().chats.get(proj.name + '/' + slug), id = String(b.id || '');
    if (!/^[\w-]{1,200}$/.test(id)) return { ok: false, output: 'bad tool call' };
    if (!ch || !ch.busy) return { ok: false, output: 'Nothing runs in this chat now.' };
    const r = await ctx.chatSessionNow().chatControl(ch, { subtype: 'background_tasks', tool_use_id: id });
    if (!r) return { ok: false, output: 'Claude did not answer. Try again.' };
    if (r.subtype !== 'success') return { ok: false, output: 'Could not move this to the background: ' + String(r.error || 'unknown error').slice(0, 300) };
    if (r.response && r.response.backgrounded === false)
      return { ok: false, output: 'Could not move this to the background. It may have just finished or already run in the background.' };
    return { ok: true };
  };
  // a run is starting in this folder: the chat gives way (its transcript stays) and lets go of
  // its pinned session, because a launch or resume starts a new session that reads the report.
  // Kept pinned, the panel showed the session from before the resume and never the new one.
  const chatEnd = (proj, slug) => {
    const ch = ctx.chatNow().chats.get(proj.name + '/' + slug);
    if (ch) ctx.chatSessionNow().chatKill(ch);
    for (const c of ctx.chatNow().parkedOf(proj.name + '/' + slug)) ctx.chatSessionNow().chatKill(c);
    const a = ctx.chatNow().loadChat(proj, slug);
    if (a.root || (!a.current && !a.fork)) return;   // a root chat moves on by itself in ctx.chatSessionNow().chatStart
    a.current = null; a.fork = false;
    ctx.chatNow().saveChat(proj, slug, a);
  };
  /**
   * Tells why the open claude `ch` of a chat cannot leave its tab, or '' when it can. A claude that works
   * (a turn, a permission ask or a background task) can leave only in a plan chat, with its session known.
   */
  const chatLeaveBlock = (proj, ch) => {
    if (!ch || ch.closing || !(ch.busy || ch.waits.size || ch.bg.size)) return '';
    return proj.isGroup || proj.isLead || proj.isAll || ch.fork || !ch.session ? 'The agent is still working. Stop it or wait for the answer first.' : '';
  };
  /**
   * Leaves the open claude `ch` of the chat `key`: one that works goes on as a tab that is not open
   * (chatPark), an idle one closes. Call chatLeaveBlock first.
   */
  const chatLeave = (key, ch) => {
    if (!ch) return;
    if (!ch.closing && (ch.busy || ch.waits.size || ch.bg.size)) return ctx.chatNow().chatPark(ch);
    ctx.chatNow().chats.delete(key);
    ch.child.kill();
  };
  /**
   * Makes the claude of the open tab the open claude again when it still runs as a tab that is not open,
   * so one session never gets two claudes. Does nothing while a Fork is pending (it makes a new session).
   */
  const chatTakeParked = (proj, slug) => {
    const key = proj.name + '/' + slug, a = ctx.chatNow().loadChat(proj, slug);
    if (ctx.chatNow().chats.has(key) || a.fork || !ctx.chatNow().parked.has(key)) return;
    const open = a.current ? a.current.id : ctx.chatNow().defaultSession(ctx.chatNow().planSessions(proj, slug));
    const c = ctx.chatNow().parkedOf(key).find((p) => p.session === open && !p.closing);
    if (!c) return;
    ctx.chatNow().chatUnpark(c);
    ctx.chatNow().chats.set(key, c);
    ctx.chatNow().chatNotes.delete(key);
    ctx.chatSessionNow().chatIdle(c);
  };
  // Fork: the next message goes on in a copy of this session. New chat: the next message
  // starts again from the run's latest session. Both leave the open claude (chatLeave).
  const chatRestart = (proj, slug, fork) => {
    const key = proj.name + '/' + slug, ch = ctx.chatNow().chats.get(key);
    const block = chatLeaveBlock(proj, ch);
    if (block) return { ok: false, output: block };
    chatLeave(key, ch);
    const a = ctx.chatNow().loadChat(proj, slug);
    if (fork) a.fork = true;
    else { a.current = null; a.fork = false; }
    // the next session gets the intro again (plan 3e D17): a fork with the refresh, a new chat with the intro
    delete a.introHash;
    // a conductor's New chat or Fork starts a new measure of the context
    if (proj.isGroup) Object.assign(a, { baseUsed: null, notes: null, notesFails: 0 });
    ctx.chatNow().saveChat(proj, slug, a);
    ctx.chatNow().chatNotes.delete(key);
    chatTakeParked(proj, slug);
    ctx.chatSessionNow().chatEmitState(proj, slug);
    ctx.chatSessionNow().chatEmit(key, 'history', {});
    return { ok: true };
  };
  // transcript file -> { key: 'size:mtimeMs', last }: the last message you sent in a tab's session.
  // A tab that is not open does not change, so its text comes from here and its transcript is not read again.
  const tabLastCache = new Map();
  const TAB_LAST_KEPT = 100;
  const TAB_TAIL_BYTES = 256 * 1024;
  /**
   * Give the last message you sent in a transcript, cut to 120 characters. Reads only the end of
   * the file (more when that end has no message of yours), and not through the shared transcript
   * cache, so many copy tabs do not push the open chats out of it.
   * @param {string} file the transcript file
   * @param {string} cwd the folder of the session (for the selection labels)
   * @param {number} size the size of the file
   * @returns {string} the text, or '' when there is none
   */
  const lastYouText = (file, cwd, size) => {
    for (let n = TAB_TAIL_BYTES; ; n *= 4) {
      const from = Math.max(0, size - n), buf = Buffer.alloc(size - from), t = { items: [], tools: new Map() };
      const fd = openSync(file, 'r');
      try { readSync(fd, buf, 0, buf.length, from); } finally { closeSync(fd); }
      const lines = buf.toString('utf8').split('\n');
      if (from > 0) lines.shift();   // the first line is cut
      for (const line of lines) ctx.historyNow().transcriptLine(t, line, cwd);
      const you = t.items.findLast((it) => it.k === 'you' && it.text);
      if (you || from === 0) return you ? String(you.text).slice(0, 120) : '';
    }
  };
  /**
   * Give the session tabs of a chat: the run's latest session (kind 'run'), then each copy
   * that Fork made, then the open session when it is in neither (a VS Code copy, kind 'copy').
   * A session with no transcript file gets no tab.
   * @param {object} a the chat file (loadChat), after followVscodeCopy
   * @param {{ wtPath: string, transcriptDir: string, sessions: { id: string }[] }} ps the result of planSessions
   * @returns {{ id: string, kind: 'run' | 'copy', at: number, last: string }[]}
   */
  const chatTabs = (a, ps) => {
    const ids = [], seen = new Set();
    const add = (id, kind) => { if (id && !seen.has(id)) { seen.add(id); ids.push({ id, kind }); } };
    add(ctx.chatNow().runSessions(ps).at(-1)?.id, 'run');
    for (const id of a.copies || []) add(id, 'copy');
    add(a.current ? a.current.id : ctx.chatNow().defaultSession(ps), 'copy');
    const tabs = [];
    for (const { id, kind } of ids) {
      const file = path.join(ps.transcriptDir, id + '.jsonl');
      let st;
      try { st = statSync(file); } catch { continue; }
      const key = st.size + ':' + st.mtimeMs, hit = tabLastCache.get(file);
      let last;
      if (hit && hit.key === key) last = hit.last;
      else {
        last = lastYouText(file, ps.wtPath, st.size);
        tabLastCache.delete(file);
        tabLastCache.set(file, { key, last });
        if (tabLastCache.size > TAB_LAST_KEPT) tabLastCache.delete(tabLastCache.keys().next().value);
      }
      tabs.push({ id, kind, at: st.mtimeMs, last });
    }
    return tabs;
  };
  /**
   * Switch the chat to one of its session tabs: the next message continues that session.
   * A click on the open tab only cancels a pending Fork. Leaves the open claude, as Fork does (chatLeave),
   * and opens the claude of the picked tab again when it still runs.
   * @param {object} proj the project
   * @param {string} slug the plan slug
   * @param {string} id the session id of the tab
   * @returns {{ ok: boolean, output?: string }}
   */
  const chatSwitch = (proj, slug, id) => {
    const key = proj.name + '/' + slug, ch = ctx.chatNow().chats.get(key);
    const block = chatLeaveBlock(proj, ch);
    if (block) return { ok: false, output: block };
    const a = ctx.chatNow().followVscodeCopy(proj, slug, ctx.chatNow().loadChat(proj, slug));
    const ps = ctx.chatNow().planSessions(proj, slug), tabs = chatTabs(a, ps), run = tabs.find((t) => t.kind === 'run');
    const tab = tabs.find((t) => t.id === id);
    if (!tab) return { ok: false, output: 'This session is not a tab of this chat.' };
    const open = a.current ? a.current.id : ctx.chatNow().defaultSession(ps);
    if (id === open) {
      a.fork = false;
      ctx.chatNow().saveChat(proj, slug, a);
      ctx.chatSessionNow().chatEmitState(proj, slug);
      return { ok: true };
    }
    // a claude that works goes on in its tab, which is not open any more
    chatLeave(key, ch);
    // the open session you leave: the pinned one, or the VS Code copy the chat opened by itself
    const leave = open;
    if (leave && tabs.some((t) => t.id === leave) && !ctx.chatNow().runSessions(ps).some((s) => s.id === leave) && !(a.copies || []).includes(leave)) {
      a.copies = [...(a.copies || []), leave];
      a.bases = { ...(a.bases || {}), [leave]: a.current ? a.current.base : run?.id || leave };
    }
    // at: the chat stays on the session you picked until its VS Code copy changes after this click
    if (tab.kind === 'run') a.current = { id, base: id, copy: false, at: Date.now() };
    else a.current = { id, base: (a.bases || {})[id] || run?.id || id, copy: true, at: Date.now() };
    a.fork = false;
    // the other session may know another intro: its next message gets the refresh (plan 3e D17)
    delete a.introHash;
    // a conductor that switches to another session starts a new measure of the context, as New chat does
    if (proj.isGroup) Object.assign(a, { baseUsed: null, notes: null, notesFails: 0 });
    ctx.chatNow().saveChat(proj, slug, a);
    ctx.chatNow().chatNotes.delete(key);
    chatTakeParked(proj, slug);
    ctx.chatSessionNow().chatEmitState(proj, slug);
    ctx.chatSessionNow().chatEmit(key, 'history', {});
    return { ok: true };
  };
  /**
   * Close a copy tab of the chat: its tab goes away and its claude stops, also when it still works.
   * Its transcript stays. When the copy is the open tab, the chat goes back to the run tab first (chatSwitch).
   * The run tab cannot be closed.
   * @param {object} proj the project
   * @param {string} slug the plan slug
   * @param {string} id the session id of the copy tab
   * @returns {{ ok: boolean, output?: string }}
   */
  const chatCloseTab = (proj, slug, id) => {
    const key = proj.name + '/' + slug, a = ctx.chatNow().followVscodeCopy(proj, slug, ctx.chatNow().loadChat(proj, slug));
    const ps = ctx.chatNow().planSessions(proj, slug), tabs = chatTabs(a, ps), tab = tabs.find((t) => t.id === id);
    if (!tab) return { ok: false, output: 'This session is not a tab of this chat.' };
    if (tab.kind === 'run') return { ok: false, output: 'The run tab cannot be closed.' };
    const run = tabs.find((t) => t.kind === 'run');
    if (id === (a.current ? a.current.id : ctx.chatNow().defaultSession(ps))) {
      if (!run) return { ok: false, output: 'Open another tab first.' };
      const r = chatSwitch(proj, slug, run.id);
      if (!r.ok) return r;
    }
    for (const c of ctx.chatNow().parkedOf(key)) if (c.session === id) ctx.chatSessionNow().chatKill(c);
    const b = ctx.chatNow().loadChat(proj, slug);
    b.copies = (b.copies || []).filter((x) => x !== id);
    if (b.bases) delete b.bases[id];
    ctx.chatNow().saveChat(proj, slug, b);
    ctx.chatSessionNow().chatEmitState(proj, slug);
    return { ok: true };
  };
  const chatSetMode = (proj, slug, b) => {
    const ch = ctx.chatNow().chats.get(proj.name + '/' + slug);
    if (!ch || ch.closing) return { ok: true };   // the next message starts the session with them
    ctx.chatSessionNow().applyModeModel(ch, b, true);
    ctx.chatSessionNow().chatEmitState(proj, slug);
    return { ok: true };
  };
  /** Gives the main value of the permission request `r`: its command, file, URL, pattern or skill, else ''. */
  const waitWhat = (r) => { const i = (r && r.input) || {}; return String(i.command || i.file_path || i.url || i.pattern || i.skill || ''); };
  // what the panel shows around the history: who it talks to, what it waits for
  const waitView = (id, r) => {
    const i = r.input || {};
    return {
      id, tool: r.display_name || r.tool_name, description: r.description || i.description || '',
      what: ctx.historyNow().clip(waitWhat(r), 2000),
      detail: r.tool_name === 'ExitPlanMode' ? ctx.historyNow().clip(i.plan, 20000) : r.tool_name === 'Bash' || r.tool_name === 'Read' ? '' : ctx.historyNow().toolInput(r.tool_name, i),
      plan: r.tool_name === 'ExitPlanMode',
      // AskUserQuestion: the page shows the questions with their options instead of Allow / Deny
      ask: r.tool_name === 'AskUserQuestion' && Array.isArray(i.questions) ? i.questions.slice(0, 8).map((q) => ({
        question: ctx.historyNow().clip(q.question, 2000), header: ctx.historyNow().clip(q.header, 60), multi: !!q.multiSelect,
        options: (Array.isArray(q.options) ? q.options : []).slice(0, 12).map((o) => ({ label: ctx.historyNow().clip(o.label, 200), description: ctx.historyNow().clip(o.description, 1000) })),
      })) : null,
      always: (r.permission_suggestions || []).some((s) => s.type === 'addRules'),
      edits: (r.permission_suggestions || []).some((s) => s.type === 'setMode' && s.mode === 'acceptEdits'),
    };
  };
  const chatState = (proj, slug) => {
    const key = proj.name + '/' + slug, ch = ctx.chatNow().chats.get(key), a = ctx.chatNow().followVscodeCopy(proj, slug, ctx.chatNow().loadChat(proj, slug));
    const ps = ctx.chatNow().planSessions(proj, slug);
    const latest = ctx.chatNow().defaultSession(ps);
    // each tab says if its claude works and if it asks for a permission: the open tab's claude, or one of a tab that is not open
    const away = ctx.chatNow().parkedOf(key);
    const tabs = chatTabs(a, ps).map((t) => {
      const c = away.find((p) => p.session === t.id) || (ch && ch.session === t.id ? ch : null);
      return { ...t, working: !!(c && !c.closing && (c.busy || c.bg.size || c.waits.size)), asks: !!(c && c.waits.size) };
    });
    return {
      live: !!ch, busy: !!(ch && ch.busy), bg: ch ? ch.bg.size : 0, mode: ch ? ch.mode : a.mode || null, model: ch ? ch.model : a.model || 'default',
      session: ch && ch.session ? ch.session : a.current ? a.current.id : latest,
      current: a.current || null, latest, fork: !!a.fork, tabs,
      waits: ch ? [...ch.waits].map(([id, r]) => waitView(id, r)) : [],
      partial: ch ? ch.partial : '', landing: ch ? ch.landing : [], last: ch ? ch.last : null, error: ctx.chatNow().chatNotes.get(key) || '',
      context: ctx.chatSessionNow().chatContext(proj, slug, ch, a),
      idleFrom: chatIdleFrom(proj, slug),
      startedAt: chatStartedAt(proj, slug),
      // a conductor's earlier sessions: the page shows one read-only (the Previous session button)
      earlier: ctx.historyNow().earlierSessions(proj, slug),
    };
  };
  // when the session began: the time of the first item in its transcript (a copy keeps its base's start)
  const chatStartedAt = (proj, slug) => {
    const tr = ctx.historyNow().chatTranscript(proj, slug);
    if (!tr) return null;
    try { return (ctx.historyNow().readTranscript(tr.file, tr.wtPath).items.find((it) => it.at) || {}).at || null; } catch { return null; }
  };
  // when the session last wrote to its transcript: the composer counts the idle time from it,
  // because the prompt cache usually expires after an hour without a request
  const chatIdleFrom = (proj, slug) => {
    const tr = ctx.historyNow().chatTranscript(proj, slug);
    try { return tr ? statSync(tr.file).mtimeMs : null; } catch { return null; }
  };
  const chatEvents = (req, res, proj, slug) => {
    const key = proj.name + '/' + slug;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    if (!ctx.chatNow().chatClients.has(key)) ctx.chatNow().chatClients.set(key, new Set());
    ctx.chatNow().chatClients.get(key).add(res);
    res.write('event: state\ndata: ' + JSON.stringify(chatState(proj, slug)) + '\n\n');
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    ctx.chatNow().chatWatchAdd(key, proj, slug);
    req.on('close', () => { clearInterval(ping); ctx.chatNow().chatClients.get(key)?.delete(res); });
  };

  /**
   * Sends the message `b` as chatMessage() does. With `b.commitAdd` and `b.commitMsg` (the git add line and the commit
   * message of a "Do it: commit" click), it first writes the owner grant of that commit in the chat's folder
   * (owner-commit.mjs), sends the request to run commit-push.mjs instead of the page's text, gives that text back as
   * `text`, and takes the grant back when the send fails. Only this owner route reads `commitAdd`: a conductor message
   * to a lead never carries a grant. The chat for all groups commits nothing: `commitAdd` is refused with no grant.
   */
  const chatSendOwner = async (proj, slug, b) => {
    let grant = null, text = null;
    if (proj.isAll && b.commitAdd != null) return { ok: false, output: 'The chat for all groups commits nothing.' };
    if (typeof b.commitAdd === 'string') {
      grant = grantOwnerCommit(ctx.chatNow().planSessions(proj, slug).wtPath, b.commitAdd, Date.now(), b.commitMsg);
      if (!grant.ok) return { ok: false, output: grant.error };
      if (typeof b.commitMsg === 'string' && b.commitMsg.trim()) { text = commitRequest(COMMIT_PUSH); b = { ...b, text }; }
    }
    const r = await chatMessage(proj, slug, b);
    if (grant && !(r && r.ok)) dropOwnerCommit(grant.file);
    return text && r && r.ok ? { ...r, text } : r;
  };

  const chatPost = (fn) => async (c) => {
    const k = ctx.ledgerNow().chatKind(c.b);
    if (k) {
      if (k.bad) return json(c.res, 400, { error: 'bad request' });
      if (!ctx.conductorNow().ownsConductors()) return json(c.res, 200, { ok: false, output: ctx.conductorNow().NOT_OWNER });
      // the delivery fields are never read from a body: chatMessage gets three arguments here
      return json(c.res, 200, await fn(k.proj, k.slug, c.b));
    }
    if (!c.proj || !safeName(c.b.slug)) return json(c.res, 400, { error: 'bad request' });
    return json(c.res, 200, await fn(c.proj, c.b.slug, c.b));
  };

  /**
   * Gives the handler of a GET chat path. A conductor chat: `group` and the slug `conductor`; a lead chat: `lead` and the
   * slug `lead`; the chat for all groups: `all=1` and the slug `global`; else a plan chat of `project`. It answers 400 `bad request` for a bad chat, a missing project or a bad
   * slug, else it gives the result of `fn(c, proj)`.
   */
  const chatGet = (fn) => async (c) => {
    const { res, url, slug, getProj } = c;
    const k = ctx.ledgerNow().chatKind({ group: url.searchParams.get('group'), lead: url.searchParams.get('lead'), all: url.searchParams.get('all'), slug });
    if (k && k.bad) return json(res, 400, { error: 'bad request' });
    const proj = k ? k.proj : getProj();
    if (!proj || !safeName(slug)) return json(res, 400, { error: 'bad request' });
    return fn(c, proj);
  };
  const routes = [
  // the GET chat paths: a plan chat, a conductor chat (`group`) or a lead chat (`lead`); chatGet() checks the chat
  { method: 'GET', path: '/api/chat', handler: chatGet(({ res, slug }, proj) => json(res, 200, chatState(proj, slug))) },
  { method: 'GET', path: '/api/chat/history', handler: chatGet(({ res, url, slug }, proj) => json(res, 200, ctx.historyNow().chatHistory(proj, slug,
    Object.fromEntries(['from', 'before', 'limit', 'view'].map((k) => [k, url.searchParams.get(k)]))))) },
  { method: 'GET', path: '/api/chat/meta', handler: chatGet(async ({ res, slug }, proj) => json(res, 200, await ctx.chatSessionNow().chatMeta(proj, slug))) },
  { method: 'GET', path: '/api/chat/image', handler: chatGet(({ res, url, slug }, proj) => {
    const im = ctx.historyNow().chatImage(proj, slug, url.searchParams.get('uuid') || '', url.searchParams.get('n') || '', url.searchParams.get('tool') || '');
    if (!im) return json(res, 404, { error: 'image not found' });
    res.writeHead(200, { 'Content-Type': im.type, 'Cache-Control': 'private, max-age=604800' });
    return res.end(im.data);
  }) },
  { method: 'GET', path: '/api/chat/events', handler: chatGet(({ req, res, slug }, proj) => chatEvents(req, res, proj, slug)) },
  // the POST chat paths of a plan chat, a conductor chat (`group`) or a lead chat (`lead`): chatPost() checks the chat
  { method: 'POST', path: '/api/chat/send', handler: chatPost(chatSendOwner) },
  { method: 'POST', path: '/api/chat/answer', handler: chatPost(chatAnswer) },
  { method: 'POST', path: '/api/chat/stop', handler: chatPost(chatStop) },
  { method: 'POST', path: '/api/chat/background', handler: chatPost(chatBackground) },
  { method: 'POST', path: '/api/chat/mode', handler: chatPost(chatSetMode) },
  { method: 'POST', path: '/api/chat/fork', handler: chatPost((p, s) => chatRestart(p, s, true)) },
  { method: 'POST', path: '/api/chat/new', handler: chatPost((p, s) => chatRestart(p, s, false)) },
  { method: 'POST', path: '/api/chat/switch', handler: chatPost((p, s, b) => chatSwitch(p, s, String(b.id || ''))) },
  { method: 'POST', path: '/api/chat/close-tab', handler: chatPost((p, s, b) => chatCloseTab(p, s, String(b.id || ''))) },
  ];
  return { routes, chatMessage, chatImages, selectionTag, chatAnswer, chatStop, chatBackground, chatEnd, chatLeaveBlock, chatLeave, chatTakeParked, chatRestart, lastYouText, chatTabs, chatSwitch, chatCloseTab, chatSetMode, waitWhat, waitView, chatState, chatStartedAt, chatIdleFrom, chatEvents, CHAT_IMG_TYPES, commitOffer };
}
