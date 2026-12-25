// The settings card "Slot shares of the groups": the group order with move buttons and one weight per group
// (docs/plans-dashboard.md, "Slot shares of the groups"). The data comes from GET /api/group-shares; a save posts the
// whole list to POST /api/group-shares. The form is a list `[{ group, weight }]`; the group '' is "No group".
import { esc } from '../../page/js/text.js';
import { icon } from '../../page/js/icons.js';
import { moveName } from '../../page/js/workers-card.js';
import { goodWeight, shareSlots } from './group-share.js';

// esc() keeps quotes; an attribute value also needs them escaped
const escAttr = (x) => esc(String(x)).replace(/"/g, '&quot;');

const FOOT = 'When runs of more than one group wait, a free slot goes first to a group below its share, in this order. ' +
  'Free slots are lent, and no run is stopped. The weights divide the run limit. ' +
  'A group with 0 slots starts only when no group below its share waits and no group above it waits.';

/** Gives the name that the card shows for a group. Example: `acme` → `acme`, `''` → `No group`. */
export const groupName = (group) => group || 'No group';

/**
 * Gives a Map of group → its slot text for the run limit `maxRuns`. Example: weights 6, 2, 2 and 10 → `6 of 10 slots`, …
 * Each text is `–` while the limit is not a whole number from 1 to 50 or a weight in the form is not a good weight.
 */
export function slotTexts(form, maxRuns) {
  const good = Number.isInteger(maxRuns) && maxRuns >= 1 && maxRuns <= 50 && form.every((g) => goodWeight(g.weight));
  const slots = good ? shareSlots(form, maxRuns) : null;
  return new Map(form.map((g) => [g.group, slots ? slots[g.group] + ' of ' + maxRuns + ' slots' : '–']));
}

/**
 * Gives the inner HTML of the card (the body and the foot): one numbered row per group with its name, a number field for
 * the weight (`data-gsw`), its slots (`data-gsslots`) and the move buttons (`data-gsmove`, `data-gsname`; disabled at
 * the ends). "No group" is the last row and has no move buttons.
 */
export function sharesInnerHtml(form, maxRuns) {
  const texts = slotTexts(form, maxRuns);
  const movable = form.filter((g) => g.group).length;
  const rows = form.map(({ group, weight }, i) => {
    const name = escAttr(groupName(group));
    const btn = (dir, ico, dis) => '<button type="button" class="pbtn" data-gsmove="' + dir + '" data-gsname="' + escAttr(group) + '"' +
      ' aria-label="Move ' + name + ' ' + dir + ' (place ' + (i + 1) + ' of ' + form.length + ')" title="Move ' + dir + '"' + (dis ? ' disabled' : '') + '>' + icon(ico, 'solo') + '</button>';
    return '<li><span class="tw-num" aria-hidden="true">' + (i + 1) + '.</span><label>' + esc(groupName(group)) +
      ' <input type="number" data-gsw="' + escAttr(group) + '" min="0" max="100" step="1" value="' + escAttr(weight ?? '') + '" aria-label="weight of ' + name + '"></label>' +
      '<span class="dim" data-gsslots="' + escAttr(group) + '">' + esc(texts.get(group)) + '</span>' +
      (group ? '<span class="tw-move">' + btn('up', 'arrowUp', i === 0) + btn('down', 'arrowDown', i === movable - 1) + '</span>' : '') + '</li>';
  });
  return '<div class="pcard-body"><span class="flabel">Slot shares of the groups</span><div class="tw-col"><ol class="tw-list tw-order">' +
    rows.join('') + '</ol></div></div><div class="pcard-foot">' + FOOT + '</div>';
}

/**
 * Gives the HTML of the card: sharesInnerHtml() in `#gsInner` (the part that a move draws again) and the status line
 * `#gsLive` (read out after a move; not drawn again). An empty group list gives '' (no card).
 */
export function sharesCardHtml(form, maxRuns) {
  if (!form?.length) return '';
  return '<div class="pcard" id="gsCard"><div class="tw-inner" id="gsInner">' + sharesInnerHtml(form, maxRuns) + '</div>' +
    '<span class="tw-live" id="gsLive" role="status"></span></div>';
}

/** Gives the list `groups` with `group` one place up (`step` -1) or down (+1). At an end nothing moves, and `''` stays last. */
export function moveGroup(groups, group, step) {
  const by = new Map(groups.map((g) => [g.group, g]));
  const names = moveName(groups.map((g) => g.group).filter(Boolean), group, step);
  return [...names, ...(by.has('') ? [''] : [])].map((n) => by.get(n));
}

/** Tells if the order or a weight of `form` is different from `saved`. */
export function sharesChanged(saved, form) {
  return saved.length !== form.length || form.some((g, i) => g.group !== saved[i].group || g.weight !== saved[i].weight);
}
