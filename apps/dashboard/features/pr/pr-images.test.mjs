// Unit tests of apps/dashboard/features/pr/pr-images.mjs, the pure helpers of the PR pictures (/api/pr-image).
//
//   node --test apps/dashboard/features/pr/pr-images.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prImageTarget, attachmentUrl, imageType, imageCache, imageHostOk, readImage, PR_IMAGE_MAX, PR_IMAGE_CACHE_MAX } from './pr-images.mjs';
import { CASES } from '../../test/pr-image-cases.mjs';

const ID = '0b6c2f1e-1111-4a2b-9c3d-000000000001';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

test('pr-images.mjs has no imports: pure helpers, no npm dependency (AGENTS.md hard rule)', () => {
  const src = readFileSync(new URL('./pr-images.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\brequire\(|\bimport\(/);
});

test('the limits: 10 MB a picture, 64 MB in all', () => {
  assert.equal(PR_IMAGE_MAX, 10 * 1024 * 1024);
  assert.equal(PR_IMAGE_CACHE_MAX, 64 * 1024 * 1024);
});

test('prImageTarget: the allow rule table', () => {
  assert.ok(CASES.length > 30);
  for (const [src, repo, want] of CASES) assert.deepEqual(prImageTarget(src, repo), want, src.slice(0, 120) + ' / ' + repo);
});

test('prImageTarget: not a string gives null', () => {
  for (const v of [null, undefined, 7, {}]) assert.equal(prImageTarget(v, 'acme/web'), null);
});

test('attachmentUrl: only the src of an <img> that GitHub shows counts', () => {
  const priv = 'https://private-user-images.githubusercontent.com/1/2-' + ID + '.png?jwt=a&b=c';
  assert.equal(attachmentUrl('<p><img src="' + priv.replace('&', '&amp;') + '" alt="x"></p>', ID), priv);
  const pub = 'https://github.com/user-attachments/assets/' + ID;
  assert.equal(attachmentUrl('<img alt="a" src="' + pub + '">', ID), pub);
  for (const html of [
    '<p>' + ID + '</p>',
    '<a href="' + pub + '">x</a>',
    '<img src="https://evil.example/2-' + ID + '.png">',
    '<img src="https://evil.example/user-attachments/assets/' + ID + '">',
    '<img src="https://private-user-images.githubusercontent.com/1/2-' + ID + 'x.png">',
    '<img src="https://private-user-images.githubusercontent.com/1/' + ID + '.png">',
    '<img src="' + pub + '?x=1">',
    '<img src="https://github.com/user-attachments/assets/0b6c2f1e-1111-4a2b-9c3d-000000000002">',
  ]) assert.equal(attachmentUrl(html, ID), null, html);
  assert.equal(attachmentUrl('<img src="' + pub + '">', 'not-an-id'), null);
  assert.equal(attachmentUrl('<img src="' + pub + '">', ID.toUpperCase().replace(/-/g, 'x')), null);
});

test('imageType: the first bytes, never SVG or HTML', () => {
  assert.equal(imageType(PNG), 'image/png');
  assert.equal(imageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(imageType(Buffer.from('GIF89a....')), 'image/gif');
  assert.equal(imageType(Buffer.from('GIF87a....')), 'image/gif');
  assert.equal(imageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  for (const b of ['<svg xmlns="x">', '<!doctype html>', '', 'RIFF\0\0\0\0WAVEfmt ']) assert.equal(imageType(Buffer.from(b)), null, b);
});

test('imageCache: keeps the newest entries within the count and the bytes', () => {
  const c = imageCache(3, 100);
  const im = (n) => ({ type: 'image/png', data: Buffer.alloc(n) });
  for (const k of ['a', 'b', 'c', 'd']) c.set(k, im(10));
  assert.equal(c.get('a'), undefined);
  for (const k of ['b', 'c', 'd']) assert.ok(c.get(k), k);
  const big = im(95);
  c.set('big', big);
  for (const k of ['b', 'c', 'd']) assert.equal(c.get(k), undefined, k);
  assert.equal(c.get('big'), big);
  c.set('huge', im(101));
  assert.equal(c.get('huge'), undefined);
  assert.equal(c.get('big'), big);
  // a second set of a kept key does not count twice: 95 again still fits
  const big2 = im(95);
  c.set('big', big2);
  assert.equal(c.get('big'), big2);
  const c2 = imageCache(3, 100);
  c2.set('x', im(50)); c2.set('x', im(50)); c2.set('y', im(50));
  assert.ok(c2.get('x'));
  assert.ok(c2.get('y'));
});

test('imageHostOk: only https GitHub picture hosts, no user, no port', () => {
  for (const u of ['https://private-user-images.githubusercontent.com/x', 'https://github-production-user-asset-6210df.s3.amazonaws.com/x',
    'https://github.com/x', 'https://objects.githubusercontent.com/x', 'https://user-images.githubusercontent.com/x'])
    assert.equal(imageHostOk(u), true, u);
  for (const u of ['http://github.com/x', 'https://github.com:444/x', 'https://evil.example/x', 'https://127.0.0.1/x',
    'https://github.com.evil.example/x', 'https://x.s3.amazonaws.com/x', 'https://u@github.com/x', 'not a url'])
    assert.equal(imageHostOk(u), false, u);
});

// a fake fetch: answers by address, records each call and each cancel
function fakeFetch(routes) {
  const calls = [], cancels = [], readers = [];
  const impl = async (url, opts) => {
    calls.push({ url, opts });
    const a = routes[url];
    if (!a) throw new Error('no route ' + url);
    if (a.throws) throw new Error('offline');
    const headers = new Map(Object.entries(a.headers || {}));
    const chunks = (a.chunks || []).slice();
    const body = {
      cancel: async () => { cancels.push(url); },
      getReader: () => {
        readers.push(url);
        return {
          read: async () => {
            if (a.readThrows) throw new Error('reset');
            return chunks.length ? { done: false, value: chunks.shift() } : { done: true, value: undefined };
          },
          cancel: async () => { cancels.push(url); },
        };
      },
    };
    return { status: a.status || 200, ok: (a.status || 200) < 300, headers: { get: (k) => headers.get(k.toLowerCase()) ?? null }, body };
  };
  return { impl, calls, cancels, readers };
}
const P = 'https://private-user-images.githubusercontent.com/1/2-' + ID + '.png';
const S3 = 'https://github-production-user-asset-6210df.s3.amazonaws.com/x.png';

test('readImage: PNG bytes come back with their type', async () => {
  const f = fakeFetch({ [P]: { chunks: [PNG.subarray(0, 5), PNG.subarray(5)] } });
  const im = await readImage(P, f.impl);
  assert.equal(im.type, 'image/png');
  assert.deepEqual(Buffer.from(im.data), PNG);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].opts.redirect, 'manual');
  assert.ok(f.calls[0].opts.signal);
});

test('readImage: a refused answer, HTML bytes and a throw give null', async () => {
  let f = fakeFetch({ [P]: { status: 404, chunks: [Buffer.from('no')] } });
  assert.equal(await readImage(P, f.impl), null);
  assert.deepEqual(f.cancels, [P]);
  f = fakeFetch({ [P]: { chunks: [Buffer.from('<!doctype html><p>hi')] } });
  assert.equal(await readImage(P, f.impl), null);
  f = fakeFetch({ [P]: { throws: true } });
  assert.equal(await readImage(P, f.impl), null);
  f = fakeFetch({ [P]: { readThrows: true } });
  assert.equal(await readImage(P, f.impl), null);
});

test('readImage: the size limit holds whatever content-length says', async () => {
  let f = fakeFetch({ [P]: { headers: { 'content-length': '101' }, chunks: [PNG] } });
  assert.equal(await readImage(P, f.impl, 100), null);
  assert.equal(f.readers.length, 0);
  assert.deepEqual(f.cancels, [P]);
  const chunk = Buffer.concat([PNG, Buffer.alloc(40)]);
  f = fakeFetch({ [P]: { chunks: [chunk, chunk, chunk] } });
  assert.equal(await readImage(P, f.impl, 100), null);
  assert.deepEqual(f.cancels, [P]);
  f = fakeFetch({ [P]: { headers: { 'content-length': '10' }, chunks: [chunk, chunk, chunk] } });
  assert.equal(await readImage(P, f.impl, 100), null);
  assert.deepEqual(f.cancels, [P]);
});

test('readImage: redirects are checked hop by hop', async () => {
  let f = fakeFetch({ [P]: { status: 302, headers: { location: S3 } }, [S3]: { chunks: [PNG] } });
  assert.equal((await readImage(P, f.impl)).type, 'image/png');
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.cancels, [P]);
  for (const c of f.calls) { assert.equal(c.opts.redirect, 'manual'); assert.ok(c.opts.signal); }
  for (const bad of ['https://127.0.0.1/x', 'https://evil.example/x', 'http://github.com/x']) {
    f = fakeFetch({ [P]: { status: 302, headers: { location: bad } }, [bad]: { chunks: [PNG] } });
    assert.equal(await readImage(P, f.impl), null, bad);
    assert.deepEqual(f.calls.map((c) => c.url), [P], bad);
  }
  f = fakeFetch({ 'https://evil.example/x': { chunks: [PNG] } });
  assert.equal(await readImage('https://evil.example/x', f.impl), null);
  assert.equal(f.calls.length, 0);
  const loop = 'https://objects.githubusercontent.com/loop';
  f = fakeFetch({ [loop]: { status: 302, headers: { location: loop } } });
  assert.equal(await readImage(loop, f.impl), null);
  assert.equal(f.calls.length, 4);
});
