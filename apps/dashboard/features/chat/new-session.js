import { icon } from '../../page/js/icons.js';
let ctx, byId, paletteOpen, closeSearch, find, scopeHas, esc, escA, projPill, chatImgLoad, post, refresh, openSession, keepTab, focusChat, IS_MAC;
// --- new session sheet ---
// Pure functions of the ⌘N sheet (no document, no state), so the test runs them outside the page.
/**
 * Gives the project names of `state` in two lists: `pick`, the projects that the pick `scope` holds (`has(scope, name, state)`),
 * with `openProject` first when it is one of them, and `other`, the rest, in the state order.
 */
function sheetProjects(state, scope, openProject, has) {
  const all = state.map((s) => s.name), names = all.filter((n) => has(scope, n, state));
  const pick = names.includes(openProject) ? [openProject, ...names.filter((n) => n !== openProject)] : names;
  return { pick, other: all.filter((n) => !names.includes(n)) };
}
/** Gives true for the key that opens the sheet: ⌃N on macOS, Alt+N on another system (its browsers keep Ctrl+N). */
function newKeyOf(e, isMac) {
  if (e.code !== 'KeyN' || e.metaKey || e.shiftKey) return false;
  return isMac ? e.ctrlKey && !e.altKey : e.altKey && !e.ctrlKey;
}
/**
 * Gives true for the key that starts the sheet's chat: Enter, as in the chat box (Shift+Enter makes a new line).
 * ⌘Enter on macOS and Ctrl+Enter elsewhere also start. Never while an input method builds a word.
 */
function submitKeyOf(e, isMac) {
  if (e.key !== 'Enter' || e.altKey || e.shiftKey || e.isComposing) return false;
  if (!e.metaKey && !e.ctrlKey) return true;
  return isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}
/**
 * Gives true for the key that starts the sheet's chat in the background: ⌥Enter on macOS, Alt+Enter on another system.
 * The page then stays where it is. Never while an input method builds a word.
 */
function bgKeyOf(e) {
  return e.key === 'Enter' && e.altKey && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.isComposing;
}
/**
 * Refreshes until `find(key)` gives the item, at most 20 more times with `wait(250)` between. One refresh is not enough:
 * refresh() returns at once while another refresh runs. Gives true when the item is there, else false.
 */
async function waitForItem(key, refresh, find, wait) {
  await refresh();
  for (let n = 0; n < 20 && !find(key); n++) { await wait(250); await refresh(); }
  return !!find(key);
}
/** Gives true when the draft `d` holds no text and no image (the picked project alone is not a draft). */
function draftEmpty(d) {
  return !(d && ((d.text || '').trim() || (d.imgs && d.imgs.length)));
}
/**
 * Gives the saved form of the draft `d`: its text, project and images without the `url` (the url repeats the data).
 * With `withImgs` false, the images stay out (for a browser store that is too full for them).
 */
function draftToSave(d, withImgs = true) {
  return { text: d.text || '', proj: d.proj || '', imgs: withImgs ? (d.imgs || []).map((x) => ({ media_type: x.media_type, data: x.data })) : [] };
}
/** Gives the draft of the saved form `o` (bad or missing values give an empty draft); each image gets its `url` again. */
function draftFromSaved(o) {
  if (!o || typeof o !== 'object') return { text: '', proj: '', imgs: [] };
  const imgs = Array.isArray(o.imgs) ? o.imgs.filter((x) => x && typeof x.media_type === 'string' && typeof x.data === 'string')
    .slice(0, 10).map((x) => ({ media_type: x.media_type, data: x.data, url: 'data:' + x.media_type + ';base64,' + x.data })) : [];
  return { text: typeof o.text === 'string' ? o.text : '', proj: typeof o.proj === 'string' ? o.proj : '', imgs };
}
// --- end new session sheet ---
const DRAFT_KEY = 'dash-new-draft';
const NEW_CHOICES = [['ask', 'Ask about the project'], ['plan', 'New plan']];
let sheetBusy = false;
// the typed text, the picked project and the pasted images of the sheet: a switch of the choice, a close and a reload keep them;
// only Clear and a started chat empty them
let sheetDraft = loadDraft();
// goes up each time the draft is emptied: images that load after a Clear or a start do not go into the new draft
let sheetGen = 0;
/** Gives the draft saved in this browser, or an empty draft. */
function loadDraft() {
  try { return draftFromSaved(JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')); } catch { return draftFromSaved(null); }
}
/** Saves the draft in this browser; when the store is too full for the images, it saves the text and the project only. */
function saveDraft() {
  try {
    if (draftEmpty(sheetDraft) && !sheetDraft.proj) { localStorage.removeItem(DRAFT_KEY); return; }
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draftToSave(sheetDraft))); } catch { localStorage.setItem(DRAFT_KEY, JSON.stringify(draftToSave(sheetDraft, false))); }
  } catch {}
}
/** Empties the text and the images of the draft; the picked project stays. */
function clearDraft() {
  sheetDraft = { text: '', proj: sheetDraft.proj, imgs: [] }; sheetGen++;
  saveDraft();
}
/** Turns the Clear button on only when the draft has text or images. */
function paintClear() {
  const b = byId('newclear');
  if (b) b.disabled = draftEmpty(sheetDraft);
}
/**
 * Opens the new-session sheet (⌃N or Alt+N, ⌘N in Shipyard, the palette) on the last choice used in this browser.
 * The sheet shows the last draft (text, project, images) until Clear or a started chat empties it.
 * With text (the palette's "New chat" row), the box gets that text.
 */
function openNewSession(choice, text) {
  const { state, projScope, selected } = ctx;
  if (paletteOpen()) closeSearch(false);
  const D = byId('newdlg');
  if (text) { sheetDraft.text = text; saveDraft(); }
  let pick = choice;
  if (!pick) { try { pick = localStorage.getItem('dash-new-choice'); } catch {} }
  if (!NEW_CHOICES.some(([id]) => id === pick)) pick = 'ask';
  try { localStorage.setItem('dash-new-choice', pick); } catch {}
  const { pick: inPick, other } = sheetProjects(state, projScope, find(selected)?.project, scopeHas);
  const projs = [...inPick, ...other];
  const head = '<h3 id="newdlgt">New session</h3><div class="newchoices" role="group" aria-label="What to start">' +
    NEW_CHOICES.map(([id, label]) => '<button type="button" data-choice="' + id + '" aria-pressed="' + (id === pick) + '">' + esc(label) + '</button>').join('') + '</div>';
  const plan = pick === 'plan';
  const projOf = (n) => state.find((s) => s.name === n) || {};
  const okFor = (n) => !plan || projOf(n).hasPlanSkill;
  // the draft's project stays picked across a switch of the choice; else the first project that can start
  const firstOk = sheetDraft.proj && projs.includes(sheetDraft.proj) && okFor(sheetDraft.proj) ? sheetDraft.proj : projs.find(okFor);
  // one button per project: the projects of the pick first, then the projects that the project picker hides
  const projBtn = (n) => {
    const off = !okFor(n);
    return '<button type="button" class="newpj" data-newproj="' + escA(n) + '" aria-pressed="' + (n === firstOk) + '"' +
      (off ? ' disabled title="This project has no /skill-1-plan. Set it up with /bootstrap-project first."' : ' title="' + escA(n) + '"') + '>' +
      projPill(n) + esc(n) + '</button>';
  };
  const body = '<form id="newform" class="newform">' +
    (projs.length ? '<div class="newf-proj"><span>Project</span><input type="hidden" id="newproj" value="' + escA(firstOk || '') + '">' +
      '<div class="newpjs" role="group" aria-label="Project">' + inPick.map(projBtn).join('') + '</div>' +
      (other.length ? '<div class="newpjo dim">' + (inPick.length ? 'Other projects' : 'All projects') + '</div><div class="newpjs" role="group" aria-label="Other projects">' +
        other.map(projBtn).join('') + '</div>' : '') + '</div>'
      : '<p class="dim">No project yet.</p>') +
    '<textarea id="newtext" aria-label="' + (plan ? 'What should the plan do?' : 'Your question') + '" placeholder="' +
      (plan ? 'What should the plan do?' : 'Ask about the project… (paste or drop images here)') + '"></textarea>' +
    '<div id="newimgs" class="cimgs"></div>' +
    '<p class="hint dim newf-keys">Enter starts, ' + (IS_MAC ? '⌥' : 'Alt+') + 'Enter starts in background, Shift+Enter new line</p>' +
    '<p class="bad" id="newerr" hidden></p>' +
    // as the merge box of a PR: the option on the left, the buttons on the right
    '<div class="newf-acts"><label class="newf-bg" title="Start the chat and stay on this page. The chat shows in the Chats section.">' +
      '<input type="checkbox" id="newbg"' + (bgPicked() ? ' checked' : '') + '> Start in background</label>' +
    '<button type="button" id="newclear" title="Empty the text and the images">Clear</button>' +
    '<button type="button" id="newcancel">Cancel</button>' +
    '<button class="primary" type="submit" id="newgo"' +
      (firstOk ? '' : ' disabled') + '>Start chat</button></div></form>';
  D.innerHTML = '<div class="newform">' + head + body + '</div>';
  D.querySelectorAll('[data-choice]').forEach((el) => el.addEventListener('click', () => openNewSession(el.dataset.choice)));
  byId('newcancel').addEventListener('click', () => D.close());
  byId('newclear').addEventListener('click', () => {
    clearDraft();
    if (ta) ta.value = '';
    paintSheetImgs();
    (ta || byId('newcancel')).focus();
  });
  const ta = byId('newtext');
  D.querySelectorAll('[data-newproj]').forEach((el) => el.addEventListener('click', () => {
    sheetDraft.proj = byId('newproj').value = el.dataset.newproj;
    saveDraft();
    D.querySelectorAll('[data-newproj]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    byId('newgo').disabled = false;
    ta.focus();
  }));
  if (ta) {
    ta.value = sheetDraft.text;
    ta.addEventListener('input', () => { sheetDraft.text = ta.value; saveDraft(); paintClear(); });
    byId('newform').addEventListener('submit', (e) => { e.preventDefault(); sheetStart(pick, byId('newbg').checked); });
    // the box stays as you left it in this browser
    byId('newbg').addEventListener('change', (e) => { try { localStorage.setItem('dash-new-bg', e.target.checked ? '1' : ''); } catch {} });
    // a pasted or dropped picture goes with the first message, as in the chat box
    ta.addEventListener('paste', (e) => {
      const d = e.clipboardData, fs = [...(d ? d.files : [])].filter((f) => f.type.startsWith('image/'));
      if (!fs.length) return;
      if (!d.types.includes('text/plain')) e.preventDefault();
      sheetAddImgs(fs);
    });
    const form = byId('newform');
    form.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
    form.addEventListener('drop', (e) => {
      const fs = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
      if (!fs.length) return;
      e.preventDefault();
      sheetAddImgs(fs);
    });
    paintSheetImgs();
    // its own listener: the global keydown listener returns while the sheet owns the keys
    ta.addEventListener('keydown', (e) => {
      if (bgKeyOf(e)) { e.preventDefault(); sheetStart(pick, true); } else if (submitKeyOf(e, IS_MAC)) { e.preventDefault(); sheetStart(pick, byId('newbg').checked); }
    });
  }
  if (!D.open) D.showModal();
  (ta || byId('newcancel')).focus();
}
/** Gives true when "Start in background" was on at the last start in this browser. */
function bgPicked() { try { return localStorage.getItem('dash-new-bg') === '1'; } catch { return false; } }
/** Adds the image files `files` to the sheet's draft, scaled as in the chat box; a sheet opened again meanwhile keeps its own. */
async function sheetAddImgs(files) {
  const gen = sheetGen;
  const got = await Promise.all(files.map(chatImgLoad));
  if (gen !== sheetGen) return;
  if (got.includes(null)) alert('⚠️ An image could not be read, or it is larger than 5 MB. It is not attached.');
  const list = sheetDraft.imgs = [...sheetDraft.imgs, ...got.filter(Boolean)];
  if (list.length > 10) { list.length = 10; alert('⚠️ One message takes at most 10 images. The rest are not attached.'); }
  saveDraft();
  paintSheetImgs();
}
/** Draws the sheet's pasted images, each with a ✕ that takes it out. */
function paintSheetImgs() {
  paintClear();
  const S = byId('newimgs');
  if (!S) return;
  S.innerHTML = sheetDraft.imgs.map((x, n) => '<span class="cimg"><img src="' + escA(x.url) + '" alt="Pasted image ' + (n + 1) + '" title="Goes with the first message. Click to see it full size.">' +
    '<button type="button" data-imgx="' + n + '" aria-label="Do not send image ' + (n + 1) + '" title="Do not send this image">' + icon('x', 'solo') + '</button></span>').join('');
  S.querySelectorAll('[data-imgx]').forEach((b) => b.addEventListener('click', () => {
    sheetDraft.imgs.splice(+b.dataset.imgx, 1);
    saveDraft();
    paintSheetImgs();
    byId('newtext').focus();
  }));
}
/**
 * Starts the project chat of the sheet; a second click or Enter while a start runs does nothing.
 * With `bg` true, the sheet closes and the page stays where it is: the new chat only shows in the Chats section.
 */
async function sheetStart(type, bg = false) {
  const { chatMode, chatModel } = ctx;
  if (sheetBusy) return;
  const D = byId('newdlg'), go = byId('newgo'), errEl = byId('newerr'), gen = sheetGen;
  const project = byId('newproj')?.value, text = byId('newtext').value;
  const images = sheetDraft.imgs.map((x) => ({ media_type: x.media_type, data: x.data }));
  if (!project) return;
  sheetBusy = true; go.disabled = true; errEl.hidden = true;
  let r;
  try {
    r = await post('/api/project-chat', { project, type, text, images, mode: chatMode, model: chatModel || 'default' });
  } catch (e) {
    r = { error: String((e && e.message) || e) };
  } finally { sheetBusy = false; if (document.contains(go)) go.disabled = false; }
  // Clear was pressed while the start ran: the draft on screen now is not this start's
  const same = gen === sheetGen;
  if (!r || !r.ok) {
    // post() alerts r.output; a 400 answer ({ error }) has no output, so it shows here
    // (in the form on screen now: a switch of the choice during the start made a new one)
    const shown = !same ? null : document.contains(errEl) ? errEl : byId('newerr');
    if (r && r.error && !r.output) { if (shown) { shown.textContent = r.error; shown.hidden = false; } else alert('⚠️ ' + r.error); }
    return;
  }
  if (!same) { refresh(); return; }   // the chat shows in the Chats section; the open sheet stays as it is
  // the draft was sent: the next open starts with an empty box on the same project
  D.close(); D.innerHTML = ''; clearDraft();
  if (bg) { refresh(); return; }   // in the background: the page stays where it is
  const key = project + '/' + r.slug;
  if (!await waitForItem(key, refresh, find, (ms) => new Promise((res) => setTimeout(res, ms))))
    return alert('The chat started. Open it from the Chats section of ' + project + ' when it shows.');
  openSession(key); keepTab(key); focusChat();
}
let newDownOut = false;
/** Gives true when the mouse event `e` is outside the box of element `el` (on a dialog's backdrop). */
const outsideOf = (el, e) => { const r = el.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };

export { newKeyOf, openNewSession };
/** Sets page operations and binds the sheet backdrop. */
export function initNewSession(operations) {
  ctx = operations;
  ({ byId, paletteOpen, closeSearch, find, scopeHas, esc, escA, projPill, chatImgLoad, post, refresh, openSession, keepTab, focusChat, IS_MAC } = ctx);
  byId('newdlg').addEventListener('click', (e) => {
    const out = e.target === e.currentTarget && newDownOut && outsideOf(e.currentTarget, e);
    newDownOut = false;
    if (out) e.currentTarget.close();
  });
  byId('newdlg').addEventListener('mousedown', (e) => { newDownOut = e.target === e.currentTarget && outsideOf(e.currentTarget, e); });
}
