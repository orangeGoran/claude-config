> **Master plan.** This file holds no implementation steps. Each plan below gets its own child plan through `/skill-1-plan`, and only those child plans are implemented. Each child plan names this file in its `- **Parent**:` line.

# Parent plan: Shipyard in the cloud (a central server for the team, work on company computers)

- **Base**: main

## Goal

Shipyard gets one central web server. The owner and the developers sign in from any device (Mac, phone, another computer) with Google or GitHub and see the same projects, sprints, plans, runs and chats. The server holds only the state. The work (runs, chats, tests) stays on company computers: the workers. Today a worker runs only test parts. After this plan, a worker also runs the pipeline runs and the chats. The data model has an organization on every row, so more organizations can come later without a rebuild.

Process (owner, 2026-12-22): nothing is launched now. This parent plan gives the tickets (one per child plan, below). The owner makes a sprint from them later. The lead chats of the sprint write the child plans.

## Example, end to end (the finished state)

1. Ana Example (developer) gets an invite email from the owner. She clicks the link and signs in with Google as `ana@example.test`. The server finds the open invite for that email, makes her a member of the organization `acme-dev` with the role `developer`, and sets a session cookie.
2. On her phone she opens `https://shipyard.example.test`. **My work** shows sprint `lang-demo`, her ticket #42 (assignee `ana`), and its plan with one open question.
3. She answers `1A` in the plan chat. The server stores the message and puts a `chat-turn` job in the queue for the worker that holds the Claude session of this chat: her Mac `ana-mbp`.
4. `ana-mbp` gets the job on its next long poll (`GET /worker/next`, with its own worker token). It runs the turn with `claude --resume` under the chat relay, and sends the answer back in parts (`POST /worker/beat`). Ana sees the text come in on her phone.
5. She clicks **Go**. A `run` job goes to `ana-mbp`. The worker makes the worktree, runs `auto-pipeline.sh`, sends the log and the run events, and opens the PR with Ana's own `gh` login, so Ana is the PR author.
6. GitHub sends a webhook `pull_request opened` to the server. The sprint card shows #42 · Ana · PR open. The owner gets a push message: "#42 ready for review".
7. The owner reviews and merges on the phone. The webhook `pull_request closed (merged)` moves the sprint forward, and the conductor gives the next ticket to the next free worker.

## Owner decisions

From the chat of 2026-12-07 and 2026-12-22:

- **Control plane and workers** (1A, 2026-12-07). The server is the central point. The workers pull jobs from it over HTTPS (they connect out; no company computer has an open port). This is the shape of the test workers of today (`apps/test-worker/worker.mjs`).
- **Each user pays for their own AI usage** (2A, 2026-12-07). Each developer's runs and chats use that developer's own Claude and Codex login, on that developer's own worker. The server stores no Claude or Codex key.
- **Users: the owner and the developers first. Later more organizations** (2026-12-22). Every table has `org_id`, and every query goes through the tenant guard, from the first plan.
- **Login: Google and GitHub, invited people only** (2026-12-22). There is no open sign-up. An admin invites an email address, and only that address can join.
- **The cloud holds state only, on a simple and cheap server** (2026-12-22). Code, git checkouts, test runs, Claude and Codex sessions, and the projects' dev environments stay on company computers.
- **Hosting later** (2026-12-22). The default is an EU VM, up to €30 a month. The owner picks the provider and the domain before plan 4.
- **Framework: NestJS for the server, React for the page** (2026-12-22), the same stack as the owner's company API project (a private repo). The "No npm dependencies" hard rule stays for the local parts (skills, scripts, the local dashboard, the worker) and does not apply to the new cloud apps. Plan 1 writes this into `AGENTS.md`.
- **Roles: the planner decides** (2026-12-22, item 7). See [Roles and permissions](#roles-and-permissions).
- **The conductor's questions go to the ticket's assignee. Sprint-level questions go to the owner** (1A, 2026-12-13).
- **Until the cloud works, the owner's Shipyard drives each group, and new developers use plain Claude Code** (2A, 2026-12-13). Two Shipyards must never drive the same repos (see Findings).

## Findings (checked 2026-12-22)

- **The local server is for one user.** It accepts only local host names and the loopback address (`apps/dashboard/server.mjs`, `BIND` and the local-host check). It has no login.
- **The state is local files** in `~/.claude/pipeline-dashboard/`:
  - `groups/<group>/` holds the sprints, the ledger, the conductor and the events.
  - `state/<project>/plan-meta.json` holds the statuses, the tags and the holds.
  - `launch-queue/` and `start-order.json` hold the launch line.
  - `chats/`, `workers.json`, `engines.json`, `telegram*.json`, `insights*.jsonl` and `claude-accounts.json` hold the rest.
  - The registry is `~/.claude/pipeline-projects.json`.
  - Plans, run reports in git (`.plans/`), PRs, issues, the board and the PO answers are already shared (git and GitHub).
- **The watcher lock is per computer.** `WATCH_LOCK` is in the home folder (`server.mjs`: `path.join(CENTRAL, 'watcher.lock')`). Two Shipyards on two computers would both launch `Waits for:` plans, both update `auto/` PRs and both run a conductor.
- **The test workers already pull.** The worker asks `GET /worker/next` (a long poll) and sends `POST /worker/beat` and `POST /worker/done` (`apps/dashboard/features/test-workers/worker-port.mjs`). It gets the code by commit from origin, with a patch or a snapshot for uncommitted changes. The worker sends its token only over `https:`, or over `http:` to allowed addresses (`worker.mjs`, the URL check).
- **All test workers share one token.** `worker-port.mjs` compares `Authorization: Bearer <token>` with one token in constant time (`timingSafeEqual`). One token for all workers cannot tell workers apart, and one leaked token gives access to all jobs. The cloud needs one token per worker.
- **Chats survive a restart** because they run under `apps/dashboard/chat-relay.mjs`, outside the server. The Claude session files are on the computer that ran the chat (`~/.claude/projects/…`), so a chat can continue only on that computer.
- **Phone messages already exist** through Telegram (`apps/dashboard/features/telegram/`, parent plan `.plans/20261218-133304-telegram-two-way-parent.md`). The links in those messages open only on the Mac.
- **The company API stack** (read 2026-12-22): NestJS, TypeORM, Postgres, BullMQ and Redis, `@nestjs/jwt`, `@nestjs/throttler`, helmet, cookie-parser, nestjs-pino, argon2, zod and class-validator, Jest. It has a `core/multi-tenancy` module and a CSRF token helper, and an OpenAPI contract (`contracts/openapi.yml`). Its web app uses React, Vite, react-router, TanStack Query, zustand, Radix Themes, i18next, Vitest, and `openapi-typescript` for the API types.

## Architecture

### 1. System context: who talks to whom

```mermaid
flowchart LR
  subgraph People
    O[Owner - admin]
    D[Developer]
    P[PO]
  end
  subgraph Devices
    B[Browser or phone]
    M[Shipyard Mac app]
  end
  subgraph Cloud["Cloud VM - state only"]
    WEB[React web app]
    API[NestJS API]
    DB[(Postgres)]
    R[(Redis - internal jobs)]
  end
  subgraph Company["Company computers"]
    W1[Worker: owner Mac]
    W2[Worker: test Mac mini]
    W3[Worker: developer laptop]
  end
  GH[GitHub: repos, PRs, issues, board, App webhooks]
  GO[Google sign-in]
  TG[Telegram bot]

  O --> B
  D --> B
  P --> B
  O --> M
  B -->|HTTPS, session cookie| WEB
  M -->|HTTPS, session cookie| WEB
  WEB -->|/api, JSON| API
  API --> DB
  API --> R
  API -->|OAuth| GO
  API -->|OAuth + App token: read| GH
  GH -->|webhooks| API
  API --> TG
  W1 -->|HTTPS long poll, worker token| API
  W2 -->|HTTPS long poll, worker token| API
  W3 -->|HTTPS long poll, worker token| API
  W1 -->|git push, gh pr: user's own login| GH
  W3 -->|git push, gh pr: user's own login| GH
```

- No company computer has an open port. A worker always connects out to the API.
- The API never runs code from a repo. It never holds a Claude or Codex key, and it never holds a user's `gh` login.
- The API reads GitHub with a GitHub App (read access, plus webhooks). Pushes and PRs come from the workers, with the login of the user who owns the job.

### 2. Deployment: what runs where

```mermaid
flowchart TB
  subgraph VM["Cloud VM - EU, one machine, docker compose"]
    CADDY[Caddy: TLS, HTTPS only]
    APIC[api container: NestJS]
    WEBC[web: static React build, served by Caddy]
    PG[(postgres container)]
    RD[(redis container: not reachable from outside)]
    BK[nightly backup: pg_dump, encrypted]
  end
  OS[(Object storage: encrypted backups, EU)]
  CADDY --> WEBC
  CADDY -->|/api, /worker, /webhooks| APIC
  APIC --> PG
  APIC --> RD
  BK --> PG
  BK --> OS

  subgraph CC["Each company computer"]
    AG[worker agent: Node, no npm packages, launchd or systemd]
    CL[claude and codex CLI: user's own login]
    GHC[gh: user's own login]
    WT[git clones and worktrees]
    DEV[project dev env: database, dev server, Chromium]
    LD[local dashboard: optional, during the move]
  end
  AG --> CL
  AG --> GHC
  AG --> WT
  AG --> DEV
  AG -->|HTTPS out| CADDY
```

- The VM opens only ports 80 and 443. Postgres and Redis listen only on the internal docker network.
- The worker agent grows out of `apps/test-worker/`. It stays free of npm packages, so a company computer needs only `git clone` and Node.

### 3. Login with Google or GitHub, invite only

```mermaid
sequenceDiagram
  actor Ana as Ana (invited developer)
  participant Web as React app
  participant API as NestJS API
  participant IdP as Google or GitHub
  participant DB as Postgres
  Ana->>Web: Click "Sign in with Google"
  Web->>API: GET /api/auth/google/start
  API->>DB: Save state and PKCE verifier (10 min)
  API-->>Ana: 302 to Google with state + code_challenge
  Ana->>IdP: Sign in, consent
  IdP-->>API: GET /api/auth/google/callback?code&state
  API->>DB: Check state, take verifier
  API->>IdP: Exchange code + verifier for tokens
  IdP-->>API: id_token (email, email_verified, sub)
  API->>DB: Find identity (provider, sub), else find open invite for the verified email
  alt No identity and no open invite
    API-->>Ana: 403 "No invite for this address"
  else Invite or known identity
    API->>DB: Create user, identity and membership (role from invite), mark invite used
    API->>DB: Create session (random id, hashed), rotate on login
    API-->>Ana: 302 to /, Set-Cookie sid (HttpOnly, Secure, SameSite=Lax) + csrf cookie
  end
  Ana->>Web: Use the app
  Web->>API: Each write: cookie + X-CSRF-Token header
```

- The server checks the email only when the provider says that it is verified. GitHub gives the verified primary email through its API.
- One user can link both providers. A second provider is linked only from a signed-in session, never by a matching email alone.
- The server keeps no provider access token after sign-in. It needs only `sub` and the email.

### 4. A run on a worker

```mermaid
sequenceDiagram
  actor Ana
  participant API as NestJS API
  participant DB as Postgres
  participant W as Worker ana-mbp
  participant GH as GitHub
  Ana->>API: POST /api/plans/42/launch (cookie + CSRF)
  API->>API: Check role, project access, plan validated, no lock
  API->>DB: Insert job (kind run, owner ana, project acme-web, sha, queued)
  W->>API: GET /worker/next (worker token, caps run,test,chat)
  API->>DB: Lease the oldest job that this worker may take (SKIP LOCKED, lease 60 s)
  API-->>W: Job: repo, base sha, plan path, mode, engines
  W->>W: Worktree, auto-pipeline.sh (claude, codex, tests)
  loop every 15 s and at each event
    W->>API: POST /worker/beat (log part, events, lease renew)
    API->>DB: Store events, renew lease
    API-->>Ana: Server-sent events: run log and state
  end
  W->>GH: git push auto/slug, gh pr create (Ana's own login)
  W->>API: POST /worker/done (exit, report, PR number)
  GH-->>API: Webhook pull_request opened
  API->>DB: Run state PR OPEN, sprint card update
  API-->>Ana: Push message "PR ready"
```

### 5. A chat turn from the phone

```mermaid
sequenceDiagram
  actor Ana as Ana on the phone
  participant API as NestJS API
  participant W as Worker that holds the chat session
  Ana->>API: POST /api/chats/c1/messages "1A"
  API->>API: Chat c1 is pinned to worker ana-mbp, session s-123
  API->>API: Queue job chat-turn (c1, s-123, text)
  W->>API: GET /worker/next
  API-->>W: chat-turn job
  W->>W: chat-relay: claude --resume s-123
  loop While Claude writes
    W->>API: POST /worker/beat (text parts, tool events)
    API-->>Ana: Server-sent events: the answer
  end
  opt Claude asks for a permission
    W->>API: beat: permission ask (tool, full command)
    API-->>Ana: Allow / Deny buttons
    Ana->>API: POST /api/chats/c1/permission allow
    W->>API: next beat gets the answer
  end
  W->>API: POST /worker/done
```

- A chat stays on the worker that holds its Claude session files. When that worker is offline, the chat shows "waits for ana-mbp" and keeps the message in the queue.

### 6. The life of a job

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> leased: worker takes it (GET /worker/next)
  leased --> running: first beat
  running --> running: beat renews the lease
  running --> done: POST /worker/done, exit 0
  running --> failed: POST /worker/done, exit not 0
  leased --> queued: lease ends with no beat (worker gone)
  running --> lost: lease ends with no beat
  lost --> queued: retry, kind test only
  lost --> needs_owner: kind run or chat (a worktree may have changes)
  queued --> cancelled: user stops it
  running --> cancelled: user stops it, worker gets stop in the beat answer
  done --> [*]
  failed --> [*]
  cancelled --> [*]
  needs_owner --> [*]
```

### 7. The data: tables (first version)

```mermaid
erDiagram
  ORGANIZATION ||--o{ MEMBERSHIP : has
  USER ||--o{ MEMBERSHIP : has
  USER ||--o{ IDENTITY : "signs in with"
  USER ||--o{ SESSION : has
  ORGANIZATION ||--o{ INVITE : sends
  ORGANIZATION ||--o{ PROJECT : owns
  ORGANIZATION ||--o{ GROUP_ : owns
  GROUP_ ||--o{ PROJECT : contains
  GROUP_ ||--o{ SPRINT : has
  SPRINT ||--o{ SPRINT_TICKET : lists
  PROJECT ||--o{ PLAN : has
  PLAN ||--o{ RUN : has
  RUN ||--o{ RUN_EVENT : logs
  PLAN ||--o{ CHAT : has
  GROUP_ ||--o{ CHAT : "conductor and leads"
  CHAT ||--o{ CHAT_MESSAGE : has
  ORGANIZATION ||--o{ WORKER : owns
  USER ||--o{ WORKER : "runs as"
  WORKER ||--o{ WORKER_TOKEN : has
  JOB }o--|| WORKER : "leased by"
  ORGANIZATION ||--o{ JOB : queues
  ORGANIZATION ||--o{ AUDIT_LOG : records
  USER ||--o{ NOTIFY_CHANNEL : has

  ORGANIZATION { uuid id string name string slug }
  USER { uuid id string email string name }
  MEMBERSHIP { uuid org_id uuid user_id string role }
  IDENTITY { string provider string subject uuid user_id }
  SESSION { string id_hash uuid user_id uuid org_id time expires_at time idle_until }
  INVITE { uuid org_id string email string role string token_hash time expires_at }
  PROJECT { uuid org_id string repo string base_branch json settings }
  GROUP_ { uuid org_id string name json settings }
  SPRINT { uuid org_id string name string kind int priority time deadline }
  SPRINT_TICKET { uuid sprint_id int issue string assignee int position }
  PLAN { uuid org_id string path string sha string status json meta }
  RUN { uuid org_id uuid plan_id uuid worker_id string state int pr }
  RUN_EVENT { uuid run_id time at string kind json data }
  CHAT { uuid org_id string kind uuid worker_id string claude_session }
  CHAT_MESSAGE { uuid chat_id string role text body time at }
  WORKER { uuid org_id uuid user_id string name json caps time last_seen }
  WORKER_TOKEN { uuid worker_id string hash time revoked_at }
  JOB { uuid org_id string kind uuid owner_id uuid worker_id string state time lease_until json payload }
  AUDIT_LOG { uuid org_id uuid user_id string action json target time at }
  NOTIFY_CHANNEL { uuid user_id string kind json config }
```

`GROUP_` is the group table (`GROUP` is an SQL word). `org_id` is on every org-owned row, also where the diagram leaves it out for space.

### 8. Trust boundaries and the main threats

```mermaid
flowchart LR
  subgraph Internet["Internet - not trusted"]
    U[Browser]
    A[Attacker]
  end
  subgraph Edge["Cloud edge"]
    C[Caddy TLS, rate limit]
  end
  subgraph App["Cloud app - trusted"]
    G1{Session + CSRF guard}
    G2{Tenant guard: org_id}
    G3{Role guard}
    G4{Worker token guard}
    G5{Webhook signature check}
    API2[Handlers]
  end
  subgraph Worker["Company computer - trusted for its own user only"]
    WK[Worker agent]
  end
  U --> C
  A --> C
  C --> G1 --> G2 --> G3 --> API2
  WK --> C --> G4 --> G2
  C --> G5 --> API2
```

| Threat | Example | Control |
| --- | --- | --- |
| Account take-over by email | An attacker makes a GitHub account with Ana's email, not verified | Only verified emails match an invite. A new provider is linked only from a signed-in session. |
| Cross-organization read | A user of org B sends `GET /api/plans/<id of org A>` | The tenant guard adds `org_id` to every query. An id of another org gives 404, not 403. Tests for each route. |
| A stolen worker token | A token from `ana-mbp` leaks | The token is bound to one worker, one user and one org. It gets only jobs of that user (or of shared test jobs, when the admin allows it). It is stored hashed. Revoke it in one click. It has no right to read the web API. |
| A worker runs jobs of another user | The owner's Mac takes Ana's run and would push with the owner's login | A job of kind `run` or `chat` goes only to a worker of the job's owner. Test parts may go to shared test workers. |
| CSRF | Another site posts to `/api/plans/1/launch` | SameSite=Lax cookie plus a CSRF token header on every write (the company API pattern). |
| A forged webhook | A fake `pull_request merged` call | HMAC check of `X-Hub-Signature-256` with the App secret. Replay check with the delivery id. |
| Client code in the cloud | Chat text and run logs hold code parts | Open decision Q2. The default: store them encrypted at rest in the EU, logs kept 30 days. |
| Brute force on login or invite | Guessing invite links | Invite tokens with 256 random bits, stored hashed, 7 days, one use. Rate limit on auth routes. |
| A secret in a log | A run log prints a key | The worker redacts known secret shapes before the beat (`redact` exists in the dashboard today). |

### 9. Where the data lives

| Data | Where | Why |
| --- | --- | --- |
| Users, identities, memberships, invites, sessions | Postgres | The login needs them. |
| Projects, groups, settings (engines, test cores, Telegram rules) | Postgres, per org | Today: `pipeline-projects.json` and the files in `~/.claude/pipeline-dashboard/`. |
| Sprints, ledger notes, conductor events | Postgres | Today: `groups/<group>/`. The whole team must see them. |
| Plan files | Git (`.plans/`), with a copy of the parsed header in Postgres | Git stays the source. The server reads the plans through the GitHub App and the push webhooks. |
| Plan status, holds, tags, launch line, start order | Postgres | Today: `plan-meta.json`, `launch-queue/`, `start-order.json`. |
| Run reports | Git branch `auto/<slug>` (as today), plus the run state and events in Postgres | The report stays with the code, and the page needs the state. |
| Run logs | Postgres (a large-object table) or object storage, 30 days | Open decision Q2. |
| Chat messages | Postgres | Open decision Q2. Needed for the phone and for a second reader. |
| Claude and Codex session files | Only on the worker that ran them | No AI login or session leaves the company computer. |
| Git checkouts, worktrees, test caches, dev databases | Only on the workers | Owner decision: code stays on company computers. |
| Worker tokens, session ids, invite tokens | Postgres, hashed (SHA-256 of 256-bit random values) | A copy of the database gives no working token. |
| GitHub App private key, OAuth client secrets, webhook secret, DB password | A root-only env file on the VM (`chmod 600`), never in git | Plan 4 writes the setup. |
| Backups | Encrypted `pg_dump` each night to EU object storage, kept 14 days | Plan 4. |

### 10. Sessions

| Session | Where | Rule |
| --- | --- | --- |
| Web login | `SESSION` row (hashed id) + `sid` cookie: HttpOnly, Secure, SameSite=Lax | 12 hours idle, 30 days at most. New id at sign-in. Sign-out and "sign out everywhere" delete the rows. |
| Chosen organization | `SESSION.org_id` | The switch of org (later) changes it. Each request reads it from the session, never from a client header. |
| Worker | `WORKER_TOKEN` (hashed) + `Authorization: Bearer` | One token per worker. Made with a 10-minute enrol code from the web page (`npm run worker -- --enrol <code>`). |
| Claude chat | Claude's own session on the worker; the server keeps `CHAT.claude_session` and `CHAT.worker_id` | The chat is pinned to that worker. |
| Live updates to the page | Server-sent events (`GET /api/stream`), with the same cookie | They replace the 5-second poll of `/api/state`. |

### 11. The move, step by step (local and cloud side by side)

```mermaid
flowchart LR
  S0[Today: one Mac, local dashboard, test workers] --> S1[Cloud skeleton + login, local only]
  S1 --> S2[Cloud on the VM, workers enrol]
  S2 --> S3[Local dashboard sends its state up: the phone can read everything]
  S3 --> S4[Runs and chats start from the cloud on workers]
  S4 --> S5[Watcher, conductor, sprints in the cloud]
  S5 --> S6[Local dashboard retired: Mac app opens the cloud URL]
  S6 --> S7[More organizations]
```

Each step works alone. Until step S5, exactly one local dashboard holds the watcher lock for a group, as today, so no group is driven twice.

## Roles and permissions

Decided by the planner (owner item 7, 2026-12-22).

| Action | Admin | Developer | PO |
| --- | --- | --- | --- |
| Invite people, change roles, remove a member | yes | no | no |
| Add or remove a project or a group, change settings | yes | no | no |
| Enrol a worker | yes (any worker) | yes (own workers) | no |
| See projects, plans, sprints, runs, PRs | yes | yes | yes |
| Make or confirm a sprint, change its priority or deadline | yes | no (propose only) | no |
| Launch, stop or resume a run | yes | own tickets, or with the admin's go | no |
| Write in a plan chat or a lead chat | yes | own tickets | no |
| Write to the conductor | yes | yes (it reads it as a developer's note, not as the owner) | no |
| Answer a plan question | yes | own tickets | product questions only |
| Merge a PR from Shipyard | yes | no (GitHub branch rules decide on GitHub) | no |
| See Insights | all | own usage and team totals | no |

Each organization needs at least one admin. Every write action goes into `AUDIT_LOG`.

## The tech stack of the cloud apps

Decided by the planner. The company API is the pattern. Where a choice differs from it, the reason is given.

- **Folders:** `apps/cloud/api` (NestJS), `apps/cloud/web` (React and Vite), and `contracts/openapi.yml` (the API contract, the first shared contract of the repo, see the AGENTS.md Contracts rule). The package manager stays npm, with workspaces only for `apps/cloud/*`. The company API uses pnpm; this repo already uses npm, and the root `package.json` keeps no dependencies.
- **API:** NestJS, TypeORM with migrations, Postgres, `@nestjs/throttler`, helmet, cookie-parser, nestjs-pino, zod or class-validator at the edges, Jest and supertest. A tenant module like `core/multi-tenancy` of the company API.
- **Jobs:**
  - Worker jobs: a Postgres table with leases (`SELECT … FOR UPDATE SKIP LOCKED`). This differs from the company API, which uses BullMQ: workers pull over HTTPS, Redis must never be reachable from outside, and the lease state must survive a restart.
  - Server-internal jobs (GitHub sync, notifications, nightly cleanup): BullMQ and Redis, as in the company API.
- **Web:** React, Vite, react-router, TanStack Query, zustand, Radix Themes, i18next (English first), Vitest and Testing Library. Types come from `openapi-typescript`. The look follows the dashboard of today (memory: keep the dashboard style).
- **Worker agent:** stays plain Node with no npm packages (it runs on every company computer).
- **Deploy:** docker compose on one VM, with Caddy for TLS.

## Plans, in order (one ticket each)

Each item is one GitHub ticket and one child plan (not written yet; the lead of the sprint writes it). Order: each plan can be tried alone and builds on the earlier ones. No GitHub issue is created yet: the owner gives the go first.

1. **C1 — Rules, folders and the contract** — not written yet. `AGENTS.md`: the "No npm dependencies" rule covers the local parts only. The cloud apps get their own `AGENTS.md` and `CLAUDE.md` pair (stack, commands, tests), plus the commands in the Commands table. Empty NestJS and React apps with a health route, the first `contracts/openapi.yml`, docker compose for Postgres and Redis on the Mac, CI for lint and tests. Try it: `docker compose up`, the page shows "API ok".
2. **C2 — Login, invites, sessions, organizations, roles** — not written yet. Google and GitHub sign-in (OAuth with PKCE and state), invite-only, sessions and CSRF, the tenant guard and the role guard, the audit log, and the Members page. Tests: a test per route for another org (404), CSRF refusal, an unverified email, and an expired or used invite. Try it locally: invite `ana@example.test`, sign in.
3. **C3 — Security review 1** — not written yet. `/security-review` plus a check of the C2 threat rows, with fixes. Nothing goes on a public address before it is done.
4. **C4 — The VM and the deploy** — not written yet. Waits for the owner's hosting and domain pick (Q1). Caddy, docker compose, the env file, backups and a restore test, a deploy script, and a health check. Try it: sign in on the real domain from the phone.
5. **C5 — Workers enrol in the cloud** — not written yet. The worker table, one token per worker with an enrol code, heartbeats, the Workers page, and the job table with leases. The test line's `test` jobs move to the cloud coordinator (the protocol of `worker-port.mjs`: `next`, `beat`, `done`, `patch`, `files`). Try it: the Mac mini runs a test part through the cloud.
6. **C6 — The local dashboard sends its state up (read-only mirror)** — not written yet. The local dashboard that holds the watcher lock pushes projects, plans, runs, sprints, events and the conductor ledger to the API (with a worker token that has the `mirror` right). The web page shows them read-only: My work, the sprint card, the plan view, and the run log. Try it: watch a run from the phone.
7. **C7 — The React page, part 1: the views for the phone** — not written yet. The plan list, the plan view with its Markdown and Mermaid, the sprint card, the run strip, and My work, at 390 px and at 1440 px.
8. **C8 — Runs start from the cloud** — not written yet. Launch, stop and resume become `run` jobs for a worker of the plan's owner. The worker runs `auto-pipeline.sh`, sends the log and the events, and pushes with the user's own `gh`. The local launch line is off for projects that use the cloud.
9. **C9 — Chats through the cloud** — not written yet. Plan chats, project chats and lead chats as `chat-turn` jobs, pinned to a worker. Permission asks with Allow and Deny on the web page, and server-sent events for the text.
10. **C10 — Security review 2** — not written yet. Worker isolation, the job routing by owner, the token rights, log redaction, and a stolen-token drill.
11. **C11 — GitHub App and webhooks in place of polling** — not written yet. The App (read access, webhooks for PRs, issues, pushes and project items), the webhook signature check, and the plan files read from GitHub. The watcher logic (`Waits for:`, PR updates, triage, PO answers) moves to server-internal jobs. Git work (merge-parent, PR updates) becomes worker jobs.
12. **C12 — Sprints, the conductor and the questions in the cloud** — not written yet. Sprints and the ledger in Postgres. The conductor runs as a chat on a chosen worker. The questions go to the ticket's assignee, and sprint-level questions go to the owner (1A).
13. **C13 — Notifications per user** — not written yet. Web push for the phone and Telegram per user (the bot of the Telegram parent plan, moved to the server), with links that open the cloud page.
14. **C14 — The React page, part 2: the rest** — not written yet. Checklist, PR tab, Insights (per user and team), Settings, Fleet, Scout, the test line, and the palette. Split into more tickets by area when the sprint starts.
15. **C15 — The local dashboard retires** — not written yet. Shipyard (the Mac app) opens the cloud URL. `server.mjs` is no longer started by launchd. The docs and the roadmap describe the cloud setup.
16. **C16 — More organizations** — not written yet. The org switch, a user in several orgs, and settings and workers per org. Only when the owner asks.

## Open decisions

- **Q1 — Hosting provider and domain** (owner: "later"). Needed before C4. The default is an EU VM up to €30 a month on a subdomain of the owner's domain.
- **Q2 — Chat text and run logs in the cloud.** They hold parts of client code. Default A: store them in the cloud, encrypted at rest, EU only, run logs 30 days and chat messages until the plan is done plus 90 days. Option B: the cloud keeps only states and short summaries, and the full text streams live from the worker (the phone sees it only while the worker is online). Needed before C6.
- **Q3 — The cloud apps in this public repo, or in a new private repo.** Default: this repo (one contract, one CI, the worker and the API change together). A private repo is better if Shipyard becomes a product for other organizations. Needed before C1.
