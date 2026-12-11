import { conductorRoutes, CONDUCTOR_NEEDS } from './routes.mjs';
import { dashPushRoutes, DASH_PUSH_NEEDS } from './dash-push.mjs';

export const NEEDS = [...new Set([...CONDUCTOR_NEEDS, ...DASH_PUSH_NEEDS])];

/** Build the conductor and push routes when the feature list is ready. */
export function routes(ctx) {
  let main, push;
  const getMain = () => main ||= conductorRoutes(ctx);
  const getPush = () => push ||= dashPushRoutes(ctx);
  return { get main() { return getMain(); }, get push() { return getPush(); }, get routes() { return [...getMain().routes, ...getPush().routes]; } };
}
