import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CSS_FILES } from '../page/styles.mjs';
import { FEATURES } from '../features/index.mjs';

const page = fileURLToPath(new URL('../page/', import.meta.url));

function cssFiles(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) return cssFiles(path.join(dir, entry.name), relative);
    return entry.isFile() && entry.name.endsWith('.css') ? [relative] : [];
  });
}

test('all page CSS files are listed once and have fewer than 800 lines', () => {
  assert.equal(new Set(CSS_FILES).size, CSS_FILES.length, 'duplicate CSS path');
  assert.deepEqual([...CSS_FILES].sort(), cssFiles(page).sort());
  for (const file of CSS_FILES) {
    const text = readFileSync(path.join(page, file), 'utf8');
    const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    assert.ok(lines < 800, `${file} has ${lines} lines`);
  }
  for (const { name, css = [] } of FEATURES) {
    assert.equal(new Set(css).size, css.length, `duplicate feature CSS path: ${name}`);
    for (const file of css) {
      const text = readFileSync(new URL(`../features/${name}/${file}`, import.meta.url), 'utf8');
      const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
      assert.ok(lines < 800, `${name}/${file} has ${lines} lines`);
    }
  }
});
