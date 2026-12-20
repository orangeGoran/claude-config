import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { pageHtml } from '../page.mjs';

test('page script draws jobs and log, retries an error, and clears jobs on the next answer', async () => {
  const element = () => ({ textContent: '', className: '', children: [],
    replaceChildren() { this.children = []; }, appendChild(child) { this.children.push(child); } });
  const nodes = { jobs: element(), lines: element(), state: element() };
  const timers = [];
  const requests = [];
  const answers = [
    { jobs: [{ id: '1-2-3', repo: 'example-app', suite: 'full', part: 1, parts: 3, text: 'WARNING: no output', warn: true },
      { id: '1-2-4', repo: 'other', suite: 'one', part: 1, parts: 1, text: null, warn: false }], lines: ['first', 'second'], at: 0 },
    new Error('offline'),
    { jobs: [], lines: ['last'], at: 0 },
  ];
  const document = { getElementById: (id) => nodes[id], createElement: element };
  const fetch = (url, opts) => {
    requests.push([url, opts.cache]);
    const answer = answers.shift();
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve({ ok: true, json: () => Promise.resolve(answer) });
  };
  const setTimeout = (fn, delay) => { timers.push({ fn, delay }); };
  const script = pageHtml('mini').match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(script, { document, fetch, setTimeout });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  await flush();
  assert.deepEqual(requests, [['/status.json', 'no-store']]);
  assert.equal(nodes.jobs.children[0].className, 'job warn');
  assert.equal(nodes.jobs.children[0].textContent, '1-2-3 · example-app full 1/3 · WARNING: no output');
  assert.equal(nodes.jobs.children[1].className, 'job');
  assert.equal(nodes.jobs.children[1].textContent, '1-2-4 · other one 1/1 · starting');
  assert.equal(nodes.lines.textContent, 'first\nsecond');
  assert.equal(timers[0].delay, 2000);
  timers.shift().fn();
  await flush();
  assert.equal(nodes.state.textContent, 'The worker does not answer.');
  assert.equal(timers[0].delay, 2000);
  timers.shift().fn();
  await flush();
  assert.equal(nodes.jobs.children.length, 1);
  assert.equal(nodes.jobs.children[0].textContent, 'No job runs.');
  assert.equal(nodes.lines.textContent, 'last');
  assert.equal(requests.length, 3);
  assert.equal(timers[0].delay, 2000);
});

