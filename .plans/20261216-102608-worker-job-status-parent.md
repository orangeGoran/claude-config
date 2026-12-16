> **Master plan.** This file holds no implementation steps.

# Parent plan: the test worker shows what a running job does

- **Tickets**: #344
- **Sprint**: test-workers

## Goal

While a test worker runs a job, the owner can see on the worker computer (and later in Shipyard) what the job does: the phase, the time, the CPU and memory of the job, the test counts, the test files that run now, and a clear warning when the job looks stuck. Today `apps/test-worker/worker.mjs` prints only one line per job event (got job, done, refused, lost, stopped). This work belongs to the sprint test-workers and to the parent plan `.plans/20261213-231135-test-workers-parent.md`.

Example: the Mac mini `mini` runs the job `100-7-1` (claude-config, `full`). Every 30 s its terminal and `~/.cache/claude-test-worker/logs/worker.log` get a status line such as `status test 125 s · cpu 412% · mem 1.8 GB · 14 procs · tests 233 passed, 1 failed · now apps/dashboard/test/x.test.mjs · last output 4 s ago`. When nothing is printed for 2 min, the line ends with `WARNING: no output for 135 s`. After the job, one summary line gives the step times, the test counts and the peak CPU and memory.

## Plans

1. **Status, step and summary lines on the worker terminal and in its log file** — `.plans/20261216-102609-worker-job-status-terminal.md`. Ticket: #344. The worker prints a status line per running job every 30 s, one step line per setup step (fetch, checkout, patch, submodules, install, test) with its time, and one summary line per job; it writes all its lines also to `<home>/logs/worker.log` (rotated at 5 MB, one old file). The existing job lines stay as they are. No change to the dashboard. The owner can try it first: start the worker on the Mac mini and watch a branch suite job.
2. **The job status in Shipyard** — not written yet. Ticket: #344. The worker sends a small status object in each beat (`POST /worker/beat`: phase, elapsed, cpu, memory, test counts, the current test file, the seconds with no output); the coordinator keeps the last one on the job, `GET /api/workers` gives it, and the "Test workers" section of the 🧪 drawer (Shipyard workers view, #298) shows it in the Parts cell or one line under the worker row. Depends on plan 1 (it reuses the status object and the parsers of plan 1). Open decisions of this plan: where the status shows in the drawer (the Parts cell or a line under the row), and whether the run row of the wrapper also shows it.

## Decisions taken for the owner

- **Terminal and log file first, the dashboard later (plan 2).** The owner's first need is to see a job on the Mac mini terminal; the beat payload and the drawer change touch the coordinator, `GET /api/workers` and the page, so they ship on their own after plan 1. GitLab Runner, Buildkite and GitHub Actions show the same job progress on the server page too, so plan 2 is worth it, but it needs plan 1's status object first.
- **Status every 30 s; the warning after 120 s with no output.** 30 s gives about 20 lines for a 10-minute job (Bazel CI configs use a 60 s progress rate to show "not stuck" without a long log); CircleCI and Travis CI stop a job after 10 min with no output, so a warning at 2 min is early but not noisy. The worker only warns; it stops nothing.
- **Log file `<home>/logs/worker.log`, rotated at 5 MB with one old file (`worker.log.1`).** At most about 10 MB on disk; a status line of about 250 bytes every 30 s fills 5 MB in about a week of non-stop jobs. The start cleanup (`warmFolders()`) deletes only `<key>-<n>-setup.log` files, so it keeps this file.

## Open decisions

- Plan 2: where the status shows in the drawer, and in the run row of the wrapper.
- A stop of a job that has no output for a long time (as CircleCI's `no_output_timeout`): not in this parent; the worker only warns.
