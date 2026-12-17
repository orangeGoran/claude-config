import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The repo is public: the example registry holds made-up acme values only, never a real client or a real local path.
test('pipeline-projects.example.json holds only made-up acme projects', () => {
  const { projects } = JSON.parse(readFileSync(new URL('../scripts/pipeline-projects.example.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(projects) && projects.length > 0, 'projects is a non-empty array');
  for (const p of projects) {
    assert.equal(p.client, 'Acme', `${p.name}: client`);
    if (p.group !== undefined) assert.ok(p.group.startsWith('acme'), `${p.name}: group ${p.group}`);
    for (const key of ['root', 'plansDir', 'doneDir']) {
      if (p[key] !== undefined) assert.ok(p[key].startsWith('~/Workspace/acme/'), `${p.name}: ${key} ${p[key]}`);
    }
  }
});
