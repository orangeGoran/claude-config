import { conductorRoutes, CONDUCTOR_NEEDS } from './routes.mjs';
import { dashPushRoutes, DASH_PUSH_NEEDS } from './dash-push.mjs';
import { askPoRoutes, ASK_PO_NEEDS } from './ask-po.mjs';

export const NEEDS = [...new Set([...CONDUCTOR_NEEDS, ...DASH_PUSH_NEEDS, ...ASK_PO_NEEDS])];

/** Build the conductor, push and ask-po routes when the feature list is ready. */
export function routes(ctx) {
  let main, push, askPo;
  const getMain = () => main ||= conductorRoutes(ctx);
  const getPush = () => push ||= dashPushRoutes(ctx);
  const getAskPo = () => askPo ||= askPoRoutes(ctx);
  return { get main() { return getMain(); }, get push() { return getPush(); }, get askPo() { return getAskPo(); },
    get routes() { return [...getMain().routes, ...getPush().routes, ...getAskPo().routes]; } };
}
