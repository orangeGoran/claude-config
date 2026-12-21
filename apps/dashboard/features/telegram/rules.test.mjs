import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { readRules, checkRule, sameRule, nextId, ruleLine, eventTexts, urgencyLine, quotaTexts, idleText, DEFAULT_RULES } from './rules.mjs';
import { telegramRoutes, TELEGRAM_NEEDS } from './routes.mjs';

const PROJ = { name: 'shop-api', short: 'shop' };
// the needs of the two-way bot: holdsLock is false, so no poll runs and no card is recorded in these tests
const BOT_NEEDS = () => ({
  holdsLock: () => false, launchNow: () => ({ resumeRun: async () => ({ ok: true }), RESUME_BUSY: {}, quotaHoldNow: () => null }),
  chatMessage: async () => ({ ok: true }), conductorNow: () => ({ ownsConductors: () => true, NOT_OWNER: 'not the owner' }),
  projByName: () => null, allProjects: () => [], safeName: () => true, PR_UPDATE_BUSY: { ok: false, output: 'busy' },
  ledgerText: () => '', CONDUCTOR_SLUG: 'conductor', pipelineRunInfo: () => null, chats: new Map(), parkedWorking: () => null, loadMeta: () => ({}),
  // the Launch and ask needs: no project, so no Launch button and no ask card in these tests
  ASK_BUTTONS: new Set(['Bash']), pipelineModes: () => [], hasMasterMarker: () => false, parseWaitsFor: () => null, ownerQuestions: () => [],
  poQuestions: () => [], worktreeOf: () => '', prUpdateHeld: () => false, chatNow: () => ({ loadChat: () => ({}), saveChat: () => {} }),
  queueOn: () => false, loadWatch: () => ({}), gitRaw: async () => ({ ok: false, code: 1, out: '', err: '' }), gitIn: async () => ({ ok: false, out: '' }),
  jumpPlanTrusted: () => false, planBase: () => null, pipelineBase: () => 'main', chatAnswer: () => ({ ok: false, output: 'gone' }),
});
let messageId = 500;
const okAnswer = () => '{"ok":true,"result":{"message_id":' + (messageId++) + '}}';
const opened = (n, slug, title = 'Title ' + n) => ({ type: 'pr-opened', number: n, title, url: 'https://github.test/pr/' + n, branch: 'auto/' + slug });

test('readRules gives the default rules for a missing file, and keeps an empty list the owner saved', () => {
  assert.deepEqual(readRules(null).rules, DEFAULT_RULES);
  assert.deepEqual(readRules({ rules: [] }).rules, []);
  assert.deepEqual(readRules({ rules: [{ id: 'r1', kind: 'nonsense' }, { id: 'r2', kind: 'idle', minutes: 5 }] }).rules, [{ id: 'r2', kind: 'idle', minutes: 5 }]);
});

test('checkRule accepts each kind and refuses bad input', () => {
  assert.deepEqual(checkRule({ kind: 'plan-done', plans: ['0412-login', '0412-login.md', 'x'] }).rule, { kind: 'plan-done', plans: ['0412-login', 'x'], merged: false, done: [], by: 'you' });
  assert.deepEqual(checkRule({ kind: 'quota', at: [90, 60, 80], engine: 'codex', by: 'Shop' }).rule, { kind: 'quota', at: [60, 80, 90], engine: 'codex', by: 'shop' });
  assert.deepEqual(checkRule({ kind: 'idle' }).rule, { kind: 'idle', minutes: 15, by: 'you' });
  assert.deepEqual(checkRule({ kind: 'run-failed' }).rule, { kind: 'run-failed', by: 'you' });
  assert.ok(checkRule({ kind: 'run-failed', by: '../x' }).error);
  for (const bad of [{ kind: 'x' }, { kind: 'plan-done', plans: [] }, { kind: 'plan-done', plans: ['../etc'] }, { kind: 'quota', at: [0] },
    { kind: 'quota', at: [50], engine: 'gpt' }, { kind: 'quota', at: [1.5] }, { kind: 'idle', minutes: 2 }]) assert.ok(checkRule(bad).error, JSON.stringify(bad));
});

test('nextId and ruleLine', () => {
  assert.equal(nextId([]), 'r1');
  assert.equal(nextId([{ id: 'r2' }, { id: 'r7' }]), 'r8');
  assert.equal(ruleLine({ id: 'r4', kind: 'plan-done', plans: ['a', 'b'], merged: true, done: ['a'], by: 'shop' }), 'r4 plan-done a b --merged (1 of 2 done) · by shop');
  assert.equal(ruleLine({ id: 'r2', kind: 'quota', at: [80, 90] }), 'r2 quota 80 90 · by you');
});

test('sameRule: the same kind and values, whoever added it; a plan-done rule of another group is another rule', () => {
  assert.ok(sameRule({ id: 'r1', kind: 'run-failed', by: 'you' }, { kind: 'run-failed', by: 'shop' }));
  assert.ok(sameRule({ kind: 'quota', at: [80, 90], by: 'you' }, { kind: 'quota', at: [80, 90], by: 'shop' }));
  assert.ok(!sameRule({ kind: 'quota', at: [80, 90] }, { kind: 'quota', at: [80, 90], engine: 'codex' }));
  assert.ok(sameRule({ kind: 'plan-done', plans: ['b', 'a'], merged: false, done: ['a'], by: 'shop' }, { kind: 'plan-done', plans: ['a', 'b'], merged: false, by: 'shop' }));
  assert.ok(!sameRule({ kind: 'plan-done', plans: ['a'], by: 'shop' }, { kind: 'plan-done', plans: ['a'], by: 'blog' }));
});

test('a plan-done rule of a conductor counts only the PRs of its own group', () => {
  const rules = [{ id: 'r4', kind: 'plan-done', plans: ['0412-login'], merged: false, done: [], by: 'shop' }];
  assert.deepEqual(eventTexts(rules, { ...PROJ, group: 'blog' }, [opened(87, '0412-login')]).texts, []);
  assert.equal(eventTexts(rules, { ...PROJ, group: 'shop' }, [opened(87, '0412-login')]).texts.length, 1);
});

test('a plan-done rule sends one text per plan PR, counts the plans, and leaves when all are done', () => {
  const rules = [{ id: 'r4', kind: 'plan-done', plans: ['0412-login', '0413-export'], merged: false, done: [] }];
  const one = eventTexts(rules, PROJ, [opened(87, '20261215-101010-0412-login', 'Login page'), opened(90, '20261215-101010-other')]);
  assert.deepEqual(one.texts, ['shop · PR #87 opened · Login page\n1 of 2 done\nhttps://github.test/pr/87']);
  // the card has the PR address as its link, not as a line
  assert.deepEqual(one.cards, [{ text: 'shop · PR #87 opened · Login page\n1 of 2 done', link: 'https://github.test/pr/87', slug: '20261215-101010-0412-login', run: false }]);
  assert.equal(one.changed, true);
  assert.deepEqual(one.rules[0].done, ['0412-login']);
  // the same PR again (a second event) sends nothing
  assert.deepEqual(eventTexts(one.rules, PROJ, [opened(87, '20261215-101010-0412-login')]).texts, []);
  // a merge does not count for an opened rule
  assert.deepEqual(eventTexts(one.rules, PROJ, [{ ...opened(88, '0413-export'), type: 'pr-merged' }]).texts, []);
  const two = eventTexts(one.rules, PROJ, [opened(88, '0413-export', 'Export CSV')]);
  assert.match(two.texts[0], /2 of 2 done: all plans of this rule are done\./);
  assert.deepEqual(two.rules, []);
});

test('a run-failed rule sends the reason and the urgency once per failure', () => {
  const rules = [{ id: 'r1', kind: 'run-failed' }];
  const ev = { type: 'run-outcome', slug: '0413-export', outcome: 'failed', previous: 'running', status: 'tests failed in skill-3-test' };
  const r = eventTexts(rules, PROJ, [ev], { urgency: (slug) => 'URGENT: x waits for ' + slug, link: (slug) => 'http://h.test/?sel=' + slug });
  assert.deepEqual(r.texts, ['shop · run failed · 0413-export\nReason: tests failed in skill-3-test\nURGENT: x waits for 0413-export']);
  assert.deepEqual(r.cards, [{ text: r.texts[0], link: 'http://h.test/?sel=0413-export', slug: '0413-export', run: true }]);
  assert.equal(r.changed, false);
  // no options object, or only a link: no urgency line and no error
  assert.deepEqual(eventTexts(rules, PROJ, [ev]).texts, ['shop · run failed · 0413-export\nReason: tests failed in skill-3-test']);
  assert.equal(eventTexts(rules, PROJ, [ev]).cards[0].link, null);
  const onlyLink = eventTexts(rules, PROJ, [ev], { link: () => 'http://h.test/x' });
  assert.deepEqual(onlyLink.texts, ['shop · run failed · 0413-export\nReason: tests failed in skill-3-test']);
  assert.equal(onlyLink.cards[0].link, 'http://h.test/x');
  assert.deepEqual(eventTexts(rules, PROJ, [{ ...ev, previous: 'failed' }]).texts, []);
  assert.deepEqual(eventTexts([], PROJ, [ev]).texts, []);
});

test('cards follow the order of run and PR texts in the same event batch', () => {
  const rules = [{ id: 'r1', kind: 'run-failed' }, { id: 'r4', kind: 'plan-done', plans: ['0413-export'], merged: false, done: [] }];
  const run = { type: 'run-outcome', slug: '0414-test', outcome: 'failed', previous: 'running', status: 'tests failed' };
  const result = eventTexts(rules, PROJ, [run, opened(88, '0413-export', 'Export CSV')], { link: (slug) => 'http://h.test/' + slug });
  assert.equal(result.texts.length, 2);
  assert.deepEqual(result.cards.map(({ text, link, run: isRun }) => ({ text, link, run: isRun })), [
    { text: result.texts[0], link: 'http://h.test/0414-test', run: true },
    { text: result.texts[1].replace('\nhttps://github.test/pr/88', ''), link: 'https://github.test/pr/88', run: false },
  ]);
});

test('a run-failed rule sends "run blocked" with the reason and the next step, and nothing for an old or repeat lost run', () => {
  const rules = [{ id: 'r1', kind: 'run-failed' }];
  const blocked = { kind: 'permission', reason: 'permission denied for x; last denied: Bash: git',
    next: 'Add an allow rule for the command or fix its cause, then Resume.' };
  const ev = { type: 'run-outcome', slug: '0413-export', outcome: 'failed', previous: 'running', status: 'BLOCKED: permission denied for x', blocked };
  const both = eventTexts(rules, PROJ, [ev], { urgency: () => 'Can wait.', link: (slug) => 'http://h.test/' + slug });
  const [text, ...rest] = both.texts;
  assert.equal(rest.length, 0);
  assert.deepEqual(both.cards, [{ text, link: 'http://h.test/0413-export', slug: '0413-export', run: true }]);
  assert.ok(text.startsWith('shop · run blocked · 0413-export\n'), text);
  assert.match(text, /\nReason: permission denied for x; last denied: Bash: git\n/);
  assert.match(text, /\nNext: Add an allow rule/);
  assert.doesNotMatch(text, /run failed/);
  assert.deepEqual(eventTexts(rules, PROJ, [{ ...ev, blocked: { ...blocked, old: true } }]).texts, [], 'an old lost run');
  assert.deepEqual(eventTexts(rules, PROJ, [{ ...ev, blocked: { ...blocked, repeat: true } }]).texts, [], 'a repeat of the same lost session');
  // a lost run of a new session PID after a failed outcome gives a text, also after a block
  const lostEv = { ...ev, previous: 'failed', previousBlocked: 'lost', status: 'BLOCKED: lost session — the run process (pid 33) is gone; Resume',
    blocked: { kind: 'lost', pid: 33, reason: 'the run process (pid 33) is gone; the report said RUNNING', next: 'Resume the run.' } };
  const [lostText] = eventTexts(rules, PROJ, [lostEv]).texts;
  assert.ok(lostText.startsWith('shop · run blocked · 0413-export\n'), lostText);
  // FAILED to BLOCKED (the saved entry was not blocked) gives a text; a blocked run that stays blocked does not
  const nowTexts = eventTexts(rules, PROJ, [{ ...ev, previous: 'failed' }]).texts;
  assert.equal(nowTexts.length, 1, 'FAILED to BLOCKED gives one text');
  const [nowBlocked] = nowTexts;
  assert.ok(nowBlocked.startsWith('shop · run blocked · 0413-export\n'), nowBlocked);
  assert.deepEqual(eventTexts(rules, PROJ, [{ ...ev, previous: 'failed', previousBlocked: 'permission' }]).texts, [], 'a blocked run that stays blocked');
  const stays = { ...ev, previous: 'failed', status: 'FAILED: lint' };
  delete stays.blocked;
  assert.deepEqual(eventTexts(rules, PROJ, [stays]).texts, [], 'a failed run that stays failed');
  const plain = { ...ev, status: 'FAILED: test' };
  delete plain.blocked;
  assert.deepEqual(eventTexts(rules, PROJ, [plain]).texts, ['shop · run failed · 0413-export\nReason: FAILED: test']);
});

test('urgencyLine names the waiting plans and the active sprint, or says it can wait', () => {
  assert.equal(urgencyLine({ waiting: ['0415-audit'], sprint: 'dec-w3' }), 'URGENT: 0415-audit waits for it; its ticket is in the active sprint dec-w3.');
  assert.equal(urgencyLine({ waiting: ['a', 'b', 'c', 'd'] }), 'URGENT: a, b, c and 1 more wait for it.');
  assert.match(urgencyLine({}), /^Can wait/);
});

test('quota thresholds send once per window period, the highest new one only, and again after a reset', () => {
  const rules = [{ id: 'r2', kind: 'quota', at: [60, 80, 90] }];
  const win = (pct, resetsAt = 5000) => ({ claude: [{ name: 'seven_day', pct, resetsAt }], codex: [] });
  let r = quotaTexts(rules, win(50), {}, 1000);
  assert.deepEqual(r.texts, []);
  r = quotaTexts(rules, win(82), r.state, 1000);
  assert.equal(r.texts.length, 1);
  assert.match(r.texts[0], /^Claude weekly usage 82% \(alert at 80%\)/);
  assert.deepEqual(quotaTexts(rules, win(85), r.state, 1000).texts, [], '60 and 80 are sent');
  r = quotaTexts(rules, win(91), r.state, 1000);
  assert.match(r.texts[0], /alert at 90%/);
  // a reading that moves the reset time by some seconds is the same period
  assert.deepEqual(quotaTexts(rules, win(95, 5000 + 30000), r.state, 1000).texts, []);
  // a new period (a reset time that moved more than 10 minutes) starts again
  r = quotaTexts(rules, win(65, 5000 + 3600000), r.state, 1000);
  assert.match(r.texts[0], /alert at 60%/);
  // an engine rule reads only its engine; a removed rule leaves the state
  assert.deepEqual(quotaTexts([{ id: 'r9', kind: 'quota', at: [10], engine: 'codex' }], win(99), {}, 1000).texts, []);
  assert.deepEqual(quotaTexts([], win(99), r.state, 1000).state, {});
});

test('the idle rule sends once after its minutes with no run, and again only after a run', () => {
  const rules = [{ id: 'r5', kind: 'idle', minutes: 15 }];
  let r = idleText(rules, 0, null, 0);
  assert.equal(r.text, null);
  r = idleText(rules, 0, r.state, 14 * 60000);
  assert.equal(r.text, null);
  r = idleText(rules, 0, r.state, 15 * 60000);
  assert.match(r.text, /Nothing has run for 15 minutes/);
  assert.equal(idleText(rules, 0, r.state, 60 * 60000).text, null);
  r = idleText(rules, 1, r.state, 61 * 60000);
  assert.deepEqual(r.state, { since: null, sent: false });
  assert.deepEqual(idleText([], 0, r.state, 0), { text: null, state: null });
});

// the routes with a fake context and a fake Telegram server: what reaches Telegram, and what the rules file keeps
test('the routes add and remove rules, send rule texts to Telegram, and send nothing without a chat id', async () => {
  const sent = [];
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => { sent.push({ url: req.url, ...JSON.parse(body || '{}') }); res.end(okAnswer()); });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  process.env.DASH_TELEGRAM_API = 'http://127.0.0.1:' + fake.address().port;
  const central = mkdtempSync(path.join(os.tmpdir(), 'tg-routes-'));
  const root = path.join(central, 'repo');
  mkdirSync(path.join(root, '.plans'), { recursive: true });
  writeFileSync(path.join(root, '.plans', '20261215-101010-0415-audit.md'), '# Audit\n- **Waits for**: 20261215-101010-0413-export merged\n');
  writeFileSync(path.join(root, '.plans', '20261215-101010-0413-export.md'), '# Export\n- **Sprint**: dec-w3\n');
  let answer;
  const resetsAt = Date.now() + 3600000;
  const ctx = {
    CENTRAL: central, json: (res, code, body) => { answer = { code, body }; },
    loadJson: (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => writeFileSync(f, JSON.stringify(o)),
    mutedNow: () => false, listPlans: async () => [], STALE_RUN_MS: 1000,
    usageNow: () => ({ usageClaude: () => ({ windows: [{ name: 'five_hour', pct: 85, resetsAt }] }), usageCodex: () => ({ windows: [] }) }),
    sprintsNow: () => ({ active: () => [{ name: 'dec-w3' }] }),
    dashUrl: () => 'http://127.0.0.1:4898', selQuery: (p, s) => '?sel=' + encodeURIComponent(p.name + '/' + s),
    ledgerNow: () => ({ groupChats: () => ({ conductor: { on: true, live: false } }) }),
    ...BOT_NEEDS(),
  };
  for (const k of TELEGRAM_NEEDS) assert.ok(k in ctx, k);
  const tg = telegramRoutes(ctx);
  const post = (b) => tg.routes.find((r) => r.method === 'POST').handler({ res: {}, b }).then(() => answer);
  const get = () => tg.routes.find((r) => r.method === 'GET').handler({ res: {} }).then(() => answer.body);
  const proj = { name: 'shop-api', short: 'shop', root, group: 'shop' };
  const failed = { type: 'run-outcome', slug: '20261215-101010-0413-export', outcome: 'failed', previous: 'running', status: 'tests failed' };
  try {
    // no telegram.json: rules are kept, nothing is sent
    assert.equal((await get()).ready, false);
    tg.onEvents(proj, [failed]);
    assert.deepEqual((await post({ action: 'send', text: 'hi' })).body.ok, false);
    writeFileSync(path.join(central, 'telegram.json'), JSON.stringify({ token: '000000:test-token-0000', chatId: 42 }));
    assert.equal((await get()).ready, true);
    assert.deepEqual((await get()).rules.map((r) => r.line), ['r1 run-failed · by you', 'r2 quota 80 90 · by you', 'r3 conductor-asks · by you']);
    assert.equal((await get()).chatId, 42);

    const added = await post({ action: 'add', rule: { kind: 'plan-done', plans: ['0413-export'] } });
    assert.deepEqual(added.body, { ok: true, line: 'r4 plan-done 0413-export (0 of 1 done) · by you' });
    // an equal rule from a conductor gives the one that exists
    assert.deepEqual((await post({ action: 'add', rule: { kind: 'run-failed', by: 'shop' } })).body, { ok: true, existing: true, line: 'r1 run-failed · by you' });
    // a conductor's rule: the conductor can change it, another conductor cannot, the owner can
    assert.equal((await post({ action: 'add', rule: { kind: 'idle', minutes: 30, by: 'shop' } })).body.line, 'r5 idle 30 · by shop');
    assert.equal((await post({ action: 'update', id: 'r5', by: 'blog', rule: { kind: 'idle', minutes: 40 } })).code, 409);
    assert.equal((await post({ action: 'remove', id: 'r1', by: 'shop' })).code, 409);
    assert.equal((await post({ action: 'update', id: 'r5', by: 'shop', rule: { kind: 'idle', minutes: 40 } })).body.line, 'r5 idle 40 · by shop');
    assert.equal((await post({ action: 'update', id: 'r5', rule: { kind: 'idle', minutes: 45 } })).body.line, 'r5 idle 45 · by shop');
    assert.equal((await post({ action: 'update', id: 'r5', rule: { kind: 'idle', minutes: 1 } })).code, 400);
    assert.equal((await post({ action: 'update', id: 'r99', rule: { kind: 'idle' } })).code, 404);
    assert.equal((await post({ action: 'remove', id: 'r5' })).body.ok, true);
    // a paused rule stays in the list and sends nothing; its plan-done rule keeps its place and comes back on resume
    assert.equal((await post({ action: 'pause', id: 'r1', off: 'yes' })).code, 400);
    assert.equal((await post({ action: 'pause', id: 'r1', by: 'shop', off: true })).code, 409);
    assert.equal((await post({ action: 'pause', id: 'r1', off: true })).body.line, 'r1 run-failed · by you · paused');
    tg.onEvents(proj, [failed]);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(sent.length, 0, 'a paused run-failed rule sends nothing');
    assert.equal((await post({ action: 'pause', id: 'r1', off: false })).body.line, 'r1 run-failed · by you');
    assert.equal((await post({ action: 'add', rule: { kind: 'quota', at: [] } })).code, 400);
    assert.equal((await post({ action: 'remove', id: 'r3' })).body.ok, true);
    assert.equal((await post({ action: 'remove', id: 'r3' })).code, 404);

    tg.onEvents(proj, [failed, opened(88, '20261215-101010-0413-export', 'Export CSV')]);
    await tg.onTick([proj]);
    await tg.onConductorAsk('shop', 'Merge #88 first?');   // r3 removed: no text
    await post({ action: 'send', text: 'free text' });
    await new Promise((r) => setTimeout(r, 200));
    const texts = sent.map((s) => s.text);
    assert.ok(sent.every((s) => s.chat_id === 42 && s.url === '/bot000000:test-token-0000/sendMessage'));
    // the rule cards are HTML: a bold title, bold labels and the Open link of the plan
    assert.ok(texts.includes('<b>shop · run failed · 20261215-101010-0413-export</b>\n<b>Reason:</b> tests failed\n'
      + '<b>URGENT:</b> 0415-audit waits for it; its ticket is in the active sprint dec-w3.\n'
      + '<a href="http://127.0.0.1:4898/open?sel=shop-api%2F20261215-101010-0413-export">Open</a>'), texts.join('|'));
    // the PR card links to its PR and shows no second URL line
    assert.ok(texts.includes('<b>shop · PR #88 opened · Export CSV</b>\n<a href="https://github.test/pr/88">Open</a>'), texts.join('|'));
    assert.ok(texts.some((t) => /^<b>Claude 5-hour usage 85% \(alert at 80%\)/.test(t)));
    assert.ok(sent.filter((s) => s.text !== 'free text').every((s) => s.parse_mode === 'HTML'));
    // the free text of the send action stays plain
    assert.ok(sent.some((s) => s.text === 'free text' && !('parse_mode' in s)));
    assert.ok(!texts.some((t) => t.includes('conductor asks you')));
    assert.equal(texts.length, 4, texts.join(' | '));
    // without the watcher lock: no buttons (no poll reads their taps) and no bot store
    assert.ok(sent.every((s) => !s.reply_markup), 'no buttons without the lock');
    assert.throws(() => readFileSync(path.join(central, 'telegram-bot.json')), /ENOENT/);
    // the done plan-done rule left the file; a second tick sends no quota text again
    assert.deepEqual((await get()).rules.map((r) => r.id), ['r1', 'r2']);
    await tg.onTick([proj]);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(sent.length, 4);
    // short mode: only the first line, and the token and the chat id stay in telegram.json
    assert.equal((await post({ action: 'settings', short: 'yes' })).code, 400);
    assert.equal((await post({ action: 'settings', short: true })).body.ok, true);
    assert.deepEqual(JSON.parse(readFileSync(path.join(central, 'telegram.json'), 'utf8')), { token: '000000:test-token-0000', chatId: 42, short: true });
    assert.equal((await get()).short, true);
    tg.onEvents(proj, [{ ...failed, slug: '20261215-101010-0415-audit' }]);
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(sent.at(-1).text, '<b>shop · run failed · 20261215-101010-0415-audit</b>\n'
      + '<a href="http://127.0.0.1:4898/open?sel=shop-api%2F20261215-101010-0415-audit">Open</a>');
  } finally {
    delete process.env.DASH_TELEGRAM_API;
    fake.close();
    rmSync(central, { recursive: true, force: true });
  }
});

// the hold: a run card of a group with a live conductor waits for the conductor's card (fake ctx, real rules file)
test('the hold: a run card of a group with a live conductor waits for the conductor card, and goes out when it does not come', async () => {
  const sent = [];
  let gate = null, refuseConductor = false;
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      const b = JSON.parse(body || '{}');
      sent.push(b);
      const conductor = String(b.text).startsWith('<b>shop · the conductor asks you');
      if (conductor && gate) await gate.promise;
      if (conductor && refuseConductor) { res.statusCode = 500; res.end('{"ok":false}'); return; }
      res.end(okAnswer());
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  process.env.DASH_TELEGRAM_API = 'http://127.0.0.1:' + fake.address().port;
  const central = mkdtempSync(path.join(os.tmpdir(), 'tg-hold-'));
  writeFileSync(path.join(central, 'telegram.json'), JSON.stringify({ token: '000000:test-token-0000', chatId: 42 }));
  const rulesFile = path.join(central, 'telegram-rules.json');
  const live = { shop: true, blog: true };
  const muted = new Set();
  const off = new Set();
  let listWait = null, answer;
  const deferred = () => { let release; const promise = new Promise((r) => { release = r; }); return { promise, release }; };
  const ctx = {
    CENTRAL: central, json: (res, code, body) => { answer = { code, body }; },
    loadJson: (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } },
    writeJsonFile: (f, o) => writeFileSync(f, JSON.stringify(o)),
    mutedNow: (name) => muted.has(name), STALE_RUN_MS: 1000,
    listPlans: async () => { if (listWait) await listWait.promise; return []; },
    usageNow: () => ({ usageClaude: () => ({ windows: [] }), usageCodex: () => ({ windows: [] }) }),
    sprintsNow: () => ({ active: () => [] }),
    dashUrl: () => 'http://127.0.0.1:4898', selQuery: (p, s) => '?sel=' + encodeURIComponent(p.name + '/' + s),
    ledgerNow: () => ({ groupChats: (g) => ({ conductor: { on: !off.has(g), live: !!live[g] } }) }),
    ...BOT_NEEDS(),
  };
  for (const k of TELEGRAM_NEEDS) assert.ok(k in ctx, k);
  const tg = telegramRoutes(ctx);
  const post = (b) => tg.routes.find((r) => r.method === 'POST').handler({ res: {}, b }).then(() => answer);
  const shop = { name: 'shop-api', short: 'shop', root: central, group: 'shop' };
  const shopWeb = { name: 'shop-web', root: central, group: 'shop' };
  const blog = { name: 'blog-web', short: 'blog', root: central, group: 'blog' };
  const blocked = (slug, reason = 'the local API has no export route') => ({ type: 'run-outcome', slug, outcome: 'failed', previous: 'running',
    status: 'BLOCKED: x', blocked: { kind: 'permission', reason, next: 'Fix the cause, then Resume.' } });
  const held = () => { try { return JSON.parse(readFileSync(rulesFile, 'utf8')).state.held || []; } catch { return []; } };
  const editHeld = (fn) => { const f = JSON.parse(readFileSync(rulesFile, 'utf8')); f.state.held = fn(f.state.held); writeFileSync(rulesFile, JSON.stringify(f)); };
  const runSent = () => sent.filter((s) => /run (blocked|failed)/.test(s.text));
  const askSent = () => sent.filter((s) => s.text.includes('the conductor asks you'));
  const quiet = () => new Promise((r) => setTimeout(r, 150));
  const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await new Promise((r) => setTimeout(r, 20)); assert.ok(fn(), 'until timed out'); };
  const hold = (ms) => { process.env.DASH_TELEGRAM_HOLD_MS = String(ms); };
  const reset = async () => { await quiet(); rmSync(rulesFile, { force: true }); sent.length = 0; hold(0); };
  try {
    // (a) conductor live: the run card waits; the conductor's message sends one card and ends the hold
    await reset();
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await quiet();
    assert.equal(sent.length, 0, '(a) the run card waits');
    assert.equal(held().length, 1);
    assert.deepEqual(Object.keys(held()[0]).sort(), ['at', 'group', 'id', 'link', 'project', 'slug', 'text']);
    await tg.onConductorAsk('shop', '**Blocked run:** 0413-export');
    await quiet();
    assert.equal(sent.length, 1, '(a) one card');
    assert.match(sent[0].text, /<b>Blocked run:<\/b> 0413-export/);
    assert.match(sent[0].text, /\?checklist=shop">Open<\/a>$/);
    assert.deepEqual(held(), []);

    // The conductor card keeps text beyond the old 600-character limit and redacts secrets there.
    await reset();
    await tg.onConductorAsk('shop', 'a'.repeat(700) + ' token=sk-test-0000');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].text, '<b>shop · the conductor asks you</b>\n' + 'a'.repeat(700)
      + ' token=[redacted]\n<a href="http://127.0.0.1:4898/open?checklist=shop">Open</a>');

    // A missing setup leaves the hold untouched. A dependency error resolves instead of rejecting.
    await reset();
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    const setupFile = path.join(central, 'telegram.json');
    rmSync(setupFile);
    await assert.doesNotReject(tg.onConductorAsk('shop', 'x'));
    assert.equal(held().length, 1);
    assert.ok(!('sending' in held()[0]));
    assert.equal(sent.length, 0);
    writeFileSync(setupFile, JSON.stringify({ token: '000000:test-token-0000', chatId: 42 }));
    const dashUrl = ctx.dashUrl;
    ctx.dashUrl = () => { throw new Error('test error'); };
    try { await assert.doesNotReject(tg.onConductorAsk('shop', 'x')); } finally { ctx.dashUrl = dashUrl; }
    assert.equal(held().length, 1);
    assert.equal(typeof held()[0].sending, 'number');
    assert.equal(sent.length, 0);

    // Short mode sends the title and checklist link and still ends the hold.
    await reset();
    writeFileSync(setupFile, JSON.stringify({ token: '000000:test-token-0000', chatId: 42, short: true }));
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await tg.onConductorAsk('shop', 'The full message');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].text, '<b>shop · the conductor asks you</b>\n<a href="http://127.0.0.1:4898/open?checklist=shop">Open</a>');
    assert.deepEqual(held(), []);
    writeFileSync(setupFile, JSON.stringify({ token: '000000:test-token-0000', chatId: 42 }));

    // (b) no conductor message: the run card goes out at the first tick after the hold time, once
    await reset();
    hold(3600000);
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await tg.onTick([]);
    await quiet();
    assert.equal(sent.length, 0, '(b) not before the hold time');
    hold(0);
    await tg.onTick([]);
    await until(() => sent.length === 1);
    assert.match(sent[0].text, /^<b>shop · run blocked · 20261215-101010-0413-export<\/b>/);
    assert.match(sent[0].text, /\?sel=shop-api%2F20261215-101010-0413-export">Open<\/a>$/);
    await tg.onTick([]);
    await quiet();
    assert.equal(sent.length, 1, '(b) a second tick sends nothing');

    // (c) conductor not live: the run card goes out at once
    await reset();
    live.shop = false;
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await until(() => sent.length === 1);
    assert.deepEqual(held(), []);
    live.shop = true;

    // (d) conductor-asks paused: the run card goes out at once
    await reset();
    assert.equal((await post({ action: 'pause', id: 'r3', off: true })).body.ok, true);
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await until(() => sent.length === 1);
    assert.deepEqual(held(), []);

    // (e) a changed open message sends nothing with no held card, and the card with a held card of the group
    await reset();
    await tg.onConductorAsk('shop', 'still waiting', { open: true });
    await quiet();
    assert.equal(sent.length, 0, '(e) open, nothing held');
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await tg.onConductorAsk('shop', 'Blocked run: 0413-export', { open: true });
    await quiet();
    assert.equal(sent.length, 1);
    assert.equal(askSent().length, 1);
    assert.deepEqual(held(), []);

    // (f) the hold is per group: shop's conductor message leaves blog's held card
    await reset();
    tg.onEvents(blog, [blocked('20261215-101010-0420-feed')]);
    await tg.onConductorAsk('shop', 'Merge #88 first?');
    await quiet();
    assert.equal(sent.length, 1);
    assert.equal(askSent().length, 1);
    assert.deepEqual(held().map((e) => e.group), ['blog']);

    // (g) conductor-asks paused after the hold: the conductor message sends nothing and keeps the entry; the tick sends it
    await reset();
    hold(3600000);
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await post({ action: 'pause', id: 'r3', off: true });
    await tg.onConductorAsk('shop', 'x');
    await quiet();
    assert.equal(sent.length, 0, '(g) nothing sent');
    assert.equal(held().length, 1);
    await tg.onTick([]);
    await until(() => runSent().length === 1);
    assert.deepEqual(held(), []);

    // (h) a muted project sends no run blocked and no run failed card
    await reset();
    muted.add('shop-api');
    live.shop = false;
    const failedEv = { type: 'run-outcome', slug: '20261215-101010-0414-x', outcome: 'failed', previous: 'running', status: 'FAILED: test' };
    tg.onEvents(shop, [blocked('20261215-101010-0413-export'), failedEv]);
    await quiet();
    assert.equal(sent.length, 0, '(h) muted');
    assert.deepEqual(held(), []);
    muted.delete('shop-api');
    live.shop = true;

    // (i) 21 held cards: the oldest goes out at once and 20 stay
    await reset();
    hold(3600000);
    for (let i = 1; i <= 21; i++) tg.onEvents(shop, [blocked('20261215-101010-' + String(i).padStart(4, '0') + '-x')]);
    await until(() => sent.length === 1);
    assert.match(sent[0].text, /20261215-101010-0001-x/);
    assert.equal(held().length, 20);

    // (j) a tick keeps a rule and a held entry that changed during its await
    await reset();
    hold(3600000);
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await post({ action: 'add', rule: { kind: 'idle', minutes: 5 } });
    listWait = deferred();
    const tick = tg.onTick([shop]);
    await tg.onConductorAsk('shop', 'Blocked run: 0413-export');
    assert.equal((await post({ action: 'add', rule: { kind: 'plan-done', plans: ['0499-other'] } })).body.ok, true);
    listWait.release();
    await tick;
    listWait = null;
    const file = JSON.parse(readFileSync(rulesFile, 'utf8'));
    assert.deepEqual(file.state.held, [], '(j) the held entry stays removed');
    assert.ok(file.state.idle && file.state.idle.since != null, '(j) the tick saved its idle state');
    assert.ok(file.rules.some((r) => r.kind === 'plan-done'), '(j) the new rule stays');
    hold(0);
    await tg.onTick([]);
    await quiet();
    assert.equal(runSent().length, 0, '(j) no run card');

    // (k) a refused conductor card sends the held run card at once; for a muted project it sends none
    await reset();
    refuseConductor = true;
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await tg.onConductorAsk('shop', 'Blocked run: 0413-export');
    await until(() => runSent().length === 1);
    assert.deepEqual(held(), []);
    await reset();
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    muted.add('shop-api');
    await tg.onConductorAsk('shop', 'Blocked run: 0413-export');
    await quiet();
    assert.equal(runSent().length, 0, '(k) muted: no run card');
    assert.deepEqual(held(), []);
    muted.delete('shop-api');
    refuseConductor = false;

    // (l) the conductor stops: the held card goes out at the next tick, before its hold time
    await reset();
    hold(3600000);
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    live.shop = false;
    await tg.onTick([]);
    await until(() => runSent().length === 1);
    live.shop = true;

    // (m) a fresh sending mark: no tick releases it, no second conductor message takes it; a 61 s old mark is released
    await reset();
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    editHeld((h) => h.map((e) => ({ ...e, sending: Date.now() })));
    await tg.onTick([]);
    await tg.onConductorAsk('shop', 'x');
    await quiet();
    assert.equal(runSent().length, 0, '(m) a fresh mark holds');
    assert.equal(held().length, 1);
    editHeld((h) => h.map((e) => ({ ...e, sending: Date.now() - 61000 })));
    await tg.onTick([]);
    await until(() => runSent().length === 1);
    assert.deepEqual(held(), []);

    // (n) a run card hides secrets in the sent card and in state.held
    await reset();
    const secret = 'token=sk-test-0000 at https://x.test/a?key=1';
    tg.onEvents(shop, [blocked('20261215-101010-0413-export', secret)]);
    assert.doesNotMatch(JSON.stringify(held()), /sk-test-0000|key=1/);
    assert.match(held()[0].text, /token=\[redacted\]/);
    live.shop = false;
    tg.onEvents(shop, [{ type: 'run-outcome', slug: '20261215-101010-0414-x', outcome: 'failed', previous: 'running', status: 'FAILED: ' + secret }]);
    await tg.onTick([]);
    await until(() => runSent().length === 2);
    for (const s of runSent()) assert.doesNotMatch(s.text, /sk-test-0000|key=1/);
    live.shop = true;

    // (o) the overflow drops the oldest entry when its project is muted now
    await reset();
    hold(3600000);
    tg.onEvents(shopWeb, [blocked('20261215-101010-0001-web')]);
    muted.add('shop-web');
    for (let i = 2; i <= 21; i++) tg.onEvents(shop, [blocked('20261215-101010-' + String(i).padStart(4, '0') + '-x')]);
    await quiet();
    assert.equal(sent.length, 0, '(o) the muted oldest is dropped');
    assert.equal(held().length, 20);
    assert.ok(!held().some((e) => e.project === 'shop-web'));
    muted.delete('shop-web');

    // (p) a card held while the conductor card is on its way stays held
    await reset();
    hold(3600000);
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    gate = deferred();
    const ask = tg.onConductorAsk('shop', 'Blocked run: 0413-export');
    await until(() => askSent().length === 1);
    tg.onEvents(shop, [blocked('20261215-101010-0414-other')]);
    gate.release();
    await ask;
    gate = null;
    assert.equal(held().length, 1);
    assert.match(held()[0].text, /0414-other/);
    assert.ok(!('sending' in held()[0]));

    // (q) a tick releases a stale mark during the send; the refusal after it sends no second run card
    await reset();
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    refuseConductor = true;
    gate = deferred();
    const ask2 = tg.onConductorAsk('shop', 'Blocked run: 0413-export');
    await until(() => askSent().length === 1);
    editHeld((h) => h.map((e) => ({ ...e, sending: Date.now() - 61000 })));
    await tg.onTick([]);
    await until(() => runSent().length === 1);
    gate.release();
    await ask2;
    gate = null;
    refuseConductor = false;
    await quiet();
    assert.equal(runSent().length, 1, '(q) no second run card');
    assert.deepEqual(held(), []);

    // (r) the overflow skips an entry with a fresh sending mark
    await reset();
    hold(3600000);
    for (let i = 1; i <= 20; i++) tg.onEvents(shop, [blocked('20261215-101010-' + String(i).padStart(4, '0') + '-x')]);
    editHeld((h) => h.map((e, i) => (i === 0 ? { ...e, sending: Date.now() } : e)));
    tg.onEvents(shop, [blocked('20261215-101010-0021-x')]);
    await until(() => sent.length === 1);
    assert.match(sent[0].text, /20261215-101010-0002-x/);
    assert.equal(held().length, 20);
    assert.match(held()[0].text, /20261215-101010-0001-x/);

    // (s) a due held card of a project that is muted now is dropped at the tick, not sent
    await reset();
    hold(3600000);
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    assert.equal(held().length, 1);
    muted.add('shop-api');
    hold(0);
    await tg.onTick([]);
    await quiet();
    assert.equal(runSent().length, 0, '(s) muted: no run card');
    assert.deepEqual(held(), []);
    muted.delete('shop-api');

    // (t) with no DASH_TELEGRAM_HOLD_MS the hold time is 10 minutes
    await reset();
    delete process.env.DASH_TELEGRAM_HOLD_MS;
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    editHeld((h) => h.map((e) => ({ ...e, at: Date.now() - 9 * 60000 })));
    await tg.onTick([]);
    await quiet();
    assert.equal(runSent().length, 0, '(t) not after 9 minutes');
    editHeld((h) => h.map((e) => ({ ...e, at: Date.now() - 11 * 60000 })));
    await tg.onTick([]);
    await until(() => runSent().length === 1);
    assert.deepEqual(held(), []);

    // (u) a conductor that is live but off holds nothing: the run card goes out at once
    await reset();
    off.add('shop');
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    await until(() => runSent().length === 1);
    assert.deepEqual(held(), []);
    off.delete('shop');

    // (v) a refusal acts only on entries with its own sending mark: a second ask took the entry again
    await reset();
    hold(3600000);
    tg.onEvents(shop, [blocked('20261215-101010-0413-export')]);
    refuseConductor = true;
    const g1 = deferred();
    gate = g1;
    const ask3 = tg.onConductorAsk('shop', 'Blocked run: 0413-export');
    await until(() => askSent().length === 1);
    editHeld((h) => h.map((e) => ({ ...e, sending: Date.now() - 61000 })));
    gate = deferred();
    const ask4 = tg.onConductorAsk('shop', 'Blocked run: 0413-export');
    await until(() => askSent().length === 2);
    const mark2 = held()[0].sending;
    assert.ok(Date.now() - mark2 < 60000, '(v) the second ask marked the entry');
    g1.release();
    await ask3;
    await quiet();
    assert.equal(runSent().length, 0, '(v) the first refusal sends no run card');
    assert.equal(held().length, 1);
    assert.equal(held()[0].sending, mark2);
    gate.release();
    await ask4;
    gate = null;
    refuseConductor = false;
    await until(() => runSent().length === 1);
    assert.deepEqual(held(), []);
  } finally {
    delete process.env.DASH_TELEGRAM_API;
    delete process.env.DASH_TELEGRAM_HOLD_MS;
    gate?.release();
    listWait?.release();
    fake.close();
    rmSync(central, { recursive: true, force: true });
  }
});
