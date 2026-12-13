import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONS, icon, fillIcons, setIconText } from '../page/js/icons.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** Gives the page and feature source files (no tests) below the dashboard folder. */
function sources() {
  const out = [];
  const visit = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) visit(p);
      else if (/\.(js|mjs)$/.test(e.name) && !/\.test\.mjs$|selftest/.test(e.name)) out.push(p);
    }
  };
  visit(path.join(ROOT, 'page'));
  visit(path.join(ROOT, 'features'));
  return out;
}

test('icon: an inline line icon with the class ico, the extra classes and aria-hidden', () => {
  assert.equal(icon('x'), '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICONS.x + '</svg>');
  assert.match(icon('x', 'solo'), /^<svg class="ico solo" /);
  assert.equal(icon('no-such-icon'), '', 'an unknown name gives no markup');
});

test('icon: no shape holds an emoji or a text glyph', () => {
  for (const [name, shapes] of Object.entries(ICONS)) {
    assert.doesNotMatch(shapes, /[^\x20-\x7e]/, name + ' has only ASCII SVG markup');
    assert.doesNotMatch(shapes, /<text/, name + ' draws no text');
  }
});

test('fillIcons: replaces each {{ico:name}} and {{ico:name classes}} mark of an HTML text', () => {
  assert.equal(fillIcons('<b>{{ico:check}}Done</b>'), '<b>' + icon('check') + 'Done</b>');
  assert.equal(fillIcons('{{ico:x solo}}'), icon('x', 'solo'));
});

test('setIconText: the icon and the escaped text, so textContent stays the plain text', () => {
  const el = { innerHTML: '' };
  setIconText(el, 'scout', 'a <b> & c');
  assert.equal(el.innerHTML, icon('scout') + 'a &lt;b&gt; &amp; c');
});

test('page.html: every {{ico:…}} mark names a known icon, and the served shell has no mark left', () => {
  const html = readFileSync(path.join(ROOT, 'page/page.html'), 'utf8');
  const names = [...html.matchAll(/\{\{ico:([A-Za-z]+)/g)].map((m) => m[1]);
  assert.ok(names.length >= 15, 'the header and menu use the marks');
  for (const n of names) assert.ok(ICONS[n], 'page.html names a known icon: ' + n);
  assert.doesNotMatch(fillIcons(html), /\{\{ico:/);
  assert.match(readFileSync(path.join(ROOT, 'routes/page.mjs'), 'utf8'), /fillIcons\(/, 'the page route fills the marks');
});

test('page and feature code: every icon(...) and setIconText(...) call with a literal name names a known icon', () => {
  const unknown = [];
  for (const f of sources()) {
    const src = readFileSync(f, 'utf8');
    const names = [
      ...[...src.matchAll(/\bicon\(\s*'([A-Za-z]+)'/g)].map((m) => m[1]),
      ...[...src.matchAll(/\bsetIconText\([^,]+,\s*'([A-Za-z]+)'/g)].map((m) => m[1]),
      ...[...src.matchAll(/\b(?:icon|setIconText)\([^'()]*\? '([A-Za-z]+)' : '([A-Za-z]+)'/g)].flatMap((m) => [m[1], m[2]]),
    ];
    for (const n of names) if (!ICONS[n]) unknown.push(path.relative(ROOT, f) + ': ' + n);
  }
  assert.deepEqual(unknown, []);
});

test('the header and the ⋯ menu show line icons, not emoji', () => {
  const html = readFileSync(path.join(ROOT, 'page/page.html'), 'utf8');
  const menu = html.slice(html.indexOf('<div id="hdmenu"'), html.indexOf('<div id="scopemenu"'));
  assert.doesNotMatch(menu, /[\u{1F300}-\u{1FAFF}☀-➿▦]/u, 'no emoji or font glyph in the menu');
  for (const n of ['board', 'scout', 'checklist', 'fleet', 'test', 'note', 'settings', 'bellOff', 'moon']) assert.ok(menu.includes('{{ico:' + n + '}}'), n);
});
