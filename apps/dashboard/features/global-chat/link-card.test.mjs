// The proposed links of the chat for all groups: the parser of the `link-proposal` block and the card on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc } from '../../page/js/text.js';
import * as stream from '../chat/stream.js';
import { initLinkCards, linkCardsHtml } from './link-card.js';
import { LINK_LANG, LINKS_MAX, linkParts } from './link-proposal.js';

const F = '```';
const TICKET = 'ticket: example/acme-api#61', EPIC = 'epic: example/acme-web#100', REASON = 'reason: The CSV export is a part of the invoice export.';
const block = (lines = [TICKET, EPIC, REASON], fence = F, lang = LINK_LANG) => [fence + lang, ...lines, fence].join('\n');
const linksOf = (text) => linkParts(text).filter((p) => p.link).map((p) => p.link);

test('linkParts() gives the text and the links in order, with lower-case keys', () => {
  const parts = linkParts('One ticket fits.\n\n' + block(['ticket: Example/Acme-API#61', 'epic: Example/acme-web#100', REASON]) + '\n\nClick the card.');
  assert.deepEqual(parts.map((p) => Object.keys(p)[0]), ['text', 'link', 'text']);
  assert.match(parts[0].text, /^One ticket fits\./);
  assert.deepEqual(parts[1].link, { ticket: 'example/acme-api#61', epic: 'example/acme-web#100', reason: 'The CSV export is a part of the invoice export.' });
  assert.match(parts[2].text, /Click the card\.$/);
  const two = linksOf(block() + '\n' + block(['ticket: example/acme-web#120', EPIC, REASON]));
  assert.deepEqual(two.map((l) => l.ticket), ['example/acme-api#61', 'example/acme-web#120']);
});

test('linkParts() leaves a block that breaks a rule in the text', () => {
  const bad = {
    'a missing line': block([TICKET, EPIC]),
    'a line two times': block([TICKET, TICKET, REASON]),
    'another order': block([EPIC, TICKET, REASON]),
    'an extra line': block([TICKET, EPIC, REASON, 'note: x']),
    'a key with no number': block(['ticket: example/acme-api', EPIC, REASON]),
    'an empty reason': block([TICKET, EPIC, 'reason: ']),
    'a reason of 301 characters': block([TICKET, EPIC, 'reason: ' + 'a'.repeat(301)]),
    'another language': block(undefined, F, 'text'),
    'a fence with no end': [F + LINK_LANG, TICKET, EPIC, REASON].join('\n'),
    'a block inside a longer fence': '````\n' + block() + '\n````',
  };
  for (const [name, text] of Object.entries(bad)) {
    const src = 'Before\n' + text + '\nAfter';
    assert.deepEqual(linkParts(src), [{ text: src }], name);
  }
  assert.equal(linksOf(block([TICKET, EPIC, 'reason: ' + 'a'.repeat(300)])).length, 1, '300 characters are good');
  assert.equal(linksOf('````\n' + block() + '\n````\n' + block()).length, 1, 'a block after the longer fence counts');
});

test('linkParts() gives at most LINKS_MAX links, and a later block stays in the text', () => {
  assert.equal(LINKS_MAX, 5);
  const all = [1, 2, 3, 4, 5, 6].map((n) => block(['ticket: example/acme-api#' + n, EPIC, REASON])).join('\n');
  const parts = linkParts(all);
  assert.deepEqual(parts.filter((p) => p.link).map((p) => p.link.ticket), [1, 2, 3, 4, 5].map((n) => 'example/acme-api#' + n));
  assert.match(parts.at(-1).text, /ticket: example\/acme-api#6/);
});

// --- the card: a fake page with only the parts that link-card.js reads ---

const body = {}, docOn = {};
let page = [];
globalThis.document = {
  body, activeElement: body, documentElement: { style: { setProperty() {}, removeProperty() {} }, clientWidth: 1440 },
  addEventListener(t, f) { docOn[t] = f; }, querySelector: () => null, querySelectorAll: () => page,
};
globalThis.window = globalThis.window || { innerWidth: 1440, getSelection: () => null };

const md = (t) => '<md>' + esc(t) + '</md>';
const escA = (s) => esc(String(s)).replace(/"/g, '&quot;');
let posts = [], asks = [];
/** A promise with its own ends, so a test says when the server answers. */
const later = () => { const p = {}; p.done = new Promise((ok, no) => { p.ok = ok; p.no = no; }); return p; };
globalThis.fetch = (url, opts) => { const p = later(); asks.push({ url, opts, answer: (b, ok = true) => p.ok({ ok, json: async () => b }), fail: p.no }); return p.done; };
const settle = () => new Promise((r) => setImmediate(r));

initLinkCards({ post: (url, b) => { const p = later(); posts.push({ url, b, answer: p.ok, fail: p.no }); return p.done; } });
// the module starts a timer at init, and a live timer keeps the run open
const realInterval = globalThis.setInterval;
globalThis.setInterval = () => 0;
stream.initChatStream({ state: [], md, esc, escA, mdState: { issues: '' }, isEventMsg: () => false, linkCardsHtml });
globalThis.setInterval = realInterval;

/** A card on the fake page. Its links are read from the HTML of its head, and its button from its state line. */
function cardEl(pair, off, html) {
  let headHtml = html.slice(0, html.indexOf('data-linkstate')), links = null;
  const head = {
    get innerHTML() { return headHtml; },
    // as in a browser, new HTML removes the old links, and a removed link loses the focus
    set innerHTML(h) { if (links && links.includes(document.activeElement)) document.activeElement = body; headHtml = h; links = null; },
    querySelectorAll: () => (links = links || [...headHtml.matchAll(/<a href="([^"]+)"/g)].map((m) => ({ href: m[1], focus() { document.activeElement = this; } }))),
  };
  const state = { innerHTML: html, contains: (x) => !!x && x.card === el };
  const el = {
    dataset: { linkcard: pair, ...(off ? { off: '' } : {}) }, state, head,
    // as in a browser, a div takes the focus only with a tabindex
    focus() { if ('tabIndex' in el) document.activeElement = el; },
    querySelector(sel) {
      if (sel === '[data-linkhead]') return head;
      if (sel === '[data-linkstate]') return state;
      const m = /<button[^>]*data-(link\w+)="([^"]+)"( disabled)?>/.exec(state.innerHTML);
      return m && { card: el, disabled: !!m[3], dataset: { [m[1]]: m[2] }, focus() { document.activeElement = this; } };
    },
  };
  return el;
}
let last = 1000;
/**
 * Draws `count` cards of one new pair on the page: the module keeps its state per pair, so each test has its own pair.
 * `draw()` draws the answer again, as a repaint of the log does.
 */
function cardsOf({ count = 1, off = false, reason = REASON } = {}) {
  const n = ++last, ticket = 'example/acme-api#' + n, epic = 'example/acme-web#100', pair = ticket + '|' + epic;
  const draw = () => linkCardsHtml(block(['ticket: ' + ticket, EPIC, reason]), md, off);
  posts = []; asks = []; document.activeElement = body;
  const htmls = Array.from({ length: count }, draw);
  page = htmls.map((h) => cardEl(pair, off, h));
  const link = (state, why = null, title = 'Export as CSV') => ({ ticket: { key: ticket, title }, epic: { key: epic, title: 'Invoice export' }, state, why });
  const click = (i = 0) => { const button = page[i].querySelector('button'); docOn.click({ target: { closest: () => button } }); };
  const now = (i = 0) => page[i].state.innerHTML;
  const answer = async (l) => { asks.at(-1).answer(l); await settle(); };
  return { ticket, epic, html: htmls[0], draw, link, click, now, answer };
}
const ON = /<button[^>]*data-linkgo="[^"]+">Add to the epic<\/button>/, ADDING = /<button[^>]* disabled>Adding…<\/button>/;
const NO_ANSWER = /The dashboard did not answer\./;

test('a card with no state shows the keys, "Checking…" and a disabled button; two cards of one pair ask one time', async () => {
  const c = cardsOf({ count: 2 });
  assert.ok(c.html.includes('href="https://github.com/' + c.ticket.replace('#', '/issues/') + '"'));
  assert.ok(c.html.includes('>' + c.epic + '</a>'));
  assert.match(c.html, /The CSV export is a part of the invoice export\./);
  assert.match(c.html, /Checking…/);
  assert.match(c.html, /<button[^>]* disabled>Add to the epic<\/button>/);
  assert.equal(asks.length, 1);
  c.click();
  assert.equal(posts.length, 0, 'a disabled button sends nothing');
});

test('the question for the state encodes both keys and times out after 10 s', async (t) => {
  const controller = new AbortController(), times = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => { times.push(ms); return controller.signal; });
  t.mock.method(globalThis, 'fetch', (url, opts) => new Promise((resolve, reject) => {
    asks.push({ url, opts });
    opts.signal.addEventListener('abort', () => reject(opts.signal.reason), { once: true });
  }));
  const c = cardsOf();
  assert.equal(asks[0].url, '/api/epic-link?ticket=' + encodeURIComponent(c.ticket) + '&epic=' + encodeURIComponent(c.epic));
  assert.deepEqual(times, [10000]);
  assert.equal(asks[0].opts.signal, controller.signal);
  controller.abort(new DOMException('The operation timed out', 'TimeoutError'));
  await settle();
  assert.match(c.now(), NO_ANSWER);
  assert.match(c.now(), /<button[^>]*data-linkask="[^"]+">Try again<\/button>/);
});

test('open shows the titles and the button; linked and no have no button', async () => {
  const c = cardsOf();
  await c.answer(c.link('open'));
  assert.match(page[0].head.innerHTML, /Export as CSV/);
  assert.match(page[0].head.innerHTML, /Invoice export/);
  assert.match(c.now(), ON);
  assert.match(c.draw(), ON, 'a repaint of the log keeps the state');
  assert.equal(asks.length, 1, 'and asks nothing in the first minute');
  const l = cardsOf();
  await l.answer(l.link('linked'));
  assert.match(l.now(), /Added to the epic/);
  assert.doesNotMatch(l.now(), /<button/);
  const n = cardsOf();
  await n.answer(n.link('no', 'x has tickets of its own'));
  assert.match(n.now(), /Not added: x has tickets of its own\./);
  assert.doesNotMatch(n.now(), /<button/);
});

test('a card of an earlier session has no button in each state', async () => {
  for (const state of ['open', 'linked', 'no']) {
    const c = cardsOf({ off: true });
    assert.doesNotMatch(c.html, /<button/);
    await c.answer(c.link(state, 'a reason'));
    assert.doesNotMatch(c.now(), /<button/, state);
    assert.doesNotMatch(c.draw(), /<button/, state);
  }
  const c = cardsOf({ off: true });
  asks[0].fail(new Error('down'));
  await settle();
  assert.match(c.now(), NO_ANSWER);
  assert.doesNotMatch(c.now(), /<button/);
});

test('a title, a reason, a why and an error are escaped', async () => {
  const bad = '<img src=x onerror="alert(1)">';
  const c = cardsOf({ reason: 'reason: ' + bad });
  assert.ok(!c.html.includes('<img'));
  assert.match(c.html, /&lt;img src=x/);
  await c.answer(c.link('open', null, bad));
  assert.ok(!page[0].head.innerHTML.includes('<img'));
  assert.match(page[0].head.innerHTML, /&lt;img/);
  c.click();
  posts[0].answer({ ok: false, link: c.link('open'), error: bad });
  await settle();
  assert.ok(!c.now().includes('<img'));
  assert.match(c.now(), /&lt;img/);
  const n = cardsOf();
  await n.answer(n.link('no', bad));
  assert.ok(!n.now().includes('<img'));
  assert.match(n.now(), /&lt;img/);
});

test('a click sends one POST with the two keys, and the answer changes both cards of the pair', async () => {
  const c = cardsOf({ count: 2 });
  await c.answer(c.link('open'));
  c.click();
  assert.match(c.now(0), ADDING);
  assert.match(c.now(1), ADDING);
  // a click that comes before the page shows the disabled button
  docOn.click({ target: { closest: () => ({ disabled: false, dataset: { linkgo: c.ticket + '|' + c.epic } }) } });
  assert.deepEqual(posts.map((p) => [p.url, p.b]), [['/api/epic-link', { ticket: c.ticket, epic: c.epic }]]);
  posts[0].answer({ ok: true, link: c.link('linked'), error: null });
  await settle();
  for (const i of [0, 1]) assert.match(c.now(i), /Added to the epic/);
});

test('a failed click shows its text and the button, and the focus goes back to it', async () => {
  const c = cardsOf();
  await c.answer(c.link('open'));
  document.activeElement = page[0].querySelector('button');
  c.click();
  document.activeElement = body; // the browser takes the focus from a removed button
  posts[0].answer({ ok: false, link: c.link('open'), error: 'GitHub did not add the link: HTTP 502' });
  await settle();
  assert.match(c.now(), /class="bad">GitHub did not add the link: HTTP 502</);
  assert.match(c.now(), ON);
  assert.equal(document.activeElement.card, page[0]);
  c.click();
  posts[1].fail(new TypeError('Failed to fetch'));
  await settle();
  assert.match(c.now(), NO_ANSWER);
  assert.match(c.now(), ON);
});

test('after a click that leaves no button the card has the focus, but not when the owner is in another field', async () => {
  const field = {};
  for (const state of ['linked', 'no']) for (const elsewhere of [false, true]) {
    const c = cardsOf();
    await c.answer(c.link('open'));
    document.activeElement = page[0].querySelector('button');
    c.click();
    document.activeElement = elsewhere ? field : body;
    posts[0].answer({ ok: state === 'linked', link: c.link(state, 'a reason'), error: null });
    await settle();
    assert.doesNotMatch(c.now(), /<button/);
    assert.equal(document.activeElement === (elsewhere ? field : page[0]), true, state + (elsewhere ? ', in another field' : ''));
  }
  const quiet = cardsOf();
  await quiet.answer(quiet.link('linked'));
  assert.equal(document.activeElement, body, 'a card that never had the focus does not take it');
});

test('a repaint keeps the focus on the same GitHub link, never on the button', async () => {
  for (const at of [0, 1]) {
    const c = cardsOf();
    const link = page[0].head.querySelectorAll('a')[at];
    link.focus();
    await c.answer(c.link('open'));
    assert.match(c.now(), ON);
    assert.notEqual(document.activeElement, link, 'the head is drawn again');
    assert.equal(document.activeElement.href, 'https://github.com/' + (at ? c.epic : c.ticket).replace('#', '/issues/'));
    // the owner clicks the button, then goes to a link during "Adding…"
    document.activeElement = page[0].querySelector('button');
    c.click();
    page[0].head.querySelectorAll('a')[at].focus();
    posts[0].answer({ ok: false, link: c.link('open'), error: 'HTTP 502' });
    await settle();
    assert.equal(document.activeElement.href, link.href);
  }
});

test('an answer to a question from before the click changes nothing, during and after the click', async (t) => {
  let time = Date.now();
  t.mock.method(Date, 'now', () => time);
  const c = cardsOf();
  await c.answer(c.link('open'));
  time += 61000;
  c.draw();
  assert.equal(asks.length, 2, 'a state older than 60 s is read again');
  c.click();
  asks[1].answer(c.link('open'));
  await settle();
  assert.match(c.now(), ADDING);
  posts[0].answer({ ok: true, link: c.link('linked'), error: null });
  await settle();
  assert.match(c.now(), /Added to the epic/);

  const d = cardsOf();
  await d.answer(d.link('open'));
  time += 61000;
  d.draw();
  d.click();
  posts[0].answer({ ok: true, link: d.link('linked'), error: null });
  await settle();
  asks[1].answer(d.link('open'));
  await settle();
  assert.match(d.now(), /Added to the epic/);
  assert.match(d.draw(), /Added to the epic/);
});

test('a click with no answer for 180 s shows the error and the button, and a new click sends a new POST', async (t) => {
  const c = cardsOf();
  await c.answer(c.link('open'));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  c.click();
  t.mock.timers.tick(179000);
  await settle();
  assert.match(c.now(), ADDING);
  t.mock.timers.tick(1000);
  await settle();
  assert.match(c.now(), NO_ANSWER);
  assert.match(c.now(), ON);
  c.click();
  assert.equal(posts.length, 2);
  posts[1].answer({ ok: true, link: c.link('linked'), error: null });
  await settle();
  assert.match(c.now(), /Added to the epic/);
});

test('a failed first question shows "Try again", and its click asks one more time', async () => {
  const c = cardsOf();
  asks[0].fail(new DOMException('The operation timed out', 'TimeoutError'));
  await settle();
  assert.match(c.now(), NO_ANSWER);
  assert.match(c.now(), /<button[^>]*data-linkask="[^"]+">Try again<\/button>/);
  c.click();
  assert.equal(asks.length, 2);
  assert.match(c.now(), /Checking…/);
  await c.answer(c.link('open'));
  assert.match(c.now(), ON);
  assert.equal(posts.length, 0);
});

test('an answer without a good block is exactly md(text), and only the chat for all groups draws a card', () => {
  const plain = 'Two tickets.\n\n' + block([TICKET, EPIC]);
  assert.equal(linkCardsHtml(plain, md, false), md(plain));
  const draw = (p, view = null) => stream.chatItemHtml({ k: 'agent', i: 1, text: 'One fits.\n' + block() }, { p, view, session: 's1', key: 'k', open: new Set() });
  const all = draw({ all: 1 });
  assert.match(all, /data-linkcard="example\/acme-api#61\|example\/acme-web#100"/);
  assert.doesNotMatch(all, /link-proposal/);
  assert.match(draw({ all: 1 }, 's0'), /data-linkcard="[^"]+" data-off/);
  const conductor = draw({ group: 'acme' });
  assert.doesNotMatch(conductor, /data-linkcard/);
  assert.match(conductor, /```link-proposal/);
});
