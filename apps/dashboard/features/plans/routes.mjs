import { existsSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { projectPlansRoutes, PROJECT_PLANS_NEEDS } from './project-plans.mjs';

export const PLANS_NEEDS = [...PROJECT_PLANS_NEEDS, 'pipelineLive', 'genericRunInfo', 'worktreeOf', 'json', 'planPost'];

/** Build plan data and archive actions. */
export function plansRoutes(ctx) {
const archivePlan = async (proj, slug) => {
  const { pipelineLive, genericRunInfo, worktreeOf } = ctx;
  const live = proj.hasPipeline ? await pipelineLive(proj, slug) : genericRunInfo(proj, slug).live;
  if (live) return { ok: false, output: 'A session for this plan is still running.' };
  if (proj.hasPipeline && existsSync(worktreeOf(proj, slug)))
    return { ok: false, output: 'Worktree still exists — run Clean up first, then archive.' };
  const src = path.join(proj.plansDir, slug + '.md');
  if (!existsSync(src)) return { ok: false, output: 'Plan file not found.' };
  mkdirSync(proj.doneDir, { recursive: true });
  renameSync(src, path.join(proj.doneDir, slug + '.md'));
  return { ok: true, output: `Moved to ${path.join(proj.doneDir, slug + '.md')} — commit the move if the folder is tracked.` };
};
const unarchivePlan = (proj, slug) => {
  const src = path.join(proj.doneDir, slug + '.md');
  if (!existsSync(src)) return { ok: false, output: 'Archived plan not found.' };
  const dst = path.join(proj.plansDir, slug + '.md');
  if (existsSync(dst)) return { ok: false, output: 'An active plan with this name already exists.' };
  renameSync(src, dst);
  return { ok: true, output: 'Moved back to active plans.' };
};

  const { json, planPost } = ctx;
  const routes = [
    { method: 'POST', path: '/api/archive', handler: planPost(async ({ res, b, proj }) => json(res, 200, await archivePlan(proj, b.slug))) },
    { method: 'POST', path: '/api/unarchive', handler: planPost(async ({ res, b, proj }) => json(res, 200, unarchivePlan(proj, b.slug))) },
  ];
  // keep the getters and setters of project-plans (indexPass): a spread would copy only their values
  const plans = projectPlansRoutes(ctx);
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(plans), ...Object.getOwnPropertyDescriptors({ routes, archivePlan, unarchivePlan }) });
}
