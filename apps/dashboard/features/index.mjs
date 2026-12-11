import { contextProblems } from '../core/router.mjs';

/**
 * The feature list. Each entry has a folder name, a routes builder, a needs
 * list, and CSS and page file names in that folder. CSS uses cascade order.
 * Optional oldPage maps page file names to their old paths below page/js.
 * Example: { name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS,
 * css: ['fleet.css'], page: ['drawer.js'] }.
 */
import { fleetRoutes, FLEET_NEEDS } from './fleet/routes.mjs';

export const FEATURES = [{ name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS, css: ['fleet.css'], page: ['drawer.js'], oldPage: { 'drawer.js': 'drawers/fleet.js' } }];

/** Build each feature once and index the result by folder name. */
export function featureRoutes(list, ctx) {
  return Object.fromEntries(list.map((entry) => [entry.name, entry.routes(ctx)]));
}

/** Check the context keys that each feature needs. */
export function featureNeeds(list, ctx) {
  return list.flatMap((entry) => contextProblems(ctx, entry.needs, entry.name));
}
