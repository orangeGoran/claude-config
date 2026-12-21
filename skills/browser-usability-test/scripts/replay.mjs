// The replay set of a browser test: the click scripts that ran against the new code, with the
// finding that each step proves. `pack` saves the set; `run` reruns it with no AI, inside a time
// budget, and prints one line per finding (fixed, still failing, not decided) and per other step
// (pass, new failure, broken), plus a `log` line for new console or HTTP errors.
// Usage:
//   node scripts/replay.mjs pack <list.json> --to <QA_DIR>/replay/<run slug>
//   node scripts/replay.mjs run <folder>/replay.json [--items <items.json>] [--retest <id,id>] [--budget-s <n>]
//     --items     the items.json of the run: with --retest, `run` sets the result of each
//                 non-visual finding (no "shots") that its checks decide, and prints `look:` for the
//                 others; a not-decided finding loses its old result
//     --retest    print and decide only these findings; an id that no step names → `no replay <id>`;
//                 with --items, a finding that items.json marks "fixed" and whose check fails again
//                 is also printed and decided as `still failing` (a regression)
//     --budget-s  the total time of the run in seconds (default 540); run it in the foreground with
//                 Bash `timeout: 600000`
//     QA_RUN_SLUG when set, `run` refuses a list of another run
// replay.json (version 1; written by `pack`):
//   { "version": 1, "runSlug": "add-order-export",                 // the plan slug of the run
//     "scripts": [{ "script": "orders-filter.mjs",                  // in the list that `pack` reads: the absolute path
//                   "args": ["390"],                                // the args of the script
//                   "account": "ana",                               // a saved account label (QA_ACCOUNT), or null: no login
//                   "qaDir": "/tmp/…/browser-qa/shop/ana",          // the QA_DIR of the script
//                   "route": "/orders", "width": 390,               // the screen and width it covers
//                   "log": ["log: 0 console errors, …"],            // optional, the `log:` lines of round 1
//                   "steps": [{ "name": "first-view" },             // each step() name of the script
//                             { "name": "filter-status", "finding": "1" }] }] }  // "finding": the items.json id it proves
// A replay script imports only lib.mjs, by its absolute path. It signs in with a saved account
// (QA_ACCOUNT) or with no login, never with QA_EMAIL / QA_PASSWORD. A step that makes test data
// uses a unique name per run, so a replay can run it again. A step that proves a finding or a plan
// check asserts with check(cond, message): a FAIL with "check failed: " is an app defect, any other
// FAIL, a missing step or an exit code other than 0 is a broken script.
// Output of `run`: the finding lines, the other lines, `no replay`, `look:`, then always
// `replay: <a> fixed, <b> still failing, <c> not decided, <d> new failure, <e> broken, <f> log, <g> pass, <h> no replay`.
// It writes <folder>/result.json. Exit 0: all clear; 1: a line needs work; 2: no replay set or an error.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { redactDeep, redactLogText } from "./log-summary.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

/** The start of the error of a failed check. A replay reads a FAIL with it as an app defect. */
export const CHECK_PREFIX = "check failed: ";

/**
 * Asserts one fact of a finding or a plan check in a step of a click script.
 * When `cond` is falsy, it throws an Error with the message "check failed: <message>".
 * Example: check(rows === 2, `${rows} rows, want 2`).
 */
export function check(cond, message) {
  if (!cond) throw new Error(CHECK_PREFIX + message);
}

/** The real paths of the folders a script may live in (as run.mjs), only those that exist. */
function roots() {
  return [tmpdir(), "/tmp", "/private/tmp", join(homedir(), ".claude", "browser-usability-test")]
    .filter(existsSync)
    .map((r) => realpathSync(r));
}

/**
 * Tells if `path` is inside the scratchpad, $TMPDIR, /tmp or ~/.claude/browser-usability-test.
 * For a path that does not exist yet, it uses the real path of its nearest existing parent
 * folder plus the rest of the path, so a new folder can be checked before it is made.
 */
export function allowedRoot(path) {
  if (typeof path !== "string" || !isAbsolute(path)) return false;
  let dir = resolve(path);
  const rest = [];
  while (!existsSync(dir)) {
    const up = dirname(dir);
    if (up === dir) return false;
    rest.unshift(basename(dir));
    dir = up;
  }
  const real = join(realpathSync(dir), ...rest);
  return roots().some((r) => real.startsWith(r + sep));
}

const RELATIVE_IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']\.\.?\//;
const isText = (v) => typeof v === "string" && v.length > 0;

/**
 * Checks one entry of a replay list. With `packed`, `script` is a file name in the replay folder;
 * without it, an absolute .mjs path in an allowed folder with no relative import.
 * Returns the error strings (empty when the entry is good).
 */
export function validateEntry(entry, { packed = false } = {}) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return ["the entry is not an object"];
  const errors = [];
  const { script } = entry;
  if (!isText(script)) errors.push("no script");
  if (!(typeof entry.account === "string" || entry.account === null))
    errors.push("account must be a string or null");
  if (!Array.isArray(entry.args) || !entry.args.every((a) => typeof a === "string"))
    errors.push("args must be an array of strings");
  if (!isText(entry.qaDir) || !isAbsolute(entry.qaDir) || !allowedRoot(entry.qaDir))
    errors.push("qaDir must be an absolute path in the scratchpad, $TMPDIR or ~/.claude/browser-usability-test");
  if (!isText(entry.route)) errors.push("no route");
  if (typeof entry.width !== "number" || !Number.isFinite(entry.width) || entry.width <= 0)
    errors.push("width must be a positive number");
  if (entry.log !== undefined && (!Array.isArray(entry.log) || !entry.log.every((l) => typeof l === "string")))
    errors.push("log must be an array of strings");
  if (!Array.isArray(entry.steps) || !entry.steps.length) errors.push("no steps");
  else {
    const seen = new Set();
    for (const s of entry.steps) {
      if (!s || typeof s !== "object" || !isText(s.name)) {
        errors.push("a step has no name");
        continue;
      }
      if (seen.has(s.name)) errors.push(`two steps named ${s.name}`);
      seen.add(s.name);
      if (s.finding !== undefined && !isText(s.finding))
        errors.push(`step ${s.name}: finding must be a non-empty string`);
    }
  }
  if (!isText(script)) return errors;
  if (packed) {
    if (script.includes("/")) errors.push(`script ${script} must be a file name with no /`);
    return errors;
  }
  if (!isAbsolute(script) || !script.endsWith(".mjs")) errors.push(`script ${script} must be an absolute .mjs path`);
  else if (!existsSync(script)) errors.push(`no such script: ${script}`);
  else if (!allowedRoot(script))
    errors.push(`script ${script} must live in the scratchpad, $TMPDIR or ~/.claude/browser-usability-test`);
  else if (RELATIVE_IMPORT.test(readFileSync(script, "utf8")))
    errors.push(`script ${script} has a relative import (import lib.mjs by its absolute path)`);
  return errors;
}

/**
 * Checks the list level of a replay list: version 1, a runSlug with no /, at least one script,
 * and no two scripts with one file name. Returns the error strings.
 */
export function validateList(list, { packed = false } = {}) {
  void packed;
  if (!list || typeof list !== "object" || Array.isArray(list)) return ["the list is not a JSON object"];
  const errors = [];
  if (list.version !== 1) errors.push(`version must be 1 (got ${JSON.stringify(list.version)})`);
  if (!isText(list.runSlug) || list.runSlug.includes("/")) errors.push("runSlug must be a non-empty string with no /");
  if (!Array.isArray(list.scripts) || !list.scripts.length) {
    errors.push("no scripts");
    return errors;
  }
  const names = new Set();
  for (const e of list.scripts) {
    if (!e || !isText(e.script)) continue;
    const name = basename(e.script);
    if (names.has(name)) errors.push(`two scripts named ${name}`);
    names.add(name);
  }
  return errors;
}

const STEP_LINE = /^(ok {3}|FAIL )(.+?) \((\d+) ms\)(?: — (.*))?$/;

/**
 * Reads the step lines that step() of lib.mjs prints to stderr ("ok   <name> (<ms> ms)" or
 * "FAIL <name> (<ms> ms) — <error>"). Returns a Map name → { ok, error }. The last line of a name
 * wins. Of a multi-line error, only the first line is read: it holds the prefix.
 */
export function parseStepLines(stderr) {
  const steps = new Map();
  for (const line of String(stderr ?? "").split(/\r?\n/)) {
    const m = STEP_LINE.exec(line);
    if (!m) continue;
    const ok = m[1].startsWith("ok");
    steps.set(m[2], { ok, error: ok ? null : (m[4] ?? "") });
  }
  return steps;
}

/** The lines of stderr that start with "log: " (one per close() of launch()). */
export function logLines(stderr) {
  return String(stderr ?? "")
    .split(/\r?\n/)
    .filter((l) => l.startsWith("log: "));
}

const num = (line, re) => Number(re.exec(line)?.[1] ?? 0);

/**
 * Sums the counts of the given `log:` lines: console errors, page errors, failed requests,
 * HTTP ≥ 400 and auth 429 (0 when a part is missing). Returns null when there is no line.
 */
export function logCounts(lines) {
  if (!Array.isArray(lines) || !lines.length) return null;
  const sum = { consoleErrors: 0, pageErrors: 0, failedRequests: 0, http: 0, auth429: 0 };
  for (const l of lines) {
    sum.consoleErrors += num(l, /(\d+) console errors?\b/);
    sum.pageErrors += num(l, /(\d+) page errors?\b/);
    sum.failedRequests += num(l, /(\d+) failed requests?\b/);
    sum.http += num(l, /(\d+) HTTP ≥ 400/);
    sum.auth429 += num(l, /(\d+) auth 429/);
  }
  return sum;
}

const LOG_KEYS = ["consoleErrors", "pageErrors", "failedRequests", "http"];

/**
 * Gives the results of one replayed script, one per step { kind, script, step, finding, detail }:
 * "step ok" / "step check" (a step that proves a finding), "pass" / "new failure" (a step with no
 * finding), "broken" (a FAIL without the check prefix, or no line). Plus a script-level "broken"
 * (step null) for an exit code other than 0, a missing log line or an auth 429, and a "log" result
 * when a count of the new log lines is higher than in the stored ones.
 * `steps` is the Map of parseStepLines(); `logs` the new `log:` lines.
 */
export function classify(entry, steps, { exit = 0, timedOut = false, notRun = false, logs = [] } = {}) {
  const script = entry.script;
  const out = [];
  const add = (kind, step, finding, detail) => out.push({ kind, script, step, finding: finding ?? null, detail: detail ?? null });
  let missing = 0;
  for (const s of entry.steps ?? []) {
    const line = notRun ? undefined : steps.get(s.name);
    if (notRun) add("broken", s.name, s.finding, "not run: time budget");
    else if (!line) {
      missing++;
      add("broken", s.name, s.finding, timedOut ? "stopped by the time budget" : `step did not run (exit ${exit})`);
    } else if (line.ok) add(s.finding ? "step ok" : "pass", s.name, s.finding, null);
    else if (String(line.error).startsWith(CHECK_PREFIX))
      add(s.finding ? "step check" : "new failure", s.name, s.finding, line.error);
    else add("broken", s.name, s.finding, line.error || "failed");
  }
  if (notRun) return out;
  if (timedOut) {
    if (!missing) add("broken", null, null, "stopped by the time budget");
    return out;
  }
  if (!missing && exit !== 0) add("broken", null, null, `exit ${exit}`);
  const stored = Array.isArray(entry.log) && entry.log.length ? logCounts(entry.log) : null;
  const now = logCounts(logs);
  if (stored && !now) add("broken", null, null, "no log line");
  if (now && now.auth429 > 0) add("broken", null, null, "auth 429: wait 60 s and run again");
  if (stored && now && LOG_KEYS.some((k) => now[k] > stored[k])) add("log", null, null, logs.join("; "));
  return out;
}

const where = (r) => (r.step ? `${r.script} › ${r.step}` : r.script);

/** True for a step result that classify() made because the step printed no line. */
const stepMissing = (r) =>
  /^step did not run \(exit /.test(String(r.detail)) || r.detail === "stopped by the time budget" || r.detail === "not run: time budget";

/**
 * Decides each finding from all its steps in this run: "fixed" when all its steps are "step ok",
 * "still failing" when one is "step check" and none is broken, "not decided" when one of its steps
 * is broken, or its script has a script-level "broken" or a step that printed no line. Returns { <id>: { decision, detail } }.
 */
export function decideFindings(results) {
  // A script is broken when it has a script-level "broken" or a step that printed no line (the
  // script stopped early: an exit code, the time budget): a finding step before it proves nothing.
  const scriptBroken = new Map();
  for (const r of results)
    if (r.kind === "broken" && (!r.step || stepMissing(r)) && !scriptBroken.has(r.script)) scriptBroken.set(r.script, r);
  const byId = new Map();
  for (const r of results) {
    if (!r.finding) continue;
    if (!byId.has(r.finding)) byId.set(r.finding, []);
    byId.get(r.finding).push(r);
  }
  const out = {};
  for (const [id, rs] of byId) {
    const broken = rs.find((r) => r.kind === "broken") ?? rs.map((r) => scriptBroken.get(r.script)).find(Boolean);
    const failed = rs.find((r) => r.kind === "step check");
    if (broken) out[id] = { decision: "not decided", detail: `${where(broken)}: ${broken.detail}` };
    else if (failed) out[id] = { decision: "still failing", detail: failed.detail };
    else out[id] = { decision: "fixed", detail: null };
  }
  return out;
}

/** The ids of `retest` that no step of the list names. */
export function noReplay(list, retest) {
  const named = new Set((list?.scripts ?? []).flatMap((e) => (e.steps ?? []).map((s) => s.finding).filter(Boolean)));
  return (retest ?? []).filter((id) => !named.has(id));
}

/** The route and width pairs that the entries of the list cover, each pair once. */
export function covered(list) {
  const seen = new Map();
  for (const e of list?.scripts ?? []) seen.set(`${e.route} ${e.width}`, { route: e.route, width: e.width });
  return [...seen.values()];
}

const redact = (text) => String(redactLogText(String(text)));
const cut = (text) => {
  const t = redact(text);
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
};

/**
 * One output line of `run`. A finding line has `finding` and a decision kind ("fixed",
 * "still failing", "not decided", "no replay"); another line is a result of classify().
 * The detail is redacted and cut at 200 characters. The detail of a "log" line is not cut:
 * it holds the path of each log file after "→", and the caller reads that file.
 */
export function formatLine(r) {
  const detail = r.detail ? ` (${r.kind === "log" ? redact(r.detail) : cut(r.detail)})` : "";
  if (["fixed", "still failing", "not decided", "no replay"].includes(r.kind)) return `${r.kind} ${r.finding}${detail}`;
  return `${r.kind} ${where(r)}${detail}`;
}

/** The summary line of `run`; it is printed also after a stop by the time budget. */
export function summaryLine(c = {}) {
  const n = (k) => c[k] ?? 0;
  return (
    `replay: ${n("fixed")} fixed, ${n("still failing")} still failing, ${n("not decided")} not decided, ` +
    `${n("new failure")} new failure, ${n("broken")} broken, ${n("log")} log, ${n("pass")} pass, ${n("no replay")} no replay`
  );
}

// ── the commands ─────────────────────────────────────────────────────────────

const say = (line) => console.log(line);
const USAGE =
  "usage: node replay.mjs pack <list.json> --to <folder>\n" +
  "       node replay.mjs run <folder>/replay.json [--items <items.json>] [--retest <id,id>] [--budget-s <n>]";

/** Splits argv into positional args and --name value options (also --name=value). */
function parseArgs(argv) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) pos.push(a);
    else if (a.includes("=")) opts[a.slice(2, a.indexOf("="))] = a.slice(a.indexOf("=") + 1);
    else opts[a.slice(2)] = argv[++i];
  }
  return { pos, opts };
}

function pack(listPath, to) {
  let list;
  try {
    list = JSON.parse(readFileSync(listPath, "utf8"));
  } catch (err) {
    say(`replay: error: ${cut(err?.message ?? err)}`);
    return 2;
  }
  const listErrors = validateList(list);
  if (listErrors.length) {
    for (const e of listErrors) say(`replay: ${cut(e)}`);
    return 2;
  }
  if (!isText(to) || !isAbsolute(to) || !allowedRoot(to)) {
    say(`replay: --to must be an absolute folder in the scratchpad, $TMPDIR or ~/.claude/browser-usability-test (got ${redact(to)})`);
    return 2;
  }
  const good = [];
  for (const entry of list.scripts) {
    const errors = validateEntry(entry, { packed: false });
    if (errors.length) say(`replay: left out ${redact(entry?.script ?? "(no script)")} (${cut(errors.join("; "))})`);
    else good.push(entry);
  }
  if (!good.length) {
    say("replay: no entry packed");
    return 2;
  }
  mkdirSync(to, { recursive: true });
  const scripts = good.map((entry) => {
    const name = basename(entry.script);
    const dest = join(to, name);
    if (!(existsSync(dest) && realpathSync(dest) === realpathSync(entry.script))) copyFileSync(entry.script, dest);
    return { ...entry, script: name };
  });
  const folder = realpathSync(to);
  writeFileSync(join(to, "replay.json"), JSON.stringify({ version: 1, runSlug: list.runSlug, scripts }, null, 2) + "\n");
  const steps = scripts.reduce((n, e) => n + e.steps.length, 0);
  say(`replay: packed ${scripts.length} scripts, ${steps} steps into ${folder}`);
  return 0;
}

/**
 * Gives the processes below `root` in a process table, children before grandchildren.
 * `table` is a list of { pid, ppid, pgid }. Example: descendants([{ pid: 5, ppid: 4, pgid: 5 }], 4)
 * gives [{ pid: 5, ppid: 4, pgid: 5 }].
 */
export function descendants(table, root) {
  const out = [];
  const seen = new Set([root]);
  let parents = [root];
  while (parents.length) {
    const next = table.filter((p) => parents.includes(p.ppid) && !seen.has(p.pid));
    for (const p of next) seen.add(p.pid);
    out.push(...next);
    parents = next.map((p) => p.pid);
  }
  return out;
}

/** Reads the process table with `ps` (pid, ppid, pgid); an empty list when `ps` fails. */
function processTable() {
  const r = spawnSync("ps", ["-A", "-o", "pid=,ppid=,pgid="], { encoding: "utf8", timeout: 5000 });
  if (r.status !== 0 || typeof r.stdout !== "string") return [];
  return r.stdout
    .split("\n")
    .map((l) => l.trim().split(/\s+/).map(Number))
    .filter((f) => f.length === 3 && f.every(Number.isInteger))
    .map(([pid, ppid, pgid]) => ({ pid, ppid, pgid }));
}

/** Runs one packed script through run.mjs in its own process group; stops it when `ms` ends. */
function runOne(folder, entry, ms) {
  const env = { ...process.env };
  for (const k of ["QA_EMAIL", "QA_PASSWORD", "QA_2FA", "QA_ACCOUNT"]) delete env[k];
  Object.assign(env, { QA_DIR: entry.qaDir, QA_PHASE: "after", QA_VERSION: "new" });
  if (typeof entry.account === "string") env.QA_ACCOUNT = entry.account;
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(HERE, "run.mjs"), join(folder, entry.script), ...entry.args], {
      detached: true,
      env,
      stdio: ["ignore", "ignore", "pipe"],
    });
    const killGroup = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {
        /* the group is gone */
      }
    };
    let stderr = "";
    let timedOut = false;
    let killed = false;
    let closed = false;
    let exit = null;
    let finished = false;
    let killTimer = null;
    let graceTimer = null;
    child.stderr.on("data", (d) => {
      stderr += d;
    });
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(budgetTimer);
      clearTimeout(killTimer);
      clearTimeout(graceTimer);
      done({ stderr, exit: exit ?? 1, timedOut });
    };
    // After a budget stop, the run ends only after the SIGKILL of the group.
    const maybeFinish = () => {
      if (closed && (!timedOut || killed)) finish();
    };
    // A process of the script in a process group of its own (Playwright starts Chromium so) does not
    // get the signal of the group. Find it by its parent before the SIGTERM, when the tree is still
    // whole, and stop it by its PID (and its own group) with the SIGKILL. Never by name.
    let below = [];
    const killBelow = () => {
      const now = processTable();
      const same = new Set(below.map((p) => `${p.pid}:${p.pgid}`));
      const kept = now.filter((p) => same.has(`${p.pid}:${p.pgid}`)); // still alive, same process
      const roots = [child.pid, ...kept.map((p) => p.pid)];
      const targets = new Map(kept.map((p) => [p.pid, p]));
      for (const r of roots) for (const p of descendants(now, r)) targets.set(p.pid, p);
      for (const p of targets.values()) {
        if (p.pgid === child.pid || p.pid === process.pid) continue; // the group signal reaches it
        for (const target of p.pid === p.pgid ? [-p.pgid, p.pid] : [p.pid]) {
          try {
            process.kill(target, "SIGKILL");
          } catch {
            /* it is gone */
          }
        }
      }
    };
    const budgetTimer = setTimeout(() => {
      if (exit !== null) return;
      timedOut = true;
      below = descendants(processTable(), child.pid);
      killGroup("SIGTERM"); // Playwright closes its browser on SIGTERM
      killTimer = setTimeout(() => {
        killBelow();
        killGroup("SIGKILL");
        killed = true;
        maybeFinish();
        graceTimer = setTimeout(finish, 2000); // a pipe that stays open
      }, 5000);
    }, Math.max(0, ms));
    child.on("error", (err) => {
      stderr += `\n${err.message}`;
      exit = exit ?? 1;
      finish();
    });
    child.on("exit", (code, signal) => {
      exit = code ?? signal ?? 1;
      if (timedOut) return;
      killGroup("SIGKILL"); // a process that the script left behind
      graceTimer = setTimeout(finish, 2000); // a pipe that a left-behind process holds open
    });
    child.on("close", () => {
      closed = true;
      maybeFinish();
    });
  });
}

async function run(listPath, opts) {
  if (!isText(listPath) || !existsSync(listPath)) {
    say(`replay: no list at ${redact(listPath)}`);
    return 2;
  }
  try {
    const list = JSON.parse(readFileSync(listPath, "utf8"));
    const errors = validateList(list, { packed: true });
    if (!errors.length) for (const e of list.scripts) errors.push(...validateEntry(e, { packed: true }));
    if (errors.length) throw new Error(errors.join("; "));
    const slug = process.env.QA_RUN_SLUG;
    if (slug && list.runSlug !== slug) {
      say(`replay: error: list of run ${cut(list.runSlug)}`);
      return 2;
    }
    const retest = opts.retest === undefined ? null : String(opts.retest).split(",").map((s) => s.trim()).filter(Boolean);
    const budgetS = opts["budget-s"] === undefined ? 540 : Number(opts["budget-s"]);
    if (!Number.isFinite(budgetS) || budgetS <= 0) throw new Error(`--budget-s must be a positive number`);
    let spec = null;
    if (opts.items !== undefined) {
      spec = JSON.parse(readFileSync(opts.items, "utf8"));
      if (!spec || !Array.isArray(spec.items)) throw new Error(`${opts.items} has no items list`);
    }

    const folder = dirname(resolve(listPath));
    const deadline = Date.now() + budgetS * 1000;
    const results = [];
    for (const entry of list.scripts) {
      const left = deadline - Date.now();
      if (left <= 0) {
        results.push(...classify(entry, new Map(), { notRun: true }));
        continue;
      }
      const r = await runOne(folder, entry, left);
      results.push(...classify(entry, parseStepLines(r.stderr), { exit: r.exit, timedOut: r.timedOut, logs: logLines(r.stderr) }));
    }

    const decisions = decideFindings(results);
    const missing = retest ? noReplay(list, retest) : [];
    // A finding outside --retest that items.json marks fixed and that fails again is a regression.
    const fixedBefore = new Set(spec ? spec.items.filter((i) => i?.result === "fixed").map((i) => String(i.id)) : []);
    const regressed = retest
      ? Object.keys(decisions).filter((id) => !retest.includes(id) && fixedBefore.has(id) && decisions[id].decision === "still failing")
      : [];
    const decide = retest ? [...retest, ...regressed] : null;
    const shown = (decide ?? Object.keys(decisions)).filter((id) => decisions[id]);
    const counts = {};
    const bump = (k) => (counts[k] = (counts[k] ?? 0) + 1);
    for (const id of shown) {
      const d = decisions[id];
      bump(d.decision);
      say(formatLine({ kind: d.decision, finding: id, detail: d.detail }));
    }
    for (const r of results) {
      if (r.kind === "step ok" || r.kind === "step check") continue;
      bump(r.kind);
      say(formatLine(r));
    }
    for (const id of missing) {
      bump("no replay");
      say(formatLine({ kind: "no replay", finding: id }));
    }

    if (spec) {
      const shotNames = (item) => (Array.isArray(item?.shots) ? item.shots.map((s) => (typeof s === "string" ? s : s?.name)).filter(Boolean) : []);
      const byId = new Map(spec.items.map((i) => [String(i.id), i]));
      for (const id of shown) {
        const d = decisions[id];
        const names = shotNames(byId.get(id));
        if ((d.decision === "fixed" || d.decision === "still failing") && names.length)
          say(`look: ${id} — open the after shots ${names.join(", ")}`);
      }
      if (decide) {
        for (const id of decide) {
          const item = byId.get(id);
          if (!item) continue;
          const d = decisions[id];
          if (!d || d.decision === "not decided") {
            delete item.result;
            item.afterText = `Replay: not decided (${cut(d ? d.detail : "no replay step")})`;
          } else if (!shotNames(item).length) {
            if (d.decision === "fixed") {
              item.result = "fixed";
              item.afterText = "Replay: the check passed";
            } else {
              item.result = "not-fixed";
              item.afterText = `Replay: ${cut(d.detail)}`;
            }
          }
        }
        writeFileSync(opts.items, JSON.stringify(spec, null, 2) + "\n");
      }
    }

    say(summaryLine(counts));
    writeFileSync(
      join(folder, "result.json"),
      JSON.stringify(
        redactDeep({ runSlug: list.runSlug, counts, findings: decisions, results, noReplay: missing, covered: covered(list) }),
        null,
        2,
      ) + "\n",
    );
    const bad = ["still failing", "not decided", "new failure", "broken", "log", "no replay"];
    return bad.some((k) => counts[k]) ? 1 : 0;
  } catch (err) {
    say(`replay: error: ${cut(err?.message ?? err)}`);
    return 2;
  }
}

async function cli(argv) {
  const [command, ...rest] = argv;
  const { pos, opts } = parseArgs(rest);
  if (command === "pack" && pos.length === 1 && isText(opts.to)) return pack(pos[0], opts.to);
  if (command === "run" && pos.length === 1) return run(pos[0], opts);
  console.error(USAGE);
  return 2;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await cli(process.argv.slice(2));
}
