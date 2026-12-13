// Tests of toolShellIn: the idle close of a chat waits only for a shell that a tool call started.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toolShellIn } from './routes.mjs';

const helper = '88160 /bin/sh -c exec 3<&0; "$@" & watcher=$!; (read -r _ <&3; kill 0) & stopper=$!; wait $watcher; kill $stopper sh /usr/bin/git -c protocol.ext.allow=never';
const bashCall = '5361 /bin/zsh -c source /Users/ana/.claude/shell-snapshots/snapshot-zsh-1.sh 2>/dev/null || true && eval \'npm test\'';

test('the git helper shell of Claude Code is not a tool call, so an idle chat can close', () => {
  assert.equal(toolShellIn(helper + '\n'), false);
});

test('a running Bash call keeps the chat open, also next to the git helper', () => {
  assert.equal(toolShellIn(bashCall + '\n'), true);
  assert.equal(toolShellIn(helper + '\n' + bashCall + '\n'), true);
  assert.equal(toolShellIn('4242 -bash\n'), true);
  assert.equal(toolShellIn('4243 sh\n'), true);
});

test('no children or other programs: no tool shell', () => {
  assert.equal(toolShellIn(''), false);
  assert.equal(toolShellIn(undefined), false);
  assert.equal(toolShellIn('23250 npm exec playwright run-test-mcp-server\n7001 /usr/bin/git status\n'), false);
});
