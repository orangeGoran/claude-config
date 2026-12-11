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
  byId('seldlgt').textContent = (chip.querySelector('b') || chip).textContent.replace(/^⧉s*/, '').trim();
  byId('seldlgnote').hidden = true;
  byId('seldlgbody').textContent = chip.dataset.seltext;
  D.showModal();
});
// A click on the file name in the detail head copies it. The name stays; a small
// tooltip above it says the result for 2 s, and a live region tells screen readers.
// A drag-select keeps the normal browser selection and copies nothing.
let fnameTipT = 0;
document.addEventListener('click', async (e) => {
  const h = e.target.closest && e.target.closest('#detail h2.fname');
  if (!h || selectionIn(h)) return;
  const ok = await copyText(h.textContent);
  h.dataset.tip = ok ? 'Copied!' : 'Copy failed';
  let live = byId('copylive');
  if (!live) {
    live = document.createElement('span');
    live.id = 'copylive'; live.className = 'srOnly'; live.setAttribute('aria-live', 'polite');
    document.body.appendChild(live);
  }
  live.textContent = h.dataset.tip;
  clearTimeout(fnameTipT);
  fnameTipT = setTimeout(() => { delete h.dataset.tip; live.textContent = ''; }, 2000);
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

export { initCopy, selectionIn, selectionLive, copyText };
