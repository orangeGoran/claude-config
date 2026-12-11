# Plan: The lead-guard hook stops waiting for stdin after 5 s of real time

- **Base**: main
- **Tickets**: follow-up of PR #173 (#124, #125)
- **Waits for**: nothing

## Goal

The PreToolUse hook of a lead chat (`apps/dashboard/lead-guard.mjs`) gives its answer within 5 s, also when the writer keeps stdin open, and refuses the edit then. `apps/dashboard/test/lead-guard.test.mjs:102` failed on main (99da332): "hook did not exit" after 7 s.

Example: a shell runs `(printf '{"tool_name":"Read"}'; sleep 9) | node apps/dashboard/lead-guard.mjs <repo>`. Before, the hook read with `readSync` in a loop and counted its wait in 10 ms steps; that only works when fd 0 is non-blocking (`void process.stdin.fd` does not make it so in every case), and under load each step takes more than 10 ms, so the real wait grows past 5 s. Now the hook prints the deny decision after 5 s of real time and exits.

## Decisions taken for the owner

- The hook reads stdin as a Node stream with a real timer (`readStream(stream, maxWait)`), so a blocking and a non-blocking pipe act the same. Only the end of input counts, as before: a writer that stalls after a valid JSON object still gives a refusal.
- The hook exits after its answer is written, because stdin can stay open after a timeout.
- The old `readStdin(fd, maxWait)` is removed; its tests now test `readStream` with in-process streams.
- `.claude/scripts/big-file-guard.mjs` and `compact-hooks.mjs` read stdin the old way too. They are not changed here: they allow the call when input is missing, and they are core templates of the bootstrap skill for every project. Reported in the PR.

## Affected files

- `apps/dashboard/lead-guard.mjs`, `apps/dashboard/test/lead-guard.test.mjs`.

## How to verify

- `node --test apps/dashboard/test/lead-guard.test.mjs`: 7 pass.
- By hand: the shell pipe of the example; the hook alone takes 5 s and prints the deny decision.
- `node .claude/scripts/check-slot.mjs full`.

## Open items

- After merge: `git pull` in the main checkout. The hook starts new for each lead-chat tool call, so no restart is needed for it.
