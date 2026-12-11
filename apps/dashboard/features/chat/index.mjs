import { chatRoutes, CHAT_NEEDS } from './routes.mjs';
import { chatSessionRoutes, CHAT_SESSION_NEEDS } from './chat-session.mjs';
import { chatActionsRoutes, CHAT_ACTIONS_NEEDS } from './chat-actions.mjs';
import { projectChatRoutes, PROJECT_CHAT_NEEDS } from './project-chat.mjs';

export const NEEDS = [...new Set([...CHAT_NEEDS, ...CHAT_SESSION_NEEDS, ...CHAT_ACTIONS_NEEDS, ...PROJECT_CHAT_NEEDS])];

/** Build the chat and its route helpers. */
export function routes(ctx) {
  const project = projectChatRoutes(ctx);
  const chat = chatRoutes(ctx);
  const sessionCtx = new Proxy(ctx, { get(target, key) { return key === 'PROJECT_CHAT' ? project.PROJECT_CHAT : target[key]; } });
  const session = chatSessionRoutes(sessionCtx);
  const actions = chatActionsRoutes(ctx);
  return { chat, session, actions, project, routes: [...chat.routes, ...session.routes, ...actions.routes, ...project.routes] };
}
