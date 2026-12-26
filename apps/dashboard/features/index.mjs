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
import { plansRoutes, PLANS_NEEDS } from './plans/routes.mjs';
import { contractsJumpRoutes, CONTRACTS_JUMP_NEEDS } from './contracts-jump/routes.mjs';
import { epicsRoutes, EPICS_NEEDS } from './epics/routes.mjs';
import { launchRoutes, LAUNCH_NEEDS } from './launch/routes.mjs';
import { githubRoutes, GITHUB_NEEDS } from './pr/routes.mjs';
import { fastLaneRoutes, FAST_LANE_NEEDS } from './fast-lane/routes.mjs';
import { fleetRoutes, FLEET_NEEDS } from './fleet/routes.mjs';
import { sprintsRoutes, SPRINTS_NEEDS } from './sprints/routes.mjs';
import { scoutRoutes, SCOUT_NEEDS } from './scout/routes.mjs';
import { testLineRoutes, TEST_LINE_NEEDS } from './test-line/routes.mjs';
import { afterMergeRoutes, AFTER_MERGE_NEEDS } from './after-merge/routes.mjs';
import { testWorkersRoutes, TEST_WORKERS_NEEDS } from './test-workers/routes.mjs';
import { telegramRoutes, TELEGRAM_NEEDS } from './telegram/routes.mjs';
import { stopRunRoutes, STOP_RUN_NEEDS } from './stop-run/routes.mjs';
import { pauseAllRoutes, PAUSE_ALL_NEEDS } from './pause-all/routes.mjs';
import { requestLogRoutes, REQUEST_LOG_NEEDS } from './request-log/routes.mjs';
import { mergeHandoverRoutes, MERGE_HANDOVER_NEEDS } from './merge-handover/routes.mjs';
import { globalChatRoutes, GLOBAL_CHAT_NEEDS } from './global-chat/routes.mjs';

import { routes as chatRoutes, NEEDS as CHAT_NEEDS } from './chat/index.mjs';
import { routes as conductorRoutes, NEEDS as CONDUCTOR_NEEDS } from './conductor/index.mjs';
import { routes as watcherRoutes, NEEDS as WATCHER_NEEDS } from './watcher/index.mjs';

export const FEATURES = [
  { name: 'after-merge', routes: afterMergeRoutes, needs: AFTER_MERGE_NEEDS, css: ['after-merge.css'], page: ['card.js'] },
  { name: 'checklist', routes: ledgerRoutes, needs: LEDGER_NEEDS, css: ['sidebar.css', 'cards.css', 'peek.css', 'dock.css'], page: ['panel.js', 'view.js', 'peek.js', 'dock.js', 'open-mark.js', 'lead-history.js', 'shadow-view.js'], oldPage: { 'panel.js': 'checklist/panel.js', 'view.js': 'checklist/view.js' } },
  { name: 'contracts-jump', routes: contractsJumpRoutes, needs: CONTRACTS_JUMP_NEEDS, css: ['jump-card.css'], page: ['jump-card.js'], oldPage: { 'jump-card.js': 'checklist/jump-card.js' } },
  { name: 'epics', routes: epicsRoutes, needs: EPICS_NEEDS, css: ['groups-page.css'], page: ['groups-page.js', 'epics-words.js'] },
  { name: 'fast-lane', routes: fastLaneRoutes, needs: FAST_LANE_NEEDS, page: ['page.js'], oldPage: { 'page.js': 'fast-lane.js' } },
  { name: 'fleet', routes: fleetRoutes, needs: FLEET_NEEDS, css: ['fleet.css'], page: ['drawer.js'], oldPage: { 'drawer.js': 'drawers/fleet.js' } },
  { name: 'global-chat', routes: globalChatRoutes, needs: GLOBAL_CHAT_NEEDS, css: ['link-card.css'], page: ['link-proposal.js', 'link-card.js'] },
  { name: 'insights',routes: insightsRoutes, needs: INSIGHTS_NEEDS, css: ['insights.css'], page: ['weeks.js', 'speed.js', 'top.js', 'page.js', 'pull-requests.js', 'quality.js', 'projects.js', 'filters.js', 'insights-math.js', 'phases.js', 'panel-kit.js', 'chat-kinds.js', 'run-usage-view.js', 'account-panel.js'], oldPage: { 'weeks.js': 'stats/weeks.js', 'speed.js': 'stats/speed.js', 'top.js': 'stats/top.js', 'page.js': 'stats/page.js', 'pull-requests.js': 'stats/pull-requests.js', 'quality.js': 'stats/quality.js', 'projects.js': 'stats/projects.js', 'filters.js': 'stats/filters.js', 'insights-math.js': 'insights-math.js', 'phases.js': 'stats/phases.js', 'panel-kit.js': 'stats/panel-kit.js', 'chat-kinds.js': 'stats/chat-kinds.js' } },
  { name: 'launch', routes: launchRoutes, needs: LAUNCH_NEEDS, css: ['launch.css'], page: ['launch-bar.js', 'start-order.js', 'group-share.js', 'shares-card.js'], oldPage: { 'launch-bar.js': 'ship/launch-bar.js', 'start-order.js': 'start-order.js' } },
  { name: 'merge-handover', routes: mergeHandoverRoutes, needs: MERGE_HANDOVER_NEEDS, css: ['handover.css'], page: ['handover.js'] },
  { name: 'palette', css: ['palette.css'], page: ['palette.js'], oldPage: { 'palette.js': 'shell/palette.js' } },
  { name: 'pr', routes: githubRoutes, needs: GITHUB_NEEDS, page: ['view.js', 'worktree-view.js', 'body-sections.js', 'merged-card.js', 'dividers.js', 'diff.js', 'image-view.js', 'import-jump.js', 'monaco.js', 'not-pushed.js', 'selected-lines.js'], oldPage: { 'view.js': 'pr/view.js', 'worktree-view.js': 'pr/worktree-view.js', 'body-sections.js': 'pr/body-sections.js', 'merged-card.js': 'pr/merged-card.js', 'dividers.js': 'files/dividers.js', 'diff.js': 'files/diff.js', 'image-view.js': 'files/image-view.js', 'monaco.js': 'files/monaco.js', 'not-pushed.js': 'files/not-pushed.js', 'selected-lines.js': 'files/selected-lines.js' } },
  { name: 'plans', routes: plansRoutes, needs: PLANS_NEEDS, css: ['plan-tree.css'], page: ['plan-detail.js', 'left-menu.js', 'plan-tree.js', 'plan-head.js'], oldPage: { 'plan-detail.js': 'ship/plan-detail.js', 'left-menu.js': 'ship/left-menu.js', 'plan-tree.js': 'ship/plan-tree.js' } },
  { name: 'qa' },
  { name: 'settings', routes: onboardingRoutes, needs: ONBOARDING_NEEDS, css: ['guide.css'], page: ['guide.js', 'tour.js', 'launcher.js', 'panel.js', 'add-worker.js'], oldPage: { 'guide.js': 'setup/guide.js', 'tour.js': 'setup/tour.js', 'launcher.js': 'settings/launcher.js', 'panel.js': 'settings/panel.js' } },
  { name: 'sprints', routes: sprintsRoutes, needs: SPRINTS_NEEDS, css: ['sprints.css'], page: ['sprints.js', 'sprint-share.js', 'sprint-merging.js', 'sprint-problems.js', 'sprint-auto-merge.js'], oldPage: { 'sprints.js': 'checklist/sprints.js', 'sprint-share.js': 'checklist/sprint-share.js' } },
  { name: 'stop-run', routes: stopRunRoutes, needs: STOP_RUN_NEEDS },
  { name: 'pause-all', routes: (ctx) => pauseAllRoutes(ctx), needs: PAUSE_ALL_NEEDS, css: ['pause-all.css'], page: ['page.js'] },
  { name: 'request-log', routes: (ctx) => requestLogRoutes(ctx), needs: REQUEST_LOG_NEEDS },
  { name: 'tabs', css: ['tabs.css'], page: ['session-tabs.js'], oldPage: { 'session-tabs.js': 'shell/session-tabs.js' } },
  { name: 'test-line', routes: testLineRoutes, needs: TEST_LINE_NEEDS, css: ['test-line.css'], page: ['drawer.js', 'workers-view.js', 'worker-alarm.js'] },
  { name: 'test-workers', routes: testWorkersRoutes, needs: TEST_WORKERS_NEEDS },
  { name: 'telegram', routes: telegramRoutes, needs: TELEGRAM_NEEDS, css: ['telegram.css'], page: ['drawer.js'] },
  { name: 'chat', routes: chatRoutes, needs: CHAT_NEEDS, css: ['panel.css', 'new-session.css', 'chats-side.css'], page: ['chats-side.js', 'chat-words.js', 'commit-offer.js', 'composer.js', 'earlier.js', 'follow.js', 'landing.js', 'log.js', 'new-session.js', 'owner-steps.js', 'panel.js', 'spinner-verbs.js', 'stream.js'], oldPage: { 'composer.js': 'chat/composer.js', 'log.js': 'chat/log.js', 'new-session.js': 'chat/new-session.js', 'panel.js': 'chat/panel.js', 'stream.js': 'chat/stream.js' } },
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
