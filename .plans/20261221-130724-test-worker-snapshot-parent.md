> **Master plan.** This file holds no implementation steps.

# Parent plan: test workers get a file snapshot, not git

Today a test worker gets the code of a waiting test part through git: it clones or fetches origin, checks out the commit in a warm folder, applies a patch of the uncommitted changes with `git apply`, and updates the submodules from their URLs in `.gitmodules`. The goal: a worker (for example the Mac mini) runs a waiting part with the exact files of the run, also uncommitted changes and submodule edits, and needs no git network access, no GitHub login and no SSH keys. The worker pulls the files over HTTP from the dashboard, so the design still works after the move to the cloud.

Parent of this work: the **Test workers** parent plan (`.plans/20261213-231135-test-workers-parent.md`); guide `docs/plans-dashboard.md`, section "Test workers".

## Facts (2026-12-21)

- The worker setup is git only: `runJob()` in `apps/test-worker/worker.mjs` runs `git clone` or `git fetch`, `git branch -r --contains`, `git worktree add` or `git checkout --force` with `git clean -ffdq`, `git apply --binary` of the patch (`applyPatch()`), and `git submodule sync`, `update --init --recursive --force` (`submodulesIn()`).
- The spill rule `spillable()` of `.claude/scripts/check-slot-remote.mjs` (template: `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs`) keeps a run local when it has a changed submodule (`SPILL_WHY.submodule`), when HEAD has no ancestor on origin (`noBase`), or when the origin URL has a login (`origin`).
- A patch has at most 8 MB (`PATCH_MAX` of `check-slot-remote.mjs`, `PATCH_BYTES_MAX` of `apps/dashboard/features/test-workers/routes.mjs`), and the dashboard keeps at most 64 MB of patches in memory (`PATCH_STORE_MAX` of `book.mjs`). The build and the upload of a patch must end 25 s after the offer (`PATCH_WINDOW_MS`).
- `check-slot.mjs` `main()` runs `git rev-parse --show-toplevel` first and stops with exit 2 outside a git work tree, so a job folder must be a git work tree, also with no git network access.
- The owner's measurement of one client API repo (in the request of 2026-12-21): 8,480 files, about 80 MB raw, about 24 MB compressed; the largest files are test fixtures (a PDF of 1.4 MB, a font of 0.8 MB). claude-config: 3,018 files, 39.3 MB, the largest 4.38 MB (`git ls-files -z --cached --others --exclude-standard` and `lstat` of each file, a `node -e` script, 2026-12-21).
- `apps/test-worker/worker.mjs` has 1,278 lines (`wc -l`), more than the 800-line rule. New worker code goes into new modules.

## Owner decisions

- The design of the request (manifest, hash compare, gzipped batches over the worker port, contents by hash on disk, no git on the worker, the git path as a fast path and fallback, one install store per lockfile hash) is the base of the child plans.
- 2026-12-21, 1A: no size limit per run and no limit on the file count. A free worker takes any run, so no run goes back to the local line because of its total size. The only size limit is the storage cap and eviction rule (open decision 4). Plan 1 keeps one limit of 128 MB per file (owner, 2026-12-22; was 32 MB), because its batch format holds each file whole in memory on both computers (the read, the gzip and the gunzip of one answer); a run with a larger file runs here with `snapshot too big`. A later plan can cut large files into parts and remove that limit.
- 2026-12-22, open decision 3: the snapshot carries the edited submodule files. A run with submodule edits goes to a snapshot worker with its exact working tree. It never goes as a patch: with no snapshot worker, with the switch off or with a late root check it waits in the local line, and the wrapper prints the reason.

## Child plans

1. Snapshot transport for runs with changes: `.plans/done/20261221-130725-test-worker-snapshot-transport.md` (built, #450). With the switch `snapshot: true` in `workers.json`, a run with changes that spills today goes to a worker with `caps=snapshot` as a snapshot job, in place of the patch: the dashboard lists the run files (path, mode, size, SHA-256, also the files of clean submodules), the worker asks only for the files that its warm snapshot folder does not have, and gets them in gzipped batches of about 8 MB over the worker port with the token; it checks each file against its SHA-256, builds the job folder with no git network call, and runs the part. The switch off, an old worker or an old wrapper keep the git and patch path of today. The spill rule does not change. No limit per run (owner decision 1A); one limit of 128 MB per file for the batch format.
   Fix of plan 1 (#462): `.plans/done/20261222-123011-snapshot-root-check-late.md` (built). A late root check no longer turns a snapshot run into a patch, and the log says why a run stayed a patch. It needs no open decision and goes before plan 2.
2. Runs with submodule edits: `.plans/done/20261222-145500-snapshot-submodule-runs.md` (built, #464). A run with edited, new or moved files in a submodule goes to a snapshot worker, and only as a snapshot. The file list also gets the new files of submodules, and the install key a hash of the submodule files. The worker code does not change; the wrappers come with the bootstrap upgrade of each project.
3. The other snapshot-only runs: not written yet
   Scope: a run with no commit on origin, and a worker with no git login (a worker option that turns its git path off, so every job it takes is a snapshot, also a clean commit). Builds on plan 2 (the snapshot-only offer).
4. Leave-out rule: not written yet
   Scope: the files that stay out of the snapshot. Needs open decision 2.
5. Content stores on disk: not written yet
   Scope: the dashboard keeps file contents on disk by SHA-256 (read once per change, not again for each batch and part); the worker keeps one content store across its warm folders. A storage folder, a cap on the stored bytes and an eviction rule on both sides. Needs open decision 4.
6. Install cache per lockfile hash: not written yet
   Scope: one package-manager store per lockfile hash on the worker, so a new warm folder with the same lockfile does not install again. Needs open decision 5.

## Open decisions

1. Decided (owner decision 1A, see Owner decisions).
2. **What to leave out of the snapshot.** All of `.plans/`, or only what the tests do not read, or nothing more than the ignored files. Recommendation: leave out nothing more than the ignored files (the same files as the patch of today), because tests read some plan files.
3. Decided (owner, 2026-12-22, see Owner decisions).
4. **Storage folder, cap and eviction.** Where the dashboard and the worker keep file contents by hash, the cap on the stored bytes, and the eviction rule. After decision 1A this is the only size limit of the snapshot. Recommendation: dashboard `~/.cache/claude-test-snapshots` with 2 GB, worker `<home>/store` with 4 GB, least recently used first.
5. **Install cache.** A package-manager store per lockfile hash, and its size limit. Recommendation: `<home>/installs/<lockfile hash>`, at most 3 per repo and 10 GB in total, least recently used first.
6. **Stuck run (not part of these plans).** A pipeline run of a client API repo (started 2026-12-20) has uncommitted contract YAML edits in a submodule, so it never reaches the worker. The owner has not chosen: commit and push the edits to the contracts sprint branch and bump the pointer, or accept local-only runs. Not decided here.
