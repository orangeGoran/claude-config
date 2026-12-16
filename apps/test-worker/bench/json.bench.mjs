// The JSON part of the speed workload (bench.mjs): stringify and parse of a fixed made-up tree.
// Fixed work only: no network, no time read, no random value. Not a test of the repo (npm test does not run it).
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** Builds a fixed tree of made-up plans: `width` items per level, `depth` levels. */
function tree(depth, width, tag) {
  if (depth === 0) return { id: `${tag}`, title: `Plan of Ana Example ${tag}`, done: tag.length % 2 === 0, tags: ['test', 'example', tag] };
  const kids = [];
  for (let i = 0; i < width; i++) kids.push(tree(depth - 1, width, `${tag}.${i}`));
  return { id: tag, owner: 'ana@example.test', kids };
}

/** Counts the leaves of a tree. */
function leaves(t) {
  return t.kids ? t.kids.reduce((n, k) => n + leaves(k), 0) : 1;
}

for (const [i, [depth, width, rounds]] of [[6, 7, 12], [5, 10, 12], [4, 18, 12], [7, 5, 12], [3, 40, 12]].entries()) {
  test(`json round trip ${i + 1}`, () => {
    const t = tree(depth, width, `r${i}`);
    let text = '';
    let back = null;
    for (let r = 0; r < rounds; r++) {
      text = JSON.stringify(t);
      back = JSON.parse(text);
    }
    assert.equal(leaves(back), width ** depth);
    assert.equal(JSON.stringify(back).length, text.length);
  });
}
