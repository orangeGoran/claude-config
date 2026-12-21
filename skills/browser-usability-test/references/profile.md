# Project profile

One folder per project in `~/.claude/browser-usability-test/projects/<project>/` (override with `QA_HOME`). Never in a repo.

| File | What it holds |
| --- | --- |
| `project.json` | Repos, links, database, roles, tenancy, account setup, auth, UI hooks, noise |
| `accounts.json` | Test accounts with passwords, mode 600. Write it with `profile.mjs add-account` |
| `notes.md` | Project rules for test runs: where code lives, traps, rate limits |
| `flows/` | The flow library: reusable click and setup scripts, and `flows/INDEX.md` |

## `flows/`

Reusable scripts of this project: sign in, make test data, close a case through the API, an old/new compare, a phone check. `profile.mjs resolve` lists them under `flows` (`index`, and each `.mjs` file with its first `//` comment line as `about`). An empty or missing folder is fine.

`flows/INDEX.md` has one line per script: what it does and its arguments. Example:

```markdown
- flows/seed-order.mjs — makes one paid order for the signed-in account; args: <tenant id>
```

- A script imports `lib.mjs` by its absolute path, and starts with a `//` line that says what it does.
- Run it in place with `run.mjs`, or copy it to the scratchpad to change it. `run.mjs` checks the real path, so copy it first when the store is moved with `QA_HOME` or the script is a symlink to a file outside the store.
`flows/tree.json` is the screen tree of the project: one node per screen, with `route`, `title`, `reach` (the steps from the login), `needs` (the case state, or null), `selectors`, `script` (or null), `parent` (another node id, or null) and `lastTested` (`date`, `ref`, `result` as `pass` or `fail`). Version 1. Check it with `node scripts/tree.mjs check <file>` and list it with `node scripts/tree.mjs show <file> [id]`. A failed run changes only `lastTested`; a pass sets the path, the selectors and the date. Secret names (`password`, `token`, `secret`, `apiKey`) are refused.

- A run saves a script here only when another run can use it: no plan-specific checks, no secrets, credentials only through `QA_ACCOUNT` / `QA_EMAIL`. It keeps the `INDEX.md` line current.

## `project.json`

Both files are checked against a JSON Schema every time they are read or written: [profile.schema.json](profile.schema.json) and [accounts.schema.json](accounts.schema.json). Unknown keys, wrong types and wrong values stop the run with a plain message (for example `auth.selector is not allowed (did you mean selectors?)`). Each file has a `"$schema"` line, so an editor shows the allowed keys.

The schema requires only `repos`; a run also needs `app.url` (`profile.mjs resolve` lists it under `missing`). Leave out what the project doesn't have; the helpers fall back to generic behaviour. The test-result JSON in the evidence folder has no schema.

| Key | Meaning | Used by |
| --- | --- | --- |
| `repos[]` | `{ role, path, remote }` per repo. `remote` is the normalized origin (`github.com/org/repo`); it matches clones in other folders and worktrees | `profile.mjs resolve`, `repoPath(role)` |
| `app.url` | Frontend URL. Must be local | `launch()` |
| `api.url` | Backend URL; defaults to `app.url`. Must be local. `api: null` when the app has no separate API | `apiClient()`, request counting |
| `api.healthPath` | Path that returns 200 when the API is up | `assertServersUp()` |
| `api.openApiPath` | Live OpenAPI JSON | `openApiSpec()` |
| `api.start` | Optional. How `scripts/sprint-api.mjs` starts the backend of a sprint branch in its own worktree: `{ port (default 3101), command (default "pnpm exec nest start"), setup (default "pnpm install --frozen-lockfile"), copy (default [".env"]) }` | `sprint-api.mjs` |
| `services.docker[]` | Containers that must run | step 0.2 check |
| `db` | `{ kind: "docker-psql", container, user, database }` or `{ kind: "psql", url }`. Postgres only; always read-only. `null` when tests get no database access | `sql()` |
| `roles[]` | User roles, as the app names them | account choice, credential questions |
| `tenancy` | `{ usersTable, emailColumn, roleColumn, tenantColumn, superadminColumn, tenantsTable }`; `null` for single-tenant apps | `whoami()`, isolation checks |
| `accountSetup` | How to create a test account: `{ command, steps, confirmedAt }` (shell command and/or plain steps, e.g. API calls; `{role}`, `{email}`, `{tenant}` as placeholders). Found in the code by the agent and confirmed once by the user. `null` until known | step 0.3 |
| `auth.none` | `true` when the app has no login: `roles`, `accountSetup` and test accounts are then not needed | `resolve` (missing fields) |
| `auth.session` | `"bearer"` (token in `Authorization`) or `"cookie"` | session restore |
| `auth.loginPath` | Login page path (default `/login`) | `uiLogin()` |
| `auth.selectors` | `{ email, password, submit, twoFactor }` CSS selectors on the login page | `uiLogin()` |
| `auth.tokenResponse` | `{ urlPattern, path }`: responses that carry the access token | `launch().token()` |
| `auth.throttlePattern` | URL regex whose 429s mean "auth rate limit hit" | `summarizeLog().throttled` |
| `auth.tokenMaxAgeMinutes` | How long a cached token is reused (default 12) | `cachedToken()` |
| `auth.api` | `{ loginPath, extraBody, tokenPath, emailKey, passwordKey, twoFactor: { challengePath, path, challengeKey, codeKey } }` | `apiLogin()` |
| `ui.theme` | `{ toggle, attribute }` when the theme is a stored preference; omit to emulate `prefers-color-scheme` | `setTheme()` |
| `ui.localeRewrite` | `{ urlPattern, field }`: rewrite the user's locale in responses (view-only language) | `launch({ locale })` |
| `ui.cssTokenPrefix` | Design-token CSS variable prefix, e.g. `--brand-` | `fingerprint()` |
| `evidence` | `"auto"` posts the section 9 before/after evidence on the ticket without the question, unless the caller already answered it. `"ask"` (the default, also when the field is missing) asks first. Set it with `profile.mjs set-evidence <project> <auto\|ask>` | sections 7 and 9 |
| `noise[]` | `{ kind: "http", status, method, urlIncludes }` or `{ kind: "console", pattern }` | `summarizeLog().ignoredNoise` |

## `accounts.json`

```json
{
  "accounts": [
    {
      "label": "ana-member",
      "email": "ana@example.test",
      "password": "…",
      "twoFactor": "000000",
      "role": "Member",
      "tenant": "Test tenant",
      "tenantId": "8f1c…",
      "superadmin": false,
      "notes": "created by accountSetup on 2026-10-16"
    }
  ]
}
```

## Example: a minimal project

```json
{
  "name": "shop",
  "repos": [
    { "role": "frontend", "path": "~/Workspace/shop-web", "remote": "github.com/acme/shop-web" },
    { "role": "backend", "path": "~/Workspace/shop-api", "remote": "github.com/acme/shop-api" }
  ],
  "app": { "url": "http://localhost:5173" },
  "api": { "url": "http://localhost:8080", "healthPath": "/health" },
  "db": { "kind": "psql", "url": "postgres://shop:shop@localhost:5432/shop" },
  "roles": ["admin", "staff", "customer"],
  "tenancy": null,
  "accountSetup": { "command": "cd ~/Workspace/shop-api && npm run create-user -- --role {role} --email {email}", "confirmedAt": "2026-10-16" },
  "auth": { "session": "cookie", "loginPath": "/sign-in" }
}
```

A bigger profile (a bearer-token, multi-tenant app with 2FA) uses the same keys: `~/.claude/browser-usability-test/projects/<project>/project.json`.
