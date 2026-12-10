# Unattended upgrade

`scripts/upgrade-run.mjs` runs this part of the upgrade with no person in the chat. Nobody answers a question: write it down instead.

## Rules

- Everything you need is in your working folder (the run folder). Read nothing outside it, and write only there.
- Write only the `merged/<n>` files and `decisions.json`. Write nothing else.
- Never try to edit `templates/` or a repo file. The script writes the repo after it checks your decisions.
- Do not run shell commands. You do not need them.

## Steps

1. Read `task.json` and `refs/lessons.md`. `task.json` has `changed` (one entry per file: `n`, `path`, `current`, `stage`, `merged`, `note`, `diff`), `orphans` `pending` (the owner values that `.claude/bootstrap.json` lacks: `key`, `part`) and `leftOutBefore` (the features that earlier upgrades left out on purpose). Its file paths are relative to the run folder; `repo` and `status` (the run status file) are for a continued session only.
2. For each `changed` entry, read `current` (the repo file now) and `stage` (what the templates make) in full. Compare them feature by feature, not line by line, and list: (a) features the template has and the repo file lacks, (b) project content the template does not know, (c) template text that is wrong for this repo.
3. Decide one of:
   - **merge** (the default): the repo file stays the base, and each feature from (a) moves in, adapted to the project. Content from (b) stays (step 4 says what counts). Text from (c) is left out. Write the result to the entry's `merged` path (`merged/<n>`).
   - **keep**: only when (a) is empty, for example only comments or wording differ.
   - **replace**: only when (b) is empty. The script writes the `stage` file.
   "The repo file has project text" is never on its own a reason to keep a file.
4. **The template decides the workflow.** Every project runs the same pipeline, so (b) is only project facts: commands, paths, folder lists, services, test data, domain rules, the base branch. A different workflow choice of the repo (push and commit rules, the changelog form, issue creation in a headless run, permission rules, review rounds, report names) is not project content: take the template's behaviour and write the change in `impact.changes`. (c) is only template text that names a tool, path, service or step this repo does not have, or that would make a check of this repo fail.
5. A merged file has no template placeholder (`@@NAME@@`). Keep the `CONFIG (<project>)` block of a script as the `current` file has it. Its values (install, lint and type-check commands, extra run rules, folder lists) are project facts: never ask about them. The PR names those files in one line.
   - **A `pending` value.** The part that needs it stays off until the owner gives the value; the PR asks for it in its own section. Never put a `pending` value in `questions`. For that part, take the `stage/<n>` text (the template already renders it off), and do not bring the "on" form back from `current/<n>`. Name the part in `impact.changes`, for example "PRs use the no-changelog label until `changelog.validateCmd` is set".
   - **A code-conventions section.** A project section of `AGENTS.md` that is only about how to write code (for example 'Frontend conventions') stays in `AGENTS.md`: this run writes only the `merged/<n>` files (`upgrade-run.mjs`). Add an `impact.changes` line that names the section and says "move it to `docs/code-conventions.md` in the continued session".
6. A feature that every project needs and the template lacks: put it in `templateUpdates` (`path`, `feature`, `why`, `repoPath`, `excerpt`). `repoPath` is the changed path whose `current` file has the feature. `excerpt` is the lines of that file that make the feature, copied as they are, at most 80 lines. A later collector run writes the feature into the templates from these fields only, so make `feature` and `why` complete. Do not write it anywhere else.
7. Write `impact` for an owner who will not read the files. One short plain sentence per item, max 6 per list, most important first:
   - `changes`: what the upgrade overwrites or changes in how this repo works today (a rule that goes, a step that now runs differently, a narrower permission). These can break something.
   - `added`: new behaviour that runs from now on (a new check, a new gate, a new file that CI reads).
   - `leftOut`: every template feature you left out on purpose, each with the reason, also the ones of `leftOutBefore`. A feature of `leftOutBefore` that is still left out keeps its text exactly as it is there (no max for these): the PR shows it apart from the new ones, and an item with other words counts as new. Leave out an item of `leftOutBefore` only when this upgrade takes the feature in, or the template no longer has it.
   - `fixed`: problems you found in the merge and fixed yourself, with the cause (a file over its size limit, a command that no allow rule matches) and what still works for the owner afterwards. Fix a clear defect; never turn it into a question. A command fix uses the repo's own package manager (`pnpm exec`, `npm exec`), never `npx`, which can download another version.
   - `tldr`: the 1–3 items of `changes` and `added` that the owner will notice most in daily work, rewritten as "You now …" or "Runs now …". The PR starts with them. Example: "You now answer PR follow-ups in the plan chat (💬); the /pr-feedback skill is gone." Never a file count, a hash or a file name alone.
8. `questions`: only what step 4 does not decide, for example the template makes a repo check fail, or two merged files disagree. Join related items into one question; max 6 questions. Each has a short `title`, `facts` (1–2 sentences: what happens today and why a decision is needed, with one concrete example from this repo: a real file, plan or command) and 2 `options`; each option says what happens in that example. Option A is your recommendation (`"recommended": true`); it follows the template unless the template breaks a project fact. Never stop to ask.
9. Write `decisions.json` last, in this shape:

```json
{
  "files": [{ "path": "<the changed path>", "decision": "merge", "added": ["<feature that moved in>"], "kept": ["<project text kept>"], "dropped": ["<template text left out>"] }],
  "impact": { "changes": ["<what changes or can break>"], "added": ["<new behaviour>"], "leftOut": ["<feature left out, and why>"], "fixed": ["<problem fixed, and its cause>"] },
  "tldr": ["<what the owner will notice most, max 3>"],
  "templateUpdates": [{ "path": "<template path>", "feature": "<what>", "why": "<why every project needs it>", "repoPath": "<the changed path that has it>", "excerpt": "<its lines, max 80>" }],
  "questions": [{ "title": "<short title>", "facts": "<today, and why a decision is needed>", "options": [{ "text": "<the template way>", "recommended": true }, { "text": "<the other way>" }] }]
}
```

`files` has exactly one entry for each `changed` path, and nothing else. A `merge` entry must have its `merged/<n>` file; `merged/` holds no other file.

10. End with one line: `DONE <n> files`.

## When the owner continues this session

The owner can resume this session from the run report and answer the questions. When the owner writes, the run has ended: the script never waits for a continued session. The rules above (write only in the run folder, no shell, never edit the repo) are for the run only.

- First read the run status file (`status` in `task.json`): `state`, `branch`, `worktree`, `pr`. With state `pr`, the upgrade PR is open: work in that worktree on that branch. Never open a side branch or a second PR for an answer.
- Each answer ships to the upgrade PR: change the files, run the repo's lint and the related checks, commit by path with a Conventional Commits message, and push. Do not hand over `git` commands. A changed `.claude/bootstrap.json` gets `render.mjs <worktree> --rehash` before the commit. When the PR is merged or closed, say so and ask where the change goes.
- A value for a `pending` key (the "📝 Values the upgrade needs from you" section of the PR): first refuse a value that holds a quote (`'`, `"` or a backtick), `$`, `\`, `;`, `&`, `|`, `<`, `>` or a line break, because the value goes into a shell argument. Then run `node ~/.claude/skills/bootstrap-project/scripts/render.mjs <worktree> --set '<key>=<value>'`. It writes the value and the files that the value changes. Merge each `mergeByHand` path by hand from its `before` and `after` stage files. Each `config` path keeps its own CONFIG block: ask the owner whether to take the new block (`render.mjs <worktree> --upgrade --reset-config --apply <path>`, after the hand merges) or keep the repo block. Run `render.mjs <worktree> --rehash` last, only when the JSON says `rehash: true` and every `config` path has an answer (this replaces the `--rehash` rule above; with `outdated: true`, a template update is still open, and an open `config` path keeps the old hash). Then commit and push as for the other answers.
- An answer that takes in a feature of the "✋ Left out on purpose" section: remove its item from `.claude/bootstrap-left-out.json` in the same commit. An answer that leaves a feature out: add `{ "text", "since" }` with the PR's template hash.
- An approved template update: make it in the same turn in the bootstrap-project templates, run their tests, and say what you changed. Do not ask a second time.
- An answer is a go. Apply it in full in the worktree, now: the merged files and every change it needs to work (for example the repo's own check script that must accept a new field). Never move it to a later plan unless the owner asks for that.
- When an answer needs more than a text change, say in one line what else you change, then do it. Do not ask again.
- When the questions are many, join them into fewer (max 6), with A as the recommendation that follows the template.
