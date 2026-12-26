// The group ledger and checklist routes.
import path from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync, linkSync, appendFileSync, statSync, existsSync, openSync, fstatSync, readSync, closeSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { safeGroup, buildChain, ledgerTemplate, repoOf, relatedRepos } from '../../core/groups.mjs';
import { questionSettings } from './questions.mjs';
import { CONDUCTOR_SLUG, LEAD_SLUG, LEAD_SLUGS, ROUNDS_MIN, ROUNDS_MAX, FRESH_AT_MIN, FRESH_AT_MAX, conductorSettings, readLines, addNote, noteRecover } from '../../features/conductor/conductor.mjs';
import { stopOf } from '../../core/resume-blocked.mjs';
import { MERGE_ORDER_FILE, readMergeOrder } from '../../features/conductor/merge-order.mjs';
import { runEtaNow } from '../../insights.mjs';
import { redact } from '../../core/watch.mjs';
import { staleOk } from '../../core/router.mjs';
import { lineNow, machineCores } from '../../core/test-line.mjs';
import { makeLeadHistory } from './lead-history.mjs';
import { mergeFacts } from './merge-facts.mjs';
import { mergeQueues, sprintRanks } from './merge-queue.mjs';

/** The server context keys used by the ledger. */
export const LEDGER_NEEDS = ['transcriptDirFor', 'PROJECT_CHAT', 'json', 'CENTRAL', 'loadJson', 'allProjects', 'groupState', 'triageFor', 'tilde', 'STALE_RUN_MS', 'questionsState', 'jumpCards', 'sprintsState', 'chats', 'loadChat', 'chatContext', 'askFile', 'chatFile', 'waitView', 'waitWhat', 'ASK_BUTTONS', 'goList', 'openFolderInVsCode', 'safeName', 'projByName', 'gh', 'ghProblem', 'ENV', 'globalChatNow', 'handoverNow'];

/** Gives the ledger routes and shared group helpers. */
export function ledgerRoutes(ctx) {
  // the chat keys are read at call time: the chat feature can be built after this one
  const { json, CENTRAL, loadJson, allProjects, groupState, triageFor, tilde, STALE_RUN_MS, questionsState, jumpCards, chatContext, askFile, waitView, waitWhat, ASK_BUTTONS, goList, openFolderInVsCode, safeName, projByName, gh, ghProblem, ENV } = ctx;
// ---------- group ledger: one ledger.md and one checklist per group of projects ----------
// Guide: docs/plans-dashboard.md, "Groups and the checklist". Pure helpers: groups.mjs.

/** The folder of the group ledgers. Not inside state/: state/<name>/ is the folder of the project <name>. */
const LEDGER_DIR = path.join(CENTRAL, 'groups');
/** Gives the path of the ledger file of `group`. */
const ledgerFile = (group) => path.join(LEDGER_DIR, group, 'ledger.md');
/** Gives the path of the conductor settings of `group` (docs/plans-dashboard.md, "The conductor"). */
const conductorFile = (group) => path.join(LEDGER_DIR, group, 'conductor.json');
/** Gives the path of the conductor queue of `group`: the events that wait for delivery, one JSON line each. */
const conductorQueueFile = (group) => path.join(LEDGER_DIR, group, 'conductor-queue.jsonl');
/** Gives the path of the batch that the conductor chat of `group` carries now (sent, not yet acked). */
const conductorSendingFile = (group) => path.join(LEDGER_DIR, group, 'conductor-sending.jsonl');
/** Gives the settings of the conductor of `group`: `{ on, freshAtTokens, gen }`. A missing or bad file means off. */
const loadConductor = (group) => conductorSettings(loadJson(conductorFile(group), {}));
/** Saves the settings `s` of the conductor of `group`: a write to a temporary file of this process, then a rename. */
const saveConductor = (group, s) => {
  const f = conductorFile(group), tmp = f + '.tmp.' + process.pid;
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n');
  renameSync(tmp, f);
};
/** Gives the path of the PO question settings of `group` (the trusted logins; docs/plans-dashboard.md, "Groups and the checklist"). */
const questionsFile = (group) => path.join(LEDGER_DIR, group, 'questions.json');
/** Gives the PO question settings of `group`: `{ trustedLogins }`. A missing or bad file gives an empty list. */
const loadQuestionSettings = (group) => questionSettings(loadJson(questionsFile(group), {}));
/** Saves the PO question settings `s` of `group`: a write to a temporary file of this process, then a rename. */
const saveQuestionSettings = (group, s) => {
  const f = questionsFile(group), tmp = f + '.tmp.' + process.pid;
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n');
  renameSync(tmp, f);
};
/**
 * The file API of the conductor helpers on node:fs: `read` gives '' for a missing file, `write` writes a temporary
 * file and renames it, `remove` ignores a missing file, `rename` moves a file, `stat` gives `{ size, mtimeMs }` or null. A path whose folder
 * is a file counts as a missing file.
 */
const CONDUCTOR_IO = {
  read: (f) => { try { return readFileSync(f, 'utf8'); } catch (e) { if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return ''; throw e; } },
  write: (f, t) => {
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f + '.tmp', t);
    renameSync(f + '.tmp', f);
  },
  remove: (f) => { try { unlinkSync(f); } catch (e) { if (!e || (e.code !== 'ENOENT' && e.code !== 'ENOTDIR')) throw e; } },
  rename: (from, to) => renameSync(from, to),
  link: (from, to) => linkSync(from, to),
  append: (f, t) => appendFileSync(f, t),
  stat: (f) => { try { const s = statSync(f); return { size: s.size, mtimeMs: s.mtimeMs, ino: s.ino }; } catch { return null; } },
};
/** The server reads at most this many bytes of a ledger file. */
const LEDGER_MAX = 256 * 1024;

/** Gives the items of `stateProjects` (the /api/state project objects) whose group is `group`. */
const groupProjects = (group, stateProjects) => stateProjects.filter((p) => p.group === group);

/**
 * Gives the value of DASH_RELATED_REPOS for a pipeline launch or resume of `proj`: the relatedRepos() JSON
 * (the other GitHub repos of its group), or '' when it has none. The run opens its tickets in these repos.
 */
const relatedEnv = (proj) => {
  const r = relatedRepos(proj, allProjects());
  return r ? JSON.stringify(r) : '';
};

/**
 * Tells what is at `f`: 'file', 'none' (missing, ENOTDIR, a dangling link, or not a file) or 'error'
 * (any other stat error, for example EACCES). It never throws.
 */
const fileState = (f) => {
  try { return statSync(f).isFile() ? 'file' : 'none'; } catch (e) {
    return e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? 'none' : 'error';
  }
};

/**
 * Adds `run` to each `running` row of `chain` (of buildChain()), from the plan of `projs`: `{ startedAt, phase, eta }`,
 * with the phase name and place (`Verify 3/5`) and, for a "to PR" run, runEtaNow() (the expected end, or null). The
 * conductor reads it in dash ledger, so it can tell the owner when a PR opens. Adds `opened` to each row whose run
 * opened issues (openedTickets(), `owner/repo#n`), so dash ledger lists them under the plan line, and `blocked`
 * (`{ kind, reason }`, stopOf()) to each row whose run stopped. Gives `chain`.
 */
const withRunTimes = (chain, projs) => {
  const now = Date.now();
  for (const row of [...chain.tickets.flatMap((t) => t.plans), ...chain.untracked]) {
    const run = projs.find((p) => p.name === row.project)?.plans?.find((p) => p.slug === row.slug)?.run;
    if (run && run.opened && run.opened.length) row.opened = run.opened;
    const stop = stopOf(run);
    if (stop) row.blocked = stop;
    if (row.step !== 'running' || row.run) continue;
    if (!run || !run.startedAt) continue;
    const ph = run.phase;
    row.run = { startedAt: run.startedAt, phase: ph && ph.name ? ph.name + ' ' + ph.n + '/' + ph.of : null,
      eta: run.mode === 'pr' ? runEtaNow({ project: row.project, startedAt: run.startedAt }, now) : null };
  }
  return chain;
};

/** The GitHub facts of the open PRs, kept in memory for the merge queues. */
const prFacts = mergeFacts({ gh, ghProblem });

/**
 * Gives the merge queues of the /api/state project objects `projs` (mergeQueues() of merge-queue.mjs): the open PRs of
 * their plans, with the GitHub facts, the test line of this computer and the state of each run and chat. `order` is the
 * conductor's merge order, `sprints` the sprints of the group. The first call for a PR starts the GitHub read, so its
 * status is `checking` until a later call.
 */
const mergeState = (projs, order, sprints) => {
  const open = projs.map((p) => ({ p, plans: (p.plans || []).filter((x) => !x.archived && x.pr && x.pr.state === 'OPEN') })).filter((x) => x.plans.length);
  if (!open.length) return [];
  const ranks = sprintRanks(sprints), reg = allProjects();
  let tickets = [];
  try { tickets = lineNow(ENV, machineCores()).tickets; } catch {}
  // the worktree of a plan is <worktrees>/<folder of the project>/<slug>; a running ticket wins over a waiting one
  const line = new Map();
  for (const t of tickets) {
    const k = path.basename(path.dirname(t.root || '')) + '/' + path.basename(t.root || '');
    if (line.get(k) !== 'run') line.set(k, t.state === 'run' ? 'run' : 'wait');
  }
  const rows = open.flatMap(({ p, plans }) => {
    const proj = reg.find((x) => x.name === p.name);
    const f = proj ? prFacts.factsFor(proj, repoOf(proj.issuesUrl), plans.map((x) => ({ number: x.pr.number, head: x.pr.head || null })))
      : { facts: new Map(), error: '' };
    return plans.map((x) => ({ project: p.name, slug: x.slug, number: x.pr.number, head: 'auto/' + x.slug, commit: x.pr.head || null, base: x.pr.base || x.baseBranch || '',
      rank: ranks.get(p.name + '/' + x.slug) ?? 1e9, waits: (x.waits || []).map((w) => w.text), prUpdate: x.prUpdate || null,
      chatWaits: x.chatWaits || 0, busy: !!(x.live || x.chatting || (x.launch && (x.launch.state === 'starting' || x.launch.state === 'queued'))),
      line: (proj && line.get(path.basename(proj.root) + '/' + x.slug)) || null, facts: f.facts.get(x.pr.number) || null, factsError: f.error }));
  });
  return mergeQueues(rows, order);
};

/** Adds `handover` (`{ state, why, owner }` or null) to each PR of `queues`: what the owner handed over ("Finish and merge"). */
const withHandover = (group, queues) => {
  const of = ctx.handoverNow()?.viewOf(group) || {};
  return queues.map((q) => ({ ...q, prs: q.prs.map((x) => ({ ...x, handover: of[x.project + '#' + x.number] || null })) }));
};
/** Gives the merge queues of `group` for the watcher, from the /api/state project list `st`. */
const mergeQueuesOf = (group, st) => {
  let order = [], sprints = [];
  try { order = readMergeOrder(readFileSync(path.join(LEDGER_DIR, group, MERGE_ORDER_FILE), 'utf8')); } catch {}
  try { sprints = ctx.sprintsState(group, st); } catch {}
  return mergeState(groupProjects(group, st), order, sprints);
};

/**
 * Gives the answer of GET /api/ledger for `group`: the group's projects, its ledger file (at most LEDGER_MAX bytes),
 * the chain ticket → plan → step → PR, the open needs-triage issues of its repos (`triage`), the PO questions of the group's tickets (questionsState), and the merge queues of its open PRs (`merge`).
 * Returns null for a bad group or a group that no project has, and { failed: true } when the state build fails.
 * A ledger file that cannot be read gives `error` and an empty `text`, never a failure.
 * With `stale` the projects can come from the last finished state build (groupState): only for the page.
 */
const ledgerState = async (group, { stale = false } = {}) => {
  if (!safeGroup(group)) return null;
  let st;
  try { st = await groupState(group, { stale }); } catch (e) {
    console.error('ledger: cannot build the state:', e);
    return { failed: true };
  }
  const projs = groupProjects(group, st);
  if (!projs.length) return null;
  // the open needs-triage issues of the group's repos, each repo#number once, newest first
  const reg = allProjects();
  const triage = { items: [], errors: [], full: false };
  const seenIssue = new Set(), seenErr = new Set();
  for (const p of projs) {
    const rp = reg.find((x) => x.name === p.name);
    if (!rp) continue;
    const t = triageFor(rp), repo = repoOf(rp.issuesUrl);
    if (t.full) triage.full = true;
    for (const item of t.items) {
      const k = (repo || '').toLowerCase() + '#' + item.number;
      if (seenIssue.has(k)) continue;
      seenIssue.add(k);
      triage.items.push({ project: p.name, repo, ...item });
    }
    if (t.error && !seenErr.has((repo || '').toLowerCase())) {
      seenErr.add((repo || '').toLowerCase());
      triage.errors.push({ project: p.name, error: t.error });
    }
  }
  triage.items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const f = ledgerFile(group);
  try { noteRecover(CONDUCTOR_IO, f); } catch {}
  const ledger = { path: tilde(f), exists: false, text: '', truncated: false };
  const state = fileState(f);
  if (state === 'error') {
    let code = 'unknown';
    try { statSync(f); } catch (e) { code = e.code || code; }
    Object.assign(ledger, { exists: true, error: 'Cannot read the ledger: ' + code });
  } else if (state === 'file') {
    ledger.exists = true;
    let fd;
    try {
      fd = openSync(f, 'r');
      // the size of the open file, not of the path: an editor's save (a new file renamed over it) can come in between
      const size = fstatSync(fd).size;
      const buf = Buffer.alloc(Math.min(size, LEDGER_MAX));
      const n = buf.length ? readSync(fd, buf, 0, buf.length, 0) : 0;
      // the decoder holds back the bytes of a character cut at the limit; a real U+FFFD in the file stays
      ledger.text = new StringDecoder('utf8').write(buf.subarray(0, n));
      ledger.truncated = size > LEDGER_MAX;
    } catch (e) {
      ledger.text = '';
      ledger.error = 'Cannot read the ledger: ' + (e.code || 'unknown');
    } finally {
      if (fd !== undefined) try { closeSync(fd); } catch {}
    }
  }
  const conductor = await conductorState(group);
  // a sprint error must not stop the checklist from loading
  let sprints = [];
  try { sprints = ctx.sprintsState(group, st); } catch (e) { console.log('sprints ' + group + ': ' + redact(String(e.message || e))); }
  return {
    group,
    // bootstrap and upgradeRun: what dash ledger needs to propose dash upgrade (plan 3e D10)
    projects: projs.map((p) => ({ name: p.name, short: p.short, color: p.color, bootstrap: p.bootstrap || '',
      upgradeRun: p.bootstrapRun ? { state: p.bootstrapRun.state || null, pr: p.bootstrapRun.pr?.number ?? null,
        prState: p.bootstrapRun.prState || null } : null })),
    ledger,
    chain: withRunTimes(buildChain(projs, Date.now(), STALE_RUN_MS), projs),
    triage,
    questions: questionsState(group, projs),
    contracts: await jumpCards(projs),
    conductor,
    // the open PRs by repo and target branch, each with its status, and the PR to merge next
    merge: withHandover(group, mergeState(projs, conductor.mergeOrder, sprints)),
    sprints,
  };
};

/**
 * Gives the lead chat slots of the projects `members`: one `{ project, lead, lc }` per slot. Slot `lead` is always
 * there; `lead-2` and `lead-3` only when their state file exists or their chat is live (plan 3f D6).
 * `lc` is the live chat of the slot, or undefined.
 */
/**
 * Tells if the chat `c` works for the state rows: a turn runs, or a background task (agent or shell) of the chat still
 * runs (`bg`, bgTrack). A lead that ended its turn while its background command runs is working, not idle (#381).
 */
const chatBusy = (c) => !!(c && (c.busy || (c.bg && c.bg.size > 0)));

const leadSlots = (members) => members.flatMap((p) => {
  const lp = leadChatProj(p.name);
  return LEAD_SLUGS.flatMap((slug) => {
    const lc = ctx.chats.get('lead:' + p.name + '/' + slug);
    let has = slug === LEAD_SLUG || !!lc;
    if (!has && lp) try { has = existsSync(ctx.chatFile(lp, slug)); } catch {}
    return has ? [{ project: p.name, lead: slug, lc }] : [];
  });
});

/** Gives the open owner message of the conductor of `group` as `{ at, text }`, or null when there is none or the file cannot be read. */
const ownerAsk = (group) => {
  try {
    const x = loadJson(askFile(group), null);
    if (x && typeof x === 'object' && typeof x.text === 'string') return { at: x.at || null, text: x.text };
  } catch {}
  return null;
};

/** The maximum length of the owner message text in groupChats(). */
const ASK_TEXT_MAX = 300;

/**
 * Gives the chat states of `group` for the Chats side view (the `chatsInfo` field of GET /api/state):
 * `{ conductor: { on, live, busy, asks, ask }, leads: [{ project, lead, live, busy, asks }] }`.
 * `ask` is the open owner message with its text cut to 300 characters, or null. `all` is the state of the chat for all
 * groups (`{ live, busy, asks }`), the same in each group; it is missing when that feature is missing.
 * It reads no transcript, no go list and no queue: the 5 s refresh stays small.
 */
const groupChats = (group) => {
  const ch = ctx.chats.get('group:' + group + '/' + CONDUCTOR_SLUG);
  const ask = ownerAsk(group);
  const leads = leadSlots(allProjects().filter((p) => p.group === group))
    .map(({ project, lead, lc }) => ({ project, lead, live: !!lc, busy: chatBusy(lc), asks: !!(lc && lc.waits.size > 0) }));
  return {
    conductor: { on: !!loadConductor(group).on, live: !!ch, busy: chatBusy(ch), asks: !!(ch && ch.waits.size > 0),
      ask: ask ? { at: ask.at, text: ask.text.slice(0, ASK_TEXT_MAX) } : null },
    leads,
    all: ctx.globalChatNow()?.state(),
  };
};

/**
 * Gives the `conductor` field of GET /api/ledger for `group`: the settings (with `maxRounds`), the number of events in
 * the queue and in the `sending` file, the pause, the state of its chat (`live`, `busy`, `asks`), its context
 * (`{ used, max }` or null), the open owner message (`ask`), one `leads` entry per lead chat slot of each project of
 * the group (`lead` always, `lead-2` and `lead-3` once they have a state file or a live chat), and the
 * go records that the watcher has not started (`go`, oldest first, each with the reason it is `held` or null), and the
 * merge order that the conductor saved with dash merge-order (`mergeOrder`, `[{ project, pr }]`, [] when there is none).
 * A file that cannot be read counts as empty: the checklist must still load.
 */
const conductorState = async (group) => {
  const s = loadConductor(group), gp = groupChatProj(group);
  const ch = ctx.chats.get('group:' + group + '/' + CONDUCTOR_SLUG);
  const a = gp ? ctx.loadChat(gp, CONDUCTOR_SLUG) : {};
  let context = null;
  try { context = gp ? chatContext(gp, CONDUCTOR_SLUG, ch, a) : null; } catch {}
  // a queue file that cannot be read (EACCES, EISDIR) counts as empty here: the checklist must still load
  const count = (f) => { try { return readLines(CONDUCTOR_IO, f).length; } catch { return 0; } };
  const ask = ownerAsk(group);
  const members = allProjects().filter((p) => p.group === group);
  const leads = leadSlots(members).map(({ project, lead, lc }) => {
    // the permission cards of the slot for its "asks you" card. `buttons`: Allow / Deny show there only for an
    // ASK_BUTTONS tool (Bash) whose whole command shows unchanged; a file tool, a question or a plan gets Open only
    const waits = lc ? [...lc.waits].map(([id, r]) => {
      const w = waitView(id, r);
      return { id, tool: w.tool, what: w.what, description: w.description, buttons: ASK_BUTTONS.has(r.tool_name) && !!w.what && w.what === waitWhat(r) };
    }) : [];
    return { project, lead, live: !!lc, busy: chatBusy(lc), asks: !!(lc && lc.waits.size > 0), waits };
  });
  const go = [];
  for (const p of members) {
    try { go.push(...await goList(p)); } catch {}
  }
  go.sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return {
    ...s,
    queued: count(conductorQueueFile(group)),
    sending: count(conductorSendingFile(group)),
    paused: !!a.paused, limitUntil: Number.isFinite(a.limitUntil) ? a.limitUntil : null, live: !!ch, busy: chatBusy(ch), asks: !!(ch && ch.waits.size > 0), context,
    ask, leads, go,
    // the Merge rows of "Needs you now" follow it; a file that cannot be read gives []
    mergeOrder: (() => { try { return readMergeOrder(CONDUCTOR_IO.read(path.join(LEDGER_DIR, group, MERGE_ORDER_FILE))); } catch { return []; } })(),
    // the range of the validation rounds picker: the page takes it from here, not from a copy of its own
    rounds: { min: ROUNDS_MIN, max: ROUNDS_MAX },
    // the range of the token limit field (freshAtTokens), for the same reason
    fresh: { min: FRESH_AT_MIN, max: FRESH_AT_MAX },
  };
};

/**
 * Makes the ledger file of `group` from ledgerTemplate() when it is missing (never overwrites), then opens it in VS Code.
 * Returns null for a bad group or a group that no registered project has, { ok: false, output } when the file
 * cannot be written, else { ok: true, path, created }.
 */
const ledgerOpen = (group) => {
  if (!safeGroup(group) || !allProjects().some((p) => p.group === group)) return null;
  const f = ledgerFile(group);
  let created;
  try {
    mkdirSync(path.dirname(f), { recursive: true });
    noteRecover(CONDUCTOR_IO, f);
    writeFileSync(f, ledgerTemplate(group), { flag: 'wx' });
    created = true;
  } catch (e) {
    if (e && e.code === 'EEXIST' && fileState(f) === 'file') created = false;
    else return { ok: false, output: 'Cannot write ' + tilde(f) + ': ' + ((e && e.code) || 'not a file') };
  }
  openFolderInVsCode(f);
  return { ok: true, path: tilde(f), created };
};

/** The longest text of one ledger note. */
const NOTE_MAX = 4000;
/**
 * Adds the note `text` as `- <YYYY-MM-DD HH:MM> <text>` (line ends replaced by spaces) at the end of the `## Notes`
 * section of the ledger of `group` (docs/plans-dashboard.md, "The conductor"). Makes the file from ledgerTemplate()
 * when it is missing, as ledgerOpen() does. When `## Notes` is the last section, it appends the line; else it rewrites
 * the file only when the file did not change since the read. Returns `{ code, body }` of the HTTP answer.
 */
const ledgerNote = (group, text) => {
  if (!safeGroup(group) || !allProjects().some((p) => p.group === group)) return { code: 400, body: { error: 'bad group' } };
  const t = typeof text === 'string' ? text.replace(/[\r\n]+/g, ' ').trim() : '';
  if (!t || t.length > NOTE_MAX) return { code: 400, body: { error: 'bad text' } };
  const f = ledgerFile(group);
  mkdirSync(path.dirname(f), { recursive: true });
  noteRecover(CONDUCTOR_IO, f);
  try { writeFileSync(f, ledgerTemplate(group), { flag: 'wx' }); } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  const line = '- ' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()) + ' ' + t;
  const r = addNote(CONDUCTOR_IO, f, line);
  return r.code === 200 ? { code: 200, body: { ok: true, path: tilde(f) } } : { code: r.code, body: { error: r.error } };
};

/**
 * Gives the chat "project" of the conductor of `group`: the fields the chat code reads, with the group folder as its
 * root and state folder (`isGroup: true`). Returns null for a bad group or a group that no registered project has.
 * It makes no folder: chatMessage() makes the group folder when the chat starts.
 */
const groupChatProj = (group) => {
  if (!safeGroup(group) || !allProjects().some((p) => p.group === group)) return null;
  const d = path.join(LEDGER_DIR, group);
  return { name: 'group:' + group, group, isGroup: true, root: d, plansDir: d + '/no-plans', doneDir: d + '/no-plans',
    stateDir: d, logsDir: d + '/logs', hasPipeline: false, launchers: [] };
};

/**
 * Gives the chat "project" of the lead chat of the registered project `name` (D6): a root chat in the repo root
 * (`isLead: true`, `hasPipeline: false`), with its own state folder `state/<name>/lead/` and a plans folder that
 * holds no plan, so a plan named `lead.md` never mixes with it. Returns null for an unknown project or a project
 * with no group.
 */
const leadChatProj = (name) => {
  const p = safeName(name) ? projByName(String(name)) : null;
  if (!p || !p.group) return null;
  const d = path.join(p.stateDir, 'lead');
  return { name: 'lead:' + p.name, project: p.name, group: p.group, isLead: true, root: p.root, plansDir: d + '/no-plans',
    doneDir: d + '/no-plans', stateDir: d, logsDir: path.join(p.logsDir, 'lead'), hasPipeline: false, launchers: [] };
};

/**
 * Gives the chat of a request `q` that names a group chat (`group`, slug `conductor`), a lead chat (`lead`, a slug of
 * LEAD_SLUGS: `lead`, `lead-2`, `lead-3`) or the chat for all groups (`all` = 1, slug `global`): `{ proj, slug }`. Gives
 * `{ bad: true }` when the chat does not exist, the slug is not one of these or more than one key is given, and null
 * when no key is given (a plan chat). A key counts when it is not null or undefined.
 */
const chatKind = (q) => {
  const g = q.group, l = q.lead, given = [g, l, q.all].filter((x) => x != null).length;
  if (!given) return null;
  if (given > 1) return { bad: true };
  if (q.all != null) {
    const all = ctx.globalChatNow(), proj = (q.all === 1 || q.all === '1') && all && q.slug === all.slug ? all.proj() : null;
    return proj ? { proj, slug: q.slug } : { bad: true };
  }
  const proj = g != null ? groupChatProj(String(g).toLowerCase()) : leadChatProj(String(l));
  const ok = g != null ? q.slug === CONDUCTOR_SLUG : LEAD_SLUGS.includes(q.slug);
  return proj && ok ? { proj, slug: q.slug } : { bad: true };
};


  // the past lead sessions of a group (lead-history.mjs); the chat keys are read at call time
  const leadHistory = makeLeadHistory({ LEAD_SLUGS, allProjects, leadChatProj, projByName, transcriptDirFor: (r) => ctx.transcriptDirFor(r),
    loadChat: (p, s) => ctx.loadChat(p, s), chatFile: (p, s) => ctx.chatFile(p, s), get PROJECT_CHAT() { return ctx.PROJECT_CHAT; } });

  const routes = [
  // the group ledger and the computed chain of one group (docs/plans-dashboard.md, "Groups and the checklist")
  { method: 'GET', path: '/api/ledger', handler: async ({ res, url }) => {
    // group names are stored in lower case: Acme-Product and acme-product are the same group
    const r = await ledgerState((url.searchParams.get('group') || '').toLowerCase(), { stale: staleOk(url) });
    return !r ? json(res, 400, { error: 'bad group' })
      : r.failed ? json(res, 500, { error: 'Cannot build the state. See server.log.' })
      : json(res, 200, r);
  } },
  // ✎ Edit ledger: makes the group's ledger.md once (never overwrites), then opens it in VS Code
  { method: 'POST', path: '/api/ledger/open', handler: async ({ res, b }) => {
    const r = ledgerOpen(String(b.group || '').toLowerCase());
    return r ? json(res, 200, r) : json(res, 400, { error: 'bad group' });
  } },
  // dash note: one line under ## Notes of the group's ledger.md
  { method: 'POST', path: '/api/ledger/note', handler: async ({ res, b }) => {
    const r = ledgerNote(String(b.group || '').toLowerCase(), b.text);
    return json(res, r.code, r.body);
  } },
  // Lead history of the conductor dock: every past lead session of the group, newest first
  { method: 'GET', path: '/api/lead-history', handler: async ({ res, url }) => {
    const group = (url.searchParams.get('group') || '').toLowerCase();
    if (!safeGroup(group) || !allProjects().some((p) => p.group === group)) return json(res, 400, { error: 'bad group' });
    return json(res, 200, { group, sessions: leadHistory.list(group) });
  } },
  // a click on a Lead history row: the session opens as a project chat (a copy on its first message)
  { method: 'POST', path: '/api/lead-history/open', handler: async ({ res, b }) => {
    const r = leadHistory.open(b.project, b.session);
    return json(res, r.code, r.body);
  } },
  ];
  return { routes, ledgerState, mergeQueuesOf, LEDGER_DIR, CONDUCTOR_IO, conductorQueueFile, conductorSendingFile, loadConductor, saveConductor, loadQuestionSettings, saveQuestionSettings, groupProjects, relatedEnv, fileState, groupChatProj, leadChatProj, chatKind, groupChats };
}
