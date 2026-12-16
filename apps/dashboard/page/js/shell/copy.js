const byId = (i) => document.getElementById(i);
// Every repaint assigns innerHTML, which replaces the nodes a selection is
// anchored in and so silently drops whatever the user had highlighted. These
// let a repaint hold off until the selection is released.
const selectionIn = (el) => {
  const s = window.getSelection();
  if (!el || !s || !s.rangeCount || s.isCollapsed) return false;
  return !!s.anchorNode && el.contains(s.anchorNode);
};
const selectionLive = () =>
  ['detail', 'side', 'logbody', 'runstrip', 'board'].some((id) => selectionIn(byId(id)));
function initCopy() {
// navigator.clipboard exists only in a secure context. 127.0.0.1 and *.localhost
// qualify; a vanity domain like http://shipyard.test does not — and that is the URL
// this server prefers when /etc/hosts has it. Fall back to the legacy path there.
// the text a chat chip stands for: the selected lines that went (or go) with a message
document.addEventListener('click', (e) => {
  const chip = e.target.closest && e.target.closest('.cview[data-seltext]');
  if (!chip) return;
  e.preventDefault();
  const D = byId('seldlg');
  byId('seldlgt').textContent = (chip.querySelector('b') || chip).textContent.trim();
  byId('seldlgnote').hidden = true;
  byId('seldlgbody').textContent = chip.dataset.seltext;
  D.showModal();
});
// A click on the file name in the detail head copies it. The name stays; a small
// tooltip above it says the result for 2 s (copyTip). A drag-select keeps the
// normal browser selection and copies nothing.
document.addEventListener('click', async (e) => {
  const h = e.target.closest && e.target.closest('#detail h2.fname');
  if (!h || selectionIn(h)) return;
  copyTip(h, await copyText(h.textContent));
});
// Any element with data-copy-tip (the chat session id) copies that text on a click,
// or on Enter or Space when it has the focus, and says the result the same way.
const copyTipEl = (e) => e.target.closest && e.target.closest('[data-copy-tip]');
document.addEventListener('click', async (e) => {
  const el = copyTipEl(e);
  if (!el || selectionIn(el)) return;
  copyTip(el, await copyText(el.dataset.copyTip));
});
document.addEventListener('keydown', async (e) => {
  const el = (e.key === 'Enter' || e.key === ' ') && copyTipEl(e);
  if (!el) return;
  e.preventDefault();
  copyTip(el, await copyText(el.dataset.copyTip));
});
byId('seldlgx').addEventListener('click', () => byId('seldlg').close());
byId('seldlg').addEventListener('click', (e) => { if (e.target.id === 'seldlg') e.currentTarget.close(); });
byId('seldlgcopy').addEventListener('click', async (e) => {
  const b = e.currentTarget, ok = await copyText(byId('seldlgbody').textContent);
  b.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => { b.textContent = 'Copy'; }, 1400);
});
}
async function copyText(text) {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

const tipTimers = new WeakMap();
/**
 * Shows the copy result `ok` on the element `el`: a small tooltip above it ("Copied!" or "Copy failed",
 * from its data-tip and the CSS of .copytip) for 2 s, and the same words in a live region for screen readers.
 * The text of `el` does not change, so the row does not move.
 */
function copyTip(el, ok) {
  const words = ok ? 'Copied!' : 'Copy failed';
  el.dataset.tip = words;
  const doc = globalThis.document;
  let live = doc && doc.getElementById('copylive');
  if (doc && !live) {
    live = doc.createElement('span');
    live.id = 'copylive'; live.className = 'srOnly'; live.setAttribute('aria-live', 'polite');
    doc.body.appendChild(live);
  }
  if (live) live.textContent = words;
  clearTimeout(tipTimers.get(el));
  tipTimers.set(el, setTimeout(() => { delete el.dataset.tip; if (live) live.textContent = ''; }, 2000));
}

export { initCopy, selectionIn, selectionLive, copyText, copyTip };
