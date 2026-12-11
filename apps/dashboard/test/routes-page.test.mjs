// Unit tests of the page route and its generated assets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE_NEEDS, pageRoutes } from '../routes/page.mjs';
import { contextProblems } from '../router.mjs';

const SRC = readFileSync(new URL('../routes/page.mjs', import.meta.url), 'utf8');
const JS_DIR = fileURLToPath(new URL('../page/js/', import.meta.url));
const fakeCtx = () => ({ chat: { CHAT_MODES: ['example', 'review'] },
  shipyard: { BOOT: 'boot-test-1', RINGS: { example: 42 } }, QA_PORT: 4999 });
const fakeRes = () => ({ writeHead(status, headers) { this.status = status; this.headers = headers; },
  end(body) { this.body = body; } });

test('PAGE_NEEDS matches the context destructured by the module', () => {
  const keys = SRC.match(/const \{([^}]+)\} = ctx;/)[1].split(',').map((s) => s.trim());
  assert.deepEqual([...PAGE_NEEDS].sort(), keys.sort());
  const ctx = fakeCtx();
  assert.deepEqual(contextProblems(ctx, PAGE_NEEDS, 'page'), []);
  const { chat, ...rest } = ctx;
  assert.deepEqual(contextProblems(rest, PAGE_NEEDS, 'page'), ['page needs chat']);
});

test('page assets contain the context values and all plain modules', () => {
  const ctx = fakeCtx(), { PAGE, APP_JS, PAGE_MODULES } = pageRoutes(ctx);
  assert.ok(PAGE.includes('4999'));
  assert.ok(PAGE.includes('data:image/svg+xml,'));
  assert.ok(!PAGE.includes('{{QA_PORT}}') && !PAGE.includes('{{ICON}}'));
  for (const value of [ctx.chat.CHAT_MODES, ctx.shipyard.BOOT, ctx.shipyard.RINGS])
    assert.ok(APP_JS.includes(JSON.stringify(value)));
  assert.ok(!APP_JS.includes('/*@BOOT*/'));
  const files = readdirSync(JS_DIR, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile() && entry.name !== 'main.js' && /^[a-z0-9-]+\.js$/.test(entry.name)) return [entry.name];
    if (!entry.isDirectory() || !/^[a-z0-9-]+$/.test(entry.name)) return [];
    return readdirSync(path.join(JS_DIR, entry.name), { withFileTypes: true })
      .filter((file) => file.isFile() && /^[a-z0-9-]+\.js$/.test(file.name))
      .map((file) => `${entry.name}/${file.name}`);
  });
  assert.deepEqual([...PAGE_MODULES.keys()].sort(), files.sort());
  for (const name of files)
    assert.equal(PAGE_MODULES.get(name), readFileSync(path.join(JS_DIR, name), 'utf8'), name);
});

test('sendJs and pageRoute send their content with the correct types', async () => {
  const page = pageRoutes(fakeCtx()), js = fakeRes(), html = fakeRes();
  page.sendJs(js, 'example script');
  await page.pageRoute({ res: html });
  assert.equal(js.status, 200);
  assert.match(js.headers['Content-Type'], /^text\/javascript\b/);
  assert.equal(js.body, 'example script');
  assert.equal(html.status, 200);
  assert.match(html.headers['Content-Type'], /^text\/html\b/);
  assert.equal(html.body, page.PAGE);
});
