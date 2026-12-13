// Unit tests of apps/dashboard/page/js/markdown.js, the markdown renderer of the page, and of how page/js/main.js imports
// it and page/js/text.js (browser modules), with made-up text and repos. text.test.mjs tests text.js itself.
//
//   node --test apps/dashboard/test/markdown.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as mdM from '../page/js/markdown.js';
import * as textM from '../page/js/text.js';
import * as iconsM from '../page/js/icons.js';
import { prImageTarget } from '../features/pr/pr-images.mjs';
import { CASES as PR_IMAGE_CASES } from './pr-image-cases.mjs';

const MD_FILE = new URL('../page/js/markdown.js', import.meta.url);
const TEXT_FILE = new URL('../page/js/text.js', import.meta.url);
const ICONS_FILE = new URL('../page/js/icons.js', import.meta.url);
const APP_FILE = new URL('../page/js/main.js', import.meta.url);

const PR_ID = '0b6c2f1e-1111-4a2b-9c3d-000000000001';
const PR_ASSET = 'https://github.com/user-attachments/assets/' + PR_ID;
const FENCE3 = '`'.repeat(3);

// the renderer with setters of its shared state; each test that uses it calls reset() at its start and in a finally
const t = {
  inline: mdM.inline, md: mdM.md, prImgSrc: mdM.prImgSrc,
  setPr: (v) => { mdM.mdState.prImg = v; }, setIssues: (v) => { mdM.mdState.issues = v; },
};
const reset = () => { mdM.mdState.issues = ''; mdM.mdState.prImg = null; };

// the code of a module file, with no comments
const code = (file) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
// the import statement of a module in main.js: { names, app } (names: the imported names, app: the text of main.js)
const appImport = (mod) => {
  const app = readFileSync(APP_FILE, 'utf8');
  const re = new RegExp("import \\{([^}]*)\\} from '\\./" + mod.replace('.', '\\.') + "';");
  const m = re.exec(app);
  assert.ok(m, "main.js imports './" + mod + "'");
  return { names: m[1].split(',').map((s) => s.trim()).filter(Boolean), app };
};
// main.js after its last import line
const appBody = () => {
  const app = readFileSync(APP_FILE, 'utf8');
  const last = [...app.matchAll(/^import [\s\S]*? from '[^']+';$/gm)].at(-1);
  return app.slice(last.index + last[0].length);
};

test('markdown.js declares its state as one exported object', () => {
  assert.match(readFileSync(MD_FILE, 'utf8'), /^export const mdState = \{ issues: '', prImg: null \};$/m);
});

test('markdown.js, icons.js and text.js are pure: no document, no window, no localStorage; markdown.js imports only text.js and icons.js', () => {
  for (const file of [MD_FILE, TEXT_FILE, ICONS_FILE]) {
    const c = code(file);
    for (const word of ['document', 'window', 'localStorage']) assert.doesNotMatch(c, new RegExp('\\b' + word + '\\b'), file.pathname + ': ' + word);
  }
  assert.doesNotMatch(code(TEXT_FILE), /\bimport\b/, 'text.js has no import');
  const imports = code(MD_FILE).split('\n').filter((l) => /\bimport\b/.test(l));
  assert.deepEqual(imports, ["import { BT, esc } from './text.js';", "import { icon } from './icons.js';"]);
});

test('the page: an emoji of a page control shows as its line icon, inline code and the plain text stay as they are', () => {
  reset();
  try {
    const h = t.inline('the 🧪 Test line drawer, ▶️ Run now and **⋯ menu**');
    assert.equal(h, 'the ' + iconsM.icon('test', 'solo') + ' Test line drawer, ' + iconsM.icon('play', 'solo') + ' Run now and <b>' +
      iconsM.icon('more', 'solo') + ' menu</b>', 'each emoji (with or without U+FE0F) is its icon');
    assert.doesNotMatch(h, /🧪|▶|⋯|\uFE0F/, 'no emoji is left');
    for (const [e, name] of Object.entries(mdM.EMOJI_ICONS)) {
      assert.ok(iconsM.ICONS[name], e + ' maps to the icon ' + name + ', and icons.js has it');
      assert.equal(t.inline(e), iconsM.icon(name, 'solo'), e);
    }
    assert.equal(t.inline('`🧪 test`'), '<code>🧪 test</code>', 'inline code keeps the emoji');
    assert.equal(t.inline('✅ done 🔴'), '✅ done 🔴', 'an emoji with no page icon stays text');
    const link = t.inline('[💬 chat](https://example.test/a) https://example.test/b');
    assert.equal(link, '<a href="https://example.test/a" target="_blank">' + iconsM.icon('chat', 'solo') + ' chat</a> ' +
      '<a href="https://example.test/b" target="_blank">https://example.test/b</a>', 'an icon in a link text, and the next link');
    assert.match(t.md('- 🧪 one\n\n| a |\n| --- |\n| ⚠️ b |'), /<svg class="ico solo"[^>]*>[\s\S]*<svg class="ico solo"/, 'lists and tables');
  } finally { reset(); }
});

test('main.js imports each export of markdown.js and text.js that it uses, and only exports', () => {
  const body = appBody();
  for (const [mod, ns] of [['markdown.js', mdM], ['text.js', textM]]) {
    const { names } = appImport(mod);
    for (const n of names) assert.ok(n in ns, mod + ' exports ' + n);
    for (const n of Object.keys(ns)) {
      if (new RegExp('(^|[^\\w$.])' + n.replace(/\$/g, '\\$') + '\\b').test(body)) assert.ok(names.includes(n), 'main.js uses ' + n + ', so it imports it from ' + mod);
    }
  }
});

test('main.js declares no name that markdown.js or text.js exports, and has no CUR_ISSUES or CUR_PR_IMG left', () => {
  const app = readFileSync(APP_FILE, 'utf8');
  for (const n of [...Object.keys(mdM), ...Object.keys(textM)]) {
    assert.doesNotMatch(app, new RegExp('^(const|let|function) ' + n + '\\b', 'm'), 'main.js declares ' + n);
  }
  assert.doesNotMatch(app, /CUR_ISSUES|CUR_PR_IMG/);
});

// the text of one top-level function of main.js, from its first line to its closing brace at the start of a line
const appFn = (app, head) => {
  const at = app.indexOf(head);
  assert.ok(at >= 0, 'main.js has ' + head);
  return app.slice(at, app.indexOf('\n}', at) + 2);
};

test('main.js writes only the two mdState fields, and each caller that changes a field puts the old value back', () => {
  const app = code(APP_FILE) + '\n' + code(new URL('../page/js/ship/board.js', import.meta.url)) + '\n' + code(new URL('../features/chat/stream.js', import.meta.url)) + '\n' + code(new URL('../features/checklist/view.js', import.meta.url)).replaceAll('ctx.', '') + '\n' + code(new URL('../features/checklist/peek.js', import.meta.url)).replaceAll('ctx.', '');
  const fields = [...new Set([...(app + '\n' + code(new URL('../features/pr/view.js', import.meta.url))).matchAll(/\bmdState\.(\w+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(fields, ['issues', 'prImg'], 'a wrong field name (for example mdState.prImage) is a new field that the renderer never reads');
  // the open plan sets the issues address of its project
  assert.match(appFn(readFileSync(new URL('../features/plans/plan-detail.js', import.meta.url), 'utf8'), 'async function renderDetail('), /\n {2}mdState\.issues = planIssues\(p\.project, p\.issuesUrl\);\n/);
  // each swap keeps the old value and puts it back
  const swaps = { 'function chatItemHtml(': 'chatIssues(c && c.p)', 'function paintLive(': 'chatIssues(c.p)', 'function paintWaits(': 'chatIssues(c && c.p)',
    'const boardCard = (': 'planIssues(p.project, p.issuesUrl)', 'function checklistHtml(': "''", 'async function paintPeek(': 'planIssues(p.project, p.issuesUrl)' };
  for (const [head, value] of Object.entries(swaps)) {
    const fn = appFn(app, head);
    assert.ok(fn.includes('const keep = mdState.issues; mdState.issues = ' + value + ';'), head + ' sets mdState.issues to ' + value);
    assert.match(fn, /(finally \{ |\n {2})mdState\.issues = keep;/, head + ' puts mdState.issues back');
  }
  // drawPr shows the pictures of its PR's own repo only while it draws the body
  const pr = appFn(code(new URL('../features/pr/view.js', import.meta.url)), 'function drawPr(');
  const set = pr.indexOf('mdState.prImg = { project: p.project, number: d.number,');
  assert.ok(set >= 0, 'drawPr sets mdState.prImg to its PR');
  assert.ok(pr.indexOf('} finally { mdState.prImg = null; }', set) > set, 'drawPr sets mdState.prImg back to null in a finally');
});

test('inline() and md() read mdState.issues when they are called, not a copy taken at import', () => {
  reset();
  try {
    assert.equal(mdM.inline('#62'), '#62', 'no issues address: no link');
    assert.equal(mdM.md('see #62'), '<p>see #62</p>');
    mdM.mdState.issues = 'https://github.com/example/acme-api/issues/';
    const link = '<a href="https://github.com/example/acme-api/issues/62" target="_blank">#62</a>';
    assert.equal(mdM.inline('#62'), link);
    assert.equal(mdM.md('see #62'), '<p>see ' + link + '</p>');
    const seen = [];
    mdM.mdState.issues = (n, before) => { seen.push([n, before]); return 'https://github.com/example/acme-web/issues/' + n; };
    assert.equal(mdM.inline('web #7'), 'web <a href="https://github.com/example/acme-web/issues/7" target="_blank">#7</a>');
    assert.deepEqual(seen, [[7, 'web']]);
    assert.equal(mdM.md('web #7'), '<p>web <a href="https://github.com/example/acme-web/issues/7" target="_blank">#7</a></p>');
  } finally { reset(); }
});

test('an answer still arriving shows as Markdown, with no raw marks', () => {
  reset();
  const render = mdM.mdLive;
  const BT = '`', FENCE = BT.repeat(3);
  for (const [partial, html] of [
    ['## Title\nSome text', '<h2>Title</h2>\n<p>Some text</p>'],
    ['Done\n##', '<p>Done</p>'],
    ['Done\n- ', '<p>Done</p>'],
    ['A **bold wor', '<p>A <b>bold wor</b></p>'],
    ['A **bold wor*', '<p>A <b>bold wor</b></p>'],
    ['A **', '<p>A</p>'],
    ['Run ' + BT + 'npm te', '<p>Run <code>npm te</code></p>'],
    ['Say ' + BT + '**' + BT + ' now', '<p>Say <code>**</code> now</p>'],
    [FENCE + 'js\nconst a = 1', '<pre><code>const a = 1\n</code></pre>'],
    // a mermaid block keeps its code in a .mmd box, where the page draws it
    [FENCE + 'mermaid\nerDiagram\n  a ||--o{ b : has\n' + FENCE, '<div class="mmd"><pre><code>erDiagram\n  a ||--o{ b : has\n</code></pre></div>'],
    ['| a | b |\n|---|-', '<table><tr><th>a</th><th>b</th></tr></table>'],
    ['**done** and ' + BT + 'ok' + BT, '<p><b>done</b> and <code>ok</code></p>'],
  ]) assert.equal(render(partial).trim(), html, partial);
});

test('the page: a link in Markdown cannot leave its href (a PR title that the conductor repeats)', () => {
  reset();
  const inline = mdM.inline;
  // the text of a merge event line, as a conductor answer or a ledger note can repeat it:
  // a quote ends the address, so the rest stays text outside the tag
  for (const s of ['- 14:00 acme-api PR #7 merged: https://x"onmouseover=alert(1)//', '[open](https://x"onmouseover=alert(1))',
    '[x](https://a.example/" onmouseover="y)', 'see https://a.example/"onmouseover=y', "see https://a.example/'onmouseover=y"]) {
    const h = inline(s);
    assert.doesNotMatch(h, /href="[^"]*"onmouseover/, s);
    assert.doesNotMatch(h, /<a [^>]*onmouseover/, s);
    assert.doesNotMatch(h, /href="[^"']*'/, s);
  }
  assert.match(inline('see https://x"onmouseover=y'), /<a href="https:\/\/x" target="_blank">https:\/\/x<\/a>"onmouseover=y/);
  // a plain link stays a link
  assert.equal(inline('see https://example.test/pull/7'), 'see <a href="https://example.test/pull/7" target="_blank">https://example.test/pull/7</a>');
  assert.equal(inline('[PR 7](https://example.test/pull/7)'), '<a href="https://example.test/pull/7" target="_blank">PR 7</a>');
});

test('the page: a finished link is kept, so the bare-address and #123 steps never write a second tag into it', () => {
  reset();
  try {
    const tags = (h) => (h.match(/<a /g) || []).length;
    // a second address inside a link target: the bare-address step must not end the href and add attributes
    const xss = inline('[a](https://h/(https://x/onmouseover=location=/javascript:alert%281%29/.source//)');
    assert.equal(tags(xss), 1, xss);
    assert.equal(xss, '<a href="https://h/(https://x/onmouseover=location=/javascript:alert%281%29/.source//" target="_blank">a</a>', 'one href, no attribute of its own');
    mdM.mdState.issues = 'https://github.com/example/acme-api/issues/';
    // a #123 in the link text or the link target stays part of that one link
    assert.equal(inline('[#12](https://example.test/pull/12)'), '<a href="https://example.test/pull/12" target="_blank">#12</a>');
    assert.equal(tags(inline('[a](https://h/(#12)')), 1);
    // a bare address keeps its #fragment as it is
    assert.equal(tags(inline('see https://example.test/a (#5)')), 2, 'the address and the #5 after it are two links');
    // inline code in a link text stays code inside the one link
    assert.equal(inline('[run `npm test`](https://example.test/a)'), '<a href="https://example.test/a" target="_blank">run <code>npm test</code></a>');
    // next to a kept part, the steps give what they gave before links were kept:
    // after a link a #5 is a link and an address is not ('>' before it); after code an address is a link and a #5 is not
    assert.equal(inline('[PR](https://example.test/p)#5'),
      '<a href="https://example.test/p" target="_blank">PR</a><a href="https://github.com/example/acme-api/issues/5" target="_blank">#5</a>');
    assert.equal(inline('[PR](https://example.test/p)https://example.test/q'), '<a href="https://example.test/p" target="_blank">PR</a>https://example.test/q');
    assert.equal(inline('`npm`https://example.test/q'), '<code>npm</code><a href="https://example.test/q" target="_blank">https://example.test/q</a>');
    assert.equal(inline('`npm`#5'), '<code>npm</code>#5');
    // a mdState.issues function sees the kept links of the text before the number, but not the inline code
    const seen = [];
    mdM.mdState.issues = (n, before) => { seen.push(before); return 'https://github.com/example/' + (/api/.test(before.replace(/\u0000\d+\u0000/g, '')) ? 'acme-api' : 'acme-web') + '/issues/' + n; };
    assert.match(inline('web `api` #7'), /acme-web\/issues\/7/, 'a repo name in inline code does not count');
    assert.match(inline('[api PR](https://example.test/a) and #8'), /acme-api\/issues\/8/, 'a repo name in a link text counts');
    assert.equal(seen[1], '<a href="https://example.test/a" target="_blank">api PR</a> and');
    mdM.mdState.issues = 'https://github.com/example/acme-api/issues/';
    // the steps still work next to each other
    assert.equal(inline('see [docs](https://example.test/a), https://example.test/b, #5 and **bold** `c`'),
      'see <a href="https://example.test/a" target="_blank">docs</a>, <a href="https://example.test/b," target="_blank">https://example.test/b,</a> ' +
      '<a href="https://github.com/example/acme-api/issues/5" target="_blank">#5</a> and <b>bold</b> <code>c</code>');
  } finally { reset(); }
  function inline(s) { return mdM.inline(s); }
});

test('the page: the PR picture allow rule is the same as the server rule (prImgSrc and prImageTarget)', () => {
  reset();
  try {
    for (const [src, repo] of PR_IMAGE_CASES) {
      t.setIssues('');
      t.setPr({ project: 'acme-web', number: 40, repo });
      const page = t.prImgSrc(src), server = prImageTarget(src, repo);
      assert.equal(page !== '', server !== null, src.slice(0, 120) + ' / ' + repo);
      if (server) assert.equal(page, '/api/pr-image?project=acme-web&amp;number=40&amp;src=' + encodeURIComponent(src));
    }
    t.setPr(null);
    assert.equal(t.prImgSrc(PR_ASSET), '', 'no PR drawn, no picture');
  } finally { reset(); }
});

test('the page: inline() shows PR pictures, keeps them out of later steps and changes nothing outside a PR', () => {
  reset();
  try {
    const line = '![Before: the list](' + PR_ASSET + ')';
    const outside = t.inline(line);
    t.setIssues('https://github.com/acme/web/issues/');
    t.setPr({ project: 'acme-web', number: 40, repo: 'acme/web' });
    const h = t.inline(line);
    assert.equal((h.match(/<img /g) || []).length, 1);
    assert.match(h, /^<img class="primg" loading="lazy" src="\/api\/pr-image\?project=acme-web&amp;number=40&amp;src=https%3A%2F%2Fgithub\.com%2Fuser-attachments%2Fassets%2F0b6c2f1e-1111-4a2b-9c3d-000000000001" alt="Before: the list" data-orig="https:\/\/github\.com\/user-attachments\/assets\/0b6c2f1e-1111-4a2b-9c3d-000000000001">$/);
    assert.doesNotMatch(h, /<a/);
    assert.equal(t.inline('![x](https://evil.example/a.png)'), '<a href="https://evil.example/a.png" target="_blank">x</a>');
    const q = t.inline('![a "q" #31](' + PR_ASSET + ')');
    assert.match(q, /alt="a &quot;q&quot; #31"/);
    assert.doesNotMatch(q, /<a/);
    // in code it stays code; code in the alt text is plain text
    assert.equal(t.inline('`' + line + '`'), '<code>' + line + '</code>');
    const c = t.inline('![see `a`](' + PR_ASSET + ')');
    assert.match(c, /alt="see a"/);
    assert.doesNotMatch(c, /\u0000/);
    t.setPr(null); t.setIssues('');
    assert.equal(t.inline(line), outside);
    assert.equal(outside, '!<a href="' + PR_ASSET + '" target="_blank">Before: the list</a>');
  } finally { reset(); }
});

test('the page: a fence or a kept part never lands in an attribute, and a text brings no marks of its own', () => {
  reset();
  try {
    t.setPr({ project: 'acme-web', number: 40, repo: 'acme/web' });
    const evil = '" onmouseover=x a="';
    for (const src of [
      '[t](https://a' + FENCE3 + '\n' + evil + '\n' + FENCE3 + ')',                         // a fence inside a link address
      '![t](' + PR_ASSET + FENCE3 + '\n' + evil + '\n' + FENCE3 + ')',                     // inside a picture address
      '![a' + FENCE3 + '\n' + evil + '\n' + FENCE3 + '](' + PR_ASSET + ')',                 // inside the alt text
      'see https://a' + FENCE3 + '\n' + evil + '\n' + FENCE3,                               // after a bare address
      '[t](https://a\u00010\u0001)\n\n' + FENCE3 + '\n' + evil + '\n' + FENCE3,             // the text's own fence mark
      '[t](https://a\u00000\u0000) `' + evil + '`',                                         // the text's own kept-part mark
    ]) {
      const h = t.md(src, true);
      assert.doesNotMatch(h, /<(a|img) [^>]*onmouseover/, JSON.stringify(src));
      assert.doesNotMatch(h, /(href|src|alt|data-orig)="[^"]*<(pre|code)/, JSON.stringify(src));
      assert.doesNotMatch(h, /[\u0000\u0001]/, JSON.stringify(src));
    }
    // a mark with an index that does not exist: no throw
    assert.doesNotThrow(() => t.inline('![x\u00009\u0000](' + PR_ASSET + ')'));
    t.setPr(null);
  } finally { reset(); }
});
