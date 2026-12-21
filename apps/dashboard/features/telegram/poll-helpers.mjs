// The shared fakes of the Telegram bot tests (poll.test.mjs, poll-launch.test.mjs): a fake Telegram server, one central
// folder and one fake ctx with the routes of the Telegram feature (made-up group shop, chat id 42). Not a test file.
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { telegramRoutes, TELEGRAM_NEEDS } from './routes.mjs';
import { cardHtml } from './telegram.mjs';

export const TOKEN = '000000:test-token-0000';
export const SLUG = '20261215-101010-0413-export';
export const OLD = 'This button was used or is too old.';
export const html = (text) => cardHtml({ text });
/** Gives the labels of every button row of the sent message `s`, in order. */
export const keys = (s) => (s.reply_markup?.inline_keyboard || []).flat().map((b) => b.text);
/** Gives the callback data of the button `label` of the sent message `s`, in any row. */
export const dataOf = (s, label) => s.reply_markup.inline_keyboard.flat().find((b) => b.text === label).callback_data;
export const deferred = () => { let release; const promise = new Promise((r) => { release = r; }); return { promise, release }; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const until = async (fn, ms = 4000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await sleep(20); assert.ok(fn(), 'until timed out'); };
export const blocked = (slug) => ({ type: 'run-outcome', slug, outcome: 'failed', previous: 'running', status: 'BLOCKED: x',
  blocked: { kind: 'permission', reason: 'the local API has no export route', next: 'Fix the cause, then Resume.' } });

/**
 * Builds one fake Telegram server, one central folder and one fake ctx with the routes of the Telegram feature.
 * The fake ctx has every TELEGRAM_NEEDS key: recording `launchPlans` (`h.launched`) and `chatAnswer` (`h.chatAnswers`),
 * a fake `gitRaw` whose `show` gives the local plan file (`st.gitHook(args)` can answer first; `h.gits` keeps the
 * calls), and the start guards read from `st` (`roundLog`, `jump`, `sprintHold`, `mergeWait`, `watch`, `queue`, `prBusy`).
 */
export async function harness() {
  const reqs = [];
  // fk.updates: kept, given from the asked offset (as Telegram does); fk.raw: given once, with no offset filter
  const fk = { msgId: 500, updates: [], raw: [], updatesHold: null, updatesStatus: 0, sendHold: null, refuseSend: false, refuseHtml: false, editHold: null, onSend: null };
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      const method = req.url.split('/').pop();
      const b = JSON.parse(body || '{}');
      const entry = { method, body: b };
      reqs.push(entry);
      if (method === 'getUpdates') {
        if (fk.updatesHold) await fk.updatesHold.promise;
        if (fk.updatesStatus) { res.statusCode = fk.updatesStatus; res.end('{"ok":false}'); return; }
        const result = [...fk.updates.filter((u) => u.update_id >= (b.offset || 0)), ...fk.raw.splice(0)];
        res.end(JSON.stringify({ ok: true, result }));
        return;
      }
      if (method === 'sendMessage') {
        entry.id = fk.msgId++;
        if (fk.onSend) fk.onSend(b);
        if (fk.sendHold) await fk.sendHold.promise;
        if (fk.refuseHtml && b.parse_mode === 'HTML') { res.statusCode = 400; res.end('{"ok":false}'); return; }
        if (fk.refuseSend) { res.statusCode = 500; res.end('{"ok":false}'); return; }
        res.end(JSON.stringify({ ok: true, result: { message_id: entry.id } }));
        return;
      }
      if (method === 'editMessageReplyMarkup' && fk.editHold) await fk.editHold.promise;
      res.end('{"ok":true,"result":true}');
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  process.env.DASH_TELEGRAM_API = 'http://127.0.0.1:' + fake.address().port;
  process.env.DASH_TELEGRAM_POLL_MS = '0';
  const central = mkdtempSync(path.join(os.tmpdir(), 'tg-poll-'));
  const cfgFile = path.join(central, 'telegram.json');
  writeFileSync(cfgFile, JSON.stringify({ token: TOKEN, chatId: 42 }));
  const botFile = path.join(central, 'telegram-bot.json');
  const rulesFile = path.join(central, 'telegram-rules.json');
  const project = (name, group) => {
    const root = path.join(central, name);
    mkdirSync(path.join(root, '.plans'), { recursive: true });
    return { name, short: name, root, plansDir: path.join(root, '.plans'), autoRunsDir: path.join(root, '.plans', 'auto-runs'), hasPipeline: true, ...(group ? { group } : {}) };
  };
  const projs = { 'shop-api': project('shop-api', 'shop'), 'blog-api': project('blog-api', 'blog'), 'solo-api': project('solo-api', null) };
  const planFile = path.join(projs['shop-api'].plansDir, SLUG + '.md');
  writeFileSync(planFile, '# Export\n');
  const st = { lock: true, lockSeq: [], owns: true, run: { outcome: 'failed' }, meta: {}, quota: null, resume: { ok: true }, beforeHook: null,
    ledgerText: 'group shop: shop-api', ledgerOpts: [], ledgerFailed: false, chatResult: { ok: true }, live: false, windows: [], failWrite: null,
    // the Launch and ask fakes
    modes: [{ id: 'verify' }, { id: 'pr', default: true }], queueOn: true, queue: [], prBusy: false, watch: {}, roundLog: true, jump: false,
    sprintHold: null, mergeWait: null, gitHook: null, gitIn: { ok: true, out: '' }, launchResult: { code: 200, body: { ok: true } },
    answer: { ok: true }, muted: false };
  const resumes = [], started = [], chatMsgs = [], logs = [], launched = [], chatAnswers = [], gits = [];
  const launches = new Map();
  const chatFiles = new Map();
  const ctx = {
    CENTRAL: central, json: () => {},
    loadJson: (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => {
      if (f === botFile && st.failWrite && st.failWrite(o)) { st.failWrite = null; throw new Error('disk full'); }
      writeFileSync(f, JSON.stringify(o));
    },
    mutedNow: () => st.muted, listPlans: async () => [], STALE_RUN_MS: 1000,
    usageNow: () => ({ usageClaude: () => ({ windows: st.windows }), usageCodex: () => ({ windows: [] }) }),
    sprintsNow: () => ({ active: () => [], mergeWait: () => st.mergeWait }),
    dashUrl: () => 'http://127.0.0.1:4898', selQuery: (p, s) => '?sel=' + encodeURIComponent(p.name + '/' + s),
    ledgerNow: () => ({
      groupChats: () => ({ conductor: { on: true, live: st.live } }),
      groupChatProj: (g) => (g === 'shop' || g === 'blog' ? { name: 'group:' + g } : null),
      ledgerState: async (g) => (st.ledgerFailed ? { failed: true } : g === 'shop' || g === 'blog' ? (st.ledgerDoc || { group: g }) : null),
    }),
    holdsLock: () => (st.lockSeq.length ? st.lockSeq.shift() : st.lock),
    launchNow: () => ({
      resumeRun: async (proj, slug, mode, before) => {
        resumes.push({ proj: proj.name, slug, mode });
        if (st.beforeHook) st.beforeHook();
        const stop = before ? before() : null;
        if (stop) return { busy: 'stop', output: stop };
        if (st.resume.ok) started.push(slug);
        return st.resume;
      },
      RESUME_BUSY: { resume: 'a resume of this plan runs now', live: 'the run is live' },
      quotaHoldNow: () => st.quota,
      launchPlans: async (proj, items, opts) => {
        launched.push({ proj: proj.name, items, opts });
        if (st.launchResult.code === 200) for (const i of items) launches.set(proj.name + '/' + i.slug, { state: 'starting', at: Date.now() });
        return st.launchResult;
      },
      launches,
      readQueue: () => st.queue,
    }),
    chatMessage: async (proj, slug, b) => { chatMsgs.push({ proj, slug, b }); return st.chatResult; },
    chatAnswer: (proj, slug, b) => { chatAnswers.push({ proj: proj.name, slug, b }); return st.answer; },
    conductorNow: () => ({ ownsConductors: () => st.owns, NOT_OWNER: 'not the owner', sprintHold: () => st.sprintHold, hasRoundLog: () => st.roundLog }),
    projByName: (n) => projs[n] || null, allProjects: () => Object.values(projs), safeName: (s) => /^[\w.-]+$/.test(s),
    PR_UPDATE_BUSY: { ok: false, output: 'a PR update of this plan runs now' },
    ledgerText: (d, opts) => { st.ledgerOpts.push(opts); return st.ledgerText; }, CONDUCTOR_SLUG: 'conductor', pipelineRunInfo: () => st.run,
    chats: new Map(), parkedWorking: () => null, loadMeta: () => st.meta,
    ASK_BUTTONS: new Set(['Bash']), pipelineModes: () => st.modes,
    hasMasterMarker: (t) => /^> \*\*Master plan\.\*\*/m.test(t),
    parseWaitsFor: (t) => (/^- \*\*Waits for\*\*:/m.test(t) ? [{ text: 'x' }] : null),
    ownerQuestions: (t) => (/^## Questions for the owner\n+- /m.test(t) ? ['q'] : []),
    poQuestions: (t) => (/^## Questions for the PO\n+- /m.test(t) ? ['q'] : []),
    worktreeOf: (p, s) => path.join(central, 'worktrees', p.name, s), prUpdateHeld: () => st.prBusy,
    chatNow: () => ({ loadChat: (p, s) => chatFiles.get(p.name + '/' + s) || {}, saveChat: (p, s, o) => chatFiles.set(p.name + '/' + s, o) }),
    queueOn: () => st.queueOn, loadWatch: () => st.watch,
    gitRaw: async (root, args, timeout) => {
      gits.push({ root, args, timeout });
      if (st.gitHook) { const r = await st.gitHook(args); if (r) return r; }
      if (args[0] === 'show') {
        const rel = args[1].slice(args[1].indexOf(':') + 1);
        try { return { ok: true, code: 0, out: readFileSync(path.join(root, rel), 'utf8'), err: '' }; } catch { return { ok: false, code: 128, out: '', err: 'x' }; }
      }
      return { ok: true, code: 0, out: '', err: '' };
    },
    gitIn: async () => st.gitIn, jumpPlanTrusted: () => st.jump, planBase: () => null, pipelineBase: () => 'main',
  };
  for (const k of TELEGRAM_NEEDS) assert.ok(k in ctx, k);
  const tg = telegramRoutes(ctx);
  let uid = 1, mid = 900;
  const h = {
    tg, st, fk, reqs, resumes, started, chatMsgs, logs, launched, chatAnswers, gits, launches, chatFiles, ctx, projs, planFile, cfgFile, botFile, rulesFile,
    of: (m) => reqs.filter((r) => r.method === m),
    sends: () => reqs.filter((r) => r.method === 'sendMessage'),
    lastSend: () => h.sends().at(-1),
    answers: () => h.of('answerCallbackQuery').map((r) => r.body.text),
    bot: () => { try { return JSON.parse(readFileSync(botFile, 'utf8')); } catch { return { cards: [], threads: {}, offset: 0 }; } },
    nextId: () => uid,
    tap: (data, msg, { from = 42, chat = 42 } = {}) => {
      const u = { update_id: uid++, callback_query: { id: 'q' + uid, from: { id: from }, data, message: { message_id: msg, chat: { id: chat, type: 'private' } } } };
      fk.updates.push(u);
      return u;
    },
    say: (text, { to, chat = 42 } = {}) => {
      const message = { message_id: mid++, chat: { id: chat, type: 'private' }, from: { id: chat }, text, ...(to != null ? { reply_to_message: { message_id: to } } : {}) };
      const u = { update_id: uid++, message };
      fk.updates.push(u);
      return message;
    },
    /** Sends the run card of `slug` and waits for its record (when it has buttons). Gives `{ body, msg }`. */
    runCard: async (slug = SLUG, proj = projs['shop-api']) => {
      const n = h.sends().length;
      tg.onEvents(proj, [blocked(slug)]);
      await until(() => h.sends().length > n);
      const s = h.sends()[n];
      if (s.body.reply_markup && st.lock) await until(() => h.bot().cards.some((c) => c.msg === s.id));
      return { body: s.body, msg: s.id };
    },
    close: async () => {
      for (const d of [fk.updatesHold, fk.sendHold, fk.editHold]) d?.release();
      st.lock = false;
      await sleep(50);
      delete process.env.DASH_TELEGRAM_API;
      delete process.env.DASH_TELEGRAM_POLL_MS;
      fake.closeAllConnections?.();
      fake.close();
      rmSync(central, { recursive: true, force: true });
    },
  };
  return h;
}

/** Runs `fn` while console.log lines are kept in `lines`. */
export const capture = async (lines, fn) => {
  const orig = console.log;
  console.log = (...a) => { lines.push(a.join(' ')); };
  try { return await fn(); } finally { console.log = orig; }
};
