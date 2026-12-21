// The shadow conductor runs (docs/plans-dashboard.md, "The shadow conductor"): one `codex exec` session per group in a
// read-only sandbox with no network, which gets each event batch and each owner message of the conductor and lists the
// dash commands that it would run. The files of one batch are in `groups/<group>/shadow/`: `batch-<id>.json`, `claude-<id>.json`,
// `codex-<id>.json` and `pick-<id>.json`, one writer each, so no write waits for another. Pure helpers: shadow.mjs.
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, rmSync } from 'node:fs';
import { codexNearWindow } from '../../engines.mjs';
import { MERGE_ORDER_FILE, readMergeOrder } from './merge-order.mjs';
import { envMs, claudeDir } from '../../core/env.mjs';
import { SHADOW_PICKS, SHADOW_KINDS, shadowActions, dashActions, compareActions, shadowScore, shadowIntro, shadowPrompt, leadsNamed, SHADOW_REMINDER } from './shadow.mjs';

/** The batches that a group keeps; the files of older batches are removed. */
export const SHADOW_KEEP = 100;
/** The batches that the GET answer gives, newest first. */
const SHADOW_SHOW = 30;
/** The longest shadow run (ms); a longer run is stopped and counts as failed. */
const SHADOW_RUN_MS = envMs('DASH_SHADOW_RUN_MS', 15 * 60 * 1000, 60 * 60 * 1000);
/** The most batches that wait for the shadow of one group; a later batch is recorded as skipped. */
const SHADOW_WAIT_MAX = 5;
/** The longest reply text that a record keeps. */
const REPLY_MAX = 20000;
/**
 * Gives the snapshot text of the saved merge order of the group folder `dir` (dash merge-order, MERGE_ORDER_FILE): the
 * PRs in order, or 'none'. dash ledger does not print it, so the shadow would not see it and would propose it again.
 */
export function mergeOrderText(dir) {
  let order = [];
  try { order = readMergeOrder(readFileSync(path.join(dir, MERGE_ORDER_FILE), 'utf8')); } catch {}
  return 'Merge order saved with dash merge-order (first one first): ' + (order.length ? order.map((x) => x.project + '#' + x.pr).join(', ') : 'none') + '\n';
}

/** The longest text of the owner's global rules that the shadow intro takes. */
const RULES_MAX = 30000;
/** A shadow batch id: the send time in ms, then 4 random hex characters (newest last in a sort). */
const ID_RE = /^\d{13}-[0-9a-f]{4}$/;

/**
 * Gives the usage of one Codex turn from the session totals `now` and `before` (the total after the last turn of the
 * same session, or null for a new session): each number field of `now` less the same field of `before`.
 * Example: now { input_tokens: 900 }, before { input_tokens: 600 } → { input_tokens: 300 }.
 */
export function turnUsage(now, before) {
  if (!now || typeof now !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(now)) if (Number.isFinite(v)) out[k] = Math.max(0, v - (Number.isFinite(before?.[k]) ? before[k] : 0));
  return out;
}

const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const writeJson = (f, v) => {
  mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp.' + process.pid;
  writeFileSync(tmp, JSON.stringify(v, null, 2) + '\n');
  renameSync(tmp, f);
};

/**
 * Gives the lead replies file text of the lead chats `leads` (`[{ project, slot, reply }]`, `reply` the lastReply of the
 * chat file or null), in the form of dash lead: a head line, the reply line and the full text, a blank line between two.
 */
export function leadsText(leads) {
  return leads.map(({ project, slot, reply: r }) => [slot + ' ' + project + ':',
    ...(r ? ['last reply ' + (r.at || '?') + ' (' + (r.ok ? 'done' : 'failed: ' + (r.subtype || '?')) + '):', String(r.text || '')] : ['(no reply yet)'])].join('\n')).join('\n\n') + '\n';
}

/**
 * Makes the shadow runner. `dirOf(group)` gives the group folder; `dashArgs` gives the node arguments of the dash CLI of
 * this dashboard (before the command); `codexCmd` and `env` start Codex; `usageCodex()` gives the Codex usage reading
 * (a window at its limit skips the run); `leadReply(project, slot)` gives the last reply of a lead chat without marking
 * it as read (or null); `rulesFile` is the owner's global rules file (null: none); `log` writes one server log line.
 * Gives `{ newId, start, claudeDone, claudeSkip, list, pick }`.
 */
export function shadowRunner({ dirOf, dashArgs, codexCmd, env, usageCodex, leadReply = () => null, rulesFile = null, log = () => {} }) {
  const waits = new Map(); // group -> { busy, items: [{ id, text, intro }] }
  const sdir = (group) => path.join(dirOf(group), 'shadow');
  const file = (group, kind, id) => path.join(sdir(group), kind + '-' + id + '.json');

  /** Gives a new batch id. */
  const newId = () => Date.now() + '-' + randomBytes(2).toString('hex');

  /** Runs one dash read command of `group` and gives its output, or the error text (the shadow then sees why). */
  const dashOut = (args) => new Promise((resolve) => {
    execFile(process.execPath, [...dashArgs, ...args], { env, timeout: 60000, maxBuffer: 8 << 20 }, (e, out, err) =>
      resolve(e ? 'dash ' + args[0] + ' failed: ' + String(err || e.message).slice(0, 2000) : String(out)));
  });

  /** Runs `codex exec` once with `prompt` on stdin (a resume of `thread` when given) in `cwd`; gives what it said and ran. */
  const codexOnce = (cwd, thread, prompt) => new Promise((resolve) => {
    const opts = ['--json', '--skip-git-repo-check', '-c', 'sandbox_mode="read-only"', '-c', 'approval_policy="never"'];
    const args = thread ? ['exec', 'resume', ...opts, thread, '-'] : ['exec', ...opts, '-'];
    const out = { thread: thread || null, messages: [], commands: [], usage: null, error: null };
    let child;
    try { child = spawn(codexCmd, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { out.error = String(e.message || e); return resolve(out); }
    let buf = '', err = '';
    const timer = setTimeout(() => { out.error = 'stopped after ' + Math.round(SHADOW_RUN_MS / 60000) + ' minutes'; child.kill(); }, SHADOW_RUN_MS);
    const line = (l) => {
      let j; try { j = JSON.parse(l); } catch { return; }
      if (j.type === 'thread.started' && j.thread_id) out.thread = j.thread_id;
      else if (j.type === 'item.completed' && j.item?.type === 'agent_message' && j.item.text) out.messages.push(j.item.text);
      else if (j.type === 'item.completed' && j.item?.type === 'command_execution' && out.commands.length < 30) out.commands.push(String(j.item.command || '').slice(0, 300));
      else if (j.type === 'turn.completed') out.usage = j.usage || null;
      else if (j.type === 'turn.failed' || j.type === 'error') out.error = String(j.error?.message || j.message || 'codex error').slice(0, 500);
    };
    child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } });
    child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    child.stdin.on('error', () => {});
    child.on('error', (e) => { out.error = String(e.message || e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (buf) line(buf);
      if (code && !out.error) out.error = 'codex exited ' + code + (err ? ': ' + err.trim().split('\n').pop().slice(0, 300) : '');
      resolve(out);
    });
    child.stdin.end(prompt);
  });

  /** Runs the shadow on one batch `item` of `group` and writes its codex file. */
  const runOne = async (group, item) => {
    const dir = sdir(group), started = Date.now();
    const near = codexNearWindow(usageCodex());
    if (near) return writeJson(file(group, 'codex', item.id), { status: 'skipped', why: 'the Codex ' + near.name + ' window is at ' + near.pct + ' %' });
    writeJson(file(group, 'codex', item.id), { status: 'running', startedAt: started });
    const files = { dir: dirOf(group), ledger: path.join(dir, 'ledger.txt'), events: path.join(dir, 'events.txt'), leads: path.join(dir, 'leads.txt') };
    writeFileSync(files.ledger, (await dashOut(['ledger', group])) + '\n' + mergeOrderText(files.dir));
    writeFileSync(files.events, await dashOut(['events', group, '--limit', '40']));
    // the lead replies as they were when the conductor got the batch (a later reply replaces them in the chat file)
    if (item.leads?.length) writeFileSync(files.leads, leadsText(item.leads));
    let rules = '';
    if (rulesFile) try { rules = readFileSync(rulesFile, 'utf8').slice(0, RULES_MAX); } catch {}
    const intro = shadowIntro({ group, intro: item.intro, files, rules });
    const sf = path.join(dir, 'session.json'), sess = readJson(sf) || {};
    // a changed intro starts a new session: the old one follows the old rules
    const resume = sess.thread && sess.intro === hash(intro) ? sess.thread : null;
    const said = shadowPrompt(item.kind, item.text, item.before, { ran: item.ran ?? null, leads: item.leads?.length ? files.leads : '' });
    const r = await codexOnce(dir, resume, resume ? said + '\n\n' + SHADOW_REMINDER : intro + '\n\n' + said);
    const reply = r.messages.join('\n\n');
    const actions = shadowActions(reply);
    // a failed resume starts a new session next time; a good run keeps its thread and the session total of its usage
    writeJson(sf, !r.error && r.thread ? { thread: r.thread, intro: hash(intro), usage: r.usage || null } : {});
    // codex gives the total of the whole session at each turn end: this turn's usage is the growth since the last turn
    const turn = turnUsage(r.usage, resume && sess.thread === r.thread ? sess.usage : null);
    writeJson(file(group, 'codex', item.id), {
      status: r.error ? 'failed' : 'done', ms: Date.now() - started, reply: reply.slice(0, REPLY_MAX), actions,
      noBlock: actions === null, commands: r.commands, usage: turn, error: r.error, session: r.thread,
    });
    if (r.error) log('shadow ' + group + ': ' + r.error);
  };

  const pump = (group) => {
    const w = waits.get(group);
    if (!w || w.busy || !w.items.length) return;
    w.busy = true;
    const item = w.items.shift();
    w.current = item.id;
    runOne(group, item)
      .catch((e) => { log('shadow ' + group + ': ' + String(e.message || e)); try { writeJson(file(group, 'codex', item.id), { status: 'failed', error: String(e.message || e) }); } catch {} })
      .finally(() => { w.busy = false; w.current = null; pump(group); });
  };

  /** Removes the files of the batches of `group` after the newest SHADOW_KEEP. */
  const prune = (group) => {
    let names = [];
    try { names = readdirSync(sdir(group)); } catch { return; }
    const ids = [...new Set(names.map((n) => /^batch-(.+)\.json$/.exec(n)?.[1]).filter(Boolean))].sort();
    const old = new Set(ids.slice(0, Math.max(0, ids.length - SHADOW_KEEP)));
    for (const n of names) { const id = /^[a-z]+-(.+)\.json$/.exec(n)?.[1]; if (id && old.has(id)) rmSync(path.join(sdir(group), n), { force: true }); }
  };

  /** Gives the reply of the newest conductor turn of `group` before the batch `id` that has a reply, or ''. */
  const lastClaudeReply = (group, id) => {
    let ids = [];
    try { ids = readdirSync(sdir(group)).map((n) => /^claude-(.+)\.json$/.exec(n)?.[1]).filter((x) => x && ID_RE.test(x) && x < id); } catch {}
    for (const x of ids.sort().reverse()) { const c = readJson(file(group, 'claude', x)); if (c?.reply) return c.reply.slice(0, 8000); }
    return '';
  };

  /**
   * Gives the dash commands that change something of the conductor turn of the record just before `id` in `group`
   * ([] when it changed nothing), or null when that turn has no good answer (skipped, failed, still open, no record).
   */
  const lastClaudeRan = (group, id) => {
    let ids = [];
    try { ids = readdirSync(sdir(group)).map((n) => /^batch-(.+)\.json$/.exec(n)?.[1]).filter((x) => x && ID_RE.test(x) && x < id); } catch {}
    const prev = ids.sort().pop();
    const c = prev ? readJson(file(group, 'claude', prev)) : null;
    return c?.status === 'done' && Array.isArray(c.actions) ? c.actions.map((a) => String(a.text || '')) : null;
  };

  /**
   * Records the batch `id` of `group` (its text `text`, sent to the conductor now; `kind` is a value of SHADOW_KINDS:
   * an event batch or an owner message) and queues its shadow run; `intro` is the conductor's intro of now. A full queue
   * records the batch as skipped.
   */
  const start = (group, id, text, intro, kind = 'batch') => {
    if (!SHADOW_KINDS.includes(kind)) kind = 'batch';
    // an owner message answers the conductor's last answer: the shadow gets it too (its own answer can differ)
    const before = kind === 'owner' ? lastClaudeReply(group, id) : '';
    // what the conductor already did, and the full replies of the lead chats that the batch names (dash lead)
    const ran = lastClaudeRan(group, id);
    const leads = kind === 'batch' ? leadsNamed(text).map((l) => ({ ...l, reply: leadReply(l.project, l.slot) })) : [];
    writeJson(file(group, 'batch', id), { id, at: Date.now(), engine: 'codex', kind, text: String(text).slice(0, REPLY_MAX), ...(before ? { before } : {}), ran });
    const w = waits.get(group) || { busy: false, items: [] };
    waits.set(group, w);
    if (w.items.length >= SHADOW_WAIT_MAX) writeJson(file(group, 'codex', id), { status: 'skipped', why: SHADOW_WAIT_MAX + ' batches already wait for the shadow' });
    else { w.items.push({ id, text, intro, kind, before, ran, leads }); writeJson(file(group, 'codex', id), { status: 'waiting' }); }
    prune(group);
    pump(group);
  };

  /** Records the conductor's side of batch `id` of `group`: `{ ok, reply, ms, cost, commands }` of its turn. */
  const claudeDone = (group, id, { ok, reply, ms, cost, commands }) => {
    if (!ID_RE.test(String(id))) return;
    writeJson(file(group, 'claude', id), { status: ok ? 'done' : 'failed', ms, cost, reply: String(reply || '').slice(0, REPLY_MAX), actions: dashActions(commands) });
  };

  /** Records that the conductor's side of batch `id` of `group` has no compare, with the reason `why` (`status` skipped or failed). */
  const claudeSkip = (group, id, why, status = 'skipped') => {
    if (ID_RE.test(String(id))) writeJson(file(group, 'claude', id), { status, why: String(why) });
  };

  // a run that this process does not know (the dashboard restarted during it) never ends: show it as lost
  const live = (group, id) => { const w = waits.get(group); return !!w && (w.current === id || w.items.some((x) => x.id === id)); };
  const lost = (group, id, codex) => (codex && ['running', 'waiting'].includes(codex.status) && !live(group, id)
    ? { ...codex, status: 'lost', why: 'the dashboard restarted during the shadow run' } : codex);

  /** Gives the records of `group`, newest first, each with its compare when both sides are done, and the score of all. */
  const list = (group) => {
    let ids = [];
    try { ids = readdirSync(sdir(group)).map((n) => /^batch-(.+)\.json$/.exec(n)?.[1]).filter((x) => x && ID_RE.test(x)); } catch {}
    ids.sort().reverse();
    const records = ids.map((id) => {
      const batch = readJson(file(group, 'batch', id)) || {}, claude = readJson(file(group, 'claude', id)), codex = lost(group, id, readJson(file(group, 'codex', id)));
      const both = claude?.status === 'done' && codex?.status === 'done' && Array.isArray(codex.actions);
      return { id, at: batch.at, kind: batch.kind || 'batch', text: batch.text || '', claude, codex, pick: readJson(file(group, 'pick', id)), compare: both ? compareActions(claude.actions, codex.actions) : null };
    });
    return { records: records.slice(0, SHADOW_SHOW), score: shadowScore(records) };
  };

  /** Saves the owner's pick of batch `id` of `group`. Gives an error text, or null. */
  const pick = (group, id, value, why) => {
    if (!ID_RE.test(String(id)) || !readJson(file(group, 'batch', id))) return 'bad id';
    if (!SHADOW_PICKS.includes(value)) return 'bad pick';
    writeJson(file(group, 'pick', id), { pick: value, why: String(why || '').slice(0, 500), at: Date.now() });
    return null;
  };

  return { newId, start, claudeDone, claudeSkip, list, pick };
}

/**
 * Makes the shadow of the conductors: the runner of the group folders of `ledger`, the dash CLI of this dashboard
 * (`dashRepo`, `port`), and the hooks of the delivery and the chat. Only the dashboard that holds the watcher lock
 * (`holdsLock`) shadows. `intro(group)` gives the conductor intro; `slug` is the conductor's chat slug. Gives
 * `{ newId, ownerId, started, claudeDone, claudeEnded, routes }`.
 */
export function conductorShadow({ ledger, dashRepo, port, env, usageCodex, json, holdsLock, intro, slug, loadChat }) {
  // the last reply of a lead chat, read from its chat file: GET /api/lead would mark it as read (apps/dashboard/AGENTS.md)
  const leadReply = (project, slot) => {
    const lp = ledger.leadChatProj(project);
    const r = lp && loadChat ? loadChat(lp, slot)?.lastReply : null;
    return r && typeof r === 'object' ? r : null;
  };
  const runner = shadowRunner({ dirOf: (g) => path.dirname(ledger.conductorQueueFile(g)), dashArgs: [dashRepo + '/apps/dashboard/dash.mjs', '--port', String(port)],
    codexCmd: process.env.DASH_CODEX_BIN || 'codex', env, usageCodex, leadReply, rulesFile: path.join(claudeDir(), 'CLAUDE.md'), log: (l) => console.log(l) });
  return {
    newId: runner.newId,
    /** Gives a shadow id for an owner message in the chat `chatSlug` of `group`: only the conductor chat, with its shadow on. */
    ownerId: (group, chatSlug) => (chatSlug === slug && holdsLock() && ledger.loadConductor(group).shadow ? runner.newId() : null),
    /**
     * Starts the shadow of the batch or owner message `id` (`kind`) with its text `text`. `claudeBusy`: the conductor
     * worked when it got the message, so its answer is part of another turn and the record has no compare.
     */
    started: (group, id, text, kind, claudeBusy) => {
      runner.start(group, id, text, intro(group), kind);
      if (claudeBusy) runner.claudeSkip(group, id, 'sent while the conductor was working: its answer is part of another turn');
    },
    /** Records the conductor's side of the shadow turn `turn` (`{ id, cmds }`) from its result line `j`. */
    claudeDone: (group, turn, j) => runner.claudeDone(group, turn.id,
      { ok: !j.is_error && j.subtype === 'success', reply: j.result, ms: j.duration_ms, cost: j.total_cost_usd, commands: turn.cmds }),
    /** Records that the conductor session ended before the shadow turn `turn` had its result. */
    claudeEnded: (group, turn) => runner.claudeSkip(group, turn.id, 'the conductor session ended before its answer', 'failed'),
    routes: shadowRoutes(runner, { json, validGroup: (g) => !!ledger.groupChatProj(g) }),
  };
}

/**
 * Gives the shadow routes of the conductor: GET /api/conductor/shadow?group= (the records and the score) and
 * POST /api/conductor/shadow/pick `{ group, id, pick, why }`. `validGroup(group)` tells if the group has a conductor.
 */
export function shadowRoutes(runner, { json, validGroup }) {
  return [
    { method: 'GET', path: '/api/conductor/shadow', handler: async ({ res, url }) => {
      const group = String(url.searchParams.get('group') || '').toLowerCase();
      if (!validGroup(group)) return json(res, 400, { error: 'bad group' });
      return json(res, 200, runner.list(group));
    } },
    { method: 'POST', path: '/api/conductor/shadow/pick', handler: async ({ res, b }) => {
      const group = String(b.group || '').toLowerCase();
      if (!validGroup(group)) return json(res, 400, { error: 'bad group' });
      const e = runner.pick(group, String(b.id || ''), b.pick, b.why);
      return e ? json(res, 400, { error: e }) : json(res, 200, { ok: true });
    } },
  ];
}
