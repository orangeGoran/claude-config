export function initImageView(escA) {
// a click on a picture in a chat message, one waiting to be sent (chat box or new-session sheet), or one in a PR body shows it full size;
// a click or Esc closes it
document.addEventListener('click', (e) => {
  const im = e.target.closest && e.target.closest('.amsg .cimg img, [data-c="cimgs"] .cimg img, #newimgs .cimg img, .ctimgs .cimg img, .prbody img.primg');
  if (!im) return;
  e.preventDefault(); e.stopPropagation();
  const v = document.createElement('div');
  v.className = 'imgview';
  v.innerHTML = '<img alt="' + escA(im.alt) + '">';
  v.firstChild.src = im.src;
  // a modal dialog is in the top layer: the view goes inside it, else it shows behind the dialog
  const dlg = im.closest('dialog[open]');
  // Esc closes the view only, not the dialog under it
  const keep = (c) => c.preventDefault();
  const close = () => { v.remove(); document.removeEventListener('keydown', onKey, true); if (dlg) dlg.removeEventListener('cancel', keep); };
  const onKey = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); close(); } };
  v.addEventListener('click', (c) => { c.stopPropagation(); close(); });
  document.addEventListener('keydown', onKey, true);
  if (dlg) dlg.addEventListener('cancel', keep);
  (dlg || document.body).appendChild(v);
}, true);
}
