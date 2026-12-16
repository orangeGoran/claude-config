// The "Do it" button of an agent answer that ends with a `git add` block and a commit message block: one click asks
// the server to save those files and that message in the owner grant, and the agent to run commit-push.mjs once (stage,
// commit, push), so the owner does not copy two blocks by hand.
// stream.js draws the button, panel.js sends the request; a sent request is saved in localStorage, so the button stays done.

/** The first line of a Conventional Commits message: `type(scope)!: text`. */
const COMMIT_HEAD_RE = /^(feat|fix|docs|chore|refactor|test|style|perf|build|ci|revert)(\([^)\n]+\))?!?: \S/;

/**
 * Gives the fenced code blocks of a Markdown text, in their order, without the fence lines.
 * Example: "a\n```\ngit add x\n```" gives ['git add x'].
 */
export function codeBlocks(src) {
  const out = [];
  let cur = null;
  for (const line of String(src || '').split('\n')) {
    if (/^\s*```/.test(line)) {
      if (cur) { out.push(cur.join('\n').trim()); cur = null; } else cur = [];
      continue;
    }
    if (cur) cur.push(line);
  }
  return out;
}

/**
 * Splits the shell text `src` into commands of words, as a shell reads them: "…" (with \\ escapes) and '…' quote,
 * a backslash at a line end joins the lines, and a newline, `;` or `&&` ends a command. Gives null for any other shell
 * character outside quotes (a pipe, a lone `&`, `||`, a redirection, `$`, a backtick, a glob).
 * Example: 'git add a \\\n b && git commit -m "x y"' gives [['git','add','a','b'], ['git','commit','-m','x y']].
 */
export function shellCommands(src) {
  const cmds = [[]];
  let w = null, i = 0;
  const s = String(src || '');
  const end = () => { if (w !== null) { cmds[cmds.length - 1].push(w); w = null; } };
  const next = () => { end(); if (cmds[cmds.length - 1].length) cmds.push([]); };
  while (i < s.length) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '\n') { end(); i += 2; continue; }
    if (ch === ' ' || ch === '\t') { end(); i++; continue; }
    if (ch === '\n' || ch === ';') { next(); i++; continue; }
    if (ch === '&' && s[i + 1] === '&') { next(); i += 2; continue; }
    if (ch === '"') {
      let t = '';
      for (i++; i < s.length && s[i] !== '"'; i++) t += s[i] === '\\' && /["\\$`]/.test(s[i + 1] || '') ? s[++i] : s[i];
      if (i >= s.length) return null;
      w = (w || '') + t; i++; continue;
    }
    if (ch === "'") {
      const j = s.indexOf("'", i + 1);
      if (j < 0) return null;
      w = (w || '') + s.slice(i + 1, j); i = j + 1; continue;
    }
    if (/[|&<>$`*?[\]{}()!~\\#]/.test(ch)) return null;
    w = (w || '') + ch; i++;
  }
  end();
  return cmds.filter((c) => c.length);
}

/** Tells if `p` is a plain path for a `git add`, as the server's owner grant (owner-commit.mjs) takes it: no option, no `.`, no `..`, not absolute, no space, quote or shell character. */
const plainPath = (p) => !p.startsWith('-') && !/[\s'"`$*?[\]{}|;&<>\\()!~]/.test(p) && !/^\.\/*$/.test(p) && !p.split('/').includes('..') && !p.startsWith('/');

/** Gives the one-line `git add <paths>` of the words `c` (`git add [--] <paths>`), or null for no plain add. */
function addLine(c) {
  if (!c || c[0] !== 'git' || c[1] !== 'add') return null;
  const paths = c.slice(c[2] === '--' ? 3 : 2);
  return paths.length && paths.every(plainPath) ? 'git add ' + paths.join(' ') : null;
}

/** Gives the message of the words `c` (`git commit -m <a> [-m <b>]`, joined by a blank line), or null. */
function commitMsg(c) {
  if (!c || c[0] !== 'git' || c[1] !== 'commit' || c.length < 4 || c.length % 2) return null;
  const parts = [];
  for (let i = 2; i < c.length; i += 2) {
    if (c[i] !== '-m' && c[i] !== '--message') return null;
    parts.push(c[i + 1]);
  }
  const msg = parts.join('\n\n').trim();
  return COMMIT_HEAD_RE.test(msg) ? msg : null;
}

/**
 * Gives the commit offer of an agent answer `src`, or null. Two forms count; the last block that has one wins:
 * - a block that is one `git add <paths>` (also `git add -- \\` with one path per line), and the first block after
 *   it whose first line is a Conventional Commits head;
 * - one block with exactly that `git add` and then `git commit -m "<message>"` (on the next line or after `&&`).
 * A `git add -A`, `git add .`, or a block with any other command (a push, a pull) is no offer.
 * Example: "```\ngit add a.js b.js\n```\n```\nfix(chat): x\n```" gives { add: 'git add a.js b.js', msg: 'fix(chat): x' }.
 */
export function commitOffer(src) {
  const blocks = codeBlocks(src);
  for (let i = blocks.length - 1; i >= 0; i--) {
    const cmds = shellCommands(blocks[i]);
    if (!cmds) continue;
    const add = addLine(cmds[0]);
    if (!add) continue;
    if (cmds.length === 2) {
      const msg = commitMsg(cmds[1]);
      if (msg) return { add, msg };
    }
    if (cmds.length !== 1) continue;
    const msg = blocks.slice(i + 1).find((b) => COMMIT_HEAD_RE.test(b));
    return msg ? { add, msg } : null;
  }
  return null;
}

/**
 * Gives the message that asks the agent to run the commit script `script` (commit-push.mjs) once. The server wrote the
 * paths and the message into the owner grant, so the request holds no paths and no message; the script stages, commits,
 * catches up with origin when it must (rebase, no force) and pushes.
 * Example: commitRequest('/x/commit-push.mjs') asks to run `node /x/commit-push.mjs`.
 */
export function commitRequest(script) {
  return 'Do it: commit and push now. Run this one command, unchanged, in this folder: `node ' + script + '`. It stages the files and the commit message that I picked, commits, and pushes (it never force-pushes). Run no other git command. Then tell me its output: the commit hash and the push result. If it stops, change nothing and tell me why it stopped.';
}

/** Gives the localStorage key of the "Do it" state of one agent answer: the chat, its session and the answer's place in the log. */
export const commitOfferKey = (chatKey, session, i) => 'commitOffer:' + chatKey + ':' + (session || '') + ':' + i;

/** Tells if the request of the answer under `key` was sent. */
export function commitOfferSent(key) {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
}

/** Saves that the request of the answer under `key` was sent. */
export function markCommitOfferSent(key) {
  try { localStorage.setItem(key, '1'); } catch { /* private mode: the button comes back at the next paint */ }
}

/**
 * Gives the HTML of the "Do it" button for the answer `src`, or '' when it has no offer. `sent` shows it done; `off`
 * disables it (a read-only session).
 */
export function commitOfferHtml(src, i, sent, off) {
  if (!commitOffer(src)) return '';
  return '<button type="button" class="cdoit" data-doit="' + i + '"' + (sent || off ? ' disabled' : '') +
    ' title="Ask the agent to run the git add above, commit with the message above and push">' + (sent ? 'Commit asked' : 'Do it: commit') + '</button>';
}
