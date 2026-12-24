import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync, statSync, openSync, fstatSync, readSync, closeSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** The server context keys used by the chat module. */
export const CHAT_NEEDS = ['CENTRAL', 'PORT', 'ENV', 'projByName', 'upgradeSession', 'transcriptDirFor', 'worktreeOf', 'sessionsIn', 'sessionIdsInLog', 'redact', 'chatAttach', 'chatEmit', 'chatEmitState', 'ledgerNow', 'historyNow', 'globalChatNow'];

/**
 * Tells if `pgrep -lfP <claude pid>` output `out` shows a shell that a tool call started (a Bash
 * call that still runs). Claude Code also keeps its own shell for the life of the session: a
 * `/bin/sh -c exec 3<&0; ...` wrapper around a git helper, which ends when claude's stdin closes.
 * That shell is not work: counted, it kept every chat from its idle close.
 */
export function toolShellIn(out) {
  return String(out || '').split('\n').some((line) => {
    const m = line.match(/^\d+\s+(\S+)(.*)$/);
    if (!m || !/^-?(zsh|bash|sh)$/.test(path.basename(m[1]))) return false;
    return !m[2].includes('exec 3<&0;');
  });
}

/** Makes the chat helpers from the server context. */
export function chatRoutes(ctx) {
  const { CENTRAL, PORT, ENV, projByName, upgradeSession, transcriptDirFor, worktreeOf, sessionsIn, sessionIdsInLog, redact, chatAttach, chatEmit, chatEmitState } = ctx;
  // ---------- chat: talk to a plan's Claude session from the browser ----------
  // The chat panel (beside Files changed and the plan) keeps one `claude -p` per plan open and
  // talks to it in stream-json both ways, the protocol the VS Code extension uses: messages and
  // Stop go in, the answer streams out word by word, and a call that needs permission comes to
  // the page as Allow / Deny (--permission-prompt-tool stdio). It resumes the plan's latest run
  // session in the plan's own folder (claude finds a transcript by its cwd); Fork goes on in a
  // copy (--fork-session), so the run's transcript keeps only what the run did. The history the
  // panel shows is that session's transcript: the run and the chat in one list. A chat with no
  // message for CHAT_IDLE_MS stops; the next message resumes the same session.
  const CHAT_IDLE_MS = 15 * 60 * 1000;
  const CHAT_MODES = ['default', 'acceptEdits', 'plan', 'auto'];
  const chats = new Map();         // plan key -> the open claude
  // plan key -> the claudes of the session tabs that are not open: a tab you leave while it works goes on
  // here, and comes back to `chats` when you open its tab again (chatSwitch). Plan chats only, never a
  // conductor or a lead chat.
  const parked = new Map();
  /** Gives the claudes of the tabs of `key` that are not open (an empty array when there are none). */
  const parkedOf = (key) => [...(parked.get(key) || [])];
  /** Tells if `ch` is the claude of a tab that is not open. */
  const isParked = (ch) => !!parked.get(ch.key)?.has(ch);
  /** Moves the open claude `ch` of its chat to the tabs that are not open; it goes on with its work. */
  const chatPark = (ch) => {
    if (chats.get(ch.key) === ch) chats.delete(ch.key);
    if (!parked.has(ch.key)) parked.set(ch.key, new Set());
    parked.get(ch.key).add(ch);
    ch.partial = ''; ch.landing = [];
  };
  /** Takes `ch` out of the tabs that are not open (it closed, or its tab opens again). */
  const chatUnpark = (ch) => {
    const s = parked.get(ch.key);
    if (s && s.delete(ch) && !s.size) parked.delete(ch.key);
  };
  /** Tells if a claude of a tab that is not open still works: a turn, a permission ask or a background task. */
  const parkedWorking = (key) => parkedOf(key).some((c) => !c.closing && (c.busy || c.waits.size || c.bg.size));
  const chatClients = new Map();   // plan key -> the pages listening (server-sent events)
  const chatNotes = new Map();     // plan key -> how the last claude ended, when it failed
  // Each chat's claude runs under apps/dashboard/chat-relay.mjs, detached, so a restart of this server
  // (launchctl kickstart -k ends its whole process group) does not end it. The relay listens on
  // a socket in CHAT_SOCKS; a .json in CHAT_DIR says whose chat it is and where its socket is,
  // and a restarted server reads those and connects again (chatReattach). One folder per port:
  // a test server on another port never takes the live server's chats. The sockets sit in a
  // short folder because macOS allows a socket path of 104 characters at most.
  const CHAT_RELAY = fileURLToPath(new URL('../../chat-relay.mjs', import.meta.url));
  const CHAT_DIR = path.join(CENTRAL, 'chats', String(PORT));
  const CHAT_SOCKS = '/tmp/plans-chat-' + (process.getuid?.() ?? 'u');
  // the relay as the child process the chat code talks to: stdin, stdout, stderr, kill, exit
  const relayChild = (sockPath) => {
    const c = new EventEmitter();
    c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
    let sock = null, queue = [], ended = false, tries = 0;
    const end = (code) => { if (!ended) { ended = true; c.emit('exit', code); } };
    c.stdin = { write: (s) => { if (sock) sock.write(s); else if (!ended) queue.push(s); return true; }, on: () => {} };
    c.kill = () => c.stdin.write('{"relay":"kill"}\n');
    const connect = () => {
      const s = net.connect(sockPath);
      let buf = '', open = false;
      s.on('connect', () => { open = true; sock = s; for (const q of queue) s.write(q); queue = []; });
      s.on('error', () => {});
      s.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          const t = line[0], v = line.slice(2);
          if (t === 'o') c.stdout.emit('data', v + '\n');
          else if (t === 'e') { try { c.stderr.emit('data', JSON.parse(v)); } catch {} }
          else if (t === 'p') c.pid = +v;
          else if (t === 'b') c.emit('busy');
          else if (t === 'x') {
            let x = {};
            try { x = JSON.parse(v); } catch {}
            if (x.spawnError) { if (!ended) { ended = true; c.emit('error', new Error(x.spawnError)); } }
            else end(x.code);
          }
        }
      });
      s.on('close', () => {
        sock = null;
        // the relay is still starting: try again for a few seconds
        if (!open && !ended && ++tries < 100) return setTimeout(connect, 50);
        end(1);   // the relay went without saying how: claude is gone with it
      });
    };
    connect();
    return c;
  };
  // a chat's files: <hash>-<start>.json in CHAT_DIR (whose chat, for chatReattach) and the relay's socket in CHAT_SOCKS
  const chatRelayStart = (key, meta, argv, cwd) => {
    mkdirSync(CHAT_DIR, { recursive: true });
    mkdirSync(CHAT_SOCKS, { recursive: true, mode: 0o700 });
    const base = path.join(CHAT_DIR, createHash('sha1').update(key).digest('hex').slice(0, 12) + '-' + Date.now().toString(36));
    const metaFile = base + '.json', sockPath = path.join(CHAT_SOCKS, createHash('sha1').update(base).digest('hex').slice(0, 16) + '.sock');
    writeFileSync(metaFile, JSON.stringify({ ...meta, sock: sockPath }));
    spawn(process.execPath, [CHAT_RELAY, sockPath, ...argv], { cwd, env: ENV, detached: true, stdio: 'ignore' }).unref();
    return { child: relayChild(sockPath), metaFile };
  };
  // after a restart: the chats still running come back, with the turn that runs now replayed
  const chatReattach = () => {
    let files = [];
    try { files = readdirSync(CHAT_DIR).filter((f) => f.endsWith('.json')); } catch { return; }
    // newest first (the start part of the name): of two relays of one chat, the older one is ended
    const startOf = (f) => parseInt(f.slice(f.lastIndexOf('-') + 1, -'.json'.length), 36) || 0;
    files.sort((x, y) => startOf(y) - startOf(x));
    for (const f of files) {
      const metaFile = path.join(CHAT_DIR, f);
      let m = null;
      try { m = JSON.parse(readFileSync(metaFile, 'utf8')); } catch {}
      if (!m || !m.sock || !existsSync(m.sock)) { try { unlinkSync(metaFile); } catch {} continue; }
      // a conductor's meta file names its group as `group:<group>`; a reattached chat carries no batch (D5)
      // a lead chat's meta file names its project as `lead:<project>` (plan 3b D6)
      // the chat for all groups has the name of its chat project; with no group left it has none, so its claude ends below
      const mp = String(m.project), all = ctx.globalChatNow()?.proj();
      const proj = all && mp === all.name ? all : mp.startsWith('group:') ? ctx.ledgerNow().groupChatProj(mp.slice(6)) : mp.startsWith('lead:') ? ctx.ledgerNow().leadChatProj(mp.slice(5)) : projByName(m.project);
      const key = proj && proj.name + '/' + m.slug;
      // a plan chat's claude of a tab that is not open comes back as a tab that is not open
      let away = false;
      if (proj && !proj.isGroup && !proj.isLead && !proj.isAll && m.session && !m.fork) {
        const a = loadChat(proj, m.slug);
        away = m.session !== (a.current ? a.current.id : defaultSession(planSessions(proj, m.slug)));
      }
      const twin = away ? parkedOf(key).some((c) => c.session === m.session) : chats.has(key);
      // a chat of a project no longer registered, or a second one for a plan or a tab: nobody can talk to it
      if (!proj || twin) { relayChild(m.sock).kill(); try { unlinkSync(metaFile); } catch {} continue; }
      chatAttach(proj, m.slug, relayChild(m.sock), { ...m, metaFile, fresh: false, park: away });
      console.log('Chat ' + key + ' reconnected.');
    }
  };
  /**
   * Keeps bg, the set of the chat's background tasks (agents and shells) that still run, up to date from
   * one stream message j. claude sends the whole list in background_tasks_changed; task_started and
   * task_notification add and remove one. While bg has one, the agent is not done: the plan shows
   * "working", and the idle close waits. Gives true when bg changed.
   */
  const bgTrack = (bg, j) => {
    if (j.type !== 'system') return false;
    const was = [...bg].join();
    if (j.subtype === 'background_tasks_changed' && Array.isArray(j.tasks)) { bg.clear(); for (const t of j.tasks) if (t && t.task_id) bg.add(t.task_id); }
    else if (j.subtype === 'task_started' && j.is_backgrounded && j.task_id) bg.add(j.task_id);
    else if (j.subtype === 'task_notification' && j.task_id) bg.delete(j.task_id);
    return [...bg].join() !== was;
  };
  // a background shell (Bash run_in_background) is a zsh/bash/sh child of claude; its MCP servers are not shells
  const shellsRunning = (pid) => new Promise((resolve) => {
    if (!pid) return resolve(false);
    execFile('pgrep', ['-lfP', String(pid)], (e, out) => resolve(toolShellIn(out)));
  });
  const chatFile = (proj, slug) => path.join(proj.stateDir, 'ask', slug + '.json');
  const loadChat = (proj, slug) => {
    try { return JSON.parse(readFileSync(chatFile(proj, slug), 'utf8')); } catch { return {}; }
  };
  const saveChat = (proj, slug, a) => {
    mkdirSync(path.dirname(chatFile(proj, slug)), { recursive: true });
    writeFileSync(chatFile(proj, slug), JSON.stringify(a, null, 2));
  };
  // The pinned session moves to its VS Code copy once you continue the copy there.
  // A project's vscode-session-copy.mjs forks headless sessions into copies the extension
  // lists, and records old id -> copy id in .vscode-copies.json in the transcript dir.
  // Without this the panel kept showing the old session and the next message went on in it.
  // Not while the chat is open: its claude is on the pinned session. A session tab you clicked
  // (a.current.at) stays open until its VS Code copy changes after the click.
  /**
   * Read the VS Code copies of a transcript dir.
   * @param {string} dir the transcript dir
   * @returns {Record<string, string>} old session id -> copy id ({} when there is no index)
   */
  const vscodeCopies = (dir) => {
    try { return JSON.parse(readFileSync(path.join(dir, '.vscode-copies.json'), 'utf8')) || {}; } catch { return {}; }
  };
  /**
   * Tell if a VS Code copy is still as vscode-session-copy.mjs wrote it: its last record is the
   * "Auto-pipeline: …" title the script adds at the end. A message in VS Code writes records after it.
   * The file time cannot tell: the script writes the copy just after the run, so a new copy is newer.
   * @param {string} file the transcript of the copy
   * @returns {boolean} true when nobody continued the copy yet
   */
  const copyUntouched = (file) => {
    let fd;
    try {
      fd = openSync(file, 'r');
      const size = fstatSync(fd).size, len = Math.min(size, 8192), buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      const last = JSON.parse(buf.toString('utf8').trim().split('\n').at(-1));
      return last.type === 'ai-title' && String(last.aiTitle || '').startsWith('Auto-pipeline: ');
    } catch { return false; } finally { if (fd !== undefined) closeSync(fd); }
  };
  /**
   * Give the session that a session leads to in VS Code: its copy, when you continued the copy
   * after the session and after `since`, and then the copy of that copy. A copy nobody continued
   * (copyUntouched) is not followed, though its file is newer than the session.
   * @param {string} dir the transcript dir
   * @param {string} id the session id
   * @param {number} [since] a time in ms: a copy that last changed before it is not followed
   * @returns {string} the session id to open
   */
  const followCopies = (dir, id, since = 0) => {
    const map = vscodeCopies(dir);
    const mtime = (s) => { try { return statSync(path.join(dir, s + '.jsonl')).mtimeMs; } catch { return -1; } };
    for (let n = 0; n < 10; n++) {
      const to = map[id];
      if (!to || to === id) break;
      const copyAt = mtime(to);
      if (copyAt < 0 || copyAt <= Math.max(mtime(id), since) || copyUntouched(path.join(dir, to + '.jsonl'))) break;
      id = to;
    }
    return id;
  };
  const followVscodeCopy = (proj, slug, a) => {
    if (!a.current || chats.has(proj.name + '/' + slug)) return a;
    const up = upgradeSession(proj, slug);
    const dir = transcriptDirFor(up ? up.runDir : proj.hasPipeline ? worktreeOf(proj, slug) : proj.root);
    const to = followCopies(dir, a.current.id, a.current.at || 0);
    if (to === a.current.id) return a;
    a.current = { ...a.current, id: to };
    saveChat(proj, slug, a);
    return a;
  };
  // A confirmed scout proposal plans in a chat in the repo root (a.root), because it has no worktree
  // yet. Once a pipeline run makes the worktree, the plan's sessions are the worktree's again.
  const rootChat = (proj, slug, a) => !!a.root && !(proj.hasPipeline && existsSync(worktreeOf(proj, slug)));
  // the sessions a plan's runs made; the chat's copies are its own and not listed. A root chat shares
  // the repo root's transcript dir with every other session there, so only its own sessions (a.own) count.
  const planSessions = (proj, slug) => {
    const a = loadChat(proj, slug);
    const up = upgradeSession(proj, slug);
    if (up) {
      // the run folder is in the temp folder, which the OS may clean: claude needs it as its cwd
      try { mkdirSync(up.runDir, { recursive: true }); } catch {}
      const transcriptDir = transcriptDirFor(up.runDir), copies = new Set(a.copies || []);
      return { wtPath: up.runDir, transcriptDir, sessions: sessionsIn(transcriptDir, null).filter((s) => !copies.has(s.id)),
        addDirs: up.worktree && existsSync(up.worktree) ? [up.worktree] : [] };
    }
    const root = rootChat(proj, slug, a);
    // a.dir: a root chat with its own folder (the merge session of a sprint worktree)
    const wtPath = proj.hasPipeline && !root ? worktreeOf(proj, slug) : a.dir || proj.root;
    const transcriptDir = transcriptDirFor(wtPath);
    const copies = new Set(a.copies || []);
    const only = root ? new Set([...(proj.hasPipeline ? [] : sessionIdsInLog(proj, slug)), ...(a.own || [])])
      : proj.hasPipeline ? null : sessionIdsInLog(proj, slug);
    const sessions = sessionsIn(transcriptDir, only).filter((s) => !copies.has(s.id));
    return { wtPath, transcriptDir, sessions };
  };
  /**
   * Give the run's own sessions: the plan's sessions without the VS Code copies. In a pipeline
   * project a VS Code copy is in the same transcript dir as the run, and is often the newest.
   * @param {{ transcriptDir: string, sessions: { id: string }[] }} ps the result of planSessions
   * @returns {{ id: string }[]} oldest first
   */
  const runSessions = (ps) => {
    const copies = new Set(Object.values(vscodeCopies(ps.transcriptDir)));
    return ps.sessions.filter((s) => !copies.has(s.id));
  };
  /**
   * Give the session the chat opens when no tab is picked: the run's latest session, or its
   * VS Code copy when you continued the copy.
   * @param {{ transcriptDir: string, sessions: { id: string }[] }} ps the result of planSessions
   * @returns {string | null} the session id
   */
  const defaultSession = (ps) => {
    const run = runSessions(ps).at(-1)?.id;
    return run ? followCopies(ps.transcriptDir, run) : ps.sessions.at(-1)?.id || null;
  };
  // headless runs ignore .claude/settings.json, so its allow rules travel on the command line
  // (key 'deny' gives the deny rules, passed as --disallowedTools)
  const repoAllowRules = (dirs, key = 'allow') => {
    const rules = new Set();
    for (const d of new Set(dirs))
      for (const f of ['settings.json', 'settings.local.json'])
        try {
          for (const r of JSON.parse(readFileSync(path.join(d, '.claude', f), 'utf8')).permissions?.[key] || [])
            rules.add(String(r));
        } catch {}
    return [...rules];
  };
  const planPathOf = (proj, slug) => {
    const f = path.join(proj.plansDir, slug + '.md');
    return existsSync(f) ? f : path.join(proj.doneDir, slug + '.md');
  };

  // ---------- chat file check: a transcript that grows without this dashboard's claude ----------
  // A VS Code copy, a terminal session or a chat from before a restart writes the transcript, but only the
  // dashboard's own claude sends `history`. One timer for all open chat streams compares the size and time of each
  // transcript (one stat per chat) and sends `history` and `state` when they change. It finds the transcript again
  // (chatTranscript reads the session folder) only when the folder changes, or every CHAT_FIND_TICKS ticks.
  const CHAT_CHECK_MS = process.env.DASH_CHAT_CHECK_MS == null ? 2000 : +process.env.DASH_CHAT_CHECK_MS;   // 0: off
  const CHAT_FIND_TICKS = 15;
  const chatChecked = new Map();   // plan key -> { proj, slug, file, dir, sig, dirSig, n }
  let chatCheckTimer = null;
  const statSig = (f) => { try { const s = statSync(f); return s.size + ':' + s.mtimeMs; } catch { return ''; } };
  /** Finds the transcript that the chat `w` shows now, and keeps its folder for the next ticks. */
  const chatCheckFind = (w) => {
    const tr = ctx.historyNow().chatTranscript(w.proj, w.slug);
    w.file = tr ? tr.file : null;
    w.dir = tr ? path.dirname(tr.file) : null;
    w.dirSig = w.dir ? statSig(w.dir) : '';
    w.n = 0;
  };
  /** Starts the check of the chat `key` for an open stream. The first tick has a change only when the transcript changes after now. */
  const chatWatchAdd = (key, proj, slug) => {
    if (!CHAT_CHECK_MS) return;
    let w = chatChecked.get(key);
    if (!w) {
      w = { proj, slug };
      try { chatCheckFind(w); } catch { w.file = w.dir = null; w.dirSig = ''; w.n = 0; }
      w.sig = w.file ? w.file + '|' + statSig(w.file) : '';
      chatChecked.set(key, w);
    }
    if (!chatCheckTimer) { chatCheckTimer = setInterval(chatCheckTick, CHAT_CHECK_MS); chatCheckTimer.unref(); }
  };
  /** One check of every chat with an open stream. A chat without streams leaves the check; without chats the timer stops. */
  const chatCheckTick = () => {
    for (const [key, w] of chatChecked) {
      if (!(chatClients.get(key) || new Set()).size) { chatChecked.delete(key); continue; }
      try {
        if (++w.n >= CHAT_FIND_TICKS || (w.dir && statSig(w.dir) !== w.dirSig)) chatCheckFind(w);
        const sig = w.file ? w.file + '|' + statSig(w.file) : '';
        if (sig === w.sig) continue;
        w.sig = sig;
        // a turn of the dashboard's own claude sends its own history events
        if (chats.get(key)?.busy) continue;
        chatEmit(key, 'history', {});
        chatEmitState(w.proj, w.slug);
      } catch (e) { console.log(`chat check: ${key}: ${redact(e.message || e)}`); }
    }
    if (!chatChecked.size) { clearInterval(chatCheckTimer); chatCheckTimer = null; }
  };

  return { routes: [], CHAT_IDLE_MS, CHAT_MODES, chats, parked, parkedOf, isParked, chatPark, chatUnpark, parkedWorking, chatClients, chatNotes, CHAT_RELAY, CHAT_DIR, CHAT_SOCKS, relayChild, chatRelayStart, chatReattach, bgTrack, shellsRunning, chatFile, loadChat, saveChat, vscodeCopies, copyUntouched, followCopies, followVscodeCopy, rootChat, planSessions, runSessions, defaultSession, repoAllowRules, planPathOf, CHAT_CHECK_MS, CHAT_FIND_TICKS, chatChecked, statSig, chatCheckFind, chatWatchAdd, chatCheckTick };
}
