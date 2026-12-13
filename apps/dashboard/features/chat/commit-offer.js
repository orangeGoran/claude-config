// The "Do it" button of an agent answer that ends with a `git add` block and a commit message block: one click asks
// the agent to stage exactly those files and commit with that message, so the owner does not copy two blocks by hand.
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
 * Gives the commit offer of an agent answer `src`, or null: the last block that is one `git add <paths>` line, and
 * the first block after it whose first line is a Conventional Commits head. A `git add -A` or `git add .` is no offer.
 * Example: "```\ngit add a.js b.js\n```\n```\nfix(chat): x\n```" gives { add: 'git add a.js b.js', msg: 'fix(chat): x' }.
 */
export function commitOffer(src) {
  const blocks = codeBlocks(src);
  for (let i = blocks.length - 2; i >= 0; i--) {
    const add = blocks[i];
    if (!/^git add (?!-A\b|--all\b|\.(?:\s|$))\S[^\n]*$/.test(add)) continue;
    const msg = blocks.slice(i + 1).find((b) => COMMIT_HEAD_RE.test(b));
    return msg ? { add, msg } : null;
  }
  return null;
}

/** Gives the message that asks the agent to run the offer: the add command and the commit message, word for word. */
export function commitRequest(offer) {
  return 'Do it: stage and commit now. Run exactly `' + offer.add + '`, then commit with this message, unchanged:\n\n```\n' + offer.msg + '\n```\n\nDo not push. Tell me the commit hash.';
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
    ' title="Ask the agent to run the git add above and commit with the message above">' + (sent ? 'Commit asked' : 'Do it: commit') + '</button>';
}
