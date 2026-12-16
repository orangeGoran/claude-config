// Tests of the full-size image view (image-view.js) with a small fake document: no browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** Gives a fake element with the parts that image-view.js uses. */
function el(tag, parent, matches = []) {
  const kids = [], on = {};
  const e = {
    tag, parent, kids, on, alt: 'Pasted image 1', src: 'data:image/png;base64,AAAA',
    set innerHTML(h) { kids.length = 0; if (h.startsWith('<img')) kids.push(el('img', e)); },
    get firstChild() { return kids[0]; },
    appendChild(k) { k.parent = e; kids.push(k); },
    remove() { const i = e.parent.kids.indexOf(e); if (i >= 0) e.parent.kids.splice(i, 1); },
    addEventListener(t, f) { (on[t] ||= []).push(f); },
    removeEventListener(t, f) { on[t] = (on[t] || []).filter((x) => x !== f); },
    closest(sel) { for (let n = e; n; n = n.parent) if ((n.matches || []).some((m) => sel.includes(m))) return n; return null; },
    matches,
  };
  return e;
}
const docOn = {};
const body = el('body', null);
globalThis.document = {
  body,
  addEventListener(t, f) { (docOn[t] ||= []).push(f); },
  removeEventListener(t, f) { docOn[t] = (docOn[t] || []).filter((x) => x !== f); },
  createElement: (t) => el(t, null),
};
const { initImageView } = await import('./image-view.js');
initImageView((s) => s);
const ev = (target, extra = {}) => ({ target, preventDefault() { this.stopped = true; }, stopPropagation() {}, ...extra });

test('a click on an image of the new-session sheet opens the view inside the open dialog', () => {
  const dlg = el('dialog', body, ['dialog[open]']);
  const box = el('span', el('div', dlg, ['#newimgs .cimg img']));
  const img = el('img', box, []);
  img.matches = ['#newimgs .cimg img'];
  docOn.click.forEach((f) => f(ev(img)));
  const view = dlg.kids.find((k) => k.className === 'imgview');
  assert.ok(view, 'the view is a child of the dialog (the top layer), not of the body');
  assert.equal(view.firstChild.src, img.src);
  assert.equal(body.kids.filter((k) => k.className === 'imgview').length, 0);
  // Esc closes the view, and the dialog's cancel is stopped while the view is open
  const cancel = ev(dlg); dlg.on.cancel.forEach((f) => f(cancel));
  assert.ok(cancel.stopped, 'Esc does not close the dialog under the view');
  const esc = ev(view, { key: 'Escape' }); docOn.keydown.forEach((f) => f(esc));
  assert.equal(dlg.kids.includes(view), false);
  assert.equal((dlg.on.cancel || []).length, 0, 'the dialog closes on Esc again');
});

test('a click on a chat message image outside a dialog opens the view in the body', () => {
  const img = el('img', el('div', body), []);
  img.matches = ['.amsg .cimg img'];
  docOn.click.forEach((f) => f(ev(img)));
  const view = body.kids.find((k) => k.className === 'imgview');
  assert.ok(view);
  view.on.click.forEach((f) => f(ev(view)));
  assert.equal(body.kids.includes(view), false);
});
