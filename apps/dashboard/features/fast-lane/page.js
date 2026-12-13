// The fast-lane chip and switch of a plan (docs/plans-dashboard.md, "Pipeline modes and run reports").
// Pure: page/js/main.js imports it, features/fast-lane/fast-lane-page.test.mjs tests it.
import { esc } from '../../page/js/text.js';
import { icon } from '../../page/js/icons.js';

const escA = (x) => esc(x).replace(/"/g, '&quot;');

/**
 * Gives the lane to show for plan row `p`: `{ value: 'fast'|'full', why, text }`, or null when nothing names a lane.
 * The run's `- **Lane**:` line wins over the plan's lane line. A run with no lane line of a plan with one ran the full pipeline.
 */
export function fastLaneOf(p) {
  if (!p.planLane && !p.run?.lane) return null;
  if (p.run?.lane) {
    const l = p.run.lane;
    if (l.value === 'full' && !l.why && p.planLane?.value === 'fast')
      return { ...l, why: 'Launched as full (your pick, or a launcher without --fast).' };
    return l;
  }
  if (p.run) return { value: 'full', why: 'This run has no Lane line (an older launcher): it ran the full pipeline.' };
  return p.planLane;
}

/** Gives the lane chip of plan row `p` for the plan rows and the run strip: `⚡ fast`, `full` with its reason in the tooltip, or ''. */
export function fastLaneChip(p) {
  // a generic launcher ignores the lane (docs/plans-dashboard.md): its plans get no chip
  if (!p.hasPipeline) return '';
  const l = fastLaneOf(p);
  if (!l) return '';
  if (!p.run && p.planLane?.value === 'fast') {
    if (!p.fastLaunch)
      return '<span class="chip" title="Fast plan, but this project\'s auto-pipeline.sh has no --fast: it runs the full pipeline. A bootstrap upgrade adds it.">full</span>';
    if (p.fastLanePick === 'full')
      return '<span class="chip" title="Full pipeline: you picked full for this fast plan.">full (your pick)</span>';
  }
  if (l.value === 'fast')
    return '<span class="chip fl-fast" title="Fast lane: one session, one light review, no test review, no finish step.">' + icon('bolt') + 'fast</span>';
  return '<span class="chip" title="' + escA('Full pipeline: ' + (l.why || 'the plan is not fast')) + '">full</span>';
}

/**
 * Gives the Lane switch of the plan view of row `p`: two radios `name="fl"` (fast, full), or '' when the pick has no effect.
 * The labels say "fast lane" and "full pipeline": the "Where to stop" radios of the same view can have a mode labelled "full".
 * It shows only for a fast plan of a project whose launcher has --fast, before the plan's run (not archived, not proposed, no run, not live,
 * not starting: the launcher of a starting plan has its arguments already).
 */
export function fastLaneSwitch(p) {
  if (!(p.hasPipeline && p.fastLaunch && p.planLane?.value === 'fast' && !p.archived && p.status !== 'proposed' && !p.run && !p.live
    && p.launch?.state !== 'starting')) return '';
  const full = p.fastLanePick === 'full';
  return '<div class="modes"><b>Lane:</b>' +
    '<label><input type="radio" name="fl" value="fast"' + (full ? '' : ' checked') + '> fast lane — one session, light review</label>' +
    '<label><input type="radio" name="fl" value="full"' + (full ? ' checked' : '') + '> full pipeline — every step</label></div>';
}

/**
 * Gives `{ set(key, body), ready(key) }`, the saves of the Lane switch.
 * `set` posts `body` to /api/fast-lane through `postFn(url, body)` after the plan's earlier save answered, so the last pick wins.
 * `ready(key)` waits for the plan's last save (also a save that a pick adds while it waits) and gives true when it answered ok, or true when the plan has no save.
 * A failed save is told once: `ready` then forgets it, so the next launch uses the stored pick that the view shows again
 * (a 409 can also hide the switch, and then no new pick could clear the failure).
 */
export function fastLaneSaves(postFn) {
  const chain = new Map();
  return {
    set(key, body) {
      const next = (chain.get(key) || Promise.resolve())
        .then(() => postFn('/api/fast-lane', body))
        .then((r) => !!(r && r.ok), () => false);
      chain.set(key, next);
      return next;
    },
    async ready(key) {
      // a pick made while ready waits adds a newer save: wait for that one too, so the launch reads the last pick
      for (;;) {
        const last = chain.get(key);
        if (!last) return true;
        const ok = await last;
        if (chain.get(key) !== last) continue;
        if (!ok) chain.delete(key);
        return ok;
      }
    },
  };
}
