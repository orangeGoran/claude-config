// ---- favicon mood ring ----
// the 16px tab should answer "is the fleet working, or does it want me?" on its own.
// running/waiting = machine's turn; dead/done = your turn, most urgent first.
// idle shows the Shipyard icon itself (the href the page starts with), not an emoji
const MOODS = [['live', '🏃'], ['inflight', '⏳'], ['bad', '💀'],
               ['ready', '✅'], ['idle', '']];
let APP_ICON;
let byId;
let lastMood = '', baseTitle = 'Shipyard', countTitle = '', selTitle = '';
export const unseen = [];   // alerts that rang while you were away, newest last
export function setMood(counts) {
  const [key, face] = MOODS.find(([k]) => k === 'idle' || counts[k]);
  const n = counts[key] || 0;
  const mood = face + n;
  if (mood === lastMood) return;   // the 5s poll must not churn the DOM
  lastMood = mood;
  byId('favicon').href = face ? 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    '<text x="32" y="46" font-size="56" text-anchor="middle">' + face + '</text></svg>') : APP_ICON;
  countTitle = n ? '(' + n + ') ' : '';
  paintTitle();
}
// the open plan names the tab: "(4) #667 navigation-settings-help", so a row of Plans tabs tells apart
export function setSelTitle(p) {
  // a project chat has no file name: its slug (chat-<stamp>) says nothing, so its title names the tab
  selTitle = p ? (p.pr ? '#' + p.pr.number + ' ' : '') + (p.kind === 'chat' ? p.title || p.slug
    : (p.file || p.name || '').replace(/^\d{8}-\d{6}-/, '').replace(/\.md$/, '')) : '';
  paintTitle();
}
// While you are in another app, each alert also goes in front of the tab title, so you can
// see which tab rang. Coming back to the tab clears it.
export function paintTitle() {
  baseTitle = countTitle + (selTitle || 'Shipyard');
  const last = unseen[unseen.length - 1];
  document.title = last ? '🔔 ' + (unseen.length > 1 ? '+' + (unseen.length - 1) + ' ' : '') + last + ' — ' + baseTitle : baseTitle;
}
function clearUnseen() { if (unseen.length) { unseen.length = 0; paintTitle(); } }
export function initFaviconRing(getById) {
  byId = getById;
  APP_ICON = byId('favicon').href;
  window.addEventListener('focus', clearUnseen);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && document.hasFocus()) clearUnseen(); });
}
