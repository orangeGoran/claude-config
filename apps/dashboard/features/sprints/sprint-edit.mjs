// The ✎ Edit dialog of a sprint card saves the whole sprint file here (POST /api/sprint/text).
import { safeSprintName, parseSprint } from './sprints.mjs';

/** The largest sprint text that the dialog can save (the read limit of loadSprints()). */
export const SPRINT_TEXT_MAX = 64 * 1024;

/**
 * Checks the edit of a sprint file from `oldSprint` (the parseSprint() result of the file now, with its project errors)
 * to `newSprint` (the same for the new text). Gives null when the save may go on, else the refusal text:
 * a change of a good Status line (the buttons Confirm, Pause, Resume and End own it, so their checks and events run),
 * or an error that the old file did not have. An error that the file already had does not block the save, so the
 * owner can fix one error at a time.
 * Example: old status `active`, new status `paused` gives
 * `the Status line changes only with the buttons (Confirm, Pause, Resume, End)`.
 */
export function sprintEditCheck(oldSprint, newSprint) {
  if (oldSprint.status && newSprint.status !== oldSprint.status) return 'the Status line changes only with the buttons (Confirm, Pause, Resume, End)';
  const had = new Set(oldSprint.errors || []);
  const added = (newSprint.errors || []).find((e) => !had.has(e));
  return added ? 'the sprint has errors: ' + added : null;
}

/**
 * Gives the handler of POST /api/sprint/text: the body `{ group, name, text, base }` replaces the file of the sprint
 * `name` with `text`. `base` is the text that the dialog loaded (GET /api/sprint); when the file is not that text any
 * more, the save is refused, so an edit of the conductor or of another window is never lost. `load` is loadSprints(),
 * `projectErrors(group, tickets)` gives the `@<project>` errors of the tickets. `write(io, file, stamp, text)` is
 * writeIfUnchanged() of the conductor (the caller passes it, so this file imports no other feature); it gives false when
 * the file changed since `stamp`. Sends no event, as an edit in an editor sends none. Returns `{ code, body }`; a good
 * answer is `{ ok: true }`.
 * Example: `{ group: 'acme', name: 'lang-demo', text: '# Sprint: lang-demo\n…', base: '# Sprint: lang-demo\n…' }` gives `{ ok: true }`.
 */
export function sprintEdit(ctx, { load, projectErrors, write }) {
  return (b) => {
    const no = (code, error) => ({ code, body: { error } });
    const group = String(b.group || '').toLowerCase();
    if (!ctx.groupChatProj(group)) return no(400, 'bad group');
    if (!safeSprintName(b.name)) return no(400, 'bad name');
    if (typeof b.text !== 'string' || typeof b.base !== 'string') return no(400, 'bad text');
    if (!b.text.trim()) return no(400, 'bad text: the file is empty');
    if (Buffer.byteLength(b.text) > SPRINT_TEXT_MAX) return no(400, 'bad text: the file is larger than 64 KB');
    const s = load(group).find((x) => x.name === b.name);
    if (!s) return no(404, 'sprint not found');
    if (s.text !== b.base) return no(409, 'sprint changed, try again');
    const text = b.text.endsWith('\n') ? b.text : b.text + '\n';
    const next = parseSprint(text);
    next.errors.push(...projectErrors(group, next.tickets));
    const refused = sprintEditCheck(s.sprint, next);
    if (refused) return no(409, refused);
    if (text === s.text) return { code: 200, body: { ok: true } };
    if (!write(ctx.ledgerNow().CONDUCTOR_IO, s.file, s.stamp, text)) return no(409, 'sprint changed, try again');
    return { code: 200, body: { ok: true } };
  };
}
