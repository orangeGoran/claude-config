# Plan: the version is set once per release — parent plan

> **Master plan.** This file holds no implementation steps.

- **Base**: main

## Goal

A project can choose that its PRs do not change the version. A release commit sets the version once, just before a release. Parallel PRs then no longer conflict on the version line. Projects that do not choose it work as today.

## Plans (in order)

1. **The version rule in the templates and the merges** — `.plans/20261225-142703-version-set-by-release.md`
   - Scope: the bootstrap answer `changelog.versionBy`, the rule texts, `/merge-parent` and the PR update of the dashboard.
2. **The `/pr` skill starts a release** — not written yet
   - Scope: a script next to the skill, with tests. It is active only when the destination is `staging` and the source branch has the package script `changelog:release`. When the version is not the calculated one, it opens a PR that changes only the version, and stops. Else it opens the promotion PR as today.
   - It works in a temporary clone, never in the owner's folder. It never pushes to the source branch and never force-pushes.

## Decisions

Owner decisions of 25 Dec 2026:

- The version goes up once, just before staging. No bot raises it after a merge.
- `/pr <source> staging` starts the release.
- The big-plan document no longer links each parent plan.

## Open decisions

None.
