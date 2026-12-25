// Text checks of skills/merge-parent/SKILL.md: the skill runs the script for the fixed steps, and the agent only
// resolves conflicts. The script's behavior is in test/merge-parent-script.test.mjs; the version rule is in
// apps/dashboard/test/pr-update.test.mjs.
//   node --test test/merge-parent-skill.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const TEXT = readFileSync(new URL('../skills/merge-parent/SKILL.md', import.meta.url), 'utf8');

test('allowed-tools lets the script run without a permission prompt', () => {
  const front = TEXT.split('\n---\n')[0];
  assert.match(front, /^allowed-tools:.*Bash\(node \*\.claude\/skills\/merge-parent\/merge-parent\.mjs\*\)/m);
  assert.match(front, /^allowed-tools:.*Bash\(node \*\.claude-accounts\/\*\/skills\/merge-parent\/merge-parent\.mjs\*\)/m, 'the path of a second Claude account');
  assert.ok(existsSync(new URL('../skills/merge-parent/merge-parent.mjs', import.meta.url)));
});

test('the steps run the script, and --finish with a message after the conflicts', () => {
  assert.match(TEXT, /Run `node SCRIPT \$ARGUMENTS`/);
  assert.match(TEXT, /node SCRIPT --finish -m "<message>"/);
  assert.match(TEXT, /Exit 2: resolve the listed files/);
});

test('the conflict rules stay: no whole-side resolution, lockfiles last, stop on a real behavior clash', () => {
  assert.match(TEXT, /Never resolve a file by taking one whole side/);
  assert.match(TEXT, /Lockfiles .*after all other files: take the parent's version, then run the package manager's install/);
  assert.match(TEXT, /stop and leave the merge open/);
});
