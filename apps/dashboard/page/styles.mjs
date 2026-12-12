import { readFileSync } from 'node:fs';
import { FEATURES } from '../features/index.mjs';

/** The page CSS files, in cascade order. */
export const CSS_FILES = [
  'js/shell/base.css',
  'js/shell/activity-bar.css',
  'js/ship/plan-list.css',
  'js/ship/plan-tree.css',
  'js/shell/buttons.css',
  'js/drawers/lanes.css',
  'js/setup/guide.css',
  'js/pr/review.css',
  'js/chat/panel.css',
  'js/shell/status.css',
  'js/alerts/toasts.css',
  'js/shell/sticky-note.css',
  'js/pr/merged.css',
  'js/ship/board.css',
  'js/stats/insights.css',
  'js/drawers/scout.css',
  'js/checklist/sidebar.css',
  'js/chat/new-session.css',
  'js/checklist/cards.css',
  'js/shell/tabs.css',
  'js/shell/palette.css',
  'js/shell/panel-frame.css',
];

/** Read and join the page CSS files. */
export function pageCss(features = FEATURES, featureDir = new URL('../features/', import.meta.url)) {
  return CSS_FILES.map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('') +
    features.flatMap(({ name, css }) => css.map((file) => readFileSync(new URL(`${name}/${file}`, featureDir), 'utf8'))).join('');
}
