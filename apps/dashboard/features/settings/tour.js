import { hideSideNarrow, showSideBar } from '../../page/js/shell/activity-bar.js';

let ctx;
let byId, esc, setPage, syncUrl, renderList, renderDetail;
/** Wires the tour to the page. */
export function initTour(operations) {
  ctx = operations;
  ({ byId, esc, setPage, syncUrl, renderList, renderDetail } = operations);
  addEventListener('resize', paintTour);
}
// --- tour: after the guide, spotlight the real screen one region at a time ---
// What to do next stays the user's call; the tour only says what each part is for.
const TOUR = [
  { el: () => byId('actbar'), title: 'The icon bar',
    get body() { return 'From the top: Plans shows or hides the plan list (' + (ctx.IS_MAC ? '⌘B' : 'Ctrl+B') + '), Chats lists the chats, Ship shows the plans, Stats shows the run log. Settings is at the bottom.'; } },
  // on a phone the side bar and the plan view do not show together: each step shows the part that it points at
  { el: () => { showSideBar(); return document.querySelector('aside'); }, title: 'Your plans',
    body: 'Every .md file in each repo’s plans folder, grouped by client and project. Click one to open it. ' +
      'Plans that are running, or finished and waiting for your review, pin to the top of this list.' },
  { el: () => { hideSideNarrow(); return byId('detail'); }, title: 'The open plan',
    body: 'A plain-language summary, its status and tags, the controls to launch it, and the full plan text. ' +
      'A launched plan runs in the background; you can close the tab.' },
  { el: () => { showSideBar(); return document.querySelector('.launchbar'); }, title: 'Run several at once',
    body: 'Tick plans in the list (or double-click them) and they queue down here. One press starts them all.' },
  { el: () => ctx.nativeMenu ? document.querySelector('.mainhd .hdl') : byId('hdmenuBtn'), get title() { return ctx.nativeMenu ? 'The menu bar' : 'The ⋯ menu'; },
    get body() {
      return (ctx.nativeMenu ? 'Board, Scout, Checklist, Sticky Note, QA Reports, alerts and the theme are in the View menu; Settings and Add Project are in the Shipyard menu. '
        : 'Board, Scout, Checklist, QA reports, alerts and the theme are here. ') +
        'Add project brings back the walkthrough and the list of repos found on this machine. ' +
        'Settings is where you rename projects, change folders and edit launchers.';
    } },
];
export const tourState = { tourStep: -1 };
export function startTour() {
  setPage('dashboard'); syncUrl();   // the tour shows the Dashboard: the address is /dashboard also when no plan opens
  showSideBar();   // its steps point at the plan list and the launch bar: leave the Board or Files changed, show the list
  // open a plan first, so the plan pane shows something real rather than "Select a plan"
  if (!ctx.selected) {
    const first = ctx.plans.find((p) => !p.archived);
    if (first) { ctx.selected = first.key; renderList(); renderDetail(true); }
  }
  tourState.tourStep = 0;
  byId('tour').classList.add('open');
  setTimeout(paintTour, 150);
}
export function endTour() {
  tourState.tourStep = -1;
  byId('tour').classList.remove('open');
}
function paintTour() {
  if (tourState.tourStep < 0) return;
  const s = TOUR[tourState.tourStep];
  const els = [].concat(s.el()).filter(Boolean);
  if (!els.length) return endTour();
  const rs = els.map((e) => e.getBoundingClientRect());
  const pad = 6;
  const r = { left: Math.min(...rs.map((x) => x.left)) - pad, top: Math.min(...rs.map((x) => x.top)) - pad,
              right: Math.max(...rs.map((x) => x.right)) + pad, bottom: Math.max(...rs.map((x) => x.bottom)) + pad };
  const hole = byId('tourhole');
  hole.style.left = Math.max(0, r.left) + 'px'; hole.style.top = Math.max(0, r.top) + 'px';
  hole.style.width = (Math.min(innerWidth, r.right) - Math.max(0, r.left)) + 'px';
  hole.style.height = (Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) + 'px';
  const pop = byId('tourpop');
  pop.innerHTML = '<div class="tp-count">' + (tourState.tourStep + 1) + ' of ' + TOUR.length + '</div><b>' + s.title +
    '</b><p>' + esc(s.body) + '</p><div class="tp-foot"><button class="linkbtn" id="tourskip">' +
    (tourState.tourStep === TOUR.length - 1 ? '' : 'Skip tour') + '</button><span style="flex:1"></span>' +
    (tourState.tourStep ? '<button class="sm" id="tourprev">Back</button>' : '') +
    '<button class="sm primary" id="tournext">' + (tourState.tourStep === TOUR.length - 1 ? 'Done' : 'Next') + '</button></div>';
  // beside the region if it fits (right, left, below, above), else inside its top-left corner
  const pw = pop.offsetWidth, ph = pop.offsetHeight, gap = 14, W = innerWidth, H = innerHeight;
  const spots = [
    [r.right + gap, r.top], [r.left - gap - pw, r.top],
    [r.right - pw, r.bottom + gap], [r.right - pw, r.top - gap - ph],
  ];
  const fits = ([x, y]) => x >= 8 && x + pw <= W - 8 && y + ph <= H - 8 && y >= 8;
  let [x, y] = spots.find(fits) || [r.left + 24, r.top + 24];
  x = Math.min(Math.max(8, x), W - pw - 8); y = Math.min(Math.max(8, y), H - ph - 8);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
  byId('tourskip').addEventListener('click', endTour);
  byId('tournext').addEventListener('click', () => tourGo(1));
  if (byId('tourprev')) byId('tourprev').addEventListener('click', () => tourGo(-1));
  byId('tournext').focus();
}
export function tourGo(d) {
  const n = tourState.tourStep + d;
  if (n >= TOUR.length) return endTour();
  tourState.tourStep = Math.max(0, n);
  paintTour();
}
