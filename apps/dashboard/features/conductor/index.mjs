import { conductorRoutes, CONDUCTOR_NEEDS } from './routes.mjs';
import { dashPushRoutes, DASH_PUSH_NEEDS } from './dash-push.mjs';
import { askPoRoutes, ASK_PO_NEEDS } from './ask-po.mjs';
import { mergeOrderRoutes, MERGE_ORDER_NEEDS } from './merge-order.mjs';

export const NEEDS = [...new Set([...CONDUCTOR_NEEDS, ...DASH_PUSH_NEEDS, ...ASK_PO_NEEDS, ...MERGE_ORDER_NEEDS])];

/** Build the conductor, push, ask-po and merge-order routes when the feature list is ready. */
export function routes(ctx) {
  let main, push, askPo, mergeOrder;
  const getMain = () => main ||= conductorRoutes(ctx);
  const getPush = () => push ||= dashPushRoutes(ctx);
  const getAskPo = () => askPo ||= askPoRoutes(ctx);
  const getMergeOrder = () => mergeOrder ||= mergeOrderRoutes(ctx);
  return { get main() { return getMain(); }, get push() { return getPush(); }, get askPo() { return getAskPo(); }, get mergeOrder() { return getMergeOrder(); },
    get routes() { return [...getMain().routes, ...getPush().routes, ...getAskPo().routes, ...getMergeOrder().routes]; } };
}
