import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { readRules, checkRule, sameRule, nextId, ruleLine, eventTexts, urgencyLine, quotaTexts, idleText, DEFAULT_RULES } from './rules.mjs';
import { telegramRoutes, TELEGRAM_NEEDS } from './routes.mjs';

const PROJ = { name: 'shop-api', short: 'shop' };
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
  const r = eventTexts(rules, PROJ, [ev], { urgency: (slug) => 'URGENT: x waits for ' + slug });
  assert.deepEqual(r.texts, ['shop · run failed · 0413-export\nReason: tests failed in skill-3-test\nURGENT: x waits for 0413-export']);
  assert.equal(r.changed, false);
  assert.deepEqual(eventTexts(rules, PROJ, [{ ...ev, previous: 'failed' }]).texts, []);
  assert.deepEqual(eventTexts([], PROJ, [ev]).texts, []);
});

test('a run-failed rule sends "run blocked" with the reason and the next step, and nothing for an old or repeat lost run', () => {
  const rules = [{ id: 'r1', kind: 'run-failed' }];
  const blocked = { kind: 'permission', reason: 'permission denied for x; last denied: Bash: git',
    next: 'Add an allow rule for the command or fix its cause, then Resume.' };
  const ev = { type: 'run-outcome', slug: '0413-export', outcome: 'failed', previous: 'running', status: 'BLOCKED: permission denied for x', blocked };
  const [text, ...rest] = eventTexts(rules, PROJ, [ev], { urgency: () => 'Can wait.' }).texts;
  assert.equal(rest.length, 0);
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
    req.on('end', () => { sent.push({ url: req.url, ...JSON.parse(body || '{}') }); res.end('{"ok":true}'); });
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
    tg.onConductorAsk('shop', 'Merge #88 first?');   // r3 removed: no text
    await post({ action: 'send', text: 'free text' });
    await new Promise((r) => setTimeout(r, 200));
    const texts = sent.map((s) => s.text);
    assert.ok(sent.every((s) => s.chat_id === 42 && s.url === '/bot000000:test-token-0000/sendMessage'));
    assert.ok(texts.includes('shop · run failed · 20261215-101010-0413-export\nReason: tests failed\nURGENT: 0415-audit waits for it; its ticket is in the active sprint dec-w3.'), texts.join('|'));
    assert.ok(texts.some((t) => t.startsWith('shop · PR #88 opened · Export CSV')));
    assert.ok(texts.some((t) => /^Claude 5-hour usage 85% \(alert at 80%\)/.test(t)));
    assert.ok(texts.includes('free text'));
    assert.ok(!texts.some((t) => t.includes('conductor asks you')));
    assert.equal(texts.length, 4, texts.join(' | '));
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
    assert.equal(sent.at(-1).text, 'shop · run failed · 20261215-101010-0415-audit');
  } finally {
    delete process.env.DASH_TELEGRAM_API;
    fake.close();
    rmSync(central, { recursive: true, force: true });
  }
});
