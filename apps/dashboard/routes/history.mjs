import { readFileSync, statSync, openSync, readSync, closeSync, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { WRITE_TOOLS } from '../lead-guard.mjs';

/** The server context keys used by the history module. */
export const HISTORY_NEEDS = ['planSessions', 'followVscodeCopy', 'loadChat', 'chats', 'defaultSession', 'chatLandSeq', 'chatLanded', 'CHAT_IMG_TYPES', 'sessionsIn'];

/** Makes the transcript readers from the server context. */
export function historyRoutes(ctx) {
  const { planSessions, followVscodeCopy, loadChat, chats, defaultSession, chatLandSeq, chatLanded, CHAT_IMG_TYPES, sessionsIn } = ctx;
  // --- the history: a transcript read as the panel shows it ---
  // The transcript is append-only JSONL, a few MB after a long run, so each look reads only
  // what was added since the last one. A tool call is one item; its result joins it later.
  const transcripts = new Map();   // file -> { size, rest, items, tools }; the 12 last read
  const TRANSCRIPTS_KEPT = 12;
  const clip = (s, n) => (s = String(s ?? ''), s.length > n ? s.slice(0, n) + '\n… (' + (s.length - n) + ' more characters)' : s);
  const toolSummary = (name, i, cwd) => {
    // a path in the project is relative; one elsewhere in the home folder starts with ~ (the chat shows no user folder)
    const home = os.homedir();
    const rel = (f) => (cwd && String(f).startsWith(cwd + '/') ? String(f).slice(cwd.length + 1)
      : String(f).startsWith(home + '/') ? '~' + String(f).slice(home.length) : String(f));
    const v = i.command || (i.file_path && rel(i.file_path)) || (i.notebook_path && rel(i.notebook_path))
      || i.pattern || i.url || i.query || i.skill || i.description || i.prompt || '';
    return String(v).replace(/\s+/g, ' ').slice(0, 240);
  };
  const toolInput = (name, i) => {
    if (name === 'Bash') return clip(i.command, 3000);
    if (name === 'Edit') return clip((i.old_string || '').split('\n').map((l) => '- ' + l).join('\n') + '\n' +
      (i.new_string || '').split('\n').map((l) => '+ ' + l).join('\n'), 3000);
    if (name === 'Write') return clip(i.content, 3000);
    if (name === 'Read') return '';
    const rest = { ...i };
    delete rest.file_path; delete rest.description;
    return Object.keys(rest).length ? clip(JSON.stringify(rest, null, 2), 3000) : '';
  };
  const resultText = (c) => typeof c === 'string' ? c
    : Array.isArray(c) ? c.map((x) => x.type === 'text' ? x.text : x.type === 'image' ? '[image]' : '').join('\n') : '';
  // <ide_selection> is the VS Code extension's way to send selected lines; the chat sends the same
  const SEL_RE = /^<ide_selection>The user selected (?:the lines (\d+) to (\d+)|this text) (?:from|in) (?:the version before this pull request of )?(.*?):\n/;
  const selLabel = (t, cwd) => {
    const m = SEL_RE.exec(t);
    if (!m) return null;
    const f = m[3].startsWith(cwd + '/') ? m[3].slice(cwd.length + 1) : m[3];
    const name = f.slice(f.lastIndexOf('/') + 1) || 'selected text';
    return name + (m[1] ? ':' + m[1] + (m[2] !== m[1] ? '-' + m[2] : '') : '') + (t.includes('before this pull request') ? ' (before)' : '');
  };
  // the selected text itself, so a click on the chip shows what went with the message
  const selBody = (t) => clip(t.slice((SEL_RE.exec(t) || [''])[0].length)
    .replace(/(?:\n\nThis may or may not be related to the current task\.)?<\/ide_selection>\s*$/, ''), 20000);
  const tagText = (s, tag) => ((s.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>')) || [])[1] || '').trim();
  // A subagent's report reaches the session as a message: queued during a turn, or as a meta line
  // between turns. The frame is for the model, and the harness indents each line of the report.
  const HAND_BACK_RE = /^(?:Another Claude session sent a message:\n)?<agent-message from="[^"]*">\n\[Subagent hand-back\][^\n]*\n([\s\S]*?)\n<\/agent-message>/;
  const handBackItem = (s) => {
    const m = HAND_BACK_RE.exec(s);
    if (!m) return null;
    const body = m[1].replace(/^ {2}/gm, '');
    const title = (body.split('\n').find((l) => l.trim()) || '').replace(/^[#\s]+/, '').replace(/\*\*/g, '');
    return { k: 'note', text: 'Subagent report' + (title ? ': ' + title : ''), body, report: true };
  };
  const userItems = (t, j, cwd) => {
    const c = j.message?.content;
    const blocks = typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : [];
    const you = [], sel = [], selText = [], n0 = t.items.length;
    let imgs = 0;
    for (const b of blocks) {
      if (b.type === 'tool_result') {
        const it = t.tools.get(b.tool_use_id);
        if (it) {
          it.out = clip(resultText(b.content), 4000); it.err = !!b.is_error; it.done = true; it.end = j.timestamp;
          // a picture the tool gave back (a Read of a PNG): the page loads it from this line by the call's id
          const n = Array.isArray(b.content) ? b.content.filter((x) => x.type === 'image').length : 0;
          if (n && j.imgLine) Object.assign(it, { img: j.imgLine, imgs: n, imgTool: b.tool_use_id });
        }
        continue;
      }
      if (b.type === 'image') { imgs++; continue; }
      if (b.type !== 'text' || !b.text) continue;
      const s = b.text;
      if (s.startsWith('<ide_selection>')) { const l = selLabel(s, cwd); if (l) { sel.push(l); selText.push(selBody(s)); } continue; }
      if (s.startsWith('<ide_opened_file>') || s.includes('<local-command-caveat>')) continue;
      if (j.isCompactSummary) { t.items.push({ k: 'note', text: 'The earlier conversation was compacted', body: clip(s, 6000) }); continue; }
      const report = handBackItem(s);
      if (report) { t.items.push(report); continue; }
      if (j.isMeta) {
        const m = /^Base directory for this skill: (.*)/.exec(s);
        if (m) t.items.push({ k: 'note', text: 'Skill loaded: ' + m[1].slice(m[1].lastIndexOf('/') + 1), body: clip(s, 6000) });
        continue;
      }
      if (s.includes('<command-name>')) {
        you.push(tagText(s, 'command-name') + (tagText(s, 'command-args') ? ' ' + tagText(s, 'command-args') : ''));
        continue;
      }
      if (s.includes('<local-command-stdout>') || s.includes('<local-command-stderr>')) {
        const out = tagText(s, 'local-command-stdout') || tagText(s, 'local-command-stderr');
        if (out) t.items.push({ k: 'note', text: 'Command output', body: clip(out, 6000) });
        continue;
      }
      if (s.startsWith('<task-notification>')) {
        t.items.push({ k: 'note', text: 'Background task: ' + (tagText(s, 'summary') || tagText(s, 'status') || 'finished'), body: clip(s, 4000) });
        continue;
      }
      if (/^\[Request interrupted by user/.test(s)) { t.items.push({ k: 'note', text: 'Stopped' }); continue; }
      you.push(s);
    }
    // notes (task notices, command output) get the line's time too: the page shows it on hover
    for (const it of t.items.slice(n0)) if (!it.at) it.at = j.timestamp;
    // A slash command sent with a selection reaches the transcript as two entries of one prompt:
    // the command, then the selection alone. Put the selection on the command's bubble.
    if (!you.length && !imgs && sel.length) {
      let i = t.items.length - 1;
      while (i >= 0 && t.items[i].k === 'note') i--;
      const prev = t.items[i];
      if (prev && prev.k === 'you' && !prev.sel.length && (!prev.pid || !j.promptId || prev.pid === j.promptId)) {
        prev.sel = sel; prev.selText = selText;
        return;
      }
    }
    if (you.length || sel.length || imgs) t.items.push({ k: 'you', text: you.join('\n\n'), sel, selText, imgs,
      ...(imgs && j.imgLine ? { img: j.imgLine } : {}), at: j.timestamp, pid: j.promptId });
  };
  const assistantItems = (t, j, cwd) => {
    for (const b of j.message?.content || []) {
      const at = j.timestamp;
      if (b.type === 'text' && b.text?.trim()) t.items.push({ k: 'agent', text: b.text.trim(), mid: j.message.id, at });
      else if (b.type === 'thinking' && b.thinking?.trim()) t.items.push({ k: 'think', text: clip(b.thinking.trim(), 6000), at });
      else if (b.type === 'tool_use') {
        const i = b.input || {};
        const it = { k: 'tool', id: b.id, name: b.name, sum: toolSummary(b.name, i, cwd), input: toolInput(b.name, i), done: false, at };
        // the plain words the agent gave for the call ("List the repo files"): the chat shows them, the command goes in the box
        if (typeof i.description === 'string' && i.description.trim()) it.desc = i.description.replace(/\s+/g, ' ').trim().slice(0, 200);
        // the size of a file change, for the +N -M of its step: the input box holds only the first 3000 characters
        const nl = (t) => (typeof t === 'string' && t ? t.split('\n').length : 0);
        if (b.name === 'Write') it.add = nl(i.content);
        if (b.name === 'Edit') { it.add = nl(i.new_string); it.del = nl(i.old_string); }
        // the full path of a file change: the Files view of a project chat lists these files (features/pr/routes.mjs)
        const fp = WRITE_TOOLS[b.name] && i[WRITE_TOOLS[b.name]];
        if (typeof fp === 'string' && fp) it.file = fp;
        t.tools.set(b.id, it);
        t.items.push(it);
      }
    }
  };
  const usageTokens = (u) => u ? (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.output_tokens || 0) : 0;
  const transcriptLine = (t, line, cwd) => {
    // most lines are request copies and attachments; only messages are worth parsing, and
    // a slash command's output (/context, /cost) is a system line of its own, and a message
    // sent during a turn (or a background task's notice) is a queued_command attachment
    if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"') && !line.includes('"subtype":"compact_boundary"')
      && !line.includes('"subtype":"local_command"') && !line.includes('"type":"queued_command"')) return;
    let j;
    try { j = JSON.parse(line); } catch { return; }
    if (j.isSidechain) return;
    if (j.type === 'system' && j.subtype === 'local_command') userItems(t, { message: { content: j.content }, timestamp: j.timestamp }, cwd);
    // t.used: the context size the last answer reported. A compact makes it out of date, and
    // the transcript has no size to replace it: its post_tokens leaves out the system prompt and tools.
    else if (j.type === 'system' && j.subtype === 'compact_boundary') t.used = null;
    else if (j.type === 'attachment' && j.attachment?.type === 'queued_command') {
      userItems(t, { message: { content: j.attachment.prompt }, timestamp: j.attachment.timestamp || j.timestamp, imgLine: j.uuid }, cwd);
    }
    else if (j.type === 'user') userItems(t, { ...j, imgLine: j.uuid }, cwd);
    else if (j.type === 'assistant') {
      t.used = usageTokens(j.message?.usage) || t.used;   // an API error's line reports zero tokens
      assistantItems(t, j, cwd);
    }
  };
  const readTranscript = (file, cwd, parseLine = transcriptLine) => {
    let st;
    try { st = statSync(file); } catch { return { items: [] }; }
    let t = transcripts.get(file);
    if (!t || st.size < t.size) t = { size: 0, rest: '', items: [], tools: new Map() };
    transcripts.delete(file);
    transcripts.set(file, t);   // last read goes last; the first one is the oldest
    if (transcripts.size > TRANSCRIPTS_KEPT) transcripts.delete(transcripts.keys().next().value);
    if (st.size > t.size) {
      const fd = openSync(file, 'r');
      const buf = Buffer.alloc(st.size - t.size);
      readSync(fd, buf, 0, buf.length, t.size);
      closeSync(fd);
      t.size = st.size;
      const lines = (t.rest + buf.toString('utf8')).split('\n');
      t.rest = lines.pop();
      for (const line of lines) parseLine(t, line, cwd);
    }
    return t;
  };
  // the transcript the panel shows: the live chat's, the chat's last, or the run's latest
  const chatTranscript = (proj, slug) => {
    const ps = planSessions(proj, slug), { wtPath, transcriptDir } = ps;
    const a = followVscodeCopy(proj, slug, loadChat(proj, slug)), ch = chats.get(proj.name + '/' + slug);
    const ids = [ch && ch.session, a.current && a.current.id, a.current && a.current.base, defaultSession(ps)];
    for (const id of ids.filter(Boolean)) {
      const file = path.join(transcriptDir, id + '.jsonl');
      if (existsSync(file)) return { id, file, wtPath };
    }
    return null;
  };
  // a page of items: the last `limit`, the `limit` before index `before`, or all from index `from`
  const itemsPage = (all, q) => {
    const limit = Math.min(500, Math.max(1, +q.limit || 150));
    let lo, hi = all.length;
    if (q.from != null && q.from !== '') lo = Math.max(0, Math.min(all.length, +q.from || 0));
    else if (q.before != null && q.before !== '') { hi = Math.max(0, Math.min(all.length, +q.before || 0)); lo = Math.max(0, hi - limit); }
    else lo = Math.max(0, hi - limit);
    return { total: all.length, first: lo, items: all.slice(lo, hi).map((it, n) => ({ ...it, i: lo + n })) };
  };
  /** The most earlier sessions that a conductor chat lists. */
  const EARLIER_MAX = 20;
  /**
   * Gives the earlier sessions of the conductor chat of `proj` (a group), newest first: each transcript in the
   * group's transcript folder except the one that the chat shows now, as `{ id, at }` (`at`: last write, in ms).
   * A conductor renews its session at its context limit, so its old messages live only in these files.
   * Any other chat gives [].
   */
  const earlierSessions = (proj, slug) => {
    if (!proj.isGroup) return [];
    const tr = chatTranscript(proj, slug);
    return sessionsIn(planSessions(proj, slug).transcriptDir, null).filter((s) => !tr || s.id !== tr.id)
      .reverse().slice(0, EARLIER_MAX).map((s) => ({ id: s.id, at: s.mtime }));
  };
  /**
   * Gives a page of the earlier session `id` of the conductor chat of `proj`, read-only (`view: true`), or null when
   * `id` is not one of earlierSessions(). The page shows it in place of the live session; nothing is sent to it.
   */
  const viewHistory = (proj, slug, id, q) => {
    if (!earlierSessions(proj, slug).some((s) => s.id === id)) return null;
    const file = path.join(planSessions(proj, slug).transcriptDir, id + '.jsonl');
    return { session: id, view: true, landed: 0, ...itemsPage(readTranscript(file, proj.root).items, q) };
  };
  const chatHistory = (proj, slug, q) => {
    if (q.view) return viewHistory(proj, slug, String(q.view), q) || { session: null, view: true, total: 0, first: 0, items: [], landed: 0 };
    const tr = chatTranscript(proj, slug);
    if (!tr) return { session: null, total: 0, first: 0, items: [], landed: chatLandSeq() };
    const items = readTranscript(tr.file, tr.wtPath).items, ch = chats.get(proj.name + '/' + slug);
    if (ch) chatLanded(ch, items);
    // landed goes with these items: the page takes an answer out of the live area as it adds it to the list
    return { session: tr.id, landed: ch ? ch.landed : chatLandSeq(), ...itemsPage(items, q) };
  };
  // a pasted picture of a message in the chat's transcript: the transcript keeps it as an image
  // block of the line with this uuid (a message sent during a turn keeps it in its attachment).
  // With `tool`, the picture is in the result of that tool call on the line (a Read of a PNG).
  const chatImage = (proj, slug, uuid, n, tool = '') => {
    const tr = chatTranscript(proj, slug);
    if (!tr || !/^[0-9a-f-]{36}$/.test(uuid) || !/^\d{1,2}$/.test(n) || !/^[\w-]{0,100}$/.test(tool)) return null;
    let all;
    try { all = readFileSync(tr.file, 'utf8'); } catch { return null; }
    const at = all.indexOf('"uuid":"' + uuid + '"');
    if (at < 0) return null;
    let j;
    try { j = JSON.parse(all.slice(all.lastIndexOf('\n', at) + 1, (all.indexOf('\n', at) + 1 || all.length + 1) - 1)); } catch { return null; }
    let c = j.message?.content || j.attachment?.prompt;
    if (tool) c = (Array.isArray(c) ? c : []).find((x) => x.type === 'tool_result' && x.tool_use_id === tool)?.content;
    const b = (Array.isArray(c) ? c : []).filter((x) => x.type === 'image')[+n];
    const type = b?.source?.media_type;
    if (b?.source?.type !== 'base64' || !CHAT_IMG_TYPES.has(type)) return null;
    return { type, data: Buffer.from(b.source.data, 'base64') };
  };

  const routes = [];
  return { routes, clip, toolInput, userItems, assistantItems, transcriptLine, readTranscript, chatTranscript, itemsPage, chatHistory, chatImage, earlierSessions, viewHistory };
}
