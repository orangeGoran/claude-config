import { contextProblems } from '../core/router.mjs';

/**
 * The feature list. Each entry has a folder name, a routes builder, a needs
 * list, and CSS and page file names in that folder. CSS uses cascade order.
 * Optional oldPage maps page file names to their old paths below page/js.
 * Example: { name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS,
 * css: ['fleet.css'], page: ['drawer.js'] }.
 */
import { fastLaneRoutes, FAST_LANE_NEEDS } from './fast-lane/routes.mjs';
import { fleetRoutes, FLEET_NEEDS } from './fleet/routes.mjs';
import { sprintsRoutes, SPRINTS_NEEDS } from './sprints/routes.mjs';
import { scoutRoutes, SCOUT_NEEDS } from './scout/routes.mjs';

export const FEATURES = [
  { name: 'contracts-jump', page: ['jump-card.js'], oldPage: { 'jump-card.js': 'checklist/jump-card.js' } },
  { name: 'fast-lane', routes: fastLaneRoutes, needs: FAST_LANE_NEEDS, page: ['page.js'], oldPage: { 'page.js': 'fast-lane.js' } },
  { name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS, css: ['fleet.css'], page: ['drawer.js'], oldPage: { 'drawer.js': 'drawers/fleet.js' } },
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
