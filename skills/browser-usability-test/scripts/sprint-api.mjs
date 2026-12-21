#!/usr/bin/env node
// Starts the backend of a project on the branch that matches the web base of a run.
// A web run on sprint/<name> needs the API on the same sprint branch (origin/sprint/<name>
// of the backend repo). A develop run keeps the profile's api.url, as before.
//
//   node sprint-api.mjs <web base>        e.g. sprint/lang-demo | develop
//   node sprint-api.mjs stop <name>       stops the API this script started for sprint/<name>
//
// Output: the last stdout line is QA_API_URL=<url>; the run exports it (lib.mjs reads it).
// Exit: 0 ready, 1 failed (the log path is printed), 2 the base or the backend branch is wrong.
// Only the process group this script started is stopped (pid in the state file).
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, openSync, copyFileSync } from "node:fs";
import { dirname, basename, join } from "node:path";
import { tmpdir } from "node:os";
import { expandHome, requireProject } from "./profile.mjs";

const SPRINT_RE = /^sprint\/[a-z0-9][a-z0-9-]{0,39}$/;
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
const git = (args, cwd) =>
  execFileSync("git", args, { cwd, env: GIT_ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const gitOk = (args, cwd) => {
  try {
    git(args, cwd);
    return true;
  } catch {
    return false;
  }
};
const fail = (code, message) => {
  console.error(`sprint-api: ${message}`);
  process.exit(code);
};

const { project: PROJECT } = requireProject(process.cwd());
const backend = PROJECT.repos?.find((r) => r.role === "backend");
const apiRepo = expandHome(backend?.path);
if (!apiRepo || !existsSync(apiRepo)) fail(2, `project ${PROJECT.name} has no backend repo on this machine (role "backend").`);

const START = PROJECT.api?.start ?? {};
const PORT = Number(START.port ?? 3101);
const HEALTH = PROJECT.api?.healthPath ?? "/";
const STATE_DIR = join(tmpdir(), "browser-qa", PROJECT.name, "api");
mkdirSync(STATE_DIR, { recursive: true });

const [first, second] = process.argv.slice(2);
if (first === "stop") {
  if (!second || !SPRINT_RE.test(`sprint/${second}`)) fail(2, "usage: sprint-api.mjs stop <name>");
  stopOwn(second);
  process.exit(0);
}

const base = first ?? "";
if (base === "develop" || base === "origin/develop") {
  if (!PROJECT.api?.url) fail(2, "the profile has no api.url");
  console.log(`QA_API_URL=${PROJECT.api.url}`);
  process.exit(0);
}
if (!SPRINT_RE.test(base.replace(/^origin\//, ""))) {
  fail(2, `"${base}" is not develop or a sprint/<name> base.`);
}
const name = base.replace(/^origin\//, "").slice("sprint/".length);
const branch = `sprint/${name}`;
const stateFile = join(STATE_DIR, `${name}.json`);
const logFile = join(STATE_DIR, `${name}.log`);

// 1. The backend must have the sprint branch on origin (the branch of the web base).
if (!gitOk(["fetch", "--quiet", "origin", branch], apiRepo)) {
  fail(2, `the backend has no origin/${branch}. Create the backend sprint branch first, then run again.`);
}
const remoteHead = git(["rev-parse", `origin/${branch}`], apiRepo);

// 2. A worktree of that branch (a separate folder, so the developer's checkout is not touched).
const worktree = join(dirname(apiRepo), "worktrees", basename(apiRepo), `qa-${name}`);
if (!existsSync(worktree)) {
  mkdirSync(dirname(worktree), { recursive: true });
  git(["worktree", "add", "--detach", worktree, remoteHead], apiRepo);
} else {
  git(["checkout", "--detach", remoteHead], worktree);
}
const head = git(["rev-parse", "HEAD"], worktree);
if (head !== remoteHead) fail(1, `the worktree ${worktree} is at ${head}, not ${remoteHead}.`);

// 3. Reuse a running API of the same commit, or stop the old one of this branch.
const old = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
if (old && alive(old.pid)) {
  if (old.head === head && (await healthy(old.port))) {
    console.error(`sprint-api: reusing the API of ${branch} at ${head.slice(0, 8)} (pid ${old.pid}).`);
    console.log(`QA_API_URL=http://localhost:${old.port}`);
    process.exit(0);
  }
  stopOwn(name);
}

// 4. Setup: install dependencies and copy the local env file, once per worktree.
for (const file of START.copy ?? [".env"]) {
  const from = join(apiRepo, file);
  const to = join(worktree, file);
  if (existsSync(from) && !existsSync(to)) copyFileSync(from, to);
}
if (!existsSync(join(worktree, "node_modules"))) {
  console.error("sprint-api: installing dependencies (first time for this worktree)...");
  execFileSync("sh", ["-c", START.setup ?? "pnpm install --frozen-lockfile"], {
    cwd: worktree,
    stdio: ["ignore", "inherit", "inherit"],
  });
}

// 5. Start the API in its own process group, log to a file.
if (!(await portFree(PORT))) fail(1, `port ${PORT} is in use by another process (set api.start.port in the profile).`);
const out = openSync(logFile, "w");
const child = spawn("sh", ["-c", START.command ?? "pnpm exec nest start"], {
  cwd: worktree,
  env: { ...process.env, PORT: String(PORT), PROCESS_TYPE: "api" },
  detached: true,
  stdio: ["ignore", out, out],
});
child.unref();
writeFileSync(stateFile, JSON.stringify({ pid: child.pid, port: PORT, head, branch, worktree }, null, 2));
console.error(`sprint-api: starting ${branch} at ${head.slice(0, 8)} on :${PORT} (log: ${logFile}).`);

// 6. Wait for the health path (nest build takes minutes on a cold start).
const deadline = Date.now() + 300_000;
while (Date.now() < deadline) {
  if (!alive(child.pid)) fail(1, `the API exited early. Log: ${logFile}`);
  if (await healthy(PORT)) {
    console.log(`QA_API_URL=http://localhost:${PORT}`);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 2000));
}
stopOwn(name);
fail(1, `the API did not answer ${HEALTH} within 5 minutes. Log: ${logFile}`);

async function healthy(port) {
  return fetch(`http://localhost:${port}${HEALTH}`, { signal: AbortSignal.timeout(3000) })
    .then((r) => r.ok)
    .catch(() => false);
}

async function portFree(port) {
  return !(await healthy(port));
}

/** Stops the process group of the API that this script started for a sprint name. */
function stopOwn(sprintName) {
  const file = join(STATE_DIR, `${sprintName}.json`);
  if (!existsSync(file)) return;
  const state = JSON.parse(readFileSync(file, "utf8"));
  try {
    process.kill(-state.pid, "SIGTERM");
  } catch {
    // already gone
  }
  rmSync(file, { force: true });
}
