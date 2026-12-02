// The log of a browser run: the collector of console, page, request and HTTP
// events, the summary, redaction, the one-line count and the saved file.
// It reads no profile: lib.mjs gives the noise filter, the API URL and the
// throttle pattern, so a test can drive the collector with a fake page.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Makes an empty log. `pending` holds the HTTP body reads that are still open. */
export function newLog() {
  return {
    console: [],
    pageErrors: [],
    failed: [],
    http: [],
    noise: [],
    throttled: [],
    requests: {},
    segment: "load",
    pending: new Set(),
  };
}

/**
 * Starts a new segment of the log, so duplicates are reported per user action
 * ("filter by status") and each entry names the step it came from. step() calls it.
 */
export function markStep(log, name) {
  log.segment = name;
}

/**
 * Makes the collector of one project. The returned function attaches to a page and
 * records console errors and warnings, page errors, failed requests, HTTP answers of
 * 400 or more and a count of each API request per segment. Each entry has `step`.
 * Known noise goes into `log.noise`. An HTTP entry is added when the answer comes;
 * its `body` is filled when the read ends (see settleLog).
 *
 * @param {{ isNoise?: (kind: string, entry: object) => boolean, apiUrl?: string, throttleRe?: RegExp|null }} opts
 * @returns {(page: object, log?: object) => object}
 */
export function makeCollector({ isNoise = () => false, apiUrl = "", throttleRe = null } = {}) {
  return (page, log = newLog()) => {
    log.pending ??= new Set();
    page.on("console", (msg) => {
      const type = msg.type();
      if (type !== "error" && type !== "warning") return;
      const entry = {
        type,
        text: msg.text().slice(0, 500),
        url: page.url(),
        step: log.segment,
      };
      (isNoise("console", entry) ? log.noise : log.console).push(entry);
    });
    page.on("pageerror", (err) =>
      log.pageErrors.push({
        text: String(err?.message ?? err).slice(0, 500),
        url: page.url(),
        step: log.segment,
      }),
    );
    page.on("requestfailed", (req) => {
      const failure = req.failure()?.errorText ?? "failed";
      // Aborted SSE/fetches on navigation are normal.
      if (failure.includes("ERR_ABORTED")) return;
      log.failed.push({ method: req.method(), url: req.url(), failure, step: log.segment });
    });
    page.on("request", (req) => {
      if (!apiUrl || !req.url().startsWith(apiUrl)) return;
      const key = `${req.method()} ${req.url().replace(apiUrl, "")}`;
      const bucket = (log.requests[log.segment] ??= {});
      bucket[key] = (bucket[key] ?? 0) + 1;
    });
    page.on("response", (res) => {
      if (res.status() < 400) return;
      // Everything that does not need the body happens now, so a throttle shows
      // even when the body never comes.
      const entry = {
        status: res.status(),
        method: res.request().method(),
        url: res.url(),
        body: "",
        step: log.segment,
      };
      if (entry.status === 429 && throttleRe?.test(entry.url)) log.throttled.push(entry);
      (isNoise("http", entry) ? log.noise : log.http).push(entry);
      const read = Promise.resolve()
        .then(() => res.text())
        .then(
          (text) => {
            entry.body = String(text ?? "").slice(0, 300);
          },
          () => {
            /* body not available (redirect, aborted) */
          },
        )
        .finally(() => log.pending.delete(read));
      log.pending.add(read);
    });
    return log;
  };
}

/**
 * Waits for the open body reads of `log`, at most `ms` milliseconds.
 * Returns the number of reads that are still open.
 */
export async function settleLog(log, ms = 2000) {
  const open = [...(log.pending ?? [])];
  if (!open.length) return 0;
  let timer;
  await Promise.race([
    Promise.allSettled(open),
    new Promise((done) => {
      timer = setTimeout(done, ms);
    }),
  ]);
  clearTimeout(timer);
  return log.pending.size;
}

/**
 * Compact summary for the report. `duplicates` lists API calls made more than
 * once within one step. `throttled` non-empty means auth hit its rate limit and
 * evidence gathered after that point is not trustworthy (blank pages).
 * With `warn: false` it prints no 429 warning. `unreadBodies` (from settleLog) is
 * copied into the summary only when it is given.
 */
export function summarizeLog(log, { warn = true, unreadBodies } = {}) {
  const duplicates = Object.entries(log.requests)
    .flatMap(([segment, keys]) =>
      Object.entries(keys)
        .filter(([, n]) => n > 1)
        .map(([key, n]) => ({ segment, key, n })),
    )
    .sort((a, b) => b.n - a.n);
  if (warn && log.throttled.length) {
    console.error(
      `!! ${log.throttled.length} auth request(s) got 429 — results after that point are unreliable. Pause 60 s before the next script.`,
    );
  }
  return {
    throttled: log.throttled,
    consoleErrors: log.console.filter((e) => e.type === "error"),
    consoleWarnings: log.console.filter((e) => e.type === "warning"),
    pageErrors: log.pageErrors,
    failedRequests: log.failed,
    httpErrors: log.http,
    duplicates,
    ignoredNoise: log.noise.length,
    ...(unreadBodies === undefined ? {} : { unreadBodies }),
  };
}

// ── redaction ────────────────────────────────────────────────────────────────

const R = "<redacted>";
// A quoted secret value ends at its closing quote or the end of the text, so a value with a
// space or a comma goes as a whole, and a value that the cut left without its closing quote
// goes too. An unquoted value ends at a comma, }, ], a space or the end of the text. A field
// inside escaped JSON (\"password\":\"x\", for example in a console message) goes too.
const NAME = String.raw`(?:[A-Za-z0-9_-]*(?:token|secret|password|passwd)|[A-Za-z0-9_-]*api[_-]?key|authorization|cookie|session|session_id|sessionid)`;
// Plain JSON ("name":"value"): the value runs to its closing quote; an escaped \" inside stays in it.
const PLAIN_VALUE = String.raw`"((?:[^"\\]|\\.)*)("?)`;
// Escaped JSON (\"name\":\"value\"): the value runs to the next \" or the end of the text.
const ESC_VALUE = String.raw`\\"((?:[^\\]|\\[^"])*)((?:\\")?)`;
const UNQUOTED = String.raw`[^"\s,}\][{\\]+`;
const PLAIN_FIELD = new RegExp(String.raw`"(${NAME})"(\s*:\s*)(?:${PLAIN_VALUE}|${UNQUOTED})`, "gi");
const ESC_FIELD = new RegExp(String.raw`\\"(${NAME})\\"(\s*:\s*)(?:${ESC_VALUE}|${UNQUOTED})`, "gi");
const PLAIN_CODE = new RegExp(String.raw`"code"(\s*:\s*)(?:(\d+)|${PLAIN_VALUE})`, "g");
const ESC_CODE = new RegExp(String.raw`\\"code\\"(\s*:\s*)(?:(\d+)|${ESC_VALUE})`, "g");
// q is the quote of the form: " (plain) or \" (escaped).
const fieldReplacer = (q) => (_, name, sep) => `${q}${name}${q}${sep}${q}${R}${q}`;
const codeReplacer = (q) => (all, sep, num, str, close) => {
  if (num !== undefined) return num.length >= 4 ? `${q}code${q}${sep}${q}${R}${q}` : all;
  return close && ERROR_CODE.test(str) ? all : `${q}code${q}${sep}${q}${R}${q}`;
};
// key=value: a quoted value ("…" or '…') runs to its closing quote or the end of the text.
const KEY_VALUE = new RegExp(String.raw`\b(${NAME})=(?:"[^"]*"?|'[^']*'?|[^&,}\s"']*)`, "gi");
// An error code: upper case (ORDER_NOT_FOUND, LIMIT_2), lower-case snake case with no digit
// (resource_missing), or dotted lower case (errors.order.missing). A one-time code has digits
// or mixed case, so it never matches.
const ERROR_CODE = /^(?:[A-Z]+(?:_[A-Z0-9]+)*|[a-z]+(?:_[a-z]+)+|[a-z_]+(?:\.[a-z_]+)+)$/;

/**
 * Replaces secrets in one text with "<redacted>": bearer tokens, JWT-like strings,
 * API keys (sk-, ghp_, github_pat_), the value of a secret-named query parameter,
 * JSON field or key=value pair, and one-time codes (`code`). Error codes such as
 * "ORDER_NOT_FOUND", "resource_missing" or "errors.order.missing" stay.
 */
export function redactLogText(text) {
  if (typeof text !== "string" || !text) return text;
  return text
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, `Bearer ${R}`)
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*)?/g, R)
    .replace(/\bsk-[A-Za-z0-9_-]{16,}/g, R)
    .replace(/\bghp_[A-Za-z0-9]{20,}/g, R)
    .replace(/\bgithub_pat_\w{20,}/g, R)
    .replace(ESC_FIELD, fieldReplacer('\\"'))
    .replace(PLAIN_FIELD, fieldReplacer('"'))
    .replace(KEY_VALUE, (_, name) => `${name}=${R}`)
    .replace(/([?&;])code=[^&#\s"']*/g, `$1code=${R}`)
    .replace(ESC_CODE, codeReplacer('\\"'))
    .replace(PLAIN_CODE, codeReplacer('"'));
}

/** A deep copy of `value` in which every string is redacted. Object keys stay. The input does not change. */
export function redactDeep(value) {
  if (typeof value === "string") return redactLogText(value);
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === "object" && !(value instanceof Set))
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v)]));
  return value;
}

// ── the count line and the saved file ────────────────────────────────────────

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * One line with the counts of a summary, for example
 * "log: 2 console errors, 1 warning, 0 page errors, 1 failed request,
 * 3 HTTP ≥ 400 (2 × 404, 1 × 500; 0 auth 429), 4 noise ignored".
 */
export function logLine(summary = {}) {
  const http = summary.httpErrors ?? [];
  const throttled = (summary.throttled ?? []).length;
  const byStatus = {};
  for (const e of http) byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;
  const groups = Object.keys(byStatus)
    .map(Number)
    .sort((a, b) => a - b)
    .map((s) => `${byStatus[s]} × ${s}`);
  let httpPart = `${http.length} HTTP ≥ 400`;
  if (groups.length) httpPart += ` (${groups.join(", ")}; ${throttled} auth 429)`;
  else if (throttled) httpPart += ` (${throttled} auth 429)`;
  const parts = [
    count((summary.consoleErrors ?? []).length, "console error"),
    count((summary.consoleWarnings ?? []).length, "warning"),
    count((summary.pageErrors ?? []).length, "page error"),
    count((summary.failedRequests ?? []).length, "failed request"),
    httpPart,
    `${summary.ignoredNoise ?? 0} noise ignored`,
  ];
  if (summary.unreadBodies > 0) parts.push(`${summary.unreadBodies} bodies not read`);
  return `log: ${parts.join(", ")}`;
}

const pad = (n) => String(n).padStart(2, "0");

/**
 * Writes the redacted summary to `<dir>/log-<script>-<YYYYMMDD-HHMMSS>-<pid>-<k>.json`
 * (local time). It never overwrites a file: it takes the next `<k>`.
 * Returns the path, or null when the write fails. It never throws.
 */
export function saveRunLog(dir, summary, { script, now = new Date() } = {}) {
  try {
    mkdirSync(dir, { recursive: true });
    const name = String(script ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "-") || "run";
    const stamp =
      `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
      `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const data = JSON.stringify(redactDeep(summary), null, 2);
    for (let k = 1; k <= 100; k++) {
      const file = join(dir, `log-${name}-${stamp}-${process.pid}-${k}.json`);
      try {
        writeFileSync(file, data, { flag: "wx" });
        return file;
      } catch (err) {
        if (err.code !== "EEXIST") return null;
      }
    }
    return null;
  } catch {
    return null;
  }
}
