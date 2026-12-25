import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { planHash } from '../../core/failed-start.mjs';
import { TOKEN, OLD, html, keys, dataOf, deferred, sleep, until, harness } from './poll-helpers.mjs';

// The Launch button of a conductor card and the Allow / Deny ask card, with the fake ctx and the fake Telegram server
// of poll-helpers.mjs (made-up group shop, chat id 42). launchPlans and chatAnswer are recording fakes here.

const R = '20261220-101010-0420-refunds';
const LBL = 'Launch 0420-refunds';
const LINE = 'The plan is already in the launch line or starting.';

const run = async (fn) => { const h = await harness(); try { await fn(h); } finally { await h.close(); } };
const plan = (h, slug = R, text = '# Refunds\n', proj = 'shop-api') => writeFileSync(path.join(h.projs[proj].plansDir, slug + '.md'), text);
/** Sends one conductor card of the group shop and gives its sent request (`body`, `id`). */
const card = async (h, text = R + ' is READY. Launch it?') => {
  const n = h.sends().length;
  await h.tg.onConductorAsk('shop', text);
  assert.equal(h.sends().length, n + 1, 'one conductor card');
  return h.sends()[n];
};
const tap = async (h, s, label) => { h.tap(dataOf(s.body, label), s.id); await h.tg.pollOnce(); };
const rules = (h) => JSON.parse(readFileSync(h.rulesFile, 'utf8'));

test('Launch: a conductor card that names a ready plan has a Launch row and Status; a tap starts it with the default mode', async () => {
  await run(async (h) => {
    plan(h);
    const s = await card(h);
    assert.deepEqual(keys(s.body), [LBL, 'Status']);
    assert.equal(s.body.reply_markup.inline_keyboard.length, 2, 'the Launch button has its own row');
    await tap(h, s, LBL);
    assert.deepEqual(h.launched, [{ proj: 'shop-api', items: [{ slug: R, mode: 'pr' }], opts: undefined }]);
    assert.deepEqual(h.answers(), ['Launch: in the launch line']);
    assert.deepEqual(keys(h.of('editMessageReplyMarkup').at(-1).body), ['Status'], 'the Launch button is gone');
    assert.equal(h.lastSend().body.text, html('Launch 0420-refunds: Launch: in the launch line'));
    assert.equal(h.lastSend().body.reply_parameters.message_id, s.id);
    // Launch twice: the same button again starts nothing
    await tap(h, s, LBL);
    assert.equal(h.launched.length, 1);
    assert.equal(h.answers().at(-1), OLD);
  });
  await run(async (h) => {
    // the launch line off: the plan starts at once
    h.st.queueOn = false;
    plan(h);
    const s = await card(h);
    await tap(h, s, LBL);
    assert.deepEqual(h.answers(), ['Launch: started']);
  });
  await run(async (h) => {
    h.st.modes = [{ id: 'verify' }, { id: 'pr' }];
    plan(h);
    await tap(h, await card(h), LBL);
    assert.deepEqual(h.launched[0].items, [{ slug: R, mode: 'verify' }], 'the first mode is the fallback');
  });
});

test('Launch and a working chat of the plan: refused with the launch line off (the launcher ends the chat), in line with it on', async () => {
  await run(async (h) => {
    h.st.queueOn = false;
    plan(h);
    const s = await card(h);
    h.ctx.chats.set('shop-api/' + R, { busy: true, waits: new Map(), bg: new Set() });
    await tap(h, s, LBL);
    assert.equal(h.launched.length, 0, 'no launchPlans');
    assert.deepEqual(h.answers(), ['The plan\'s chat is working: try again later.']);
  });
  await run(async (h) => {
    plan(h);
    const s = await card(h);
    h.ctx.chats.set('shop-api/' + R, { busy: true, waits: new Map(), bg: new Set() });
    await tap(h, s, LBL);
    assert.equal(h.launched.length, 1, 'the line waits for the chat');
    assert.deepEqual(h.answers(), ['Launch: in the launch line']);
  });
});

test('Launch refused at the tap: each start guard answers with its text and launchPlans is not called', async () => {
  const failed = (hash) => ({ launched: { [R]: { state: 'failed', at: 1000, hash } } });
  const cases = [
    ['hold', (h) => { h.st.meta = { [R]: { hold: true } }; }, 'Held by you: press ▶ Release first.'],
    ['parked', (h) => { h.st.meta = { [R]: { status: 'parked' } }; }, 'The plan is parked.'],
    ['proposed', (h) => { h.st.meta = { [R]: { status: 'proposed' } }; }, 'The plan is proposed.'],
    ['PR update', (h) => { h.st.prBusy = true; }, 'a PR update of this plan runs now'],
    ['parent plan', (h) => plan(h, R, '> **Master plan.**\n'), 'A parent plan is never launched: launch its child plans.'],
    ['local PO question', (h) => plan(h, R, '# Refunds\n\n## Questions for the PO\n\n- Which option?\n'), 'The plan waits for the PO.'],
    ['existing run', (h) => { mkdirSync(h.projs['shop-api'].autoRunsDir, { recursive: true });
      writeFileSync(path.join(h.projs['shop-api'].autoRunsDir, R + '.md'), '# Run\n'); }, 'The plan has a run already.'],
    ['no validation log', (h) => { h.st.roundLog = false; }, 'Validate the plan first.'],
    ['sprint hold', (h) => { h.st.sprintHold = 'the plan has no Sprint line'; }, 'Sprint hold: the plan has no Sprint line.'],
    ['merge wait', (h) => { h.st.mergeWait = 'main is not merged into sprint/s1'; }, 'Merge wait: main is not merged into sprint/s1.'],
    ['usage hold', (h) => { h.st.quota = { reason: 'the 5-hour usage is 91%' }; }, 'The Claude usage hold is on: the 5-hour usage is 91%.'],
    ['in the launch line', (h) => { h.st.queue = [{ project: 'shop-api', slug: R }]; }, LINE],
    ['starting', (h) => { h.launches.set('shop-api/' + R, { state: 'starting', at: Date.now() }); }, LINE],
    ['pending watcher start', (h) => { h.st.watch = { launched: { [R]: { state: 'pending', at: 1000 } } }; }, 'The watcher started this plan already (pending).'],
    ['failed start, plan not changed', (h) => { h.st.watch = failed(planHash('# Refunds\n')); },
      'The watcher start of this plan failed and the plan did not change since: launch it in the dashboard.'],
    ['not on origin', (h) => { h.st.gitHook = (a) => (a[0] === 'show' ? { ok: false, code: 128, out: '', err: 'x' } : null); },
      'The plan is not readable on origin/main: push it first, or try again.'],
    ['origin read times out', (h) => { h.st.gitHook = (a) => (a[0] === 'show' ? { ok: false, code: null, out: '', err: '' } : null); },
      'The plan is not readable on origin/main: push it first, or try again.'],
    ['origin differs', (h) => { h.st.gitHook = (a) => (a[0] === 'show' ? { ok: true, code: 0, out: '# Other\n', err: '' } : null); },
      'The plan on origin/main differs from your local copy: push it first.'],
    ['PO questions in the origin copy', (h) => { let n = 0; h.ctx.poQuestions = () => (n++ ? ['q'] : []); }, 'The plan waits for the PO.'],
  ];
  for (const [name, set, want] of cases) {
    await run(async (h) => {
      plan(h);
      const s = await card(h);
      assert.deepEqual(keys(s.body), [LBL, 'Status'], name + ': the card has Launch');
      h.gits.length = 0;
      set(h);
      await tap(h, s, LBL);
      assert.equal(h.launched.length, 0, name + ': no launchPlans');
      assert.deepEqual(h.answers(), [want], name);
      assert.equal(h.lastSend().body.text, html('Launch 0420-refunds: ' + want), name + ': the note');
      if (name === 'not on origin' || name === 'origin read times out') {
        assert.deepEqual(h.gits.map((g) => g.args[0]), ['show', 'fetch', 'show'], name + ': one fetch between two reads');
        assert.ok(h.gits.every((g) => g.timeout === 15000), name + ': each read has a time limit');
      }
    });
  }
});

test('Launch rechecks the hold after the origin read and uses the plan folder and base', async () => {
  await run(async (h) => {
    const proj = h.projs['shop-api'];
    proj.plansDir = path.join(proj.root, 'plans');
    mkdirSync(proj.plansDir, { recursive: true });
    h.ctx.planBase = () => 'sprint/example';
    plan(h);
    const s = await card(h);
    h.gits.length = 0;
    h.st.gitHook = (args) => {
      if (args[0] === 'show') h.st.meta = { [R]: { hold: true } };
      return null;
    };
    await tap(h, s, LBL);
    assert.deepEqual(h.gits.map((g) => g.args), [['show', 'origin/sprint/example:plans/' + R + '.md']]);
    assert.equal(h.launched.length, 0);
    assert.deepEqual(h.answers(), ['Held by you: press ▶ Release first.']);
  });
});

test('Launch goes: a failed watcher start of a changed plan, and a trusted jump plan with no validation log', async () => {
  await run(async (h) => {
    plan(h);
    const s = await card(h);
    h.st.watch = { launched: { [R]: { state: 'failed', at: 1000, hash: '0000000000000000' } } };
    await tap(h, s, LBL);
    assert.equal(h.launched.length, 1);
  });
  await run(async (h) => {
    h.st.roundLog = false;
    h.st.jump = true;
    plan(h);
    const s = await card(h);
    assert.deepEqual(keys(s.body), [LBL, 'Status']);
    await tap(h, s, LBL);
    assert.equal(h.launched.length, 1);
  });
});

test('Launch and a failed watcher start with no hash: the last commit time of the plan file decides', async () => {
  const at = '2026-12-20T10:00:00.000Z';
  const sec = Date.parse(at) / 1000;
  for (const [name, out, launched] of [['committed after the failure', String(sec + 60), 1], ['committed before', String(sec - 60), 0],
    ['no commit time', '', 0]]) {
    await run(async (h) => {
      plan(h);
      const s = await card(h);
      const calls = [];
      h.ctx.gitIn = async (root, args) => { calls.push(args); return { ok: true, out }; };
      h.st.watch = { launched: { [R]: { state: 'failed', at } } };
      await tap(h, s, LBL);
      assert.deepEqual(calls, [['log', '-1', '--format=%ct', '--', path.join('.plans', R + '.md')]], name + ': one log read');
      assert.equal(h.launched.length, launched, name);
      if (!launched) assert.deepEqual(h.answers(), ['The watcher start of this plan failed and the plan did not change since: launch it in the dashboard.'], name);
    });
  }
});

test('Launch refused by launchPlans, or a throw in the launch: the tap gets the reason or the failure text', async () => {
  const cases = [
    ['409 with output', (h) => { h.st.launchResult = { code: 409, body: { ok: false, output: 'The plan 0420-refunds is held: click ▶ Release first.' } }; },
      'The plan 0420-refunds is held: click ▶ Release first.'],
    ['400 with error', (h) => { h.st.launchResult = { code: 400, body: { error: 'no plans' } }; }, 'no plans'],
    ['500 with no text', (h) => { h.st.launchResult = { code: 500, body: {} }; }, 'The launch failed. See server.log.'],
    ['launchPlans throws', (h) => { const l = h.ctx.launchNow; h.ctx.launchNow = () => ({ ...l(), launchPlans: async () => { throw new Error('boom'); } }); }, 'The launch failed. See server.log.'],
  ];
  for (const [name, set, want] of cases) {
    await run(async (h) => {
      plan(h);
      const s = await card(h);
      set(h);
      await tap(h, s, LBL);
      assert.deepEqual(h.answers(), [want], name);
    });
  }
});

test('two cards, one plan: the second tap is refused and launchPlans runs once', async () => {
  await run(async (h) => {
    plan(h);
    const a = await card(h);
    const b = await card(h, 'Again: ' + R + ' waits.');
    await tap(h, a, LBL);
    assert.equal(h.launched.length, 1);
    assert.equal(h.launches.get('shop-api/' + R).state, 'starting');
    await tap(h, b, LBL);
    assert.equal(h.launched.length, 1);
    assert.equal(h.answers().at(-1), LINE);
  });
});

test('Launch button found: the slug as <slug>.md and as <slug>. at the end of a sentence', async () => {
  await run(async (h) => {
    plan(h);
    assert.deepEqual(keys((await card(h, 'Plan ' + R + '.md is ready')).body), [LBL, 'Status']);
    assert.deepEqual(keys((await card(h, 'Ready: ' + R + '.')).body), [LBL, 'Status']);
  });
});

test('Launch button only for a visible plan: short mode and a slug after the text cut give none', async () => {
  await run(async (h) => {
    plan(h);
    writeFileSync(h.cfgFile, JSON.stringify({ token: TOKEN, chatId: 42, short: true }));
    assert.deepEqual(keys((await card(h, 'Merge first?\n' + R + ' is ready')).body), ['Status']);
    writeFileSync(h.cfgFile, JSON.stringify({ token: TOKEN, chatId: 42 }));
    assert.deepEqual(keys((await card(h, 'x'.repeat(3600) + ' ' + R)).body), ['Status']);
    assert.equal(h.gits.length, 0, 'no check of a plan that the card does not show');
  });
  await run(async (h) => {
    // the cut ends right after R inside a longer slug: the card shows `<R>…`, and R is a real plan, but it is not named
    plan(h);
    // the card keeps CARD_TEXT_MAX - 1 = 3499 units of its text: the head line `shop · the conductor asks you\n`, then this
    const head = 'shop · the conductor asks you\n'.length;
    const s = await card(h, 'x'.repeat(3499 - head - 1 - R.length) + '.' + R + '-more-' + 'y'.repeat(40));
    assert.ok(s.body.text.includes('.' + R + '…'), 'the cut is right after R');
    assert.deepEqual(keys(s.body), ['Status']);
  });
});

test('at most 3 Launch buttons, in text order; a slow git read ends the scan with the buttons found so far', async () => {
  const S = ['20261220-101010-0421-alpha', '20261220-101010-0422-beta', '20261220-101010-0423-gamma', '20261220-101010-0424-delta'];
  await run(async (h) => {
    for (const x of S) plan(h, x);
    const s = await card(h, 'Ready: ' + S.join(', '));
    assert.deepEqual(keys(s.body), ['Launch 0421-alpha', 'Launch 0422-beta', 'Launch 0423-gamma', 'Status']);
  });
  process.env.DASH_TELEGRAM_SCAN_MS = '300';
  try {
    await run(async (h) => {
      for (const x of S) plan(h, x);
      h.st.gitHook = async (a) => { if (a[0] === 'show' && a[1].includes('0422-beta')) await sleep(1500); return null; };
      const t0 = Date.now();
      const s = await card(h, 'Ready: ' + S.join(', '));
      assert.ok(Date.now() - t0 < 1400, 'the card does not wait for the slow read');
      assert.deepEqual(keys(s.body), ['Launch 0421-alpha', 'Status']);
      assert.ok(!h.gits.some((g) => g.args[0] === 'show' && /0423-gamma|0424-delta/.test(g.args[1])), 'the scan stops at its time limit');
    });
  } finally { delete process.env.DASH_TELEGRAM_SCAN_MS; }
});

test('a slow Launch scan keeps the order of the conductor cards of a group', async () => {
  await run(async (h) => {
    plan(h);
    writeFileSync(h.rulesFile, JSON.stringify({ rules: [{ id: 'r3', kind: 'conductor-asks' }], state: {} }));
    const gate = deferred();
    h.st.gitHook = async (a) => { if (a[0] === 'show') await gate.promise; return null; };
    const first = h.tg.onConductorAsk('shop', R + ' is READY. Launch it?');
    const second = h.tg.onConductorAsk('shop', 'Thanks, nothing else.');
    await sleep(100);
    assert.equal(h.sends().length, 0, 'the second card waits for the first');
    gate.release();
    await Promise.all([first, second]);
    assert.equal(h.sends().length, 2);
    assert.match(h.sends()[0].body.text, /is READY/);
    assert.match(h.sends()[1].body.text, /nothing else/);
  });
  // an open message that returns early keeps the chain: a third card still waits for the first
  await run(async (h) => {
    plan(h);
    writeFileSync(h.rulesFile, JSON.stringify({ rules: [{ id: 'r3', kind: 'conductor-asks' }], state: {} }));
    const gate = deferred();
    h.st.gitHook = async (a) => { if (a[0] === 'show') await gate.promise; return null; };
    const first = h.tg.onConductorAsk('shop', R + ' is READY. Launch it?');
    await h.tg.onConductorAsk('shop', 'An open message.', { open: true });
    const third = h.tg.onConductorAsk('shop', 'Thanks, nothing else.');
    await sleep(100);
    assert.equal(h.sends().length, 0, 'the third card waits for the first');
    gate.release();
    await Promise.all([first, third]);
    assert.equal(h.sends().length, 2);
    assert.match(h.sends()[0].body.text, /is READY/);
    assert.match(h.sends()[1].body.text, /nothing else/);
  });
  // short mode goes on while a card waits for the card before it: the waiting card loses its Launch button
  await run(async (h) => {
    const R2 = '20261220-111111-0421-invoices';
    plan(h);
    plan(h, R2, '# Invoices\n');
    writeFileSync(h.rulesFile, JSON.stringify({ rules: [{ id: 'r3', kind: 'conductor-asks' }], state: {} }));
    const gate = deferred();
    h.st.gitHook = async (a) => { if (a[0] === 'show' && String(a[1]).includes(R)) await gate.promise; return null; };
    const first = h.tg.onConductorAsk('shop', R + ' is READY. Launch it?');
    const second = h.tg.onConductorAsk('shop', R2 + ' is READY. Launch it?');
    await sleep(100);
    writeFileSync(h.cfgFile, JSON.stringify({ token: TOKEN, chatId: 42, short: true }));
    gate.release();
    await Promise.all([first, second]);
    assert.equal(h.sends().length, 2);
    assert.deepEqual(h.sends().map((s) => keys(s.body)), [['Status'], ['Status']], 'short mode: no Launch button');
  });
});

test('scan and claim: a rule pause and a held card written during the scan stay, and each held card is claimed once', async () => {
  const held = (id) => ({ id, at: Date.now(), project: 'shop-api', group: 'shop', slug: '20261215-101010-0399-old',
    text: 'shop · run failed · 20261215-101010-0399-old', link: 'http://127.0.0.1:4898/open' });
  await run(async (h) => {
    plan(h);
    let once = true;
    h.st.gitHook = async (a) => {
      if (a[0] === 'show' && once) {
        once = false;
        writeFileSync(h.rulesFile, JSON.stringify({ rules: [{ id: 'r1', kind: 'run-failed', off: true }, { id: 'r3', kind: 'conductor-asks' }],
          state: { held: [held('h1')] } }));
      }
      return null;
    };
    const s = await card(h);
    assert.deepEqual(keys(s.body), [LBL, 'Status']);
    const f = rules(h);
    assert.deepEqual(f.rules.find((r) => r.id === 'r1'), { id: 'r1', kind: 'run-failed', off: true }, 'the pause stays');
    assert.deepEqual(f.state.held, [], 'the held card went with the conductor card');
    assert.ok(!h.sends().some((x) => x.body.text.includes('0399-old')), 'no run card of its own');
  });
  await run(async (h) => {
    // two asks of one group at the same time
    plan(h);
    writeFileSync(h.rulesFile, JSON.stringify({ rules: [{ id: 'r3', kind: 'conductor-asks' }], state: { held: [held('h2')] } }));
    const gate = deferred();
    h.st.gitHook = async (a) => { if (a[0] === 'show') await gate.promise; return null; };
    const both = Promise.all([h.tg.onConductorAsk('shop', R + ' one'), h.tg.onConductorAsk('shop', R + ' two')]);
    await sleep(100);
    gate.release();
    await both;
    assert.equal(h.sends().length, 2);
    assert.deepEqual(rules(h).state.held, []);
    assert.ok(!h.sends().some((x) => x.body.text.includes('0399-old')));
  });
});

test('no scan for a card that is not sent: conductor-asks off, or an open message that ends no hold', async () => {
  await run(async (h) => {
    plan(h);
    writeFileSync(h.rulesFile, JSON.stringify({ rules: [{ id: 'r3', kind: 'conductor-asks', off: true }], state: {} }));
    h.gits.length = 0;
    const n = h.sends().length;
    await h.tg.onConductorAsk('shop', R + ' is READY. Launch it?');
    assert.equal(h.sends().length, n, 'asks off: no card');
    assert.deepEqual(h.gits, [], 'asks off: no git read');
  });
  await run(async (h) => {
    plan(h);
    h.gits.length = 0;
    const n = h.sends().length;
    await h.tg.onConductorAsk('shop', R + ' is READY. Launch it?', { open: true });
    assert.equal(h.sends().length, n, 'open with no held card: no card');
    assert.deepEqual(h.gits, [], 'open with no held card: no git read');
  });
});

test('no Launch button: Waits for, owner questions, a slug in two projects, a slug inside a longer file name, a lost lock or a new setup', async () => {
  const twoProjects = (h) => {
    const other = { ...h.projs['blog-api'], group: 'shop' };
    h.ctx.allProjects = () => [h.projs['shop-api'], other, h.projs['solo-api']];
    writeFileSync(path.join(other.plansDir, R + '.md'), '# Refunds\n');
  };
  const cases = [
    ['Waits for', (h) => plan(h, R, '# Refunds\n\n- **Waits for**: shop-api #12 merged\n'), R],
    ['owner questions', (h) => plan(h, R, '# Refunds\n\n## Questions for the owner\n\n- Which bank?\n'), R],
    ['two projects', (h) => { plan(h); twoProjects(h); }, R],
    // the ready plan exists, but the card names only a longer file name that holds its slug
    ['longer file name', (h) => plan(h), R + '-validation-round-1.md'],
  ];
  for (const [name, set, named] of cases) {
    await run(async (h) => {
      set(h);
      assert.deepEqual(keys((await card(h, 'See ' + named)).body), ['Status'], name);
      assert.equal(h.launched.length, 0);
    });
  }
  for (const change of ['lock', 'setup']) {
    await run(async (h) => {
      plan(h);
      writeFileSync(h.rulesFile, JSON.stringify({ rules: [{ id: 'r3', kind: 'conductor-asks' }], state: { held: [{ id: 'h3', at: Date.now(),
        project: 'shop-api', group: 'shop', slug: null, text: 'shop · run failed · 0399-old', link: 'http://127.0.0.1:4898/open' }] } }));
      h.st.gitHook = async (a) => {
        if (a[0] !== 'show') return null;
        if (change === 'lock') h.st.lock = false;
        else writeFileSync(h.cfgFile, JSON.stringify({ token: TOKEN, chatId: 43 }));
        return null;
      };
      const s = await card(h);
      assert.deepEqual(keys(s.body), change === 'lock' ? [] : ['Status'], change + ': no Launch button');
      // the card goes to the chat of the current telegram.json, never to the old one
      assert.equal(String(s.body.chat_id), change === 'lock' ? '42' : '43', change + ': the chat of the current setup');
      assert.deepEqual(rules(h).state.held, [], change + ': the held card is claimed');
      assert.ok(!h.sends().some((x) => x.body.text.includes('0399-old')), change + ': claimed once');
    });
  }
  // the lock goes during a failed origin read: the old lock holder starts no fetch and no second read
  await run(async (h) => {
    plan(h);
    h.gits.length = 0;
    h.st.gitHook = async (a) => {
      if (a[0] !== 'show') return null;
      h.st.lock = false;
      return { ok: false, out: '' };
    };
    await card(h);
    assert.deepEqual(h.gits.map((g) => g.args[0]), ['show'], 'lost lock: no fetch after the failed read');
  });
});

const ID = 'req-0001';
const bash = (input) => ({ tool_name: 'Bash', input });
const chat = (h, extra = {}) => ({ proj: { ...h.projs['shop-api'], ...extra }, slug: R });

test('ask card with Allow and Deny: the command in <pre>, also in short mode; a tap answers the chat once', async () => {
  for (const allow of [true, false]) {
    await run(async (h) => {
      if (!allow) writeFileSync(h.cfgFile, JSON.stringify({ token: TOKEN, chatId: 42, short: true }));
      await h.tg.onAsk(chat(h), ID, bash({ command: 'npm test', description: 'Run tests' }));
      assert.equal(h.sends().length, 1);
      const s = h.sends()[0];
      assert.match(s.body.text, /shop-api · 0420-refunds asks for permission/);
      assert.match(s.body.text, /<pre>[\s\S]*command:\nnpm test[\s\S]*<\/pre>/);
      assert.deepEqual(keys(s.body), ['Allow', 'Deny']);
      await tap(h, s, allow ? 'Allow' : 'Deny');
      assert.deepEqual(h.chatAnswers, [{ proj: 'shop-api', slug: R, b: { id: ID, allow } }]);
      assert.deepEqual(h.answers(), [allow ? 'Allowed' : 'Denied']);
      assert.deepEqual(keys(h.of('editMessageReplyMarkup').at(-1).body), [], 'both buttons are gone');
      // the other button of the card was used with it
      await tap(h, s, allow ? 'Deny' : 'Allow');
      assert.equal(h.chatAnswers.length, 1);
      assert.equal(h.answers().at(-1), OLD);
    });
  }
});

test('ask card with no buttons and no command: an input that is not shown in full and unchanged', async () => {
  const KEY = 'sk-test-0000000000000000000000000000';
  const cases = [
    ['a key in the command', ID, bash({ command: 'curl -H "x-api-key: ' + KEY + '" http://localhost' })],
    ['3001 characters', ID, bash({ command: 'x'.repeat(3001) })],
    ['U+202E', ID, bash({ command: 'echo \u202Eabc' })],
    ['Authorization Basic', ID, bash({ command: "curl -H 'Authorization: Basic dXNlcjpwYXNz' http://localhost" })],
    ['curl -u', ID, bash({ command: 'curl -u ana:pw0000 http://localhost' })],
    ['dangerouslyDisableSandbox', ID, bash({ command: 'npm test', dangerouslyDisableSandbox: true })],
    ['a key in the description', ID, bash({ command: 'npm test', description: 'use ' + KEY })],
    ['an id with a space', 'req 0002', bash({ command: 'npm test' })],
    ['Edit', ID, { tool_name: 'Edit', input: { file_path: '/tmp/notes.txt', old_string: 'a', new_string: 'b' } }],
  ];
  for (const [name, id, request] of cases) {
    await run(async (h) => {
      await h.tg.onAsk(chat(h), id, request);
      assert.equal(h.sends().length, 1, name + ': one card');
      const s = h.sends()[0];
      assert.deepEqual(keys(s.body), [], name + ': no buttons');
      assert.doesNotMatch(s.body.text, /command:|<pre>/, name + ': no command');
      assert.match(s.body.text, new RegExp('Tool:</b> ' + request.tool_name));
      for (const x of h.reqs) assert.ok(!JSON.stringify(x.body).includes('sk-test-0000'), name + ': no key sent');
    });
  }
});

test('ask card field lines: timeout and run_in_background show as block lines', async () => {
  for (const bg of [true, false]) {
    await run(async (h) => {
      h.fk.refuseHtml = true;
      await h.tg.onAsk(chat(h), ID, bash({ command: 'npm test', timeout: 60000, run_in_background: bg }));
      const t = h.sends()[0].body.text;
      assert.match(t, /<pre>[\s\S]*timeout: 60000\nrun_in_background: [a-z]+\ncommand:/);
      assert.ok(t.includes('run_in_background: ' + bg));
      assert.deepEqual(keys(h.sends()[0].body), ['Allow', 'Deny']);
      assert.equal(h.sends().length, 2, 'the refused HTML is followed by plain text');
      const plain = h.sends()[1].body;
      assert.equal(plain.parse_mode, undefined);
      assert.ok(plain.text.includes('timeout: 60000\nrun_in_background: ' + bg + '\ncommand:\nnpm test'));
      assert.deepEqual(keys(plain), ['Allow', 'Deny']);
    });
  }
});

test('no ask card: no setup, a lead chat, a conductor chat, a muted project, no watcher lock', async () => {
  const cases = [
    ['no setup', (h) => rmSync(h.cfgFile), (h) => chat(h)],
    ['lead chat', () => {}, (h) => chat(h, { isLead: true })],
    ['conductor chat', () => {}, (h) => ({ proj: { name: 'group:shop', isGroup: true }, slug: 'conductor' })],
    ['chat for all groups', () => {}, (h) => chat(h, { isAll: true })],
    ['muted', (h) => { h.st.muted = true; }, (h) => chat(h)],
    ['no lock', (h) => { h.st.lock = false; }, (h) => chat(h)],
  ];
  for (const [name, set, ch] of cases) {
    await run(async (h) => {
      set(h);
      await h.tg.onAsk(ch(h), ID, bash({ command: 'npm test' }));
      await sleep(50);
      assert.equal(h.sends().length, 0, name);
    });
  }
});

test('ask card: no rule needed, once per id, and the gone answer', async () => {
  await run(async (h) => {
    writeFileSync(h.rulesFile, JSON.stringify({ rules: [], state: {} }));
    await h.tg.onAsk(chat(h), ID, bash({ command: 'npm test' }));
    assert.equal(h.sends().length, 1, 'no rule needed');
    await h.tg.onAsk(chat(h), ID, bash({ command: 'npm test' }));
    assert.equal(h.sends().length, 1, 'once per id');
    assert.deepEqual(h.chatFiles.get('shop-api/' + R).tgAsked, [ID]);
    h.st.answer = { ok: false, output: 'The agent no longer waits for this answer.' };
    await tap(h, h.sends()[0], 'Allow');
    assert.deepEqual(h.answers(), ['The agent no longer waits for this answer.']);
  });
  await run(async (h) => {
    // a throw in chatAnswer still answers the tap
    h.ctx.chatAnswer = () => { throw new Error('boom'); };
    await h.tg.onAsk(chat(h), ID, bash({ command: 'npm test' }));
    await tap(h, h.sends()[0], 'Deny');
    assert.deepEqual(h.answers(), ['The answer failed. See server.log.']);
  });
});

test('ask ids are saved before send and keep only the last 20', async () => {
  await run(async (h) => {
    const key = 'shop-api/' + R;
    const prior = Array.from({ length: 20 }, (_, i) => 'req-' + i);
    h.chatFiles.set(key, { tgAsked: prior, other: 'kept' });
    let atSend;
    h.fk.onSend = () => { atSend = h.chatFiles.get(key); };
    await h.tg.onAsk(chat(h), ID, bash({ command: 'npm test' }));
    assert.equal(h.sends().length, 1);
    assert.deepEqual(atSend, { tgAsked: [...prior.slice(1), ID], other: 'kept' });
    assert.deepEqual(h.chatFiles.get(key), atSend);
  });
});

test('fence: the lock moves between the tap and the call, so no launchPlans and no chatAnswer', async () => {
  for (const kind of ['launch', 'allow']) {
    await run(async (h) => {
      plan(h);
      let s, label;
      if (kind === 'launch') { s = await card(h); label = LBL; } else {
        await h.tg.onAsk(chat(h), ID, bash({ command: 'npm test' }));
        s = h.sends()[0]; label = 'Allow';
      }
      h.fk.editHold = deferred();
      h.tap(dataOf(s.body, label), s.id);
      const p = h.tg.pollOnce();
      await until(() => h.of('editMessageReplyMarkup').length === 1);
      h.st.lock = false;
      h.fk.editHold.release();
      await p;
      assert.equal(h.launched.length, 0, kind);
      assert.equal(h.chatAnswers.length, 0, kind);
    });
  }
});
