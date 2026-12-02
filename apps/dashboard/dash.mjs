#!/usr/bin/env node
// The dash CLI of the conductor: reads the checklist, the events and a plan of a running plans dashboard, adds a
// note to a group's ledger.md, gives work to a lead chat, starts a plan through the watcher, asks the owner and sets
// the validation rounds. Guide: docs/plans-dashboard.md, "The conductor".
//
//   node apps/dashboard/dash.mjs [--port <n>] ledger <group> [--json]
//   node apps/dashboard/dash.mjs [--port <n>] events <group> [--limit n]
//   node apps/dashboard/dash.mjs [--port <n>] plan <project> <slug>
//   node apps/dashboard/dash.mjs [--port <n>] note <group> <text…>
//   node apps/dashboard/dash.mjs [--port <n>] send <project> [--new] <text…>
//   node apps/dashboard/dash.mjs [--port <n>] lead <project>
//   node apps/dashboard/dash.mjs [--port <n>] launch <project> <slug>
//   node apps/dashboard/dash.mjs [--port <n>] ask <group> <text…> | --clear
//   node apps/dashboard/dash.mjs [--port <n>] rounds <group> <1-4|ask>
//
// The port is --port, else DASH_PORT, else 4899. An answer that is not 200, or a refused write (`ok: false`), prints
// `dash: <status> <error>` or `dash: <output>` to stderr and exits 1; bad arguments print the usage and exit 2.
// It uses only fetch and Node built-ins.
import { eventLine, hhmm, validRounds } from './conductor.mjs';

const USAGE = `usage:
  node apps/dashboard/dash.mjs [--port <n>] ledger <group> [--json]
  node apps/dashboard/dash.mjs [--port <n>] events <group> [--limit n]
  node apps/dashboard/dash.mjs [--port <n>] plan <project> <slug>
  node apps/dashboard/dash.mjs [--port <n>] note <group> <text…>
  node apps/dashboard/dash.mjs [--port <n>] send <project> [--new] <text…>
  node apps/dashboard/dash.mjs [--port <n>] lead <project>
  node apps/dashboard/dash.mjs [--port <n>] launch <project> <slug>
  node apps/dashboard/dash.mjs [--port <n>] ask <group> <text…> | --clear
  node apps/dashboard/dash.mjs [--port <n>] rounds <group> <1-4|ask>`;

const bad = () => { console.error(USAGE); process.exit(2); };
const fail = (msg) => { console.error('dash: ' + msg); process.exit(1); };

const args = process.argv.slice(2);
let port = process.env.DASH_PORT || '4899';
// only before the command: a `--port` in the words of a note stays a part of the note
if (args[0] === '--port') { port = args[1]; args.splice(0, 2); }
if (!/^\d{1,5}$/.test(String(port)) || +port < 1 || +port > 65535) bad();
const BASE = 'http://127.0.0.1:' + port;

/** Sends one request to the dashboard and gives its answer: the parsed JSON, or the text when `asText`. */
const call = async (pathname, { method = 'GET', body, asText = false } = {}) => {
  let res;
  try {
    res = await fetch(BASE + pathname, method === 'GET' ? {} : {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch (e) { fail('cannot reach the dashboard on port ' + port + ' (' + (e.cause?.code || e.message) + ')'); }
  const t = await res.text();
  if (res.status !== 200) {
    let err = t;
    try { err = JSON.parse(t).error || t; } catch {}
    fail(res.status + ' ' + err);
  }
  if (asText) return t;
  try { return JSON.parse(t); } catch { fail('the answer is not JSON'); }
};

/** Gives the value after the flag `name` in `list` and takes both out, or `undefined`. */
const flag = (list, name) => {
  const i = list.indexOf(name);
  if (i < 0) return undefined;
  const v = list[i + 1];
  list.splice(i, 2);
  return v;
};

const planRow = (r) => '  ' + r.project + ' ' + r.slug + ' ' + r.step + (r.pr ? ' PR #' + r.pr.number + ' ' + r.pr.state : '');

const ledger = async (rest) => {
  const asJson = rest.includes('--json');
  const [group] = rest.filter((x) => x !== '--json');
  if (!group) bad();
  const d = await call('/api/ledger?group=' + encodeURIComponent(group));
  if (asJson) return console.log(JSON.stringify(d, null, 2));
  const out = ['group ' + d.group + ': ' + (d.projects || []).map((p) => p.name).join(', ')];
  for (const t of d.chain?.tickets || []) {
    out.push('ticket ' + t.key + (t.done ? ' (done)' : ''));
    for (const r of t.plans) out.push(planRow(r));
  }
  if ((d.chain?.untracked || []).length) {
    out.push('no ticket:');
    for (const r of d.chain.untracked) out.push(planRow(r));
  }
  const c = d.conductor;
  if (c) {
    out.push('conductor: ' + (c.on ? 'on' : 'off') + ', ' + c.queued + ' queued' + (c.paused ? ', paused' : ''));
    out.push('validation rounds: ' + (c.maxRounds ?? 'ask'));
    if (c.ask) out.push('owner ask open since ' + hhmm(c.ask.at));
    for (const l of c.leads || []) out.push('lead ' + l.project + ': ' + (!l.live ? 'closed' : l.asks ? 'asks you' : l.busy ? 'working' : 'idle'));
    for (const g of c.go || []) out.push('go ' + g.project + ' ' + g.slug + ' (' + (g.decisions || []).length + ' decisions)' + (g.held ? ', held: ' + g.held : ''));
  }
  out.push('ledger: ' + (d.ledger?.path || '?') + (d.ledger?.exists ? '' : ' (no file yet)'));
  if (d.ledger?.text) out.push('', d.ledger.text.trimEnd());
  console.log(out.join('\n'));
};

const events = async (rest) => {
  const lim = flag(rest, '--limit');
  const [group] = rest;
  if (!group) bad();
  let limit = 50;
  if (lim !== undefined) {
    if (!/^\d+$/.test(lim) || +lim < 1) bad();
    limit = Math.min(+lim, 1000);
  }
  const d = await call('/api/ledger?group=' + encodeURIComponent(group));
  // the event lists of the projects do not depend on each other: ask for them at the same time
  const lists = await Promise.all((d.projects || []).map((p) => call('/api/events?project=' + encodeURIComponent(p.name) + '&limit=' + limit)));
  const all = lists.flatMap((e) => e.events || []);
  all.sort((x, y) => String(x.at || '').localeCompare(String(y.at || '')));
  const last = all.slice(-limit);
  console.log(last.length ? last.map(eventLine).join('\n') : '(no events)');
};

const plan = async (rest) => {
  const [project, slug] = rest;
  if (!project || !slug) bad();
  const t = await call('/api/plan?project=' + encodeURIComponent(project) + '&slug=' + encodeURIComponent(slug), { asText: true });
  if (t === '(plan not found)') fail('plan not found');
  console.log(t);
};

const note = async (rest) => {
  const [group, ...words] = rest;
  if (!group || !words.length) bad();
  await call('/api/ledger/note', { method: 'POST', body: { group, text: words.join(' ') } });
  console.log('noted');
};

// an answer `{ ok: false, output }` of a write route: the output to stderr, exit 1
const refused = (r) => { if (r && r.ok === false) fail(r.output || 'refused'); return r; };

const send = async (rest) => {
  const [project, ...words] = rest;
  // --new only as the word right after the project: a `--new` in the text stays text
  const fresh = words[0] === '--new';
  if (fresh) words.shift();
  if (!project || !words.length) bad();
  refused(await call('/api/lead/send', { method: 'POST', body: { project, text: words.join(' '), ...(fresh ? { fresh: true } : {}) } }));
  console.log('sent');
};

const lead = async (rest) => {
  const [project] = rest;
  if (!project) bad();
  const d = await call('/api/lead?project=' + encodeURIComponent(project));
  const state = !d.live ? 'closed' : d.asks ? 'asks you' : d.busy ? 'working' : 'idle';
  const out = ['lead ' + d.project + ': ' + state];
  const r = d.lastReply;
  if (r) out.push('last reply ' + (r.at || '?') + ' (' + (r.ok ? 'done' : 'failed: ' + (r.subtype || '?')) + '):', String(r.text || ''));
  else out.push('(no reply yet)');
  console.log(out.join('\n'));
};

const launch = async (rest) => {
  const [project, slug] = rest;
  if (!project || !slug || rest.length > 2) bad();
  const d = await call('/api/conductor/launch', { method: 'POST', body: { project, slug } });
  const ds = d.decisions || [];
  console.log(['queued: ' + d.slug + ' starts at the next watcher check',
    ds.length ? 'Decisions taken for the owner:' : 'Decisions taken for the owner: none', ...ds.map((x) => '- ' + x)].join('\n'));
};

const ask = async (rest) => {
  const [group, ...words] = rest;
  if (!group || !words.length) bad();
  const clear = words.length === 1 && words[0] === '--clear';
  refused(await call('/api/conductor/ask', { method: 'POST', body: clear ? { group, clear: true } : { group, text: words.join(' ') } }));
  console.log(clear ? 'cleared' : 'asked');
};

const rounds = async (rest) => {
  const [group, v] = rest;
  // the range comes from conductor.mjs (ROUNDS_MIN to ROUNDS_MAX), as the server checks it
  if (!group || rest.length !== 2 || !(v === 'ask' || (/^\d+$/.test(v || '') && validRounds(+v)))) bad();
  const d = await call('/api/conductor', { method: 'POST', body: { group, maxRounds: v === 'ask' ? null : +v } });
  console.log('rounds: ' + (d.conductor?.maxRounds ?? 'ask'));
};

const COMMANDS = { ledger, events, plan, note, send, lead, launch, ask, rounds };
const [cmd, ...rest] = args;
// an own key only: `toString` or `__proto__` is not a command
if (!Object.hasOwn(COMMANDS, cmd ?? '')) bad();
await COMMANDS[cmd](rest);
