import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// The watcher helpers register server hooks on import. Load just this helper so its response paths need no server.
const source = readFileSync(new URL('./watcher-helpers.mjs', import.meta.url), 'utf8');
const helper = source.match(/const resumeWhenFree = async \(project, slug\) => \{[\s\S]*?\n\};/);
assert.ok(helper, 'resumeWhenFree source');

/** Makes the helper with a bounded wait and a sequence of server answers. */
function harness(answers) {
  const requests = [];
  const post = async (path, body) => { requests.push({ path, ...body }); return answers.shift(); };
  const until = async (fn) => {
    for (let i = 0; i < 3; i++) if (await fn()) return;
    throw new Error('too many retries');
  };
  const resume = runInNewContext(`${helper[0]}\nresumeWhenFree`, { post, until, assert });
  return { resume, requests };
}

test('resumeWhenFree retries the starting launcher response and sends the same plan on each attempt', async () => {
  const h = harness([{ ok: false, output: 'a resume of this plan runs now' }, { ok: true }]);
  await h.resume('example-project', 'example-plan');
  assert.deepEqual(h.requests.map((r) => [r.path, r.project, r.slug]), [
    ['/api/resume', 'example-project', 'example-plan'], ['/api/resume', 'example-project', 'example-plan'],
  ]);
});

test('resumeWhenFree fails at once with a different refusal in its message', async () => {
  const h = harness([{ ok: false, output: 'the run is live' }]);
  await assert.rejects(h.resume('example-project', 'example-plan'), /"output":"the run is live"/);
  assert.equal(h.requests.length, 1);
});
