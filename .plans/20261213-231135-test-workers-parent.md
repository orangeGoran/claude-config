> **Master plan.** This file holds no implementation steps.

# Parent plan: test workers on other computers

## Goal

Test runs that would wait in the test line of this Mac run on other computers of the owner (test workers), so runs end sooner and this Mac carries less load. A worker pulls work from the dashboard over HTTP, so the same worker keeps working when Shipyard moves to the cloud later.

Example: the batch suite of `main` of a project with `pipeline.shards.full` = 12 at `e4f5a6b` has 12 parts of 2 cores each (claude-config has no shards today: its whole suite is one part, which goes to the Mac mini as one job when this Mac is busy). This Mac (budget 10) runs parts 1–5. Parts 6–12 wait. The worker on the Mac mini (budget 6) has 6 free cores: `check-slot.mjs` sends part 12, then 11, then 10 to it. The Mac mini fetches `e4f5a6b` from GitHub, runs each part in its own test line, and sends the exit code and the output back. The wrapper on this Mac prints them in part order (`shard 12/12 exit 0`). This Mac never uses more than its 10 cores.

## Owner decisions (2026-12-13, chat)

- **Spillover for every run.** Any ticket of the test line (a part of a full suite, a part of a branch suite job, a `one` scoped run, the flaky check, a one-file run of the culprit search) runs on this Mac when its cores fit. When it would wait and a worker has free cores, it goes to the worker. (The owner chose this over "only parts of a full suite": the pipelines now run mostly small scoped runs.)
- **Pull workers over HTTP.** A worker process on each extra computer asks a coordinator in the dashboard for work, with a token. Ready for the cloud move (same worker, new address; see the batched-full-suite parent, "The job shape is ready for other PCs").
- **The code reaches the worker by git.** A run at a commit that origin has (the branch suites, their flaky checks) is fetched by the worker from GitHub. A run with uncommitted changes (a pipeline worktree) sends the base commit and a patch; the worker keeps a warm clone per project.
- **3A — claude-config first.** A project setting turns the workers on per project; claude-config first (a public repo: the worker needs no GitHub login). Other projects one at a time later.
- **1A — the line itself sends the part (in `check-slot.mjs`).** The choice "send this waiting part to a worker" lives in the template `check-slot.mjs` (through a sibling module), the one place every test run passes through. With no worker file in the pool folder it behaves as today.
- **2A — the worker port listens on the Tailscale address.** The laptop changes its Wi-Fi address and travels, so the workers find it by its Tailscale name. The worker endpoints are on their own port (not the main dashboard port, which stays loopback only), off by default, and every request needs the token. The owner adds a Tailscale access rule so the workers reach only that port. Research (2026-12-13): GitHub Actions runners and Buildkite agents pull work over outbound HTTPS (GitHub: a long poll of about 50 s); home labs use Tailscale; distcc and icecream warn that their LAN mode is not secure and advise a VPN.

## Machines

- The Mac mini (Apple M4, 10 cores, 24 GB, macOS): budget 6 (the default cores − 4). Every test file can run on it.
- The PC (Intel i5-10400F, 6 cores / 12 threads, 16 GB, no OS yet): Ubuntu Server. Its budget is set by hand to 6 (Node counts 12 threads). Test files that use Mac-only tools (for example `apps/plans-mac/test/build.test.mjs`, `apps/dashboard/test/restart.test.mjs`) never go to it.
- Owner actions: Tailscale on all three computers; Node 20.11+ and git on the Mac mini before plan 1; Ubuntu Server, Node and git on the PC before plan 3.

## Plans

1. **The coordinator and the Mac mini worker** — `.plans/20261213-231135-test-workers-coordinator.md`. Ticket: orangegoran/claude-config#295. The worker port with the token and the long poll in the dashboard (a new feature `test-workers`), the worker command (`apps/test-worker/`), and the spill in `check-slot.mjs` for runs at a commit that origin has, with a clean tree: the branch suite parts and their flaky checks. A lost worker gives the part back to the local line. The owner can try it first: the branch suite of claude-config runs partly on the Mac mini.
2. **Runs with uncommitted changes** — `.plans/20261214-145213-test-workers-uncommitted-changes.md`. Ticket: orangegoran/claude-config#296. Waits for plan 1 merged. A run in a worktree with changes or local commits spills too (every suite, not only `one`, by the owner decision "Spillover for every run"): the wrapper sends the base commit that origin has and a patch of the changes (tracked and new files that git does not ignore); the worker applies it in a job worktree of its warm clone. Decisions of the plan: the patch is built after the coordinator reserved and goes up in its own POST before the confirm; a worker gets patch jobs only when its poll says `caps=patch`; 8 MB per patch, 64 MB in the coordinator; a patch that does not apply is a refusal (`patch failed`). Depends on plan 1.
3. **The PC on Linux, and the Mac-only mark** — `.plans/20261215-132248-test-workers-linux-pc.md`. Ticket: orangegoran/claude-config#297. Plan 1 is merged. Decisions of the plan: the mark is a line `// test-worker: macos-only` in the first 10 lines of a test file; a `full` or `e2e` part of a repo with a marked file goes only to a Mac (the PC takes the `one` runs and flaky checks); an offer or a job with no `os` counts as `darwin`; the worker refuses a Mac-only job on Linux (`needs macos`); `docs/plans-dashboard.md` gets the guide "Add a test worker computer" with a systemd unit for the PC. A way to mark the test files that need macOS (a list in `.claude/bootstrap.json` or a mark in the file), the worker reports its OS, and the coordinator gives a part with a Mac-only file only to a Mac worker. A filtered or `one` run with a Mac-only path stays on Macs; a shard part holds files that are known only after the cut, so the plan decides how shards and the mark go together. The worker's budget setting by hand (`--budget`). Depends on plan 1.
4. **Shipyard view** — `.plans/20261214-145138-test-workers-shipyard-view.md`. Ticket: orangegoran/claude-config#298. Waits for plan 1 merged. Decisions of the plan: the per-worker switch lives in its own file `test-workers-off.json` (not in the token file), off means "no new part" (running parts end normally), the drawer joins line runs and remote parts in the page (no cross-feature import). The workers in the 🧪 Test line drawer and the header pill (name, OS, free and used cores, the parts they run, last seen), the remote parts in the run rows, and an on/off switch per worker and per project (the project setting of 3A) in ⚙ Settings. Depends on plan 1.

5. **A waiting part waits in the dashboard queue** — `.plans/20261215-124858-test-workers-offer-queue.md`. Ticket: orangegoran/claude-config#311. Waits for plan 1 merged. Owner decision (2026-12-15 chat): queue style, as GitHub Actions runners, Buildbarn and ci-queue do. A part with no free worker gets 202 `queued` (not 204 and a new offer every 5 s); the dashboard reserves the oldest queued part for the first worker with enough free cores; the wrapper reads the job state at each line poll (1 s); an entry with no offer or read for 60 s is dropped (15 s in the first draft; the plan's validation round 1 raised it, because one slow wrapper loop can take more than 15 s); a part is queued only when a worker has a poll now or was seen in the last 60 s. Touches the offer steps that plan 2 changes too; the plan that merges second runs `/merge-parent`.

## Open decisions

- Plan 5: queue every waiting part of a run, not only the one with the highest number.

- A suite part of a repo with a Mac-only file runs only on a Mac (plan 3). A later plan can split such a part: Linux runs the unmarked files, a Mac the marked ones.
- The worker as a service so it starts after a reboot: plan 3's guide has a systemd unit for the PC; launchd on the Mac mini is open.
- The cloud move itself (HTTPS for the worker port, the coordinator on a server) is not part of this parent.
