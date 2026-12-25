// The link proposals of the chat for all groups: the chat writes a fenced `link-proposal` block, and the page draws it as
// a card (link-card.js). Pure and with no imports: the intro (global-chat.mjs) and the page both read this file.

/** The language of the fence of a proposal. */
export const LINK_LANG = 'link-proposal';
/** The most proposals of one answer; each later block stays a code block. */
export const LINKS_MAX = 5;

const REASON_MAX = 300;
const KEY = '[A-Za-z0-9._-]+/[A-Za-z0-9._-]+#[1-9]\\d{0,9}';
const TICKET_RE = new RegExp('^ticket:[ \\t]*(' + KEY + ')\\s*$');
const EPIC_RE = new RegExp('^epic:[ \\t]*(' + KEY + ')\\s*$');
const REASON_RE = /^reason:[ \t]*(\S.*?)\s*$/;
// a line such as ```a``` is a code span, not a fence; a fence in a list has spaces before it
const OPEN_RE = /^(\s*)(`{3,}(?=[^`]*$)|~{3,})(.*)$/;

/** Gives the link of the lines inside a fence, or null when they are not exactly the three lines of a proposal. */
function linkOf(lines) {
  if (lines.length !== 3) return null;
  const ticket = TICKET_RE.exec(lines[0]), epic = EPIC_RE.exec(lines[1]), reason = REASON_RE.exec(lines[2]);
  if (!ticket || !epic || !reason || [...reason[1]].length > REASON_MAX) return null;
  return { ticket: ticket[1].toLowerCase(), epic: epic[1].toLowerCase(), reason: reason[1] };
}

/**
 * Splits the answer `text` into parts, in order: `{ text }` for Markdown and `{ link: { ticket, epic, reason } }` for a
 * good proposal block. A block that breaks a rule, has no end or is inside another fence stays in the text, and so does
 * each block after LINKS_MAX. An answer with no good block gives one part with the whole text.
 * Example: "A\n```link-proposal\nticket: a/b#1\nepic: a/b#2\nreason: x\n```" gives [{ text: 'A' }, { link: … }].
 */
export function linkParts(text) {
  const src = String(text || ''), lines = src.split('\n'), parts = [];
  let from = 0, links = 0, fence = null;
  const addText = (to) => {
    const part = lines.slice(from, to).join('\n');
    if (part.trim()) parts.push({ text: part });
  };
  for (let i = 0; i < lines.length && links < LINKS_MAX; i++) {
    if (!fence) {
      const m = OPEN_RE.exec(lines[i]);
      if (m) fence = { at: i, mark: m[2], good: !m[1] && m[3].trim() === LINK_LANG };
      continue;
    }
    const end = lines[i].trim();
    if (end.length < fence.mark.length || end !== fence.mark[0].repeat(end.length)) continue;
    const link = fence.good ? linkOf(lines.slice(fence.at + 1, i)) : null;
    if (link) {
      addText(fence.at);
      parts.push({ link });
      links++;
      from = i + 1;
    }
    fence = null;
  }
  if (!links) return [{ text: src }];
  addText(lines.length);
  return parts;
}
