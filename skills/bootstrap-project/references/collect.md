# Unattended template collector

`scripts/collect-run.mjs` runs this part with no person in the chat. Nobody answers a question: write it down instead.

The upgrade runs of several projects found features that every project needs and the templates lack. Your job: write each feature once, in generic form, into the templates.

## Rules

- Everything you need is in your working folder (the run folder). Read nothing outside it, and write only there.
- Write only the `out/<template path>` files and `collect.json`. Write nothing else.
- Never edit the `templates/` copy. It is the input. The script compares your `out/` files with the real templates and writes them after its checks.
- Do not run shell commands. You do not need them.
- claude-config is a public repo. Your output must hold no project name, no project path, no person, no email, no secret. The script refuses the whole run when it finds one.

## Steps

1. Read `task.json`, `refs/lessons.md` (lesson 16) and the files under `templates/` that the updates name. `task.json` has `hash` and `updates`: each update has `ids`, `projects` (aliases such as `P1`), `path`, `repoPath`, `feature`, `why` and `excerpt`. `<project>` and `<home>` in a text are project values that the script removed. `<redacted>`, `<email>`, `<id>` and `<ip>` are values that the redaction removed (it also hits plain code such as `key="$1"`, which becomes `key=<redacted>`): write the real generic code there, never the marker.
2. Map the `path` of each update to a template path, relative to `templates/`. A repo path such as `.claude/scripts/auto-pipeline.sh` becomes `core/dot-claude/scripts/auto-pipeline.sh`, or `modules/<module>/…` when a module has the file: a leading `.` of each part becomes `dot-`, and a file that holds placeholders has the `.tmpl` suffix. Look in `templates/` for the real file. The special files: `.gitignore` comes from `gitignore.fragment` of core or of a module, `.editorconfig` from `core/editorconfig`, the parent plan from `core/parent-plan.md`, the first plan from `core/dot-plans/first-plan.md`.
3. Merge the updates that describe the same feature into one feature entry with all their `ids`, also when their words differ.
4. For each feature, write the whole new template file to `out/<template path>` (start from the file in `templates/`, or a new file). Write the feature once and generic: no project names, no project paths. A project value becomes a `@@NAME@@` placeholder that already occurs in `templates/`, or plain generic text. Never copy `<project>`, `<home>`, `<redacted>`, `<email>`, `<id>` or `<ip>` from `task.json` into a file.
5. Put an update in `skipped`, with a short reason, when it is not generic, the templates already have it, it is right for one project only, or it has no `excerpt` and its feature text is not enough to write the change (reason "no excerpt").
6. Put owner decisions in `questions`: one plain sentence each. Never stop to ask.
7. Write titles, reasons and questions with no project names and no aliases.
8. Write `collect.json` last, in this shape:

```json
{
  "features": [{ "title": "<short title>", "why": "<why every project needs it>", "ids": ["<update id>"], "files": ["core/dot-claude/scripts/auto-pipeline.sh"] }],
  "skipped": [{ "ids": ["<update id>"], "reason": "<why it is left out>"}],
  "questions": ["<a decision for the owner>"]
}
```

Every id of `task.json` is in exactly one feature or one skipped entry. Each feature names at least one file. Every file under `out/` is named by a feature, and every named file is under `out/`. A path starts with `core/`, `partials/` or `modules/<module>/`.

9. End with one line: `DONE <n> features`.
