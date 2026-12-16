import { icon } from '../../page/js/icons.js';
let ctx;
let byId, chatMetas, chatMetaKey, prDiff, esc, chatDraft, CHAT_MODES, chatSetMode, chatSendMsg, chatImgs, escA, paintSend;
export function initChatComposer(operations) {
  ctx = operations;
  ({ byId, chatMetas, chatMetaKey, prDiff, esc, chatDraft, CHAT_MODES, chatSetMode, chatSendMsg, chatImgs, escA, paintSend } = operations);
}
// --- the / and @ menu above the box; its items, place and pick live on the chat (c.menu) ---
/** Shows the / (commands) or @ (files) menu of the chat `c` for the word before the cursor, or hides it. */
function chatMenu(c) {
  const inp = c.$('cin'), M = c.$('cmenu'), mn = c.menu;
  const before = inp.value.slice(0, inp.selectionStart);
  const meta = chatMetas[chatMetaKey(c.p)] || { commands: [] };
  let m;
  mn.items = [];
  // a / at the start of any line or after a space, so a skill can be named on a later line too
  if ((m = /(^|\s)\/([^\s]*)$/.exec(before))) {
    const f = m[2].toLowerCase();
    mn.items = meta.commands.filter((x) => x.name.toLowerCase().includes(f))
      .sort((a, b) => (b.name.toLowerCase().startsWith(f) - a.name.toLowerCase().startsWith(f)))
      .slice(0, 60).map((x) => ({ ins: '/' + x.name + ' ', label: '/' + x.name, hint: x.hint, desc: x.description }));
    mn.at = before.length - m[2].length - 1;
  } else if ((m = /(^|\s)@([^\s]*)$/.exec(before))) {
    const f = m[2].toLowerCase(), df = prDiff[c.key];
    mn.items = ((df && df.files) || []).map((x) => x.path).filter((x) => x.toLowerCase().includes(f))
      .slice(0, 60).map((x) => ({ ins: '@' + x + ' ', label: x.slice(x.lastIndexOf('/') + 1), desc: x }));
    mn.at = before.length - m[2].length - 1;
  }
  if (!mn.items.length) { M.hidden = true; return; }
  mn.pick = Math.min(mn.pick, mn.items.length - 1);
  M.innerHTML = mn.items.map((x, n) => '<div class="cmi' + (n === mn.pick ? ' on' : '') + '" role="option" data-n="' + n + '">' +
    '<b>' + esc(x.label) + '</b>' + (x.hint ? ' <span class="dim">' + esc(x.hint) + '</span>' : '') +
    (x.desc ? '<div class="dim">' + esc(x.desc) + '</div>' : '') + '</div>').join('');
  M.hidden = false;
  M.querySelectorAll('[data-n]').forEach((el) => el.addEventListener('mousedown', (e) => { e.preventDefault(); chatMenuUse(c, +el.dataset.n); }));
  const on = M.querySelector('.on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}
/** Puts menu item `n` of the chat `c` into its box in place of the typed / or @ word. */
function chatMenuUse(c, n) {
  const inp = c.$('cin'), mn = c.menu, x = mn.items[n];
  if (!x) return;
  const pos = inp.selectionStart;
  inp.value = inp.value.slice(0, mn.at) + x.ins + inp.value.slice(pos).replace(/^\S*\s?/, '');
  const at = mn.at + x.ins.length;
  inp.setSelectionRange(at, at);
  chatDraft[c.key] = inp.value;
  mn.pick = 0;
  c.$('cmenu').hidden = true;
  inp.focus();
}
/** Tells if the caret at position `at` of a textarea is on its first or its last screen line (wrapped lines count). It copies the text into a hidden box of the same width and font and compares the tops of marks. */
function chatCaretRow(inp, at) {
  const cs = getComputedStyle(inp), d = document.createElement('div');
  for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textTransform', 'textIndent', 'tabSize', 'wordBreak']) d.style[p] = cs[p];
  const w = inp.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  Object.assign(d.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', boxSizing: 'content-box', padding: '0', border: '0', width: w + 'px', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
  const s = document.createElement('span'), c = document.createElement('span'), e = document.createElement('span');
  d.append(s, inp.value.slice(0, at), c, inp.value.slice(at), e);
  document.body.appendChild(d);
  const r = { first: c.offsetTop === s.offsetTop, last: c.offsetTop === e.offsetTop };
  d.remove();
  return r;
}
/** Handles a key in the box of the chat `c`: the menu keys, Shift+Tab (mode), ArrowUp and ArrowDown (sent messages) and Enter (send). */
function chatKey(c, e) {
  const M = c.$('cmenu'), mn = c.menu, h = c.hist;
  if (!M.hidden && mn.items.length) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      mn.pick = (mn.pick + (e.key === 'ArrowDown' ? 1 : -1) + mn.items.length) % mn.items.length;
      return chatMenu(c);
    }
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); return chatMenuUse(c, mn.pick); }
    if (e.key === 'Escape') { e.preventDefault(); M.hidden = true; return; }
  }
  if (e.key === 'Tab' && e.shiftKey) {
    e.preventDefault();
    const i = CHAT_MODES.findIndex(([v]) => v === c.$('cmode').value);
    return chatSetMode(c, CHAT_MODES[(i + 1) % CHAT_MODES.length][0], c.$('cmodel').value);
  }
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
    const inp = e.target, v = inp.value, a = inp.selectionStart, b = inp.selectionEnd, nl = String.fromCharCode(10);
    const up = e.key === 'ArrowUp';
    // only on the first line (up) or the last line (down), so the arrows still move inside a long message
    if (a !== b || (up ? v.lastIndexOf(nl, a - 1) !== -1 : v.indexOf(nl, b) !== -1)) return;
    const row = chatCaretRow(inp, a);   // a long line wraps: the caret can be on its 2nd screen line with no newline before it
    if (up ? !row.first : !row.last) return;
    if (up && h.at === -1) {
      const said = Object.values(c.items || {}).filter((it) => it.k === 'you' && it.text.trim())
        .sort((x, y) => x.i - y.i).map((it) => it.text.trim());
      h.list = [...(ctx.chatHist[c.key] || []).filter((t) => !said.includes(t)), ...said]
        .filter((t, n, all) => t !== all[n - 1]);
    }
    if (up ? !h.list.length || h.at === 0 : h.at === -1) return;
    e.preventDefault();
    if (up && h.at === -1) { h.draft = v; h.at = h.list.length; }
    h.at += up ? -1 : 1;
    if (h.at >= h.list.length) h.at = -1;
    inp.value = h.at === -1 ? h.draft : h.list[h.at];
    chatDraft[c.key] = inp.value;
    const at = up ? 0 : inp.value.length;
    inp.setSelectionRange(at, at);
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); chatSendMsg(c); }
}
// --- pasted images: scaled to at most 2000 px on the long side, so each stays under the API's 5 MB ---
async function chatImgLoad(file) {
  const url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.onerror = () => r(''); f.readAsDataURL(file); });
  if (!url) return null;
  let type = file.type, out = url;
  if (type !== 'image/gif') {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { return null; }
    const big = Math.max(img.naturalWidth, img.naturalHeight), k = big > 2000 ? 2000 / big : 1;
    if (k < 1 || url.length > 5e6 || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) {
      const cv = document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      out = cv.toDataURL('image/png'); type = 'image/png';
      if (out.length > 5e6) {
        g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
        out = cv.toDataURL('image/jpeg', 0.85); type = 'image/jpeg';
      }
    }
  }
  if (out.length > 6.9e6) return null;
  return { media_type: type, data: out.slice(out.indexOf(',') + 1), url: out };
}
/** Adds the picture files to the next message of the chat `c` (at most 10). */
async function chatAddImgs(c, files) {
  if (!c) return;
  const got = (await Promise.all(files.map(chatImgLoad)));
  if (got.includes(null)) alert('⚠️ An image could not be read, or it is larger than 5 MB. It is not attached.');
  const list = chatImgs[c.key] = [...(chatImgs[c.key] || []), ...got.filter(Boolean)];
  if (list.length > 10) { list.length = 10; alert('⚠️ One message takes at most 10 images. The rest are not attached.'); }
  if (c.live) paintImgs(c);
}
/** Paints the pictures that go with the next message of the chat `c`, each with a × that removes it. */
function paintImgs(c) {
  const S = c && c.$('cimgs');
  if (!S) return;
  S.innerHTML = (chatImgs[c.key] || []).map((x, n) => '<span class="cimg"><img src="' + escA(x.url) + '" alt="Pasted image ' + (n + 1) + '" title="Goes with the next message. Click to see it full size.">' +
    '<button data-imgx="' + n + '" aria-label="Do not send image ' + (n + 1) + '" title="Do not send this image">' + icon('x', 'solo') + '</button></span>').join('');
  S.querySelectorAll('[data-imgx]').forEach((b) => b.addEventListener('click', () => {
    chatImgs[c.key].splice(+b.dataset.imgx, 1);
    paintImgs(c);
    c.$('cin').focus();
  }));
  paintSend(c);
}

export { chatMenu, chatMenuUse, chatKey, chatImgLoad, chatAddImgs, paintImgs };
