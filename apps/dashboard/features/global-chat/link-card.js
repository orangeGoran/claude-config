// The card of a proposed link in the chat for all groups (docs/plans-dashboard.md, "The chat for all groups"). The chat
// writes only the keys and the reason; the titles and the state come from GET /api/epic-link, and the owner's click
// sends POST /api/epic-link.
import { esc } from '../../page/js/text.js';
import { linkParts } from './link-proposal.js';

const LINK_URL = '/api/epic-link';
// a card that is drawn after this time asks for its state again
const FRESH_MS = 60000;
const ASK_MS = 10000;
// the server ends each gh call after 30 s, so a click normally has its answer earlier
const CLICK_MS = 180000;
const NO_ANSWER = 'The dashboard did not answer.';

const escA = (x) => esc(x).replace(/"/g, '&quot;');
/**
 * The state of the cards by `<ticket>|<epic>`, so a repaint of the log keeps it: `{ link, at, error, lost, asking, adding,
 * clicks }`. `link` is the last answer of the server, `at` the time of the last answer or failed question, `error` the
 * text of a failed click, `lost` a failed question, and `clicks` counts the clicks.
 */
const cards = new Map();
let post = null;

const cardOf = (pair) => {
  if (!cards.has(pair)) cards.set(pair, { link: null, at: 0, error: '', lost: false, asking: false, adding: false, clicks: 0 });
  return cards.get(pair);
};
const keysOf = (pair) => { const [ticket, epic] = pair.split('|'); return { ticket, epic }; };

/** Gives one row of the card: the key as a link to GitHub, and the title of the server when it is known. */
const rowHtml = (label, key, title) => '<div class="ck-key"><span class="dim">' + label + '</span> <a href="'
  + escA('https://github.com/' + key.replace('#', '/issues/')) + '" target="_blank" rel="noopener">' + esc(key) + '</a>' + (title ? ' ' + esc(title) : '') + '</div>';
const headHtml = (pair) => {
  const { ticket, epic } = keysOf(pair), { link } = cardOf(pair);
  return rowHtml('Ticket', ticket, link && link.ticket && link.ticket.title) + rowHtml('Epic', epic, link && link.epic && link.epic.title);
};
/** Gives the state line of a card and its button. With `off` (an earlier session) there is no button. */
const stateHtml = (pair, off) => {
  const c = cardOf(pair), state = c.link && c.link.state;
  const line = (text, bad) => (text ? '<span class="' + (bad ? 'bad' : 'dim') + '">' + esc(text) + '</span>' : '');
  const button = (attr, label, disabled) => (off ? '' : '<button type="button" class="primary" ' + attr + '="' + escA(pair) + '"' + (disabled ? ' disabled' : '') + '>' + label + '</button>');
  if (c.adding) return button('data-linkgo', 'Adding…', true);
  if (state === 'linked') return line('Added to the epic');
  if (state === 'no') return line('Not added: ' + c.link.why + '.');
  if (state === 'open') return line(c.error, true) + button('data-linkgo', 'Add to the epic');
  if (c.lost) return line(NO_ANSWER, true) + button('data-linkask', 'Try again');
  return line('Checking…') + button('data-linkgo', 'Add to the epic', true);
};

/**
 * Draws each card of the pair on the page again. The focus stays on the same GitHub link, or on the button, or on the
 * card when the button is gone.
 */
function repaint(pair) {
  for (const el of document.querySelectorAll('[data-linkcard]')) {
    if (el.dataset.linkcard !== pair) continue;
    const head = el.querySelector('[data-linkhead]'), state = el.querySelector('[data-linkstate]');
    const linkAt = [...head.querySelectorAll('a')].indexOf(document.activeElement);
    // a disabled button cannot have the focus, so the card keeps the wish until its button works again
    if (state.contains(document.activeElement)) el.dataset.focus = '1';
    head.innerHTML = headHtml(pair);
    state.innerHTML = stateHtml(pair, 'off' in el.dataset);
    if (linkAt >= 0) {
      // never the button: Enter on it writes on GitHub
      delete el.dataset.focus;
      head.querySelectorAll('a')[linkAt].focus({ preventScroll: true });
      continue;
    }
    if (!el.dataset.focus) continue;
    const button = el.querySelector('button'), now = document.activeElement;
    if (button && button.disabled) continue;
    delete el.dataset.focus;
    // the owner can be in another field by now
    if (now && now !== document.body) continue;
    // set only here, so a mouse click on the text of a card gives it no focus
    if (!button) el.tabIndex = -1;
    (button || el).focus({ preventScroll: true });
  }
}

/** Asks the server for the state of a pair, one question at a time. An answer after a later click does not count. */
async function ask(pair) {
  const c = cardOf(pair), clicks = c.clicks, { ticket, epic } = keysOf(pair);
  if (c.asking || c.adding) return;
  c.asking = true;
  c.lost = false;
  let link = null;
  try {
    const r = await fetch(LINK_URL + '?ticket=' + encodeURIComponent(ticket) + '&epic=' + encodeURIComponent(epic), { signal: AbortSignal.timeout(ASK_MS) });
    const body = await r.json();
    if (r.ok && body && body.state) link = body;
  } catch { /* no answer: the card says it */ }
  c.asking = false;
  if (c.clicks !== clicks) return;
  c.at = Date.now();
  // after a failed question the card keeps the state that it had
  if (link) c.link = link; else c.lost = true;
  if (link && link.state !== 'open') c.error = '';
  repaint(pair);
}

/** Sends the owner's click. A second click during it does nothing. */
async function add(pair) {
  const c = cardOf(pair);
  if (c.adding) return;
  Object.assign(c, { adding: true, error: '', clicks: c.clicks + 1 });
  repaint(pair);
  let r = null, timer = null;
  try {
    r = await Promise.race([post(LINK_URL, keysOf(pair)), new Promise((resolve) => { timer = setTimeout(() => resolve(null), CLICK_MS); })]);
  } catch { /* no answer: the card says it */ }
  clearTimeout(timer);
  c.adding = false;
  c.at = Date.now();
  if (r && r.link) Object.assign(c, { link: r.link, error: r.error || '' }); else c.error = NO_ANSWER;
  repaint(pair);
}

function cardHtml({ ticket, epic, reason }, off) {
  const pair = ticket + '|' + epic, c = cardOf(pair);
  if (Date.now() - c.at > FRESH_MS) ask(pair);
  return '<div class="ck-box linkcard" role="group" aria-label="' + escA('Proposed link: ' + ticket + ' to the epic ' + epic) + '" data-linkcard="' + escA(pair) + '"' + (off ? ' data-off' : '') + '>'
    + '<span class="chip">Proposed link</span><div data-linkhead>' + headHtml(pair) + '</div><div class="linkwhy">' + esc(reason) + '</div>'
    + '<div class="linkact" data-linkstate role="status">' + stateHtml(pair, off) + '</div></div>';
}

/**
 * Gives the HTML of an answer: `md()` of its text, with a card for each good proposal block. `off` draws the cards
 * with no button (an earlier session of the chat). An answer with no good block gives exactly `md(text)`.
 */
export function linkCardsHtml(text, md, off) {
  return linkParts(text).map((p) => (p.link ? cardHtml(p.link, off) : md(p.text))).join('');
}

/** Binds the buttons of the cards one time for the page. `post(url, body)` is the POST function of main.js. */
export function initLinkCards(operations) {
  post = operations.post;
  document.addEventListener('click', (e) => {
    const button = e.target.closest && e.target.closest('[data-linkgo], [data-linkask]');
    if (!button || button.disabled) return;
    if (button.dataset.linkgo) { add(button.dataset.linkgo); return; }
    const pair = button.dataset.linkask;
    ask(pair);
    repaint(pair);
  });
}
