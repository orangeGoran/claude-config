// Text checks of skills/pr/SKILL.md: the release step runs only for `staging`, and the skill says what each result
// of the script means. The script's behavior is in test/pr-release-start-script.test.mjs.
//   node --test test/pr-skill.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const TEXT = readFileSync(new URL('../skills/pr/SKILL.md', import.meta.url), 'utf8');
const lineWith = (s) => TEXT.split('\n').find((l) => l.includes(s)) ?? '';

test('allowed-tools lets the script run without a permission prompt, also in a second Claude account', () => {
  const front = TEXT.split('\n---\n')[0];
  assert.match(front, /^allowed-tools:.*Bash\(node \*\.claude\/skills\/pr\/release-start\.mjs\*\)/m);
  assert.match(front, /^allowed-tools:.*Bash\(node \*\.claude-accounts\/\*\/skills\/pr\/release-start\.mjs\*\)/m);
  assert.ok(existsSync(new URL('../skills/pr/release-start.mjs', import.meta.url)));
});

test('the script runs after the fetch, and only for the destination staging', () => {
  const calls = TEXT.split('\n').filter((l) => l.includes('node SCRIPT <source>`'));
  assert.equal(calls.length, 1, 'one check call of the script');
  assert.match(calls[0], /only when `<destination>` is `staging`/);
  assert.match(calls[0], /timeout of 10 minutes/);
  assert.match(calls[0], /Skip this step for each other destination/);
  assert.ok(TEXT.indexOf('**`git fetch origin <destination> <source>`**') < TEXT.indexOf('node SCRIPT'));
  assert.ok(TEXT.indexOf('node SCRIPT') < TEXT.indexOf('**Sanity-check the range**'));
});

test('the skill says what each result means, a missing RESULT line too', () => {
  assert.match(lineWith('`RESULT: not-active`**'), /Exit 0.*Go on/);
  assert.match(lineWith('`RESULT: ready`**'), /Exit 0.*`commit:` as `<source-ref>`, and do not push the source.*not in the release/);
  assert.match(lineWith('`RESULT: version-pr`**'), /Exit 2.*STOP and make no promotion PR.*link/);
  assert.match(lineWith('`RESULT: stopped`**'), /Exit 1.*STOP.*never set the version by hand/);
  assert.match(lineWith('**No `RESULT:` line**'), /STOP and make no promotion PR.*in a version PR already/);
});

test('a wrong version is pushed only after a yes of the user', () => {
  assert.match(lineWith('`RESULT: version-wrong`**'), /Exit 3.*AskUserQuestion.*Yes → run `node SCRIPT <source> --set-version <new>`.*No, or no answer → STOP.*Never use `--set-version` without this yes/);
  assert.match(lineWith('`RESULT: ready`**'), /After a run with `--set-version`, first run `git fetch origin <source>`/);
});

test('after ready, the last look at the source comes before the promotion PR', () => {
  const look = TEXT.indexOf('`git ls-remote origin refs/heads/<source>` just before');
  assert.ok(look > 0 && look < TEXT.indexOf('gh pr create --base <destination>'));
  assert.match(lineWith('git ls-remote origin refs/heads/<source>'), /must give the printed commit, else STOP/);
});
