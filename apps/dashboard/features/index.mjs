import { contextProblems } from '../core/router.mjs';

/**
 * The feature list. Each entry has a folder name, a routes builder, a needs
 * list, and CSS and page file names in that folder. CSS uses cascade order.
 * Optional oldPage maps page file names to their old paths below page/js.
 * Example: { name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS,
 * css: ['fleet.css'], page: ['drawer.js'] }.
 */
import { onboardingRoutes, ONBOARDING_NEEDS } from './settings/routes.mjs';
import { insightsRoutes, INSIGHTS_NEEDS } from './insights/routes.mjs';
import { ledgerRoutes, LEDGER_NEEDS } from './checklist/routes.mjs';
import { fastLaneRoutes, FAST_LANE_NEEDS } from './fast-lane/routes.mjs';
import { fleetRoutes, FLEET_NEEDS } from './fleet/routes.mjs';
import { sprintsRoutes, SPRINTS_NEEDS } from './sprints/routes.mjs';
import { scoutRoutes, SCOUT_NEEDS } from './scout/routes.mjs';

import { routes as chatRoutes, NEEDS as CHAT_NEEDS } from './chat/index.mjs';
import { routes as conductorRoutes, NEEDS as CONDUCTOR_NEEDS } from './conductor/index.mjs';
import { routes as watcherRoutes, NEEDS as WATCHER_NEEDS } from './watcher/index.mjs';

export const FEATURES = [
  { name: 'checklist', routes: ledgerRoutes, needs: LEDGER_NEEDS, css: ['sidebar.css', 'cards.css'], page: ['panel.js', 'view.js'], oldPage: { 'panel.js': 'checklist/panel.js', 'view.js': 'checklist/view.js' } },
  { name: 'contracts-jump', css: ['jump-card.css'], page: ['jump-card.js'], oldPage: { 'jump-card.js': 'checklist/jump-card.js' } },
  { name: 'fast-lane', routes: fastLaneRoutes, needs: FAST_LANE_NEEDS, page: ['page.js'], oldPage: { 'page.js': 'fast-lane.js' } },
  { name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS, css: ['fleet.css'], page: ['drawer.js'], oldPage: { 'drawer.js': 'drawers/fleet.js' } },
  { name: 'insights', routes: insightsRoutes, needs: INSIGHTS_NEEDS, css: ['insights.css'], page: ['weeks.js', 'speed.js', 'top.js', 'page.js', 'pull-requests.js', 'quality.js', 'projects.js', 'filters.js', 'insights-math.js', 'phases.js', 'panel-kit.js', 'chat-kinds.js'], oldPage: { 'weeks.js': 'stats/weeks.js', 'speed.js': 'stats/speed.js', 'top.js': 'stats/top.js', 'page.js': 'stats/page.js', 'pull-requests.js': 'stats/pull-requests.js', 'quality.js': 'stats/quality.js', 'projects.js': 'stats/projects.js', 'filters.js': 'stats/filters.js', 'insights-math.js': 'insights-math.js', 'phases.js': 'stats/phases.js', 'panel-kit.js': 'stats/panel-kit.js', 'chat-kinds.js': 'stats/chat-kinds.js' } },
  { name: 'palette', css: ['palette.css'], page: ['palette.js'], oldPage: { 'palette.js': 'shell/palette.js' } },
  { name: 'qa' },
  { name: 'settings', routes: onboardingRoutes, needs: ONBOARDING_NEEDS, css: ['guide.css'], page: ['guide.js', 'tour.js', 'launcher.js', 'panel.js'], oldPage: { 'guide.js': 'setup/guide.js', 'tour.js': 'setup/tour.js', 'launcher.js': 'settings/launcher.js', 'panel.js': 'settings/panel.js' } },
  { name: 'sprints', routes: sprintsRoutes, needs: SPRINTS_NEEDS, css: ['sprints.css'], page: ['sprints.js', 'sprint-share.js'], oldPage: { 'sprints.js': 'checklist/sprints.js', 'sprint-share.js': 'checklist/sprint-share.js' } },
  { name: 'tabs', css: ['tabs.css'], page: ['session-tabs.js'], oldPage: { 'session-tabs.js': 'shell/session-tabs.js' } },
  { name: 'chat', routes: chatRoutes, needs: CHAT_NEEDS, css: ['panel.css', 'new-session.css'], page: ['composer.js', 'log.js', 'new-session.js', 'panel.js', 'stream.js'], oldPage: { 'composer.js': 'chat/composer.js', 'log.js': 'chat/log.js', 'new-session.js': 'chat/new-session.js', 'panel.js': 'chat/panel.js', 'stream.js': 'chat/stream.js' } },
  { name: 'conductor', routes: conductorRoutes, needs: CONDUCTOR_NEEDS },
  { name: 'watcher', routes: watcherRoutes, needs: WATCHER_NEEDS },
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
