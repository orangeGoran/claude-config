#!/usr/bin/env node
// run-usage.mjs — print the tokens, the cost and the minutes of each phase of one pipeline run.
//
//   node .claude/scripts/run-usage.mjs <run .log> [--projects-dir <dir>] [--top [N]]
//   node .claude/scripts/run-usage.mjs <run .log> --start
//
// --top adds three tables (default 20 lines): the tool results and skill texts that the main
// sessions carried longest in their context, the same grouped by file, skill or command, and
// the totals per tool.
//
// --start prints only the size of the first turn of each main session (input + cache write +
// cache read of its first assistant line), then the average. Compaction streams get no line.
// It also works on the log of a session that still runs (no result line yet).
//
// Reads the stream-json log that auto-pipeline.sh writes (.plans/auto-runs/<slug>.log), the
// transcripts of its sessions (<projects-dir>/*/<session id>.jsonl, for the final token counts:
// the log has only the output count of the start of each message) and their subagent
// transcripts (<projects-dir>/*/<session id>/subagents/, default ~/.claude/projects). Prints one table per session: one row per phase (preflight,
// implement, test, verify › setup, verify › code-review, verify › test-review, ship, finish), plus
// "compaction" and "unattributed" when the run has them. A subagent counts in the row
// of its Agent, Task or forked Skill call; nested subagents use the top parent row.
// Unattributed holds transcripts without a resolved parent. Writes nothing.
//
// The total cost is exact (the result lines); the cost of each row is an estimate from token
// weights. A value that the log does not give prints "n/a".
//
// The same in every repo that has this script (template: claude-config skills/bootstrap-project).
import { readFileSync, readdirSync, existsSync, statSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// explicit imports: a repo whose ESLint config has no Node globals still lints this file
import process from 'node:process';
import console from 'node:console';

// token weights relative to one uncached input token (the same for every model)
export const WEIGHTS = { input: 1, cacheWrite: 1.25, cacheRead: 0.1, output: 5 };
const GAP_CAP_MS = 10 * 60 * 1000;
const SKILL_PHASES = { 'skill-2-implement': 'implement', 'skill-3-test': 'test', 'skill-4-verify': 'verify' };
const VERIFY_SUBS = { 'code-review': 'verify › code-review', 'test-review': 'verify › test-review' };
const SHIP_READS = ['.claude/skills/skill-5-ship/SKILL.md', '.claude/skills/changelog-entry/SKILL.md', '.claude/skills/decision-sheet/SKILL.md'];
const ENTRY_READS = { 'skill-2-implement': 'implement', 'skill-3-test': 'test', 'skill-4-verify': 'verify › setup' };
// a Read of the finish skill starts the finish row from any row; finish reads the ship skills too, so they do not end it
const FINISH_READ = '.claude/skills/skill-6-finish/SKILL.md';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const tsOf = (o) => {
  if (typeof o?.timestamp !== 'string') return null;
  const t = Date.parse(o.timestamp);
  return Number.isNaN(t) ? null : t;
};
const usageTokens = (u) => ({
  input: num(u?.input_tokens), cacheWrite: num(u?.cache_creation_input_tokens),
  cacheRead: num(u?.cache_read_input_tokens), output: num(u?.output_tokens),
});
const emptyTokens = () => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
const addTokens = (a, b) => { for (const k of Object.keys(a)) a[k] += b[k]; };
/** Returns the weighted token count of one token set (WEIGHTS). */
export const weightOf = (t) => t.input * WEIGHTS.input + t.cacheWrite * WEIGHTS.cacheWrite + t.cacheRead * WEIGHTS.cacheRead + t.output * WEIGHTS.output;

/** Sums the cost and the tokens of a model_usage_since_last_result object over its model keys. */
export function sumModelUsage(mu) {
  if (!mu || typeof mu !== 'object') return null;
  const out = { cost: 0, hasCost: false, tokens: emptyTokens(), thinking: 0, hasThinking: false };
  for (const m of Object.values(mu)) {
    if (!m || typeof m !== 'object') continue;
    if (typeof m.costUSD === 'number') { out.cost += m.costUSD; out.hasCost = true; }
    out.tokens.input += num(m.inputTokens);
    out.tokens.cacheWrite += num(m.cacheCreationInputTokens);
    out.tokens.cacheRead += num(m.cacheReadInputTokens);
    out.tokens.output += num(m.outputTokens);
    if (typeof m.thinkingTokens === 'number') { out.thinking += m.thinkingTokens; out.hasThinking = true; }
  }
  return out;
}

const textLength = (c) => (typeof c === 'string' ? c.length
  : Array.isArray(c) ? c.reduce((a, x) => a + (x && typeof x.text === 'string' ? x.text.length : 0), 0) : 0);
const SKILL_TEXT = /^Base directory for this skill: (\S+)/;

/**
 * Returns what one user line puts into the context: [{toolUseId, chars, isError}] for a tool
 * result, [{text, chars}] for a text block (a skill body or a prompt). Images count 0 chars.
 */
export function userInputs(content) {
  if (typeof content === 'string') return [{ text: content.slice(0, 200), chars: content.length }];
  if (!Array.isArray(content)) return [];
  const out = [];
  for (const c of content) {
    if (c?.type === 'tool_result') out.push({ toolUseId: c.tool_use_id, chars: textLength(c.content), isError: c.is_error === true });
    else if (c?.type === 'text' && typeof c.text === 'string') out.push({ text: c.text.slice(0, 200), chars: c.text.length });
  }
  return out;
}

/**
 * Parses the text of a run log. Returns the main-session events in order, the session ids,
 * the result lines, the streams, the compaction segments and the count of unparsable lines.
 * A line that does not start with "{" is launcher text: it is not unparsable, and it gives no
 * session id. A "-> compacting session" text line starts a compaction segment that ends with
 * the next result line. A subagent line gives only its agent link and adds no event or tokens.
 */
export function parseLog(text) {
  const events = [], sessionIds = [], results = [], streams = [], compactions = [];
  const agentParents = new Map();
  let unparsable = 0, lastSid = null, comp = null;
  const addSid = (sid) => { if (!sessionIds.includes(sid)) sessionIds.push(sid); };
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\r$/, '');
    const trimmed = line.trimStart();
    if (!trimmed) continue;
    if (!trimmed.startsWith('{')) {
      if (trimmed.startsWith('-> compacting session')) {
        const m = trimmed.match(/^-> compacting session (\S+)/);
        comp = { sessionId: m ? m[1] : null, ts: [], result: null };
        compactions.push(comp);
        events.push({ kind: 'compaction', comp });
      }
      continue;
    }
    let o;
    try { o = JSON.parse(trimmed); } catch { unparsable++; continue; }
    if (!o || typeof o !== 'object') { unparsable++; continue; }
    if ([o.session_id, o.agent_id, o.parent_tool_use_id].every((v) => typeof v === 'string' && v)) {
      const key = o.session_id + '\u0000' + o.agent_id;
      if (!agentParents.has(key)) agentParents.set(key, o.parent_tool_use_id);
    }
    // a compaction without a result line ends where the next session starts (an assistant line or a second init)
    if (comp && (o.type === 'assistant' || (o.type === 'system' && o.subtype === 'init' && comp.sawInit))) comp = null;
    if (comp && o.type === 'system' && o.subtype === 'init') comp.sawInit = true;
    if (typeof o.session_id === 'string' && o.session_id) { addSid(o.session_id); lastSid = o.session_id; }
    const ts = tsOf(o);
    if (o.type === 'system' && o.subtype === 'init') streams.push({ sid: null, firstTotal: null, lastTotal: null });
    if (o.type === 'result') {
      if (!streams.length) streams.push({ sid: null, firstTotal: null, lastTotal: null });
      const st = streams[streams.length - 1];
      if (typeof o.total_cost_usd === 'number') {
        if (st.sid === null && typeof o.session_id === 'string' && o.session_id) st.sid = o.session_id;
        if (st.firstTotal === null) st.firstTotal = o.total_cost_usd;
        st.lastTotal = o.total_cost_usd;
      }
      const r = { usage: sumModelUsage(o.model_usage_since_last_result), totalCost: typeof o.total_cost_usd === 'number' ? o.total_cost_usd : null, compaction: Boolean(comp) };
      results.push(r);
      if (comp) {
        if (ts !== null) comp.ts.push(ts);
        comp.result = r;
        if (!comp.sessionId) comp.sessionId = typeof o.session_id === 'string' ? o.session_id : lastSid;
        comp = null;
        continue;
      }
    }
    if (comp) { if (ts !== null) comp.ts.push(ts); continue; }
    if (o.parent_tool_use_id !== null && o.parent_tool_use_id !== undefined) continue;
    const sid = typeof o.session_id === 'string' && o.session_id ? o.session_id : (lastSid ?? '(none)');
    const ev = { kind: 'line', type: o.type, sid, ts };
    if (o.type === 'system' && o.subtype === 'init') ev.init = true;
    // an automatic compaction inside the session: the context before it is gone
    if (o.type === 'system' && o.subtype === 'compact_boundary') ev.compactBoundary = true;
    if (o.type === 'assistant' && o.message && typeof o.message === 'object') {
      const content = Array.isArray(o.message.content) ? o.message.content : [];
      ev.msgId = typeof o.message.id === 'string' ? o.message.id : null;
      ev.usage = o.message.usage ? usageTokens(o.message.usage) : null;
      ev.toolUses = content.filter((c) => c && c.type === 'tool_use').map((c) => ({ id: c.id, name: c.name, input: c.input || {} }));
    }
    if (o.type === 'user' && o.message && typeof o.message === 'object') ev.inputs = userInputs(o.message.content);
    events.push(ev);
  }
  return { events, sessionIds, results, streams, compactions, agentParents, unparsable };
}

/**
 * Finds and reads the subagent transcripts of the given sessions:
 * <projectsDir>/<any folder>/<session id>/subagents/agent-*.jsonl, each file name once.
 * Returns {transcripts: [{sessionId, file, agentId, toolUseId, toolUseIds, messages: [{id, tokens}]}], warnings, unparsable}.
 */
export function loadSubagents(sessionIds, projectsDir) {
  const transcripts = [], warnings = [];
  let unparsable = 0;
  const folders = existsSync(projectsDir) ? readdirSync(projectsDir).filter((d) => {
    try { return statSync(path.join(projectsDir, d)).isDirectory(); } catch { return false; }
  }) : [];
  for (const sid of sessionIds) {
    const dirs = folders.map((d) => path.join(projectsDir, d, sid, 'subagents')).filter((d) => existsSync(d));
    if (!dirs.length) { warnings.push(`no subagent folder for session ${sid}: main session only`); continue; }
    if (dirs.length > 1) warnings.push(`session ${sid} is in ${dirs.length} project folders: each transcript name counts once`);
    const seen = new Set();
    for (const dir of dirs) {
      for (const name of readdirSync(dir).sort()) {
        if (!/^agent-.*\.jsonl$/.test(name) || seen.has(name)) continue;
        seen.add(name);
        let toolUseId = null;
        const metaPath = path.join(dir, name.replace(/\.jsonl$/, '.meta.json'));
        if (existsSync(metaPath)) {
          try {
            const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
            if (typeof meta?.toolUseId === 'string' && meta.toolUseId) toolUseId = meta.toolUseId;
          } catch { /* an unreadable meta file: the log agent link can still give its parent */ }
        }
        const messages = [], toolUseIds = new Set();
        for (const raw of readFileSync(path.join(dir, name), 'utf8').split('\n')) {
          const t = raw.trim();
          if (!t) continue;
          if (!t.startsWith('{')) continue;
          let o;
          try { o = JSON.parse(t); } catch { unparsable++; continue; }
          if (o?.type === 'assistant' && Array.isArray(o.message?.content)) {
            for (const block of o.message.content) if (block?.type === 'tool_use' && typeof block.id === 'string') toolUseIds.add(block.id);
          }
          if (o?.type === 'assistant' && o.message?.usage) {
            messages.push({ id: typeof o.message.id === 'string' ? o.message.id : null, tokens: usageTokens(o.message.usage) });
          }
        }
        transcripts.push({ sessionId: sid, file: name, agentId: name.slice(6, -6), toolUseId, toolUseIds: [...toolUseIds], messages });
      }
    }
  }
  return { transcripts, warnings, unparsable };
}

/**
 * Reads the final usage of the main sessions from their transcripts
 * (<projectsDir>/<any folder>/<session id>.jsonl). The stream-json log gives each assistant line
 * the usage of the start of its message (the output count is only the first tokens); the
 * transcript has the final count. Returns {usage: Map<message id, tokens>, unparsable}. Of the
 * lines of one message, the line with the highest output count wins. A session with no
 * transcript gives no entry: its log usage stays.
 */
export function loadSessionUsage(sessionIds, projectsDir) {
  const usage = new Map();
  let unparsable = 0;
  const folders = existsSync(projectsDir) ? readdirSync(projectsDir).filter((d) => {
    try { return statSync(path.join(projectsDir, d)).isDirectory(); } catch { return false; }
  }) : [];
  for (const sid of sessionIds) {
    for (const d of folders) {
      const file = path.join(projectsDir, d, `${sid}.jsonl`);
      if (!existsSync(file)) continue;
      for (const raw of readFileSync(file, 'utf8').split('\n')) {
        const t = raw.trim();
        if (!t.startsWith('{')) continue;
        let o;
        try { o = JSON.parse(t); } catch { unparsable++; continue; }
        const id = o?.message?.id;
        if (o?.type !== 'assistant' || typeof id !== 'string' || !o.message.usage) continue;
        const tokens = usageTokens(o.message.usage);
        const had = usage.get(id);
        if (!had || tokens.output > had.output) usage.set(id, tokens);
      }
    }
  }
  return { usage, unparsable };
}

/** Puts the final usage of the transcripts (loadSessionUsage) on the assistant lines of the log, by message id. */
export function applySessionUsage(parsed, usage) {
  for (const ev of parsed.events) if (ev.usage && ev.msgId && usage.has(ev.msgId)) ev.usage = usage.get(ev.msgId);
}

const newRow = (name) => ({ name, tokens: emptyTokens(), maxContext: 0, spans: [], active: 0, lines: 0, cost: null, fixedCost: null });

/** Returns the row name a tool_use starts, or null when it is no marker. */
function markerOf(tu, current) {
  if (tu.name === 'Skill') {
    const s = String(tu.input?.skill ?? '').replace(/^\//, '');
    if (SKILL_PHASES[s]) return SKILL_PHASES[s] === 'verify' ? 'verify › setup' : SKILL_PHASES[s];
    if (VERIFY_SUBS[s] && current.startsWith('verify ›')) return VERIFY_SUBS[s];
    return null;
  }
  if (tu.name === 'Read') {
    const p = String(tu.input?.file_path ?? '');
    if (p === FINISH_READ || p.endsWith('/' + FINISH_READ)) return 'finish';
    if (current !== 'finish' && SHIP_READS.some((s) => p === s || p.endsWith('/' + s))) return 'ship';
    if (current === 'preflight') {
      for (const [skill, row] of Object.entries(ENTRY_READS)) {
        const entry = `.claude/skills/${skill}/SKILL.md`;
        if (p === entry || p.endsWith('/' + entry)) return row;
      }
    }
  }
  return null;
}

/**
 * Splits a parsed log into phase rows per session and adds the subagent tokens to the row
 * where their parent call started, including nested calls. Parsed agentParents may be absent.
 * Returns {sessions: [{id, rows}], warnings}. Each row has
 * tokens, maxContext, wall (minutes or null), active (minutes or null) and lines.
 * Also sets ev.row (the row name) on each main-session line event, for topInputs.
 */
export function phaseRows(parsed, subagents = { transcripts: [], warnings: [] }) {
  const warnings = [];
  const state = new Map(); // sid -> {rows: Map, order: [], current, lastTs}
  const sess = (sid) => {
    if (!state.has(sid)) state.set(sid, { rows: new Map(), order: [], current: null, lastTs: null });
    return state.get(sid);
  };
  const rowIn = (s, name) => {
    if (!s.rows.has(name)) { s.rows.set(name, newRow(name)); s.order.push(name); }
    return s.rows.get(name);
  };
  const openSpan = (row, ts, fromFirst) => row.spans.push({ start: fromFirst ? null : ts, end: null, last: null, open: true, fromFirst });
  const curSpan = (row) => { const sp = row.spans[row.spans.length - 1]; return sp && sp.open ? sp : null; };
  const timed = (row, ts) => {
    row.lines++;
    let sp = curSpan(row);
    if (!sp) { openSpan(row, ts, true); sp = curSpan(row); }
    if (ts === null) return;
    if (sp.fromFirst && sp.start === null && sp.last === null) sp.start = ts;
    if (sp.last !== null) row.active += Math.min(Math.max(ts - sp.last, 0), GAP_CAP_MS);
    sp.last = ts;
  };
  const closeSpan = (row, end) => { const sp = curSpan(row); if (sp) { sp.end = end; sp.open = false; } };
  const toolRow = new Map(); // session and tool-use id -> {sid, name}
  const seenMsg = new Set();
  let anyMarker = false;

  for (const ev of parsed.events) {
    if (ev.kind === 'compaction') {
      const sid = ev.comp.sessionId ?? parsed.sessionIds[parsed.sessionIds.length - 1] ?? '(none)';
      const s = sess(sid);
      if (s.current) { const sp = curSpan(s.current); if (sp) closeSpan(s.current, sp.last); }
      const row = rowIn(s, 'compaction');
      const ts = ev.comp.ts;
      const r = ev.comp.result;
      if (r?.usage) { addTokens(row.tokens, r.usage.tokens); if (r.usage.hasCost) row.fixedCost = (row.fixedCost ?? 0) + r.usage.cost; }
      row.spans.push({ start: ts.length ? ts[0] : null, end: ts.length ? ts[ts.length - 1] : null, open: false });
      for (let i = 1; i < ts.length; i++) row.active += Math.min(Math.max(ts[i] - ts[i - 1], 0), GAP_CAP_MS);
      row.lines++;
      continue;
    }
    const s = sess(ev.sid);
    if (!s.current) { s.current = rowIn(s, 'preflight'); openSpan(s.current, null, true); }
    for (const tu of ev.toolUses || []) {
      const name = markerOf(tu, s.current.name);
      if (name) {
        anyMarker = true;
        if (name !== s.current.name) {
          closeSpan(s.current, ev.ts);
          s.current = rowIn(s, name);
          openSpan(s.current, ev.ts, false);
        }
      }
      if (typeof tu.id === 'string') {
        const key = ev.sid + '\u0000' + tu.id;
        if (!toolRow.has(key)) toolRow.set(key, { sid: ev.sid, name: s.current.name });
      }
    }
    timed(s.current, ev.ts);
    ev.row = s.current.name;
    if (ev.ts !== null) s.lastTs = ev.ts;
    if (ev.usage && !(ev.msgId && seenMsg.has(ev.msgId))) {
      if (ev.msgId) seenMsg.add(ev.msgId);
      addTokens(s.current.tokens, ev.usage);
      s.current.maxContext = Math.max(s.current.maxContext, ev.usage.input + ev.usage.cacheRead + ev.usage.cacheWrite);
    }
  }
  for (const s of state.values()) if (s.current) closeSpan(s.current, curSpan(s.current) ? s.lastTs : null);

  const ownerOf = new Map();
  for (const t of subagents.transcripts) {
    for (const id of t.toolUseIds || []) {
      const key = t.sessionId + '\u0000' + id;
      if (!ownerOf.has(key)) ownerOf.set(key, t);
    }
  }
  const parentOf = (t) => t.toolUseId ?? parsed.agentParents?.get(t.sessionId + '\u0000' + t.agentId) ?? null;
  const rowFor = (t) => {
    const seen = new Set([t]);
    let cur = t, hops = 0;
    while (true) {
      const parent = parentOf(cur);
      if (!parent) return null;
      const key = cur.sessionId + '\u0000' + parent;
      if (toolRow.has(key)) return toolRow.get(key);
      const next = ownerOf.get(key);
      if (!next || seen.has(next) || hops === 5) return null;
      seen.add(next);
      cur = next;
      hops++;
    }
  };
  let unresolved = 0;
  for (const t of subagents.transcripts) {
    const target = rowFor(t);
    if (!target) unresolved++;
    const s = sess(target ? target.sid : t.sessionId);
    const row = rowIn(s, target ? target.name : 'unattributed');
    for (const m of t.messages) {
      if (m.id && seenMsg.has(m.id)) continue;
      if (m.id) seenMsg.add(m.id);
      addTokens(row.tokens, m.tokens);
      // a subagent turn is a turn of the row too (Max context: one turn in the row)
      row.maxContext = Math.max(row.maxContext, m.tokens.input + m.tokens.cacheRead + m.tokens.cacheWrite);
    }
  }
  if (unresolved) warnings.push(`${unresolved} subagent transcripts have no resolved parent call (no parent, a loop or more than 5 hops): unattributed`);
  warnings.push(...(subagents.warnings || []));
  if (!anyMarker) {
    warnings.push('no phase marker in the log: one "whole run" row');
    for (const ev of parsed.events) if (ev.row === 'preflight') ev.row = 'whole run';
    for (const s of state.values()) {
      const r = s.rows.get('preflight');
      if (r) { r.name = 'whole run'; s.rows.delete('preflight'); s.rows.set('whole run', r); s.order[s.order.indexOf('preflight')] = 'whole run'; }
    }
  }

  const minutes = (ms) => ms / 60000;
  const sessions = [];
  for (const [id, s] of state) {
    const rows = s.order.map((n) => s.rows.get(n)).filter((r) => !(r.name === 'preflight' && r.lines === 0 && weightOf(r.tokens) === 0));
    for (const r of rows) {
      const ok = r.spans.length > 0 && r.spans.every((sp) => sp.start !== null && sp.end !== null && sp.end !== undefined);
      r.wall = ok ? minutes(r.spans.reduce((a, sp) => a + (sp.end - sp.start), 0)) : null;
      r.active = ok ? minutes(r.active) : null;
      if (r.name === 'unattributed') { r.wall = null; r.active = null; }
      delete r.spans;
    }
    sessions.push({ id, rows });
  }
  return { sessions, warnings };
}

/**
 * Splits `rest` dollars over the given weights, in cents. The rounding difference goes to the
 * largest weight, so the parts add up to round(rest × 100) exactly. Returns null when the
 * weights sum to 0.
 */
export function allocateCost(weights, rest) {
  const total = weights.reduce((a, w) => a + w, 0);
  if (!(total > 0)) return null;
  const restCents = Math.round(rest * 100);
  const cents = weights.map((w) => Math.round((restCents * w) / total));
  const diff = restCents - cents.reduce((a, c) => a + c, 0);
  if (diff) {
    let big = 0;
    weights.forEach((w, i) => { if (w > weights[big]) big = i; });
    cents[big] += diff;
  }
  return cents;
}

/**
 * Adds the total_cost_usd of the streams and returns the sum, or null when no stream has one.
 * A resumed session (--resume) continues its running total: when a stream of a session starts
 * at or above the last total of an earlier stream of the same session, only the difference
 * counts. A stream that starts lower is a new total and counts in full.
 */
export function streamCostSum(streams) {
  const prevLast = new Map();
  let sum = null;
  for (const s of streams) {
    if (s.lastTotal === null) continue;
    const key = s.sid ?? '(none)';
    const prev = prevLast.get(key);
    const add = prev !== undefined && s.firstTotal !== null && s.firstTotal >= prev ? s.lastTotal - prev : s.lastTotal;
    sum = (sum ?? 0) + add;
    prevLast.set(key, s.lastTotal);
  }
  return sum;
}

/**
 * Computes the run cost (total, cross-check, thinking tokens) and sets the cost of each row:
 * the compaction rows get their own exact cost, the other rows share the rest by token weight.
 * Returns the cost facts for formatTables.
 */
export function applyCosts(parsed, report) {
  const withUsage = parsed.results.filter((r) => r.usage?.hasCost);
  const crossCheck = streamCostSum(parsed.streams);
  let total = null, source = null;
  if (withUsage.length) { total = withUsage.reduce((a, r) => a + r.usage.cost, 0); source = 'model_usage'; }
  else if (crossCheck !== null) { total = crossCheck; source = 'total_cost_usd'; }
  const thinkingResults = parsed.results.filter((r) => r.usage?.hasThinking);
  const thinking = thinkingResults.length ? thinkingResults.reduce((a, r) => a + r.usage.thinking, 0) : null;
  const rows = report.sessions.flatMap((s) => s.rows);
  if (total === null) return { total, source, crossCheck, thinking };
  let fixed = 0;
  for (const r of rows) if (r.name === 'compaction' && r.fixedCost !== null) { r.cost = r.fixedCost; fixed += r.fixedCost; }
  const shared = rows.filter((r) => r.name !== 'compaction');
  const rest = total - fixed;
  const cents = allocateCost(shared.map((r) => weightOf(r.tokens)), rest);
  if (cents) shared.forEach((r, i) => { r.cost = cents[i] / 100; });
  else if (Math.round(rest * 100) !== 0) {
    let un = shared.find((r) => r.name === 'unattributed');
    if (!un) {
      if (!report.sessions.length) report.sessions.push({ id: '(none)', rows: [] });
      un = newRow('unattributed');
      un.wall = null; un.active = null;
      report.sessions[0].rows.push(un);
    }
    un.cost = Math.round(rest * 100) / 100;
  } else shared.forEach((r) => { r.cost = 0; });
  return { total, source, crossCheck, thinking };
}

const fmtInt = (n) => String(Math.round(n));
const fmtMin = (m) => (m === null || m === undefined ? 'n/a' : String(Math.round(m * 10) / 10));
const fmtCost = (c) => (c === null || c === undefined ? 'n/a' : c.toFixed(2));
const sumRows = (name, rows) => {
  const t = emptyTokens();
  rows.forEach((r) => addTokens(t, r.tokens));
  const all = (k, of = rows) => (of.length && of.every((r) => r[k] !== null && r[k] !== undefined) ? of.reduce((a, r) => a + r[k], 0) : null);
  // the unattributed row has no minutes by definition: the minute sums skip it
  const timed = rows.filter((r) => r.name !== 'unattributed');
  return { name, tokens: t, cost: all('cost'), wall: all('wall', timed), active: all('active', timed), maxContext: Math.max(0, ...rows.map((r) => r.maxContext)) };
};
const HEAD = '| row | input | cache write | cache read | output | cost | wall min | active min | max context |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
const line = (r) => `| ${r.name} | ${fmtInt(r.tokens.input)} | ${fmtInt(r.tokens.cacheWrite)} | ${fmtInt(r.tokens.cacheRead)} | ${fmtInt(r.tokens.output)} | ${fmtCost(r.cost)} | ${fmtMin(r.wall)} | ${fmtMin(r.active)} | ${r.maxContext ? fmtInt(r.maxContext) : 'n/a'} |`;

/**
 * Formats the report as text: one table per session (with the verify subtotal above its
 * sub-rows and a total line), a total table when there is more than one session, then the
 * warnings, the caveats and the unparsable-line footer.
 */
export function formatTables(report, cost, unparsable) {
  const out = [];
  const totals = [];
  for (const s of report.sessions) {
    out.push(`## Session ${s.id}`, '', HEAD);
    const subs = s.rows.filter((r) => r.name.startsWith('verify ›'));
    let verifyDone = false;
    for (const r of s.rows) {
      if (r.name.startsWith('verify ›') && !verifyDone) { out.push(line(sumRows('verify', subs))); verifyDone = true; }
      out.push(line(r));
    }
    const tot = sumRows('total', s.rows);
    out.push(line(tot), '');
    totals.push({ ...tot, name: s.id });
  }
  if (report.sessions.length > 1) {
    out.push('## Total', '', HEAD, ...totals.map(line), line(sumRows('all sessions', totals)), '');
  }
  for (const w of report.warnings) out.push(`warning: ${w}`);
  out.push(`total cost: ${fmtCost(cost.total)}${cost.source === 'total_cost_usd' ? ' (from total_cost_usd)' : ''}`);
  out.push(`cross-check (total_cost_usd of each stream, summed; a resumed session adds only its new cost): ${fmtCost(cost.crossCheck)}`);
  if (cost.source === 'total_cost_usd') out.push('caveat: no result line has model_usage_since_last_result; the total is the total_cost_usd of each stream, summed (a resumed session adds only its new cost).');
  if (cost.total === null) out.push('caveat: the result lines have no cost field; every cost is n/a.');
  out.push('caveat: the row costs are estimates from token weights (input 1, cache write 1.25, cache read 0.1, output 5); only the total and the compaction cost are exact.');
  out.push(`caveat: the assistant usage has no thinking tokens; thinking tokens of the whole run (result lines): ${cost.thinking === null ? 'n/a' : fmtInt(cost.thinking)}.`);
  out.push('caveat: wall and active minutes count the main session only; active minutes cap each gap at 10 minutes.');
  out.push(`${unparsable} unparsable lines skipped`);
  return out.join('\n');
}

const CHARS_PER_TOKEN = 4;
const shortPath = (p) => String(p ?? '').replace(/^.*\/worktrees\/[^/]+\/[^/]+\//, '').replace(os.homedir(), '~');
const oneLine = (s, max = 70) => { const l = String(s ?? '').split('\n')[0].trim(); return l.length > max ? l.slice(0, max - 1) + '…' : l; };

/** Returns {target, group} of one tool_use: what it read or ran, and the key that groups like calls. */
export function targetOf(tu) {
  const i = tu.input || {};
  switch (tu.name) {
    case 'Read': case 'Edit': case 'Write': case 'NotebookEdit': { const p = shortPath(i.file_path ?? i.notebook_path); return { target: p, group: p }; }
    case 'Bash': { const c = oneLine(i.command); return { target: c, group: c.split(/\s+/).slice(0, 2).join(' ') }; }
    case 'Grep': case 'Glob': return { target: oneLine(`${i.pattern ?? ''}${i.path ? ' in ' + shortPath(i.path) : ''}`), group: '*' };
    case 'Agent': case 'Task': { const a = oneLine(i.subagent_type || i.description || 'agent'); return { target: a, group: a }; }
    case 'Skill': { const s = String(i.skill ?? ''); return { target: s, group: s }; }
    case 'WebFetch': return { target: oneLine(i.url), group: oneLine(i.url) };
    default: { const j = oneLine(JSON.stringify(i)); return { target: j, group: '*' }; }
  }
}

/**
 * Lists what the main sessions put into their context: each tool result and each text input
 * (a skill body, a prompt), with its estimated tokens (chars / 4) and the main-session turns that
 * read it again after it came in (until the session ends or compacts: a "-> compacting session"
 * line or an automatic compact_boundary line). Carried = tokens × later
 * turns: the context reads that this input caused. Call phaseRows first (it sets ev.row).
 * Returns {items (largest carried first), byGroup, byTool, carried, contextRead}.
 */
export function topInputs(parsed) {
  const seen = new Set(), turns = new Map(), comps = new Map(), uses = new Map();
  let contextRead = 0;
  const push = (m, sid, i) => { if (!m.has(sid)) m.set(sid, []); m.get(sid).push(i); };
  parsed.events.forEach((ev, i) => {
    if (ev.kind === 'compaction') { push(comps, ev.comp.sessionId ?? parsed.sessionIds[parsed.sessionIds.length - 1] ?? '(none)', i); return; }
    if (ev.compactBoundary) { push(comps, ev.sid, i); return; }
    for (const tu of ev.toolUses || []) if (typeof tu.id === 'string') uses.set(tu.id, tu);
    if (!ev.usage || (ev.msgId && seen.has(ev.msgId))) return;
    if (ev.msgId) seen.add(ev.msgId);
    push(turns, ev.sid, i);
    contextRead += ev.usage.input + ev.usage.cacheRead + ev.usage.cacheWrite;
  });
  const laterTurns = (sid, i) => {
    const end = (comps.get(sid) || []).find((c) => c > i) ?? Infinity;
    return (turns.get(sid) || []).filter((t) => t > i && t < end).length;
  };
  const items = [];
  parsed.events.forEach((ev, i) => {
    for (const inp of ev.inputs || []) {
      let tool, target, group;
      if (inp.toolUseId !== undefined) {
        const tu = uses.get(inp.toolUseId) || { name: '(unknown)', input: {} };
        tool = tu.name; ({ target, group } = targetOf(tu));
      } else {
        const m = inp.text.match(SKILL_TEXT);
        tool = m ? 'skill text' : 'prompt';
        target = m ? path.basename(m[1]) : oneLine(inp.text, 50);
        group = m ? target : '*';
      }
      const tokens = Math.round(inp.chars / CHARS_PER_TOKEN);
      const later = laterTurns(ev.sid, i);
      items.push({ row: ev.row ?? 'n/a', tool, target, group, tokens, later, carried: tokens * later, error: inp.isError === true });
    }
  });
  items.sort((a, b) => b.carried - a.carried || b.tokens - a.tokens);
  const sumBy = (keyOf) => {
    const m = new Map();
    for (const it of items) {
      const k = keyOf(it);
      if (!m.has(k)) m.set(k, { tool: it.tool, group: it.group, calls: 0, errors: 0, tokens: 0, carried: 0 });
      const g = m.get(k);
      g.calls++; g.errors += it.error ? 1 : 0; g.tokens += it.tokens; g.carried += it.carried;
    }
    return [...m.values()].sort((a, b) => b.carried - a.carried);
  };
  return {
    items, byGroup: sumBy((it) => it.tool + '\u0000' + it.group), byTool: sumBy((it) => it.tool),
    carried: items.reduce((a, it) => a + it.carried, 0), contextRead,
  };
}

const fmtM = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n));
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/`/g, "'");

/** Formats the topInputs result as three Markdown tables: the top n inputs, the top n groups, every tool. */
export function formatTop(top, n) {
  const pct = (v) => (top.carried ? Math.round((v / top.carried) * 100) + '%' : 'n/a');
  const out = ['## Top inputs by carried context (main sessions)', '',
    '| # | row | tool | target | tokens | later turns | carried |', '| ---: | --- | --- | --- | ---: | ---: | ---: |'];
  top.items.slice(0, n).forEach((it, i) => out.push(`| ${i + 1} | ${it.row} | ${it.tool}${it.error ? ' (error)' : ''} | ${cell(it.target)} | ${fmtM(it.tokens)} | ${it.later} | ${fmtM(it.carried)} |`));
  out.push('', '## Grouped (same file, same skill, same first two words of a command)', '',
    '| tool | group | calls | errors | tokens | carried | share |', '| --- | --- | ---: | ---: | ---: | ---: | ---: |');
  for (const g of top.byGroup.slice(0, n)) out.push(`| ${g.tool} | ${cell(g.group)} | ${g.calls} | ${g.errors} | ${fmtM(g.tokens)} | ${fmtM(g.carried)} | ${pct(g.carried)} |`);
  out.push('', '## By tool', '', '| tool | calls | errors | tokens | carried | share |', '| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const g of top.byTool) out.push(`| ${g.tool} | ${g.calls} | ${g.errors} | ${fmtM(g.tokens)} | ${fmtM(g.carried)} | ${pct(g.carried)} |`);
  out.push('', `carried (all inputs): ${fmtM(top.carried)} of ${fmtM(top.contextRead)} context tokens read by the main-session turns`);
  out.push(`caveat: tokens are estimates (characters / ${CHARS_PER_TOKEN}); carried = tokens × the later turns of the same session before it ends or compacts; subagent inputs are not counted (they never enter the main context); the rest of the context is the system prompt, the model's own messages and the tool calls.`);
  return out.join('\n');
}

/**
 * Returns the first turn of each main session: one item per `system`/`init` line that is not
 * part of a compaction stream (parseLog() leaves those out), with the token set of the first
 * assistant line after it, or null when that line has no usage, or `missing: true` when the
 * session has no assistant line before the next compaction.
 */
export function startTurns(parsed) {
  const sessions = [];
  let open = null;
  for (const ev of parsed.events) {
    // a compaction closes the open session: a later assistant line is not its first turn
    if (ev.kind === 'compaction') { open = null; continue; }
    if (ev.kind !== 'line') continue;
    if (ev.init) { open = { n: sessions.length + 1, tokens: null, missing: true }; sessions.push(open); continue; }
    if (open && ev.type === 'assistant') { open.tokens = ev.usage; open.missing = false; open = null; }
  }
  return sessions;
}

const kOf = (t) => Math.round((t.input + t.cacheWrite + t.cacheRead) / 1000);

/** Formats the lines of --start: one line per main session, then the average. */
export function formatStart(sessions) {
  const counted = sessions.filter((s) => !s.missing && s.tokens);
  if (!sessions.length || sessions.every((s) => s.missing)) return 'no assistant turn';
  const out = sessions.map((s) => {
    if (s.missing) return `session ${s.n}: no assistant turn`;
    if (!s.tokens) return `session ${s.n}: first turn unavailable`;
    return `session ${s.n}: first turn ${kOf(s.tokens)}k (input ${s.tokens.input}, cache write ${s.tokens.cacheWrite}, cache read ${s.tokens.cacheRead})`;
  });
  if (counted.length) {
    const sum = counted.reduce((a, s) => a + s.tokens.input + s.tokens.cacheWrite + s.tokens.cacheRead, 0);
    out.push(`average: first turn ${Math.round(sum / counted.length / 1000)}k over ${counted.length} sessions`);
  } else out.push('average: unavailable');
  return out.join('\n');
}

/** Runs the command line. Returns the exit code. */
export function main(argv, { log = console.log, error = console.error } = {}) {
  let file = null, projectsDir = path.join(os.homedir(), '.claude', 'projects'), top = null, start = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--start') start = true;
    else if (argv[i] === '--projects-dir') {
      projectsDir = argv[++i];
      if (!projectsDir) { error('run-usage: --projects-dir needs a folder'); return 1; }
    } else if (argv[i] === '--top') {
      top = 20;
      if (/^\d+$/.test(argv[i + 1] ?? '')) top = Number(argv[++i]);
      if (top < 1) { error('run-usage: --top needs a number of 1 or more'); return 1; }
    } else if (argv[i].startsWith('--')) { error(`run-usage: unknown option ${argv[i]}`); return 1; }
    else if (!file) file = argv[i];
    else { error(`run-usage: one run log only (got ${file} and ${argv[i]})`); return 1; }
  }
  if (!file) { error('usage: node .claude/scripts/run-usage.mjs <run .log> [--projects-dir <dir>] [--top [N]] | <run .log> --start'); return 1; }
  if (start && top !== null) { error('run-usage: --start and --top do not go together'); return 1; }
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) { error(`run-usage: cannot read ${file}: ${e.code || e.message}`); return 1; }
  const parsed = parseLog(text);
  if (start) { log(formatStart(startTurns(parsed))); return 0; }
  if (!parsed.results.length) { error('run-usage: no result line: incomplete log'); return 1; }
  const sessions = loadSessionUsage(parsed.sessionIds, projectsDir);
  applySessionUsage(parsed, sessions.usage);
  const subagents = loadSubagents(parsed.sessionIds, projectsDir);
  const report = phaseRows(parsed, subagents);
  const cost = applyCosts(parsed, report);
  log(formatTables(report, cost, parsed.unparsable + subagents.unparsable + sessions.unparsable));
  if (top !== null) log('\n' + formatTop(topInputs(parsed), top));
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
