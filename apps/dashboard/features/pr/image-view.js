export function initImageView(escA) {
// a click on a picture in a chat message, one waiting to be sent, or one in a PR body shows it full size; a click or Esc closes it
document.addEventListener('click', (e) => {
  const im = e.target.closest && e.target.closest('.amsg .cimg img, [data-c="cimgs"] .cimg img, .ctimgs .cimg img, .prbody img.primg');
  if (!im) return;
  e.preventDefault(); e.stopPropagation();
  const v = document.createElement('div');
  v.className = 'imgview';
  v.innerHTML = '<img alt="' + escA(im.alt) + '">';
  v.firstChild.src = im.src;
  const close = () => { v.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); close(); } };
  v.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(v);
}, true);
}
