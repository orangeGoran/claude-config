import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { chatRules, localRepos, permissionArgs, CHAT_RULES_RE } from '../../core/run-rules.mjs';
import { changedParents, createdTickets, leadBetween, CONDUCTOR_SLUG } from '../conductor/conductor.mjs';
import { chatTurnLine, appendChatTurn } from '../../insights.mjs';
import { redact, turnLimitStop } from '../../core/watch.mjs';

/**
 * The start flags of the conductor chat: only the Bash and Read tools (with no Skill tool, the skill list is not sent)
 * and no MCP servers of the settings. Slash commands stay on, so the owner's /compact and /model work.
 */
export const CONDUCTOR_TRIM_ARGS = ['--tools', 'Bash,Read', '--strict-mcp-config'];

/** The server context keys used by the live chat session. */
export const CHAT_SESSION_NEEDS = ['chatNow', 'historyNow', 'conductorNow', 'usageNow', 'chatState', 'noteAsk', 'waitWhat', 'worktreeOf', 'allProjects', 'prOpenNow', 'PROJECT_CHAT', 'ENV', 'DASH_REPO', 'telegramNow', 'sprintsNow', 'globalChatNow'];

/** Makes the live chat session helpers from the server context. */
export function chatSessionRoutes(ctx) {
  const { chatState, noteAsk, waitWhat, worktreeOf, allProjects, prOpenNow, PROJECT_CHAT, ENV, DASH_REPO } = ctx;
  // --- the live session ---
  const chatSend = (ch, o) => { try { ch.child.stdin.write(JSON.stringify(o) + '\n'); } catch {} };
  const chatControl = (ch, request) => new Promise((resolve) => {
    const id = 'dash-' + Math.random().toString(36).slice(2);
    ch.pending.set(id, resolve);
    chatSend(ch, { type: 'control_request', request_id: id, request });
    setTimeout(() => { if (ch.pending.delete(id)) resolve(null); }, 20000);
  });
  const chatEmit = (key, event, data) => {
    for (const res of ctx.chatNow().chatClients.get(key) || []) res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n');
  };
  const chatEmitState = (proj, slug) => {
    const key = proj.name + '/' + slug;
    if ((ctx.chatNow().chatClients.get(key) || new Set()).size) chatEmit(key, 'state', chatState(proj, slug));
  };
  // the transcript is written around the time stdout says so: look a little later, and again
  const chatHistorySoon = (ch) => {
    clearTimeout(ch.histTimer);
    clearTimeout(ch.histAgain);
    ch.histTimer = setTimeout(() => chatEmit(ch.key, 'history', {}), 250);
    ch.histAgain = setTimeout(() => chatEmit(ch.key, 'history', {}), 1000);
  };
  // claude prints a finished text block at once but logs it with the whole message, so after a
  // long tool input the log has it seconds later. Until then the block stays in the live area.
  // Ids grow across restarts, so a page never takes a new block for one that has landed.
  let chatLandSeq = Date.now();
  const chatLanded = (ch, items) => {
    while (ch.landing.length) {
      const l = ch.landing[0];
      if (!items.some((it) => it.k === 'agent' && it.mid === l.mid && it.text === l.text)) return;
      ch.landing.shift();
      ch.landed = l.id;
    }
  };
  const chatLandWatch = (ch) => {
    if (ch.landTimer) return;
    ch.landTimer = setInterval(() => {
      const was = ch.landing.length;
      const tr = was && ctx.chatNow().chats.get(ch.key) === ch && ctx.historyNow().chatTranscript(ch.proj, ch.slug);
      if (tr) chatLanded(ch, ctx.historyNow().readTranscript(tr.file, tr.wtPath).items);
      if (ch.landing.length < was) chatEmit(ch.key, 'history', {});
      if (!ch.landing.length || ctx.chatNow().chats.get(ch.key) !== ch) { clearInterval(ch.landTimer); ch.landTimer = null; }
    }, 200);
  };
  // closing marks the chat at once: a message sent before its exit opens a new session
  const chatKill = (ch) => { ch.closing = true; ch.child.kill(); };
  /**
   * Closes the claude `ch` when the owner switched the Claude account after it started and it has no work now, so its
   * next message opens the session again on the account in use. A claude that works keeps its account until it is idle.
   */
  const chatAccountCheck = async (ch) => {
    const old = () => ch.account !== ctx.usageNow().accountNow() && ch.session && !ch.closing && !ch.busy && !ch.waits.size && !ch.bg.size;
    if (old() && !(await ctx.chatNow().shellsRunning(ch.child.pid)) && old()) chatKill(ch);
  };
  const chatIdle = (ch) => {
    clearTimeout(ch.idleTimer);
    ch.idleTimer = setTimeout(async () => {
      if (ch.busy || ch.waits.size || ch.bg.size || await ctx.chatNow().shellsRunning(ch.child.pid)) return chatIdle(ch);
      // an idle claude of a tab that is not open closes too: its next message opens it again
      if ((ctx.chatNow().chats.get(ch.key) !== ch && !ctx.chatNow().isParked(ch)) || ch.busy) return;
      chatKill(ch);
    }, ctx.chatNow().CHAT_IDLE_MS);
  };
  // 4, 8: the mode and the model the page asks for. The mode is sent only when it differs from
  // the session's, which claude reports at each turn (it leaves Plan mode on its own), unless the
  // person picked it just now.
  const MODEL_RE = /^[A-Za-z0-9.[\]-]{1,60}$/;
  const chatModel = (m) => (MODEL_RE.test(m || '') ? m : 'default');
  // the mode and the model of a chat: the live chat's, else the ones its record saved last
  const savedModeModel = (ch, a) => ch ? { mode: ch.mode, model: ch.model }
    : { mode: ctx.chatNow().CHAT_MODES.includes(a.mode) ? a.mode : 'default', model: chatModel(a.model) };
  const applyModeModel = (ch, b, picked) => {
    if (ctx.chatNow().CHAT_MODES.includes(b.mode) && (picked || b.mode !== ch.mode)) {
      ch.mode = b.mode;
      chatControl(ch, { subtype: 'set_permission_mode', mode: b.mode });
    }
    const model = chatModel(b.model);
    if (model !== ch.model) { ch.model = model; chatControl(ch, { subtype: 'set_model', model }).then(() => chatContextRefresh(ch)); }
    chatMetaSave(ch);
  };
  // the chat record keeps the mode and the model too: a chat that closed (idle, restart) starts
  // again in them when the conductor or the lead path opens it without the page (savedModeModel)
  const chatMetaSave = (ch) => {
    const a = ctx.chatNow().loadChat(ch.proj, ch.slug);
    if (a.mode !== ch.mode || a.model !== ch.model) ctx.chatNow().saveChat(ch.proj, ch.slug, { ...a, mode: ch.mode, model: ch.model });
    if (!ch.metaFile || !existsSync(ch.metaFile)) return;
    try {
      const m = JSON.parse(readFileSync(ch.metaFile, 'utf8'));
      // bg: the background tasks that still run, so a reconnect after a restart knows them (#381)
      writeFileSync(ch.metaFile, JSON.stringify({ ...m, session: ch.session, fork: ch.fork, mode: ch.mode, model: ch.model, bg: [...ch.bg] }));
    } catch {}
  };
  // how full the session's context is, asked of claude itself: the count includes the system
  // prompt and tools. It is asked when the session opens, at the end of each turn (a /compact is
  // a turn), after a model change (the window can differ), and at most every CHAT_CONTEXT_MS
  // during a long turn. The last answer is saved for the time the session is closed.
  const CHAT_CONTEXT_MS = 15000;
  const chatContextRefresh = async (ch) => {
    ch.contextAt = Date.now();
    const r = await chatControl(ch, { subtype: 'get_context_usage' });
    const u = r && r.subtype === 'success' && r.response;
    if (!u || !Number.isFinite(u.totalTokens) || ctx.chatNow().chats.get(ch.key) !== ch) return;
    ch.context = { used: u.totalTokens, max: u.maxTokens || 0 };
    const a = ctx.chatNow().loadChat(ch.proj, ch.slug);
    // a conductor's first measure of a session is its base for the growth rule of the fresh session (D2)
    const base = ch.proj.isGroup && a.baseUsed == null ? { baseUsed: u.totalTokens } : {};
    ctx.chatNow().saveChat(ch.proj, ch.slug, { ...a, context: { ...ch.context, session: ch.session }, ...base });
    chatEmitState(ch.proj, ch.slug);
  };
  // closed session: the last answer's size from the transcript, or after a compact the saved one
  const chatContext = (proj, slug, ch, a) => {
    if (ch && ch.context) return ch.context;
    const tr = ctx.historyNow().chatTranscript(proj, slug);
    if (!tr) return null;
    const saved = a.context || {};
    const used = ctx.historyNow().readTranscript(tr.file, tr.wtPath).used || (saved.session === tr.id ? saved.used : 0);
    return used ? { used, max: saved.max || 0 } : null;
  };
  // the commands, skills and models a session in that folder offers: from the open chat, or a
  // claude started only to answer the first question of the protocol (no message is sent)
  const chatMetaCache = new Map();   // cwd -> { at, commands, models }
  const metaOf = (r) => r && r.subtype === 'success' && r.response ? {
    at: Date.now(),
    commands: (r.response.commands || []).map((c) => ({ name: c.name, description: String(c.description || '').slice(0, 300), hint: c.argumentHint || '' })),
    models: (r.response.models || []).map((m) => ({ value: m.value, name: m.displayName || m.value, description: m.description || '' })),
  } : null;
  const chatMetaLookups = new Map();   // cwd -> the lookup running now, shared by every page asking
  const chatMeta = (proj, slug) => {
    const { wtPath } = ctx.chatNow().planSessions(proj, slug);
    const hit = chatMetaCache.get(wtPath);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return Promise.resolve({ ok: true, ...hit });
    if (!chatMetaLookups.has(wtPath))
      chatMetaLookups.set(wtPath, chatMetaProbe(wtPath).finally(() => chatMetaLookups.delete(wtPath)));
    return chatMetaLookups.get(wtPath);
  };
  const chatMetaProbe = async (wtPath) => {
    if (!existsSync(wtPath)) return { ok: false, commands: [], models: [] };
    const child = spawn('claude', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
      '--permission-prompt-tool', 'stdio'], { cwd: wtPath, env: ENV, stdio: ['pipe', 'pipe', 'ignore'] });
    const probe = { child, pending: new Map() };
    const ended = () => { for (const f of probe.pending.values()) f(null); probe.pending.clear(); };
    child.on('error', ended);
    child.on('exit', ended);
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try {
          const j = JSON.parse(line), f = j.type === 'control_response' && probe.pending.get(j.response?.request_id);
          if (f) { probe.pending.delete(j.response.request_id); f(j.response); }
        } catch {}
      }
    });
    child.stdin.on('error', () => {});
    const m = metaOf(await chatControl(probe, { subtype: 'initialize' }));
    // the window size, so a session never chatted with can already show its percent
    const u = m && await chatControl(probe, { subtype: 'get_context_usage' });
    child.kill('SIGTERM');
    if (!m) return { ok: false, commands: [], models: [] };
    m.contextMax = u?.response?.maxTokens || 0;
    chatMetaCache.set(wtPath, m);
    return { ok: true, ...m };
  };
  /**
   * Gives the owner and the kind of a chat for the chat usage log: a conductor (its group), a lead (its project and group),
   * a project chat ('planning' for a "New plan" chat, else 'project'), a chat on a plan ('plan') or the chat for all
   * groups ('global', with no project and no group).
   */
  const chatUsageOwner = (proj, slug) => {
    if (proj.isAll) return { project: null, group: null, kind: 'global' };
    if (proj.isGroup) return { project: null, group: proj.group, kind: 'conductor' };
    if (proj.isLead) return { project: proj.project, group: proj.group || null, kind: 'lead' };
    if (PROJECT_CHAT.test(slug)) return { project: proj.name, group: proj.group || null, kind: ctx.chatNow().loadChat(proj, slug).chat === 'plan' ? 'planning' : 'project' };
    return { project: proj.name, group: proj.group || null, kind: 'plan' };
  };
  const chatOnLine = (ch, j) => {
    const { proj, slug } = ch;
    // the conductor's idle check waits for 3 quiet seconds; the answer to a control request does not count
    if (j.type !== 'control_response') ch.lastLineAt = Date.now();
    // the conductor's Bash commands of a turn with a shadow: the dash calls in them are its actions in the compare
    if (j.type === 'assistant' && ch.shadowTurn && ch.shadowTurn.cmds.length < 100) for (const b of j.message?.content || [])
      if (b.type === 'tool_use' && b.name === 'Bash' && typeof b.input?.command === 'string') ch.shadowTurn.cmds.push(b.input.command);
    if (j.type === 'rate_limit_event') {
      ctx.usageNow().usageClaudeSave(j.rate_limit_info, { account: ch.account });
      // a rejected event of this turn: the turn's result tells the conductor to wait for the reset
      if (j.rate_limit_info?.status === 'rejected') ch.turnLimit = j.rate_limit_info;
    }
    // the claude of a tab that is not open: its lines change its tab's state, never the open tab's view
    const away = ctx.chatNow().isParked(ch);
    if (away && j.session_id && j.session_id !== ch.session && !j.parent_tool_use_id) {
      // its session got a new id: its tab follows it
      const a = ctx.chatNow().loadChat(proj, slug), from = ch.session;
      ch.session = j.session_id;
      if ((a.copies || []).includes(from)) {
        a.copies = a.copies.map((id) => (id === from ? j.session_id : id));
        a.bases = { ...(a.bases || {}), [j.session_id]: (a.bases || {})[from] || from };
        ctx.chatNow().saveChat(proj, slug, a);
      }
      chatMetaSave(ch);
      chatEmitState(proj, slug);
    } else if (j.session_id && j.session_id !== ch.session && !j.parent_tool_use_id) {
      ch.session = j.session_id;
      const a = ctx.chatNow().loadChat(proj, slug);
      if (ch.fork && a.current && j.session_id !== a.current.id) {
        // a fork of a session that is not its own base and not a recorded copy (a VS Code copy the
        // chat followed): record it first, so its tab stays when the new copy takes its place
        const from = a.current.id, keep = from !== a.current.base && !(a.copies || []).includes(from);
        a.copies = [...new Set([...(a.copies || []), ...(keep ? [from] : []), j.session_id])];
        a.bases = { ...(a.bases || {}), ...(keep ? { [from]: a.current.base } : {}), [j.session_id]: a.current.base };
        a.current = { id: j.session_id, base: a.current.base, copy: true };
        a.fork = false;
        ch.fork = false;
      } else if (a.current) a.current.id = j.session_id;
      else if (a.root) a.current = { id: j.session_id, base: j.session_id, copy: false };
      if (a.root) a.own = [...new Set([...(a.own || []), j.session_id])];
      ctx.chatNow().saveChat(proj, slug, a);
      chatMetaSave(ch);
      chatEmitState(proj, slug);
    }
    if (ctx.chatNow().bgTrack(ch.bg, j)) {
      if (proj.isAll) ctx.globalChatNow()?.background(ch);
      chatMetaSave(ch); chatEmitState(proj, slug);
    }
    if (j.type === 'system' && j.subtype === 'init' && ctx.chatNow().CHAT_MODES.includes(j.permissionMode) && j.permissionMode !== ch.mode) {
      ch.mode = j.permissionMode;
      chatMetaSave(ch);
      chatEmitState(proj, slug);
    }
    // a message sent during a turn may be answered in that turn or in a turn of its own, so
    // busy is "a turn is running": on when one starts, off at its result
    if (!j.parent_tool_use_id && !ch.busy && (j.type === 'assistant' || (j.type === 'stream_event' && j.event?.type === 'message_start'))) {
      ch.busy = true;
      chatEmitState(proj, slug);
    }
    if (j.type === 'stream_event') {
      if (j.parent_tool_use_id) return;   // a subagent's words: its tool line says enough
      const e = j.event || {};
      if (e.type === 'message_start') {
        ch.partial = '';
        if (away) return;
        chatEmit(ch.key, 'delta', { reset: true });
        chatHistorySoon(ch);   // a queued message the agent has just read moves up, above this new step
      }
      else if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
        ch.partial += e.delta.text;
        if (!away) chatEmit(ch.key, 'delta', { text: e.delta.text });
      }
    } else if (j.type === 'control_request' && j.request?.subtype === 'can_use_tool') {
      ch.waits.set(j.request_id, j.request);
      noteAsk(ch, j.request_id, j.request);
      // the Telegram ask card does not depend on the macOS notifier; onAsk() catches its own errors
      try { ctx.telegramNow()?.onAsk(ch, j.request_id, j.request); } catch {}
      // only the first permission card of a lead turn goes to the conductor (ch.leadAsked, reset at the result), once per
      // request id, also after a replay (D10): the later cards of the turn show in the lead chat and in "Needs you now"
      if (proj.isLead && !ch.leadAsked) {
        ch.leadAsked = true;
        try {
          const a = ctx.chatNow().loadChat(proj, slug);
          if (j.request_id && a.lastAskId !== j.request_id) {
            // the key and the waiting event in one write: a restart or a failed event write never loses the event
            ctx.chatNow().saveChat(proj, slug, { ...a, lastAskId: j.request_id,
              pending: ctx.conductorNow().leadPendingAdd(a, { type: 'lead-asks', lead: slug, tool: String(j.request.tool_name || ''), what: waitWhat(j.request).slice(0, 200) }) });
            ctx.conductorNow().leadFlushOne(proj);
          }
        } catch (e) { console.log('lead ' + proj.project + ': ' + redact(String(e.message || e))); }
      }
      chatEmitState(proj, slug);
    } else if (j.type === 'control_cancel_request') {
      ch.waits.delete(j.request_id);
      chatEmitState(proj, slug);
    } else if (j.type === 'control_response') {
      const f = ch.pending.get(j.response?.request_id);
      if (f) { ch.pending.delete(j.response.request_id); f(j.response); }
    } else if (j.type === 'assistant' || j.type === 'user') {
      // a tab that is not open reads its history from the transcript when you open it again
      if (away) { if (!j.parent_tool_use_id) ch.partial = ''; return; }
      if (!j.parent_tool_use_id) {
        if (j.type === 'assistant') for (const b of j.message?.content || [])
          if (b.type === 'text' && b.text?.trim()) ch.landing.push({ id: ++chatLandSeq, mid: j.message.id, text: b.text.trim() });
        ch.partial = ''; chatEmit(ch.key, 'delta', { reset: true, landing: ch.landing });
        if (ch.landing.length) chatLandWatch(ch);
        if (Date.now() - (ch.contextAt || 0) > CHAT_CONTEXT_MS) chatContextRefresh(ch);
      }
      chatHistorySoon(ch);
    } else if (j.type === 'result') {
      ch.turnsEnded++;
      ch.busy = false;
      if (proj.isAll) ctx.globalChatNow()?.turnEnd(ch);   // the owner's words of this turn can no longer go to a conductor
      ch.partial = '';
      ch.waits.clear();
      ch.leadAsked = false;
      ch.last = { ok: !j.is_error && j.subtype === 'success', subtype: j.subtype, cost: j.total_cost_usd };
      // the turn of a shadow compare ends here: its side of the compare
      if (ch.shadowTurn) { const t = ch.shadowTurn; ch.shadowTurn = null; try { ctx.conductorNow().shadow.claudeDone(proj.group, t, j); } catch (e) { console.log('shadow ' + proj.group + ': ' + redact(String(e.message || e))); } }
      const limit = turnLimitStop(ch.turnLimit, j);
      ch.turnLimit = null;
      try { appendChatTurn(chatTurnLine({ at: Date.now(), ...chatUsageOwner(proj, slug), slug, result: j })); }
      catch (e) { console.log('chat usage ' + proj.name + '/' + slug + ': ' + redact(String(e.message || e))); }
      if (proj.isGroup) {
        // the conductor: this result acks the batch it carries; a batch that failed waits for the next tick (D11)
        let putBack = false;
        try { putBack = ctx.conductorNow().conductorAck(ch, ch.last.ok, j.subtype, limit); } catch (e) { console.log('conductor ' + proj.group + ': ' + redact(String(e.message || e))); }
        if (!putBack) ctx.conductorNow().conductorSoon(proj.group);
      }
      if (proj.isLead) {
        // the lead's reply goes to the conductor once per result: the relay sends the last result again after a restart (D10)
        try {
          const rk = j.uuid ? String(j.uuid) : j.session_id + ':' + j.num_turns + ':' + j.duration_ms;
          const a = ctx.chatNow().loadChat(proj, slug);
          if (a.lastResultKey !== rk) {
            const text = String(j.result || '');
            // the parent plans that the lead changed, read from the whole reply: the event keeps only its start (#75)
            const parents = changedParents(text);
            const tickets = createdTickets(text);
            // a reply written while the lead's background tasks still run is an in-between reply: it stays in
            // events.jsonl, and the chat file keeps it as heldReply until the next result (#241 D1, D3)
            const between = leadBetween({ ok: ch.last.ok, bg: ch.bg.size, tickets, parents });
            // the created tickets are follow-ups: their origin and sprint are those of the lead's request, read from
            // the plan files it names (leadWorkOrigin()); an older chat file has only the /skill-1-plan request (#242 D6)
            const wo = a.workOrigin && typeof a.workOrigin === 'object' ? a.workOrigin : null;
            const origin = wo && Array.isArray(wo.tickets) ? wo.tickets : a.planReq && Array.isArray(a.planReq.tickets) ? a.planReq.tickets : [];
            const event = { type: 'lead-reply', lead: slug, ok: ch.last.ok, subtype: j.subtype || null, text: text.slice(0, 1000),
              ...ctx.conductorNow().groupTickets(proj.group, tickets, origin, wo && wo.sprint, proj.project), ...(parents.length ? { parents } : {}),
              ...(between ? { between: true } : {}) };
            const { heldReply: _old, ...rest } = a;
            // the key, the reply and the waiting event in one write: a restart or a failed event write never loses the event
            ctx.chatNow().saveChat(proj, slug, { ...rest, lastResultKey: rk,
              lastReply: { at: new Date().toISOString(), ok: ch.last.ok, subtype: j.subtype || null, text: text.slice(0, 8000) },
              pending: ctx.conductorNow().leadPendingAdd(a, event),
              ...(between ? { heldReply: { ...event, heldAt: new Date().toISOString() } } : {}) });
            ctx.conductorNow().leadFlushOne(proj);
          }
        } catch (e) { console.log('lead ' + proj.project + ': ' + redact(String(e.message || e))); }
      }
      chatEmitState(proj, slug);
      chatContextRefresh(ch);
      chatHistorySoon(ch);
      const upTo = chatLandSeq;
      setTimeout(() => {
        // the turn is over and the log is written: a block still waiting will not come
        if (ch.landing.some((l) => l.id <= upTo)) { ch.landing = ch.landing.filter((l) => l.id > upTo); ch.landed = Math.max(ch.landed, upTo); }
        chatEmit(ch.key, 'history', {});
      }, 1200);
      chatIdle(ch);
    }
  };
  const chatStart = (proj, slug, b) => {
    const key = proj.name + '/' + slug;
    let a = ctx.chatNow().loadChat(proj, slug);
    // a group chat (the conductor) has no plan session: it is a root chat in the group folder;
    // a lead chat is a root chat in the repo root (D6); the chat for all groups is one in its own folder
    if ((proj.isGroup || proj.isLead || proj.isAll) && !a.root) { a = { ...a, root: true }; ctx.chatNow().saveChat(proj, slug, a); }
    // the run made the worktree: the root chat's session stays in the repo root, so the chat moves on
    if (a.root && !ctx.chatNow().rootChat(proj, slug, a)) { a = { ...a, root: false, current: null, fork: false }; ctx.chatNow().saveChat(proj, slug, a); }
    const ps = ctx.chatNow().planSessions(proj, slug), { wtPath } = ps;
    // an upgrade chat runs in its run folder and edits the files of the upgrade worktree
    const addDirs = (ps.addDirs || []).flatMap((d) => ['--add-dir', d]);
    a = ctx.chatNow().followVscodeCopy(proj, slug, a);
    // a root chat with no session yet starts a new one; chatOnLine records its id
    const id = a.current ? a.current.id : a.root ? null : ctx.chatNow().defaultSession(ps);
    if (!id && !a.root) return { error: 'This plan has no Claude session to continue yet.' };
    if (!a.current && id) a.current = { id, base: id, copy: false };
    const fork = !!a.fork;
    ctx.chatNow().saveChat(proj, slug, a);
    const mode = ctx.chatNow().CHAT_MODES.includes(b.mode) ? b.mode : 'default';
    const model = chatModel(b.model) === 'default' ? '' : b.model;
    // the conductor gets one rule: the read-only dash CLI and its dash note (D3)
    const dirs = [wtPath, ...(ps.addDirs || []), proj.root];
    // the chat of an open "to PR" run, in its run worktree, also gets the rules of the run:
    // auto-pipeline.sh --chat-rules prints them (an older script without the case is never run).
    // Only the plan's run worktree: not the repo root and not the run folder of an upgrade chat
    const inWorktree = !proj.isGroup && proj.hasPipeline && wtPath !== proj.root && wtPath === worktreeOf(proj, slug) && existsSync(wtPath);
    let lines = [];
    if (inWorktree)
      try {
        if (CHAT_RULES_RE.test(readFileSync(proj.launcherScript, 'utf8')))
          lines = execFileSync('bash', [proj.launcherScript, '--chat-rules', slug], {
            cwd: proj.root, env: { ...ENV, DASH_LOCAL_REPOS: localRepos(proj, allProjects()).join('\n') },
            timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n');
      } catch { lines = []; }
    // the PR list is read only when there are rules to give: a group or root chat starts no gh call
    const run = chatRules({ slug, inWorktree, prOpen: lines.some(Boolean) && prOpenNow(proj, slug), lines });
    const lead = proj.isLead ? ctx.conductorNow().leadArgs(proj) : { settings: [], allow: [] };
    // the merge session of a sprint worktree: its rules, and no git push of its own
    const ms = a.mergeSession ? ctx.sprintsNow().sessionArgs(a.mergeSession) : { args: [], allow: [], deny: [] };
    // the chat for all groups gets one rule per command of CHAT_COMMANDS, and a hook that refuses all else (features/global-chat/)
    const all = proj.isAll ? ctx.globalChatNow().startArgs() : null;
    const allow = all ? all.allow : proj.isGroup ? ['Bash(node ' + DASH_REPO + '/apps/dashboard/dash.mjs:*)'] : [...ctx.chatNow().repoAllowRules(dirs), ...run, ...lead.allow, ...ms.allow];
    const deny = proj.isGroup || all ? [] : [...ctx.chatNow().repoAllowRules(dirs, 'deny'), ...ms.deny];
    // the flags the VS Code extension starts its sessions with; --disallowedTools and
    // --allowedTools take every word after them, so they come last
    const meta = { project: proj.name, slug, session: fork ? null : id, fork, mode, model: model || 'default', account: ctx.usageNow().accountForStart() };
    // the conductor acts only through dash: no Skill tool, no MCP servers and only Bash and Read keep its context small
    // (about 9k in place of 28k tokens on each call); --bare would drop the owner's login, so it is not used
    const trim = all ? all.args : proj.isGroup && slug === CONDUCTOR_SLUG ? CONDUCTOR_TRIM_ARGS : [];
    const { child, metaFile } = ctx.chatNow().chatRelayStart(key, meta, ['claude', '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
      '--include-partial-messages', '--setting-sources', 'user,project,local', '--permission-prompt-tool', 'stdio', '--permission-mode', mode,
      ...(model ? ['--model', model] : []), ...(id ? ['--resume', id, ...(fork ? ['--fork-session'] : [])] : []), ...addDirs, ...trim,
      ...lead.settings, ...ms.args, ...permissionArgs({ allow, deny })], wtPath);
    return chatAttach(proj, slug, child, { ...meta, metaFile, fresh: true });
  };
  // the chat's state around its claude. fresh: claude has just started; otherwise this is a
  // reconnect after a restart, and the relay replays the turn running now through chatOnLine.
  // A reconnect takes the background tasks of the meta file (bg); a task that ended while the
  // server was down sends its task_notification after the last result, so the replay removes it.
  const chatAttach = (proj, slug, child, { session, fork, mode, model, metaFile, fresh, park, bg, account }) => {
    const key = proj.name + '/' + slug, { wtPath } = ctx.chatNow().planSessions(proj, slug);
    const ch = { key, proj, slug, child, metaFile, session, fork: !!fork, mode, model: model || 'default', busy: false,
      closing: false, turnsEnded: 0, partial: '', landing: [], landed: 0, waits: new Map(), pending: new Map(), bg: new Set(fresh || !Array.isArray(bg) ? [] : bg.filter((x) => typeof x === "string")), err: '', last: null,
      // a chat that started before the accounts feature has no account in its meta file: it runs on the normal folder
      account: account || ctx.usageNow().MAIN_ACCOUNT,
      lastLineAt: 0, carrying: null, shadowTurn: null, stoppedByOwner: false, introSent: false, leadAsked: false };
    if (park) ctx.chatNow().chatPark(ch);
    else { ctx.chatNow().chats.set(key, ch); ctx.chatNow().chatNotes.delete(key); }
    const gone = () => { try { unlinkSync(metaFile); } catch {} };
    child.on('exit', gone);
    child.on('error', gone);
    // a reconnect: the relay says a turn is running before it replays it
    child.on('busy', () => { ch.busy = true; });
    child.stdin.on('error', () => {});
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let j;
        try { j = JSON.parse(line); } catch { continue; }
        chatOnLine(ch, j);
      }
    });
    child.stderr.on('data', (d) => { ch.err = (ch.err + d).slice(-2000); });
    const done = (code) => {
      // a conductor batch that this claude carried goes back to the queue (a replaced chat only drops it)
      if (proj.isGroup) try { ctx.conductorNow().conductorAck(ch, false, 'claude ended'); } catch (e) { console.log('conductor ' + proj.group + ': ' + redact(String(e.message || e))); }
      if (ch.shadowTurn) { const t = ch.shadowTurn; ch.shadowTurn = null; try { ctx.conductorNow().shadow.claudeEnded(proj.group, t); } catch {} }
      if (ctx.chatNow().isParked(ch)) {
        // the claude of a tab that is not open ended: its tab shows it is no longer working
        ctx.chatNow().chatUnpark(ch);
        clearTimeout(ch.idleTimer);
        for (const f of ch.pending.values()) f(null);
        chatEmitState(proj, slug);
        return;
      }
      if (ctx.chatNow().chats.get(key) !== ch) return;
      ctx.chatNow().chats.delete(key);
      clearTimeout(ch.idleTimer);
      for (const f of ch.pending.values()) f(null);
      if (code && ch.busy) ctx.chatNow().chatNotes.set(key, (ch.err.trim() || 'claude stopped (exit ' + code + ')').slice(-600));
      chatEmitState(proj, slug);
      chatEmit(key, 'history', {});
    };
    child.on('exit', done);
    child.on('error', (e) => { ch.err = 'Could not start claude: ' + e.message; ch.busy = true; done(-1); });
    if (fresh) chatControl(ch, { subtype: 'initialize' }).then((r) => {
      const m = metaOf(r);
      if (m) chatMetaCache.set(wtPath, { ...chatMetaCache.get(wtPath), ...m });
      chatContextRefresh(ch);
    });
    else chatContextRefresh(ch);
    chatIdle(ch);
    return ch;
  };

  return { routes: [], chatSend, chatControl, chatEmit, chatEmitState, chatHistorySoon, chatLanded, chatLandWatch, chatKill, chatAccountCheck, chatIdle, chatModel, savedModeModel, applyModeModel, chatMetaSave, chatContextRefresh, chatContext, metaOf, chatMeta, chatMetaProbe, chatUsageOwner, chatOnLine, chatStart, chatAttach, chatLandSeq: () => chatLandSeq };
}
