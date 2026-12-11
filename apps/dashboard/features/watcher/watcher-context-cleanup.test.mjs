import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dir = process.env.WATCHER_SOURCE_DIR || new URL('./', import.meta.url);
const files = ['watcher.mjs', 'watcher-notify.mjs', 'watcher-conditions.mjs', 'watcher-pr-update.mjs',
  '../features/plans/project-plans.mjs', 'project-runs.mjs', 'project-state.mjs', '../features/contracts-jump/routes.mjs', 'gh-lists.mjs', 'worktrees.mjs'];

for (const file of files) {
  test(`${file} uses its context bindings and declares its reads`, () => {
    const src = readFileSync(new URL(file.startsWith('watcher') ? file : '../../routes/' + file, dir instanceof URL ? dir : new URL(`file://${dir}/`)), 'utf8');
    const needs = src.match(/export const \w+_NEEDS = \[([^\]]*)\];/)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
    const reads = new Set([...src.matchAll(/\bctx\.(\w+)/g)].map((m) => m[1]));
    const unused = [];
    for (const match of src.matchAll(/const \{ ([^}]+) \} = ctx;/g)) {
      const names = match[1].split(', ');
      const rest = src.slice(match.index + match[0].length);
      // Inner watcher functions end at column zero; route factories end at the last brace.
      const end = match[0] && src.slice(0, match.index).endsWith('  ') ? rest.indexOf('\n};') : rest.lastIndexOf('\n}');
      assert.notEqual(end, -1, `cannot find function end in ${file}`);
      const body = rest.slice(0, end);
      for (const name of names) {
        reads.add(name);
        if (!new RegExp(`\\b${name}\\b`).test(body)) unused.push(name);
      }
    }
    assert.deepEqual(unused, [], `unused context bindings in ${file}: ${unused.join(', ')}`);
    assert.deepEqual([...reads].sort(), [...needs].sort());
  });
}
