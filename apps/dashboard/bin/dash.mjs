#!/usr/bin/env node
// The dash CLI of the conductor and of the chat for all groups: reads the checklist, the epics, the state of all groups,
// the events and a plan of a running plans dashboard, passes a message of the owner to the conductors (tell), adds a
// note to a group's ledger.md, gives work to a lead chat, starts a plan through the watcher, pushes plan files, starts
// a bootstrap upgrade, writes a Contracts jump plan, sends /merge-parent to a plan chat, posts the questions for the
// PO of a plan or a stopped run (ask-po), resumes a stopped run after the PO answers (resume), asks the owner, sets the
// validation rounds, proposes a sprint, reads one, sets the "Waits for" note of a sprint ticket, moves the deadline of
// a sprint, adds a ticket to a sprint, makes the sprint branches of a sprint, and reads or sets the group's GitHub Projects board. Guide: docs/plans-dashboard.md, "The conductor" and
// "Sprints".
//
//   node apps/dashboard/dash.mjs [--port <n>] ledger <group> [--json]
//   node apps/dashboard/dash.mjs [--port <n>] epics [<group>] [--no-epic] [--json]
//   node apps/dashboard/dash.mjs [--port <n>] groups [--json]
//   node apps/dashboard/dash.mjs [--port <n>] tell <group>… | --all [--message <n>]   (in a turn of the chat for all groups; the server adds the owner's words)
//   node apps/dashboard/dash.mjs [--port <n>] events <group> [--limit n]
//   node apps/dashboard/dash.mjs [--port <n>] requests [--hours <n>] [--json]
//   node apps/dashboard/dash.mjs [--port <n>] plan <project> <slug>
//   node apps/dashboard/dash.mjs [--port <n>] note <group> <text…>
//   node apps/dashboard/dash.mjs [--port <n>] send <project> [--new] [--lead <1-3>] <text…>
//   node apps/dashboard/dash.mjs [--port <n>] lead <project> [1|2|3]
//   node apps/dashboard/dash.mjs [--port <n>] launch <project> <slug> [--after <parent-slug>]
//   node apps/dashboard/dash.mjs [--port <n>] push <project> <slug>…
//   node apps/dashboard/dash.mjs [--port <n>] upgrade <project>
//   node apps/dashboard/dash.mjs [--port <n>] jump <project> <path> [--pr <n>]… [--sprint <name>]
//   node apps/dashboard/dash.mjs [--port <n>] merge-parent <project> <slug>
//   node apps/dashboard/dash.mjs [--port <n>] ask-po <project> <slug> [--forget q<n>]
//   node apps/dashboard/dash.mjs [--port <n>] resume <project> <slug> [--why] [--note <text>]
//   node apps/dashboard/dash.mjs [--port <n>] ask <group> <text…> | --clear   (a typed \n in the text is a line break)
//   node apps/dashboard/dash.mjs [--port <n>] merge-order <group> <project>#<pr>… | --clear
//   node apps/dashboard/dash.mjs [--port <n>] rounds <group> <1-4|ask>
//   node apps/dashboard/dash.mjs [--port <n>] propose-sprint <group> <name> --goal <text> --deadline <YYYY-MM-DD HH:MM> --ticket <item>… [--checkpoint <item>…] [--hold <text>…] [--cut <text>] [--priority <1-99>] [--everything-else waits|runs] [--engines "<step> claude|codex|claude-lean, …"]
//   node apps/dashboard/dash.mjs [--port <n>] sprint <group> <name>
//   node apps/dashboard/dash.mjs [--port <n>] sprint-engines <group> <name> "<step> claude|codex|claude-lean|global, …"
//   node apps/dashboard/dash.mjs [--port <n>] sprint-note <group> <name> <ref> <text…> | --clear
//   node apps/dashboard/dash.mjs [--port <n>] sprint-done <group> <name> <ref> [--undo]
//   node apps/dashboard/dash.mjs [--port <n>] sprint-deadline <group> <name> <YYYY-MM-DD HH:MM>
//   node apps/dashboard/dash.mjs [--port <n>] sprint-add <group> <name> <ref label @project…> [--after <ref>]
//   node apps/dashboard/dash.mjs [--port <n>] sprint-branch <group> <name>
//   node apps/dashboard/dash.mjs [--port <n>] sprint-merge <group> <name>
//   node apps/dashboard/dash.mjs [--port <n>] sprint-merge-session <group> <name> <project>
//   node apps/dashboard/dash.mjs [--port <n>] merge-back [--force] <group> <name>
//   node apps/dashboard/dash.mjs [--port <n>] board <group> [<column…>] | --set <owner>/<number>|none
//
// The port is --port, else DASH_PORT, else 4899. An answer that is not 200, or a refused write (`ok: false`), prints
// `dash: <status> <error>` or `dash: <output>` to stderr and exits 1; bad arguments print the usage and exit 2.
// It uses only fetch and Node built-ins.
import { eventLine, hhmm, validRounds, validBoard, leadSlug, LEAD_SLUG } from '../features/conductor/conductor.mjs';
import { ledgerText, enginesText } from '../features/conductor/ledger-text.mjs';
import { epicsText } from '../features/epics/epics-text.mjs';
import { allGroupsText } from '../features/epics/all-groups-text.mjs';
import { requestsText } from '../core/request-text.mjs';
import { boardLine, BOARD_ITEMS_MAX } from '../core/board.mjs';
import { ENGINE_STEPS, ENGINE_GLOBAL, isEngineValue } from '../engines.mjs';

const USAGE = `usage:
  node apps/dashboard/dash.mjs [--port <n>] ledger <group> [--json]
  node apps/dashboard/dash.mjs [--port <n>] epics [<group>] [--no-epic] [--json]
  node apps/dashboard/dash.mjs [--port <n>] groups [--json]
  node apps/dashboard/dash.mjs [--port <n>] tell <group>… | --all [--message <n>]
  node apps/dashboard/dash.mjs [--port <n>] events <group> [--limit n]
  node apps/dashboard/dash.mjs [--port <n>] requests [--hours <n>] [--json]
  node apps/dashboard/dash.mjs [--port <n>] plan <project> <slug>
  node apps/dashboard/dash.mjs [--port <n>] note <group> <text…>
  node apps/dashboard/dash.mjs [--port <n>] send <project> [--new] [--lead <1-3>] <text…>
  node apps/dashboard/dash.mjs [--port <n>] lead <project> [1|2|3]
  node apps/dashboard/dash.mjs [--port <n>] launch <project> <slug> [--after <parent-slug>]
  node apps/dashboard/dash.mjs [--port <n>] push <project> <slug>…
  node apps/dashboard/dash.mjs [--port <n>] upgrade <project>
  node apps/dashboard/dash.mjs [--port <n>] jump <project> <path> [--pr <n>]… [--sprint <name>]
  node apps/dashboard/dash.mjs [--port <n>] merge-parent <project> <slug>
  node apps/dashboard/dash.mjs [--port <n>] ask-po <project> <slug> [--forget q<n>]
  node apps/dashboard/dash.mjs [--port <n>] resume <project> <slug> [--why] [--note <text>]
  node apps/dashboard/dash.mjs [--port <n>] ask <group> <text…> | --clear
  node apps/dashboard/dash.mjs [--port <n>] merge-order <group> <project>#<pr>… | --clear
  node apps/dashboard/dash.mjs [--port <n>] rounds <group> <1-4|ask>
  node apps/dashboard/dash.mjs [--port <n>] propose-sprint <group> <name> --goal <text> --deadline <YYYY-MM-DD HH:MM> --ticket <item>… [--checkpoint <item>…] [--hold <text>…] [--cut <text>] [--priority <1-99>] [--everything-else waits|runs] [--engines "<step> claude|codex|claude-lean, …"]
  node apps/dashboard/dash.mjs [--port <n>] sprint <group> <name>
  node apps/dashboard/dash.mjs [--port <n>] sprint-engines <group> <name> "<step> claude|codex|claude-lean|global, …"
  node apps/dashboard/dash.mjs [--port <n>] sprint-note <group> <name> <ref> <text…> | --clear
  node apps/dashboard/dash.mjs [--port <n>] sprint-done <group> <name> <ref> [--undo]
  node apps/dashboard/dash.mjs [--port <n>] sprint-deadline <group> <name> <YYYY-MM-DD HH:MM>
  node apps/dashboard/dash.mjs [--port <n>] sprint-add <group> <name> <ref label @project…> [--after <ref>]
  node apps/dashboard/dash.mjs [--port <n>] sprint-branch <group> <name>
  node apps/dashboard/dash.mjs [--port <n>] sprint-merge <group> <name>
  node apps/dashboard/dash.mjs [--port <n>] sprint-merge-session <group> <name> <project>
  node apps/dashboard/dash.mjs [--port <n>] merge-back [--force] <group> <name>
  node apps/dashboard/dash.mjs [--port <n>] board <group> [<column…>] | --set <owner>/<number>|none
  node apps/dashboard/dash.mjs [--port <n>] notify [--group <group>] list | pause <id> | resume <id> | remove <id> | send <text…>
  node apps/dashboard/dash.mjs [--port <n>] notify [--group <group>] add <rule> | update <id> <rule>
    <rule>: plan-done <slug…> [--merged] | quota <pct…> [--engine claude|codex] | run-failed | idle [minutes] | conductor-asks`;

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

const ledger = async (rest) => {
  const asJson = rest.includes('--json');
  const [group] = rest.filter((x) => x !== '--json');
  if (!group) bad();
  const d = await call('/api/ledger?group=' + encodeURIComponent(group));
  if (asJson) return console.log(JSON.stringify(d, null, 2));
  console.log(ledgerText(d));
};

const epics = async (rest) => {
  const flags = rest.filter((x) => x.startsWith('-')), words = rest.filter((x) => !x.startsWith('-'));
  if (words.length > 1 || flags.some((f) => f !== '--no-epic' && f !== '--json')) bad();
  const d = await call('/api/epics');
  if (words.length && !d.groups.includes(words[0])) fail('no such group');
  if (flags.includes('--json')) return console.log(JSON.stringify(d, null, 2));
  console.log(epicsText(d, { group: words[0] || null, noEpic: flags.includes('--no-epic') }));
};

const groups = async (rest) => {
  if (rest.some((x) => x !== '--json')) bad();
  const d = await call('/api/all-groups');
  if (rest.length) return console.log(JSON.stringify(d, null, 2));
  console.log(allGroupsText(d));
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
  const lists = await Promise.all([
    ...(d.projects || []).map((p) => call('/api/events?project=' + encodeURIComponent(p.name) + '&limit=' + limit)),
    // the group's own events (the sprint events)
    call('/api/events?group=' + encodeURIComponent(d.group || group) + '&limit=' + limit),
  ]);
  const all = lists.flatMap((e) => e.events || []);
  all.sort((x, y) => String(x.at || '').localeCompare(String(y.at || '')));
  const last = all.slice(-limit);
  console.log(last.length ? last.map(eventLine).join('\n') : '(no events)');
};

const requests = async (rest) => {
  const hours = rest.includes('--hours') ? flag(rest, '--hours') : '24';
  if (!/^\d{1,3}$/.test(hours || '') || rest.some((x) => x !== '--json')) bad();
  const d = await call('/api/requests?hours=' + hours);
  console.log(rest.length ? JSON.stringify(d, null, 2) : requestsText(d));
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
  // --new and --lead <1-3> only as the words right after the project, in any order: the same words in the text stay text
  let fresh = false, slot = null;
  for (;;) {
    if (!fresh && words[0] === '--new') { fresh = true; words.shift(); }
    else if (slot == null && words[0] === '--lead') { slot = leadSlug(words[1]); if (!slot) bad(); words.splice(0, 2); }
    else break;
  }
  if (!project || !words.length) bad();
  const r = refused(await call('/api/lead/send', { method: 'POST',
    body: { project, text: words.join(' '), ...(fresh ? { fresh: true } : {}), ...(slot ? { lead: slot } : {}) } }));
  console.log('sent to ' + ((r && r.lead) || slot || LEAD_SLUG));
};

const lead = async (rest) => {
  const [project, n] = rest;
  if (!project || rest.length > 2) bad();
  const slot = n === undefined ? LEAD_SLUG : leadSlug(n);
  if (!slot) bad();
  const d = await call('/api/lead?project=' + encodeURIComponent(project) + '&lead=' + encodeURIComponent(slot));
  const state = !d.live ? 'closed' : d.asks ? 'asks you' : d.busy ? 'working' : 'idle';
  const out = [(d.lead || slot) + ' ' + d.project + ': ' + state];
  const r = d.lastReply;
  if (r) out.push('last reply ' + (r.at || '?') + ' (' + (r.ok ? 'done' : 'failed: ' + (r.subtype || '?')) + '):', String(r.text || ''));
  else out.push('(no reply yet)');
  console.log(out.join('\n'));
};

const launch = async (rest) => {
  const [project, slug, flag, after] = rest;
  if (!project || !slug || slug.startsWith('--') || !(rest.length === 2 || (rest.length === 4 && flag === '--after' && after && !after.startsWith('--')))) bad();
  const d = await call('/api/conductor/launch', { method: 'POST', body: { project, slug, ...(after ? { after } : {}) } });
  const ds = d.decisions || [];
  console.log([(d.waitsForPush
    ? 'queued: ' + d.slug + ' waits for the push (' + d.why + '): for a refusal that says try again, run push again; else ask the owner to push it. The watcher starts it at the next check after the push, and you get its auto-launch event; the owner does not need to reply'
    : d.again ? 'queued: ' + d.slug + ' starts again from the beginning at the next free run slot'
    : d.after ? 'queued: ' + d.slug + ' starts on the PR branch auto/' + d.after + ' when that PR is open and its run ended, or after that PR merges; you get its auto-launch event'
    : 'queued: ' + d.slug + ' starts at the next watcher check')
    // a new try of a changed plan whose watcher start failed, and why a start waits for a run slot now
    + (d.retry ? ' (a new try of the failed watcher start)' : '') + (d.slotWhy ? '; now it waits: ' + d.slotWhy : ''),
    ds.length ? 'Decisions taken for the owner:' : 'Decisions taken for the owner: none', ...ds.map((x) => '- ' + x)].join('\n'));
};

const push = async (rest) => {
  const [project, ...slugs] = rest;
  if (!project || !slugs.length || slugs.some((s) => s.startsWith('--'))) bad();
  const d = refused(await call('/api/conductor/push', { method: 'POST', body: { project, slugs } }));
  const out = d.commit
    ? ['pushed: ' + String(d.commit).slice(0, 7) + ' to origin/' + d.base + ' (' + d.pushed.length + ' plan' + (d.pushed.length === 1 ? '' : 's') + ', ' + d.files + ' file' + (d.files === 1 ? '' : 's') + ')']
    : ['nothing to push: all plans are on origin/' + d.base];
  if (d.commit) for (const s of d.skipped || []) out.push('already pushed: ' + s);
  console.log(out.join('\n'));
};

const upgrade = async (rest) => {
  const [project] = rest;
  if (!project || rest.length > 1) bad();
  refused(await call('/api/bootstrap-upgrade', { method: 'POST', body: { project } }));
  console.log('started: the upgrade run of ' + project + ' opens a draft PR');
};

const jump = async (rest) => {
  const prs = [];
  // a --pr with no number is bad: dropping it would write a jump to the tip instead of a jump that waits for the PR
  while (rest.includes('--pr')) {
    const v = flag(rest, '--pr');
    if (v === undefined || !/^\d{1,7}$/.test(v) || +v < 1) bad();
    prs.push(+v);
  }
  // --sprint <name> at most once and with a value: the card of that sprint; the server checks the name (400 bad sprint)
  let sprint;
  if (rest.includes('--sprint')) {
    sprint = flag(rest, '--sprint');
    if (!sprint || sprint.startsWith('--') || rest.includes('--sprint')) bad();
  }
  const [project, p] = rest;
  if (!project || !p || rest.length > 2) bad();
  const body = sprint ? { project, path: p, prs, sprint } : { project, path: p, prs };
  const d = refused(await call('/api/contracts/jump', { method: 'POST', body }));
  // only the line that says whether it waits for PRs: the push lines are for a person, the conductor runs dash push
  console.log('wrote: ' + d.slug + '\n' + String(d.output || '').split('\n')[0]);
};

const mergeParent = async (rest) => {
  const [project, slug] = rest;
  if (!project || !slug || rest.length > 2) bad();
  const d = refused(await call('/api/conductor/merge-parent', { method: 'POST', body: { project, slug } }));
  console.log('sent: /merge-parent ' + d.base + ' to the chat of ' + slug);
};

const askPo = async (rest) => {
  const list = [...rest];
  let forget;
  if (list.includes('--forget')) {
    const v = flag(list, '--forget');
    const m = String(v || '').match(/^q(\d{1,2})$/);
    if (!m || +m[1] < 1) bad();
    forget = +m[1];
  }
  const [project, slug] = list;
  if (!project || !slug || list.length > 2) bad();
  const d = refused(await call('/api/conductor/ask-po', { method: 'POST', body: { project, slug, ...(forget ? { forget } : {}) } }));
  if (forget) { console.log('forgot: ' + d.forgot); return; }
  // one line per question, in question order
  const rows = [...(d.exists || []).map((q) => [q.n, 'exists: q' + q.n + ' ' + q.url]),
    ...(d.posted || []).map((q) => [q.n, 'posted: q' + q.n + ' ' + q.url + (q.assignee === 'failed' ? ' (assignee failed)' : '')])];
  const lines = rows.sort((a, b) => a[0] - b[0]).map((r) => r[1]);
  // a stopped run (4c-3 D4): the counts tell the conductor whether to resume or to tell the owner
  if (typeof d.ownerQuestions === 'number' && typeof d.open === 'number') lines.push('owner questions: ' + d.ownerQuestions + ', open PO questions: ' + d.open);
  console.log(lines.join('\n'));
};

// resume (4c-3 D1): the server checks the PO answers, writes them into the worktree plan and resumes the run;
// a blocked or failed run goes into the launch line, with the note in its report; --why only prints the stop
const resume = async (rest) => {
  const hasNote = rest.includes('--note'), text = flag(rest, '--note'), why = rest.includes('--why');
  const [project, slug, ...more] = rest.filter((x) => x !== '--why');
  if (!project || !slug || more.length || (hasNote && (!text || why))) bad();
  const d = refused(await call('/api/conductor/resume', { method: 'POST', body: { project, slug, ...(why ? { why } : {}), ...(hasNote ? { note: text } : {}) } }));
  if (why) {
    console.log('blocked (' + d.kind + '): ' + d.reason + '\nyour resumes: ' + d.tries + '\n' + (d.owner ? 'not for you: ' + d.owner : 'you can resume it') + (d.diagnosis ? '\n\n' + d.diagnosis : ''));
    return;
  }
  if (typeof d.queued === 'boolean') { console.log(d.queued ? 'in the launch line, it resumes at the next free run slot: ' + d.slug : 'resumed: ' + d.slug); return; }
  const n = d.written ?? 0;
  console.log('resumed: ' + d.slug + ' (' + n + ' PO answer' + (n === 1 ? '' : 's') + ' written)');
};

const ask = async (rest) => {
  const [group, ...words] = rest;
  if (!group || !words.length) bad();
  const clear = words.length === 1 && words[0] === '--clear';
  // the conductor runs one-line commands only: a typed \n is a line break of the message
  const text = words.join(' ').replace(/\\n/g, '\n');
  refused(await call('/api/conductor/ask', { method: 'POST', body: clear ? { group, clear: true } : { group, text } }));
  console.log(clear ? 'cleared' : 'asked');
};

/** The line of `dash tell` for each result that needs one; a `sent` with a wait has its own text. */
const TELL_LINES = {
  already: 'has this message already',
  off: 'not sent, its conductor is off',
  failed: 'not sent, the queue of its conductor did not take it',
};
/** The line of `dash tell` for a group that got the message, but whose conductor waits. */
const TELL_WAITS = { paused: 'waits, its conductor is paused', limit: 'waits for the Claude usage limit' };

/**
 * Passes one message of the owner in the chat for all groups to the conductors of the groups (POST /api/global-chat/tell).
 * It takes no text: the server has the owner's words. Prints who got it, and exits 1 when no group has it.
 */
const tell = async (rest) => {
  const words = [...rest];
  let message;
  if (words.includes('--message')) {
    const n = flag(words, '--message');
    if (!/^[1-9]\d*$/.test(n ?? '') || !Number.isSafeInteger(+n)) bad();
    message = +n;
  }
  const all = words.includes('--all'), names = words.filter((w) => w !== '--all');
  if (all === names.length > 0 || names.some((w) => w.startsWith('--'))) bad();
  const d = refused(await call('/api/global-chat/tell', { method: 'POST',
    body: { ...(all ? { all: true } : { groups: names }), ...(message ? { message } : {}) } }));
  const sent = d.groups.filter((g) => g.result === 'sent');
  if (sent.length) console.log('sent to: ' + sent.map((g) => g.group).join(', '));
  // without this note the chat tells the owner that it cannot confirm the rest of a long message
  const note = d.text.endsWith('…') ? ' (a long message shows only its start here; a conductor always gets the whole message)' : '';
  console.log('message: "' + d.text + '"' + note);
  for (const g of d.groups) {
    const line = g.result === 'sent' ? TELL_WAITS[g.waits] : TELL_LINES[g.result];
    if (line) console.log(g.group + ': ' + line);
  }
  if (!d.groups.some((g) => g.result === 'sent' || g.result === 'already')) process.exitCode = 1;
};

/**
 * The owner's Telegram rules (GET and POST /api/notify): list prints `telegram: ready|not set up` and one line per
 * rule, add, update, pause and resume print the rule line, remove prints `removed`, send sends one text and prints `sent`.
 * `--group <group>` (a conductor) marks a new rule as the group's, and refuses to change a rule of another owner.
 */
const notify = async (rest) => {
  const words = [...rest];
  const gi = words.indexOf('--group');
  const by = gi < 0 ? undefined : words[gi + 1];
  if (gi >= 0) { if (!by) bad(); words.splice(gi, 2); }
  const [action, ...more] = words;
  const post = (body) => call('/api/notify', { method: 'POST', body: by ? { ...body, by } : body });
  if (action === 'list' && !more.length) {
    const d = await call('/api/notify');
    console.log((d.ready ? 'telegram: ready' : 'telegram: not set up') + '\n' + (d.rules.map((r) => r.line).join('\n') || 'no rules'));
    return;
  }
  if (action === 'remove' && more.length === 1) { refused(await post({ action: 'remove', id: more[0] })); console.log('removed'); return; }
  if ((action === 'pause' || action === 'resume') && more.length === 1) {
    const d = refused(await post({ action: 'pause', id: more[0], off: action === 'pause' }));
    console.log(d.line);
    return;
  }
  if (action === 'send' && more.length) {
    refused(await post({ action: 'send', text: more.join(' ').replace(/\\n/g, '\n') }));
    console.log('sent');
    return;
  }
  if (action === 'add' && more.length) {
    const d = refused(await post({ action: 'add', rule: { ...notifyRule(more), ...(by ? { by } : {}) } }));
    console.log((d.existing ? 'exists: ' : 'added: ') + d.line);
    return;
  }
  if (action === 'update' && more.length > 1) {
    const d = refused(await post({ action: 'update', id: more[0], rule: notifyRule(more.slice(1)) }));
    console.log('updated: ' + d.line);
    return;
  }
  bad();
};
/** Gives the rule of the words `<kind> …` of dash notify add or update. Example: ['quota', '80', '90'] → { kind: 'quota', at: [80, 90] }. */
const notifyRule = (words) => {
  const [kind, ...more] = words;
  if (kind === 'plan-done') return { kind, plans: more.filter((w) => w !== '--merged'), merged: more.includes('--merged') };
  if (kind === 'quota') {
    const i = more.indexOf('--engine');
    const engine = i < 0 ? null : more.splice(i, 2)[1] ?? '';
    return { kind, at: more.map(Number), ...(engine != null ? { engine } : {}) };
  }
  if (kind === 'idle') {
    if (more.length > 1) bad();
    return { kind, ...(more.length ? { minutes: Number(more[0]) } : {}) };
  }
  if (more.length) bad();
  return { kind };
};

/** Saves the order in which the owner merges the open PRs of a group, or removes it with --clear (POST /api/conductor/merge-order); prints `saved: <n> PRs` or `cleared`. */
const mergeOrder = async (rest) => {
  const [group, ...prs] = rest;
  if (!group || !prs.length) bad();
  const clear = prs.length === 1 && prs[0] === '--clear';
  const d = refused(await call('/api/conductor/merge-order', { method: 'POST', body: clear ? { group, clear: true } : { group, prs } }));
  console.log(clear ? 'cleared' : 'saved: ' + d.count + (d.count === 1 ? ' PR' : ' PRs'));
};

const rounds = async (rest) => {
  const [group, v] = rest;
  // the range comes from conductor.mjs (ROUNDS_MIN to ROUNDS_MAX), as the server checks it
  if (!group || rest.length !== 2 || !(v === 'ask' || (/^\d+$/.test(v || '') && validRounds(+v)))) bad();
  const d = await call('/api/conductor', { method: 'POST', body: { group, maxRounds: v === 'ask' ? null : +v } });
  console.log('rounds: ' + (d.conductor?.maxRounds ?? 'ask'));
};

// the flags of propose-sprint: the repeatable ones keep their order
const SPRINT_FLAGS = { '--goal': 'goal', '--deadline': 'deadline', '--cut': 'cut', '--priority': 'priority', '--everything-else': 'everythingElse', '--engines': 'engines' };
const SPRINT_LISTS = { '--ticket': 'tickets', '--checkpoint': 'checkpoints', '--hold': 'holds' };

/**
 * Parses `"<step> <engine>, …"` into `{ step: engine }`: a known step (ENGINE_STEPS) once, an engine of that step (isEngineValue())
 * (plus `global` when `withGlobal`). Gives null for a bad or empty list.
 * Example: `"test codex, test-review codex"` → `{ test: 'codex', 'test-review': 'codex' }`.
 */
const parseEnginesArg = (v, withGlobal) => {
  const out = {};
  for (const item of String(v).split(',')) {
    const [step, engine, ...more] = item.trim().toLowerCase().split(/\s+/);
    if (more.length || !ENGINE_STEPS.includes(step) || Object.hasOwn(out, step)
      || !(isEngineValue(step, engine) || (withGlobal && engine === ENGINE_GLOBAL))) return null;
    out[step] = engine;
  }
  return Object.keys(out).length ? out : null;
};

const proposeSprint = async (rest) => {
  const [group, name, ...more] = rest;
  if (!group || !name || name.startsWith('--')) bad();
  const body = { group, name, tickets: [], checkpoints: [], holds: [] };
  for (let i = 0; i < more.length; i += 2) {
    const f = more[i], v = more[i + 1];
    if (v === undefined || (!Object.hasOwn(SPRINT_FLAGS, f) && !Object.hasOwn(SPRINT_LISTS, f))) bad();
    if (Object.hasOwn(SPRINT_LISTS, f)) body[SPRINT_LISTS[f]].push(v);
    else if (f === '--priority') { if (!/^\d{1,2}$/.test(v)) bad(); body.priority = +v; }
    else if (f === '--engines') { body.engines = parseEnginesArg(v, false) || bad(); }
    else body[SPRINT_FLAGS[f]] = v;
  }
  if (!body.goal || !body.deadline || !body.tickets.length) bad();
  const d = await call('/api/sprint', { method: 'POST', body });
  const out = [(d.replaced ? 'replaced: ' : 'proposed: ') + d.path + ' (priority ' + d.priority + ')'];
  for (const o of d.overlaps || []) {
    const sure = o.sprints.filter((s) => !s.may), may = o.sprints.filter((s) => s.may);
    const list = (xs) => xs.map((s) => 'sprint ' + s.name + ' (' + s.status + ')').join(', ');
    if (sure.length) out.push('note: ' + o.ref + ' is also in ' + list(sure));
    if (may.length) out.push('note: ' + o.ref + ' may also be in ' + list(may));
  }
  console.log(out.join('\n'));
};

const sprint = async (rest) => {
  const [group, name] = rest;
  if (!group || !name || rest.length > 2) bad();
  const d = await call('/api/sprint?group=' + encodeURIComponent(group) + '&name=' + encodeURIComponent(name));
  const s = d.sprint;
  // the branch of the sprint: the conductor reads here where its plans run (Base line) and whether sprint-branch applies
  const out = [s.name + ': ' + (s.status || 'no good status') + ', priority ' + (s.priority ?? '?') + ', deadline ' + (s.deadlineText || '?')
    + (s.kind === 'long' ? ', branch sprint/' + s.name : ', on the base branch')
    + (enginesText(s.engines) ? ', engines ' + enginesText(s.engines) : ''),
    'goal: ' + (s.goal || '')];
  for (const t of s.tickets || []) {
    // the open plans by name; the done ones only as a count (a ticket can have many from earlier work)
    const open = (t.plans || []).filter((p) => p.step !== 'done'), done = (t.plans || []).length - open.length;
    const steps = [...open.map((p) => p.project + ' ' + p.slug + ' ' + p.step), ...(done ? [done + ' done plan' + (done > 1 ? 's' : '')] : [])].join(', ');
    out.push('  ' + t.ref + ' ' + t.label + ((t.projects || []).length ? ' @' + t.projects.join(' @') : '') + ' — '
      + (t.done ? (t.doneByHand ? 'done (marked by hand)' : 'done') : steps || 'no plan yet') + ((t.alsoIn || []).length ? ' (also in ' + t.alsoIn.map((x) => x.name).join(', ') + ')' : '')
      + (t.note ? ' — waits for: ' + t.note.text : ''));
  }
  for (const c of s.checkpoints || []) out.push('  [' + (c.reached ? '✓' : c.missed ? 'missed' : '✗') + '] ' + c.text);
  for (const h of s.holds || []) out.push('hold: ' + h);
  if (s.cut) out.push('cut rule: ' + s.cut);
  for (const e of s.errors || []) out.push('error: ' + e);
  for (const o of s.others || []) out.push('names this sprint while it is not active: ' + o.project + ' ' + o.slug);
  console.log(out.join('\n'));
};

const sprintNote = async (rest) => {
  const [group, name, ref, ...words] = rest;
  if (!group || !name || !ref || !words.length) bad();
  const clear = words.length === 1 && words[0] === '--clear';
  const d = refused(await call('/api/sprint/note', { method: 'POST', body: { group, name, ref, text: clear ? '' : words.join(' ') } }));
  console.log(d.cleared ? 'cleared' : 'noted');
};

/** Marks a sprint ticket done by hand, for work done with no plan, or removes the mark with --undo (POST /api/sprint/done); prints `marked done` or `unmarked`. */
const sprintDone = async (rest) => {
  const [group, name, ref, ...more] = rest;
  if (!group || !name || !ref || more.length > 1 || (more.length && more[0] !== '--undo')) bad();
  const d = refused(await call('/api/sprint/done', { method: 'POST', body: { group, name, ref, done: !more.length } }));
  console.log(d.done ? 'marked done' : 'unmarked');
};

/**
 * Sets the engine of pipeline steps for the plans of one sprint (POST /api/sprint/engines); `global` gives a step back
 * to the ⚙ setting. Prints `sprint <name>: engines <line or "global">`.
 * Example: `sprint-engines acme lang-demo "test codex"` → `sprint lang-demo: engines test codex`.
 */
const sprintEngines = async (rest) => {
  const [group, name, ...words] = rest;
  const engines = words.length ? parseEnginesArg(words.join(' '), true) : null;
  if (!group || !name || !engines) bad();
  const d = refused(await call('/api/sprint/engines', { method: 'POST', body: { group, name, engines } }));
  console.log('sprint ' + name + ': engines ' + (enginesText(d.engines) || ENGINE_GLOBAL));
};

/** Moves the deadline of a proposed or active sprint (POST /api/sprint/deadline); prints `deadline: <from> → <to>`. */
const sprintDeadline = async (rest) => {
  const [group, name, ...words] = rest;
  // the time has a space: "2026-12-05 20:00" in quotes, or two words
  if (!group || !name || !words.length || words.length > 2) bad();
  const d = refused(await call('/api/sprint/deadline', { method: 'POST', body: { group, name, deadline: words.join(' ') } }));
  console.log('deadline: ' + d.from + ' → ' + d.to);
};

/**
 * Adds one ticket to a proposed or active sprint (POST /api/sprint/ticket); prints `added <ref> at <n>`.
 * Example: `sprint-add acme demo "#73 Slots @acme-web" --after "#58"`.
 */
const sprintAdd = async (rest) => {
  const i = rest.indexOf('--after');
  const after = i >= 0 ? rest[i + 1] : undefined;
  if (i >= 0 && !after) bad();
  const words = i >= 0 ? [...rest.slice(0, i), ...rest.slice(i + 2)] : rest;
  const [group, name, ...item] = words;
  if (!group || !name || !item.length) bad();
  const d = refused(await call('/api/sprint/ticket', { method: 'POST', body: { group, name, ticket: item.join(' '), after } }));
  console.log('added ' + d.ref + ' at ' + d.position);
};

// sprint-branch (long sprint plan D7): one line per repo, also when a repo failed; then exit 1 when one failed
const sprintBranchCmd = async (rest) => {
  const [group, name] = rest;
  if (!group || !name || rest.length !== 2) bad();
  const d = await call('/api/sprint/branch', { method: 'POST', body: { group, name } });
  // only the "not the owner" answer has no repos
  if (!d || !Array.isArray(d.repos)) { refused(d); fail('refused'); }
  console.log(d.repos.map((r) => r.project + ': ' + (r.result === 'made' ? 'made ' + d.branch + ' from origin/' + r.base
    : r.result === 'exists' ? d.branch + ' exists' : 'failed: ' + (r.cause || 'unknown'))).join('\n'));
  if (d.ok === false) process.exit(1);
};

/**
 * Starts the merge of the base branch into sprint/<name> in every pipeline repo of the group now (POST
 * /api/sprint/merge); the merges run in the background. Prints `started: <projects>` and `running: <projects>`, then
 * one line per repo with its last result. Example: `sprint-merge acme demo` prints `started: acme-api, acme-web`,
 * `acme-api: last pushed at 2026-12-14 09:05` and `acme-web: last conflict in src/i18n.ts`.
 */
const sprintMergeCmd = async (rest) => {
  const [group, name] = rest;
  if (!group || !name || rest.length !== 2) bad();
  const d = refused(await call('/api/sprint/merge', { method: 'POST', body: { group, name } }));
  const started = d.started || [], running = d.running || [], last = d.last || {};
  const out = [];
  if (started.length) out.push('started: ' + started.join(', '));
  if (running.length) out.push('running: ' + running.join(', '));
  if (d.sessions?.length) out.push('a merge session holds the worktree: ' + d.sessions.join(', '));
  const when = (at) => { const t = new Date(at); return Number.isNaN(t.getTime()) ? '--' : t.toLocaleDateString('sv-SE') + ' ' + hhmm(at); };
  for (const p of [...started, ...running]) {
    const e = last[p];
    out.push(p + ': ' + (!e ? 'no merge yet'
      : e.result === 'conflicts' ? 'last conflict in ' + (e.files || []).join(', ')
        : e.result === 'stopped' ? 'last stopped: ' + (e.reason || 'unknown')
          : 'last ' + e.result + ' at ' + when(e.at)));
  }
  console.log(out.join('\n'));
};

/**
 * Starts the Claude session that solves the merge conflict of one repo in its sprint worktree (POST
 * /api/sprint/merge-session). Example: `sprint-merge-session acme demo acme-web` prints
 * `started: /merge-parent main in acme-web (chat chat-20261214-090500)`; its end comes as an event.
 */
const sprintMergeSessionCmd = async (rest) => {
  const [group, name, project] = rest;
  if (!group || !name || !project || rest.length !== 3) bad();
  const d = refused(await call('/api/sprint/merge-session', { method: 'POST', body: { group, name, project } }));
  console.log('started: /merge-parent ' + d.base + ' in ' + d.project + ' (chat ' + d.chat + ')');
};

/**
 * One line of a merge-back repo result: the project, then the result with its PR number, URL or cause, then
 * ` (forced: <text>)` when the owner forced the PR past the full suite hold.
 * @param {string} branch the sprint branch of the answer
 * @param {{ project: string, base: string, result: string, number?: number, url?: string, cause?: string, forced?: string }} r
 * @returns {string}
 */
const mergeBackLine = (branch, r) => {
  const n = '#' + r.number;
  const url = r.url ? ' ' + r.url : '';
  const why = r.cause || 'unknown';
  const text = {
    opened: 'opened ' + n + ' (' + branch + ' → ' + r.base + ')' + url + (r.cause ? ' (' + r.cause + ')' : ''),
    open: 'open ' + n + url,
    merged: 'merged ' + n,
    closed: 'closed ' + n,
    'waits for': 'waits for ' + why,
    held: 'held: ' + why,
    failed: 'failed: ' + why,
    skipped: 'skipped: ' + why,
    'nothing to merge': 'nothing to merge',
  }[r.result];
  return r.project + ': ' + (text ?? r.result) + (r.forced ? ' (forced: ' + r.forced + ')' : '');
};

// merge-back (3d-4 D3): one line per repo in walk order, the plan lines, the done line; exit 1 when a repo failed.
// --force (the first word) opens the next PR past the full suite hold.
const mergeBackCmd = async (rest) => {
  const force = rest[0] === '--force';
  const [group, name] = force ? rest.slice(1) : rest;
  if (!group || !name || rest.length !== (force ? 3 : 2)) bad();
  const d = await call('/api/sprint/merge-back', { method: 'POST', body: force ? { group, name, force: true } : { group, name } });
  // only the "not the owner" and busy answers have no repos
  if (!d || !Array.isArray(d.repos)) { refused(d); fail('refused'); }
  const out = d.repos.map((r) => mergeBackLine(d.branch, r));
  for (const r of d.repos) {
    const moves = r.plans?.moves || [];
    const notDone = r.plans?.notDone || [];
    if (!moves.length && !notDone.length) continue;
    out.push(r.project + ' plans: ' + [moves.length ? 'moved ' + moves.join(', ') : '', notDone.length ? 'not done ' + notDone.join(', ') : '']
      .filter(Boolean).join('; '));
  }
  if (d.done) out.push('done: every repo is merged');
  console.log(out.join('\n'));
  if (d.ok === false) process.exit(1);
};

const board = async (rest) => {
  const [group, ...words] = rest;
  if (!group) bad();
  if (words[0] === '--set') {
    const v = words[1];
    // the form comes from conductor.mjs (validBoard()), as the server checks it
    if (words.length !== 2 || !(v === 'none' || validBoard(v))) bad();
    const d = await call('/api/conductor', { method: 'POST', body: { group, board: v === 'none' ? null : v } });
    return console.log('board: ' + (d.conductor?.board ?? 'none'));
  }
  if (!words.length) {
    const d = await call('/api/board?group=' + encodeURIComponent(group));
    return console.log('board ' + d.board + ' · columns: ' + (d.columns || []).map((c) => c.name).join(', '));
  }
  const column = words.join(' ');
  const d = await call('/api/board?group=' + encodeURIComponent(group) + '&column=' + encodeURIComponent(column));
  const items = d.items || [];
  const out = ['board ' + d.board + ' · column ' + d.column + ' · ' + items.length + ' tickets', ...items.map(boardLine)];
  if (d.skipped) out.push('skipped ' + d.skipped + ' items that are not open issues');
  if (d.full) out.push('the column has more than ' + BOARD_ITEMS_MAX + ' open items: only the first ' + BOARD_ITEMS_MAX + ' are read');
  console.log(out.join('\n'));
};

const COMMANDS = { ledger, epics, groups, tell, events, requests, plan, note, send, lead, launch, push, upgrade, jump, 'merge-parent': mergeParent, 'ask-po': askPo, resume, ask, 'merge-order': mergeOrder, rounds, 'propose-sprint': proposeSprint, sprint, 'sprint-note': sprintNote, 'sprint-done': sprintDone, 'sprint-deadline': sprintDeadline, 'sprint-engines': sprintEngines, 'sprint-add': sprintAdd, 'sprint-branch': sprintBranchCmd, 'sprint-merge': sprintMergeCmd, 'sprint-merge-session': sprintMergeSessionCmd, 'merge-back': mergeBackCmd, board, notify };
const [cmd, ...rest] = args;
// an own key only: `toString` or `__proto__` is not a command
if (!Object.hasOwn(COMMANDS, cmd ?? '')) bad();
await COMMANDS[cmd](rest);
