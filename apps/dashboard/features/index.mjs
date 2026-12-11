import { contextProblems } from '../core/router.mjs';

/**
 * The feature list. Each entry has a folder name, a routes builder, a needs
 * list, and CSS and page file names in that folder. CSS uses cascade order.
 * Optional oldPage maps page file names to their old paths below page/js.
 * Example: { name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS,
 * css: ['fleet.css'], page: ['drawer.js'] }.
 */
import { plansRoutes, PLANS_NEEDS } from './plans/routes.mjs';
import { contractsJumpRoutes, CONTRACTS_JUMP_NEEDS } from './contracts-jump/routes.mjs';
import { launchRoutes, LAUNCH_NEEDS } from './launch/routes.mjs';
import { githubRoutes, GITHUB_NEEDS } from './pr/routes.mjs';
import { fastLaneRoutes, FAST_LANE_NEEDS } from './fast-lane/routes.mjs';
import { fleetRoutes, FLEET_NEEDS } from './fleet/routes.mjs';
import { sprintsRoutes, SPRINTS_NEEDS } from './sprints/routes.mjs';
import { scoutRoutes, SCOUT_NEEDS } from './scout/routes.mjs';

export const FEATURES = [
  { name: 'contracts-jump', routes: contractsJumpRoutes, needs: CONTRACTS_JUMP_NEEDS, page: ['jump-card.js'], oldPage: { 'jump-card.js': 'checklist/jump-card.js' } },
  { name: 'fast-lane', routes: fastLaneRoutes, needs: FAST_LANE_NEEDS, page: ['page.js'], oldPage: { 'page.js': 'fast-lane.js' } },
  { name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS, css: ['fleet.css'], page: ['drawer.js'], oldPage: { 'drawer.js': 'drawers/fleet.js' } },
  { name: 'launch', routes: launchRoutes, needs: LAUNCH_NEEDS, css: ['launch.css'], page: ['launch-bar.js', 'start-order.js'], oldPage: { 'launch-bar.js': 'ship/launch-bar.js', 'start-order.js': 'start-order.js' } },
  { name: 'pr', routes: githubRoutes, needs: GITHUB_NEEDS, page: ['view.js', 'worktree-view.js', 'body-sections.js', 'merged-card.js', 'dividers.js', 'diff.js', 'image-view.js', 'monaco.js', 'not-pushed.js', 'selected-lines.js'], oldPage: { 'view.js': 'pr/view.js', 'worktree-view.js': 'pr/worktree-view.js', 'body-sections.js': 'pr/body-sections.js', 'merged-card.js': 'pr/merged-card.js', 'dividers.js': 'files/dividers.js', 'diff.js': 'files/diff.js', 'image-view.js': 'files/image-view.js', 'monaco.js': 'files/monaco.js', 'not-pushed.js': 'files/not-pushed.js', 'selected-lines.js': 'files/selected-lines.js' } },
  { name: 'plans', routes: plansRoutes, needs: PLANS_NEEDS, css: ['plan-tree.css'], page: ['plan-detail.js', 'left-menu.js', 'plan-tree.js'], oldPage: { 'plan-detail.js': 'ship/plan-detail.js', 'left-menu.js': 'ship/left-menu.js', 'plan-tree.js': 'ship/plan-tree.js' } },
  { name: 'qa' },
  { name: 'sprints', routes: sprintsRoutes, needs: SPRINTS_NEEDS, page: ['sprints.js', 'sprint-share.js'], oldPage: { 'sprints.js': 'checklist/sprints.js', 'sprint-share.js': 'checklist/sprint-share.js' } },
  { name: 'scout', routes: scoutRoutes, needs: SCOUT_NEEDS, css: ['scout.css'], page: ['drawer.js'], oldPage: { 'drawer.js': 'drawers/scout.js' } },
];

/** Build each feature once and index the result by folder name. */
export function featureRoutes(list, ctx) {
  return Object.fromEntries(list.filter((entry) => entry.routes).map((entry) => [entry.name, entry.routes(ctx)]));
}

/** Check the context keys that each feature needs. */
export function featureNeeds(list, ctx) {
  return list.filter((entry) => entry.routes).flatMap((entry) => contextProblems(ctx, entry.needs, entry.name));
}
