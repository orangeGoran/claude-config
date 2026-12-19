// The origin of the work of a lead chat (#242 D6): the tickets and the sprint that a ticket the lead creates is a
// follow-up of. Each conductor request sets it, also a request that does not run /skill-1-plan (a replan of a plan
// file, a fix after a failed run), so the sprint view links each follow-up to its sprint.
import { parseTickets } from '../../core/groups.mjs';
import { parseSprintLine } from '../sprints/sprints.mjs';

/** A plan file name in a request: `20261211-232739-<slug>` with or without `.plans/`, `.plans/done/` and `.md`. */
const PLAN_NAME_RE = /\b(\d{8}-\d{6}-[a-z0-9]+(?:-[a-z0-9]+)*)(?:\.md)?\b/g;
/** A ticket ref in a request: `#n` or `owner/repo#n`. */
const REF_RE = /(?:[\w.-]+\/[\w.-]+)?#\d{1,7}\b/g;
/** A request keeps at most this many plan files. */
const PLANS_MAX = 10;

/**
 * Gives the work origin of a lead chat after it gets the message `text`: `{ tickets, sprint, plans, at }`.
 * `readPlan(name)` gives the text of the plan file `<name>.md` of the lead's repo (`.plans/` or `.plans/done/`), or ''.
 * When the message names plan files that exist, `tickets` is the union of their Tickets lines and `sprint` is their
 * Sprint line when all the plans with one name the same sprint (else null). When it names no such plan, `tickets` is
 * the `#n` and `owner/repo#n` refs of the text and `sprint` is null. A message that gives no ticket keeps `prev` when
 * the session is open (`open` true: an answer to the lead), and gives null when it starts a new session.
 * `at` is the ISO time `now`.
 */
export function leadWorkOrigin(text, prev, open, readPlan, now = new Date()) {
  const s = String(text || '');
  const names = [...new Set([...s.matchAll(PLAN_NAME_RE)].map((m) => m[1]))].slice(0, PLANS_MAX);
  const plans = names.map((name) => ({ name, text: String(readPlan(name) || '') })).filter((p) => p.text);
  let tickets, sprint = null;
  if (plans.length) {
    const seen = new Set();
    tickets = plans.flatMap((p) => parseTickets(p.text)).filter((t) => {
      const k = (t.repo || '').toLowerCase() + '#' + t.number;
      return seen.has(k) ? false : seen.add(k);
    });
    const sprints = [...new Set(plans.map((p) => parseSprintLine(p.text)).filter(Boolean))];
    sprint = sprints.length === 1 ? sprints[0] : null;
  } else {
    // a plan name holds no `#`, so the refs of the text are only the tickets it names
    tickets = parseTickets('- **Tickets**: ' + (s.match(REF_RE) || []).join(' '));
  }
  if (!tickets.length && !sprint) return open && prev && typeof prev === 'object' ? prev : null;
  return { tickets, sprint, plans: plans.map((p) => p.name), at: now.toISOString() };
}
