import { esc } from '../text.js';
import { icon } from '../icons.js';

// --- the key sheet (? key) and the next-ask list (Control+Shift+A). Pure: no document access.
// Guide: docs/plans-dashboard.md, "Tabs and keyboard shortcuts".

/**
 * The keys of the page, one row per row of the key table in docs/plans-dashboard.md ("Tabs and keyboard shortcuts"),
 * with the same first-cell text in keys. The ? sheet draws one table per group, in the order of the rows.
 */
export const KEYS = [
  { group: 'Tabs', keys: 'Ctrl+1 … Ctrl+8', what: 'Open tab 1 … 8' },
  { group: 'Tabs', keys: 'Ctrl+9', what: 'Open the last tab' },
  { group: 'Tabs', keys: 'Ctrl+W', what: 'Close the open tab' },
  { group: 'Tabs', keys: 'Ctrl+Tab, Ctrl+Shift+Tab', what: 'The tabs in the order of last use (project chats too)' },
  { group: 'Tabs', keys: 'Right-click on a tab', what: 'Close, Close others, Close to the right, Close all' },
  { group: 'Tabs', keys: 'Ctrl+Shift+T', what: 'Open the last closed tab again' },
  { group: 'Side bar and views', keys: 'Ctrl+`', what: 'Go back to the previous project or group pick' },
  { group: 'Side bar and views', keys: '⌘B (macOS), Ctrl+B (other systems)', what: 'Show or hide the side bar' },
  { group: 'Side bar and views', keys: '⇧⌘E (macOS), Ctrl+Shift+E (other systems)', what: 'Show the open plan or chat in the side bar' },
  { group: 'Side bar and views', keys: '⌥⌘1 … ⌥⌘4 (macOS), Alt+Shift+1 … 4 (other systems)', what: 'Show Plans, Chats, Ship or Stats' },
  { group: 'Side bar and views', keys: '?', what: 'Show this list of keys (not in a text box)' },
  { group: 'Chats', keys: '⌃N (macOS), Alt+N (other systems)', what: 'Open the new-session sheet' },
  { group: 'Chats', keys: '⌥Enter (macOS), Alt+Enter (other systems)', what: 'In the new-session sheet: start the chat in the background and stay on this page' },
  { group: 'Chats', keys: 'Control+Shift+A', what: 'Open the next chat that asks you: conductors, lead chats, project chats, then plans' },
  { group: 'Checklist', keys: '/', what: 'Put the cursor in the checklist search box' },
  { group: 'Checklist', keys: '[ ]', what: 'In the plan peek: the previous or next plan of the sprint; Esc closes the peek' },
  { group: 'Palette', keys: '⌘K (macOS), Ctrl+K (other systems)', what: 'Open the palette' },
  { group: 'Palette', keys: 'Arrow Up / Arrow Down, Enter', what: 'In the palette: pick a row, run it' },
  { group: 'Palette', keys: 'Esc', what: 'In the palette: close it' },
];

/** The next-ask state of this page: the key of the item that the last Control+Shift+A opened ('' at the start). */
export const askState = { last: '' };

/**
 * Gives the items that ask you, in the order of the Chats side view (D1): the conductors, then the rows of 💬 Chats
 * (never Archived), each with state 'asks', then the plans. Each key once.
 * model: the chatsModel() result; plans: the plans whose chat asks, already filtered by the caller.
 * An item is { kind, key, group, project, lead }; a plan item is { kind: 'plan', key }.
 */
export function askList(model, plans) {
  const out = [], seen = new Set();
  const rows = [...(model.conductors || []), ...(model.chats || [])];
  for (const r of rows) {
    if (r.state !== 'asks' || seen.has(r.key)) continue;
    seen.add(r.key);
    // a chatsModel() lead row carries its slot in lead; the key ('lead:<project>/<slot>') is the fallback
    const lead = r.kind === 'lead' ? r.lead || r.key.slice(r.key.lastIndexOf('/') + 1) : '';
    out.push({ kind: r.kind, key: r.key, group: r.group || '', project: r.project || '', lead });
  }
  for (const p of plans || []) {
    if (seen.has(p.key)) continue;
    seen.add(p.key);
    out.push({ kind: 'plan', key: p.key });
  }
  return out;
}

/** Gives the item after the one whose key is last; the first item when last is not in the list; null for an empty list. */
export function nextAsk(list, last) {
  if (!list.length) return null;
  return list[(list.findIndex((i) => i.key === last) + 1) % list.length];
}

/** Gives the HTML of the ? sheet: a title, a ✕ button (data-keys-close) and one table per group of KEYS, escaped. */
export function keySheetHtml(keys = KEYS) {
  const groups = [];
  for (const k of keys) {
    let g = groups.find((x) => x.name === k.group);
    if (!g) groups.push((g = { name: k.group, rows: [] }));
    g.rows.push(k);
  }
  return '<div class="keyshead"><h2 id="keysdlgt">Keyboard shortcuts</h2><button type="button" class="mini" data-keys-close aria-label="Close">' + icon('x', 'solo') + '</button></div>' +
    groups.map((g) => '<h3>' + esc(g.name) + '</h3><table><tbody>' +
      g.rows.map((r) => '<tr><td><kbd>' + esc(r.keys) + '</kbd></td><td>' + esc(r.what) + '</td></tr>').join('') +
      '</tbody></table>').join('');
}
