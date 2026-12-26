// Color contrast of the link token (--link) in both themes: on the PR merged line and on a selected row.
// The test computes the WCAG 2 contrast from the token values in base.css, so a later token change that
// brings a failing color back fails here (ticket #236).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const NEEDED = ['--bg', '--panel', '--card', '--sel', '--merge', '--link', '--warn', '--fg', '--bad', '--run', '--stfg', '--ok', '--dim', '--accent', '--btn'];
const MIN = 4.5;

/** Gives the body of the first CSS block that starts with `head {` and holds `must`, or throws. */
function blockOf(css, head, must) {
  let from = 0;
  for (;;) {
    const at = css.indexOf(head, from);
    if (at < 0) throw new Error(`no "${head}" block that holds ${must}`);
    const open = css.indexOf('{', at);
    const close = css.indexOf('}', open);
    const body = css.slice(open + 1, close);
    if (body.includes(must)) return body;
    from = close + 1;
  }
}

/** Reads the hex value of each needed token from one block body, or throws for a missing token. */
function tokensOf(body, names = NEEDED) {
  const out = {};
  for (const name of names) {
    const m = body.match(new RegExp(`(?:^|[\\s;])${name}\\s*:\\s*([^;}]*)`));
    if (!m) throw new Error(`token ${name} not found`);
    const value = m[1].trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(value)) throw new Error(`token ${name} is "${value}", the test reads only #rrggbb`);
    out[name] = value.toLowerCase();
  }
  return out;
}

/** Gives the dark and the light tokens of base.css. */
function themeTokens(css) {
  return {
    dark: tokensOf(blockOf(css, ':root {', '--link')),
    light: tokensOf(blockOf(css, ':root[data-theme="light"] {', '--link')),
  };
}

/** Reads the percent of --merge in the background mix of the .mergedline rule, or throws. */
function mergePercent(css) {
  const rule = css.match(/\.mergedline\s*\{([^}]*)\}/);
  if (!rule) throw new Error('no .mergedline rule');
  const m = rule[1].match(/color-mix\(\s*in srgb\s*,\s*var\(--merge\)\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\s*\)/);
  if (!m) throw new Error('no color-mix of --merge over transparent in the .mergedline rule');
  return Number(m[1]);
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Gives the sRGB mix of color a at p percent with color b (as color-mix(in srgb, a p%, b)). */
function mix(a, b, p) {
  const x = rgb(a), y = rgb(b);
  return hexOf(x.map((v, i) => v * p / 100 + y[i] * (100 - p) / 100));
}

/** Gives the WCAG 2 relative luminance of a hex color. */
function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Gives the WCAG 2 contrast ratio of two hex colors. */
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const BASE = read('../page/js/shell/base.css');
const TREE = read('../features/plans/plan-tree.css');

test('the contrast helper: black on white is 21, a color on itself is 1', () => {
  assert.equal(contrast('#000000', '#ffffff').toFixed(2), '21.00');
  assert.equal(contrast('#005cc5', '#005cc5'), 1);
  assert.equal(mix('#000000', '#ffffff', 50), '#808080');
});

test('a missing token or a missing .mergedline mix fails with a message', () => {
  assert.throws(() => tokensOf(':root { --bg:#ffffff; --link:#000000; }'), /token --panel not found/);
  assert.throws(() => tokensOf(':root { --sel:#e2e5e980; }', ['--sel']), /token --sel is "#e2e5e980"/);
  assert.throws(() => blockOf(':root { --fs:1; }', ':root {', '--link'), /holds --link/);
  assert.throws(() => mergePercent('.item { color:red; }'), /no \.mergedline rule/);
  assert.throws(() => mergePercent('.mergedline { background:var(--merge); }'), /no color-mix/);
  assert.equal(mergePercent('.mergedline { background:color-mix(in srgb, var(--merge) 20%, transparent); }'), 20);
});

test('base.css has every needed token in both themes', () => {
  const t = themeTokens(BASE);
  for (const theme of ['dark', 'light']) for (const name of NEEDED) assert.match(t[theme][name], /^#[0-9a-f]{6}$/, `${theme} ${name}`);
});

test('base.css sets each needed token once per theme, so no later rule overrides the values the test reads', () => {
  for (const name of NEEDED) {
    const count = (BASE.match(new RegExp(`(?:^|[\\s;{])${name}\\s*:`, 'gm')) || []).length;
    assert.equal(count, 2, `${name} is set ${count} times in base.css; the test reads only the two theme blocks`);
  }
});

test('the merged line link takes its color from var(--link)', () => {
  assert.match(TREE, /\.mergedline a\s*\{[^}]*color:\s*var\(--link\)/);
});

test('--link on the merged line has 4.5:1 over each page background, in both themes', () => {
  const p = mergePercent(TREE);
  const t = themeTokens(BASE);
  for (const theme of ['dark', 'light']) {
    for (const bg of ['--bg', '--panel', '--card']) {
      const back = mix(t[theme]['--merge'], t[theme][bg], p);
      const ratio = contrast(t[theme]['--link'], back);
      assert.ok(ratio >= MIN, `${theme}: --link ${t[theme]['--link']} on the merged line over ${bg} (${back}) is ${ratio.toFixed(2)}:1, below ${MIN}:1`);
    }
  }
});

/** Reads the token and its percent in the mix with --fg of the chip class `cls` on a selected row, or throws. */
function selChip(css, cls) {
  const m = css.match(new RegExp(`^\\s*:is\\(\\.item, \\.rp, \\.bcard\\)\\.sel \\.chip\\.${cls} \\{ color:color-mix\\(in srgb, var\\((--[a-z]+)\\) (\\d+)%, var\\(--fg\\)\\); \\}`, 'm'));
  if (!m) throw new Error(`no selected-row color of .chip.${cls}`);
  return { token: m[1], p: Number(m[2]) };
}

/** Reads the token of the text color of the rule that starts with `head {`, or throws. */
function chipToken(css, head) {
  const at = css.indexOf('\n  ' + head + ' {');
  const m = at >= 0 && css.slice(at, css.indexOf('}', at)).match(/[\s;{]color:var\((--[a-z]+)\)/);
  if (!m) throw new Error(`no color token of ${head}`);
  return m[1];
}

test('the status chips on a selected row (--sel) have 4.5:1, in both themes', () => {
  const t = themeTokens(BASE);
  const mixed = ['st', 'live', 'warn', 'bad'].map((cls) => [cls, selChip(TREE, cls)]);
  // the plain chip and the ok chip keep their token on a selected row
  const chips = [...mixed, ['plain', { token: chipToken(TREE, '.chip'), p: 100 }], ['ok', { token: chipToken(TREE, '.chip.ok'), p: 100 }]];
  for (const theme of ['dark', 'light']) for (const [cls, { token, p }] of chips) {
    const text = mix(t[theme][token], t[theme]['--fg'], p);
    const ratio = contrast(text, t[theme]['--sel']);
    assert.ok(ratio >= MIN, `${theme}: the ${cls} chip (${text}) on --sel ${t[theme]['--sel']} is ${ratio.toFixed(2)}:1, below ${MIN}:1`);
  }
});

/** Reads the token and its percent in the mix with --fg of the text color of the rule that starts with `head {`; a plain token is 100 percent. */
function textMix(css, head) {
  const at = css.indexOf('\n  ' + head + ' {');
  if (at < 0) throw new Error(`no rule ${head}`);
  const body = css.slice(at, css.indexOf('}', at));
  const m = body.match(/[\s;{]color:color-mix\(in srgb, var\((--[a-z]+)\) (\d+)%, var\(--fg\)\)/);
  return m ? { token: m[1], p: Number(m[2]) } : { token: chipToken(css, head), p: 100 };
}

test('the filter pills of the checklist (selected and hot) have 4.5:1 on the button color (--btn), in both themes', () => {
  const t = themeTokens(BASE);
  assert.match(TREE, /^ {2}button \{ background:var\(--btn\);/m, 'a pill is a plain button on --btn');
  const pills = [['.ck-pill.cur', '../features/checklist/cards.css'], ['.ck-pill.hot:not(.cur)', '../features/sprints/sprints.css']];
  for (const [head, file] of pills) {
    const { token, p } = textMix(read(file), head);
    for (const theme of ['dark', 'light']) {
      const text = mix(t[theme][token], t[theme]['--fg'], p);
      const ratio = contrast(text, t[theme]['--btn']);
      assert.ok(ratio >= MIN, `${theme}: ${head} (${text}) on --btn ${t[theme]['--btn']} is ${ratio.toFixed(2)}:1, below ${MIN}:1`);
    }
  }
});

test('the "who" text of the Next card has 4.5:1 on the tinted card over each page background, in both themes', () => {
  const css = read('../features/sprints/sprints.css');
  const t = themeTokens(BASE);
  const tint = css.match(/\n {2}\.ck-nx \{[^}]*background:color-mix\(in srgb, var\(--accent\) (\d+)%, transparent\)/);
  assert.ok(tint, 'the tint of the .ck-nx rule');
  for (const cls of ['warn', 'acc', 'bad', 'run']) {
    const { token, p } = textMix(css, '.ck-nx-who.' + cls);
    for (const theme of ['dark', 'light']) for (const bg of ['--bg', '--panel', '--card']) {
      const text = mix(t[theme][token], t[theme]['--fg'], p);
      const back = mix(t[theme]['--accent'], t[theme][bg], Number(tint[1]));
      const ratio = contrast(text, back);
      assert.ok(ratio >= MIN, `${theme}: .ck-nx-who.${cls} (${text}) over ${bg} (${back}) is ${ratio.toFixed(2)}:1, below ${MIN}:1`);
    }
  }
});

test('the warn chip of the open sprint row in the sidebar has 4.5:1 on --sel, in both themes', () => {
  const css = read('../features/checklist/sidebar.css');
  assert.match(css, /\.grpsrow\.on \{ background:var\(--sel\); \}/);
  const { token, p } = textMix(css, '.grpsrow.on .chip.warn');
  const t = themeTokens(BASE);
  for (const theme of ['dark', 'light']) {
    const text = mix(t[theme][token], t[theme]['--fg'], p);
    const ratio = contrast(text, t[theme]['--sel']);
    assert.ok(ratio >= MIN, `${theme}: the warn chip (${text}) on --sel ${t[theme]['--sel']} is ${ratio.toFixed(2)}:1, below ${MIN}:1`);
  }
});

test('--link on a selected row (--sel) has 4.5:1, in both themes', () => {
  const t = themeTokens(BASE);
  for (const theme of ['dark', 'light']) {
    const ratio = contrast(t[theme]['--link'], t[theme]['--sel']);
    assert.ok(ratio >= MIN, `${theme}: --link ${t[theme]['--link']} on --sel ${t[theme]['--sel']} is ${ratio.toFixed(2)}:1, below ${MIN}:1`);
  }
});
