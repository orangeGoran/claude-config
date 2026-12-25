// The chat for all project groups: its chat project, its start arguments and its state. It has no endpoint of its own: the
// /api/chat paths take it with `all=1` (chatKind() of the checklist feature). Guide: docs/plans-dashboard.md, "The chat for all groups".
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOBAL_NAME, GLOBAL_SLUG, READ_COMMANDS, dashPrefix, globalIntroText } from './global-chat.mjs';

/** The server context keys used by the chat for all groups. */
export const GLOBAL_CHAT_NEEDS = ['CENTRAL', 'DASH_REPO', 'PORT', 'allProjects', 'chatNow'];

/** The hook script that refuses each tool call that is not a read command. */
const GUARD = fileURLToPath(new URL('./guard.mjs', import.meta.url));

/** Makes the helpers of the chat for all groups from the server context. */
export function globalChatRoutes(ctx) {
  const { CENTRAL, DASH_REPO, PORT, allProjects } = ctx;
  const dashCmd = dashPrefix(DASH_REPO, PORT);

  /**
   * Gives the chat "project" of the chat for all groups (`isAll: true`), with the fields of a conductor's one, or null when
   * no registered project has a group. Its folder is not below `groups/`, because a group can have any name.
   */
  const proj = () => {
    if (!allProjects().some((p) => p.group)) return null;
    const d = path.join(CENTRAL, 'all-groups');
    return { name: GLOBAL_NAME, isAll: true, root: d, plansDir: d + '/no-plans', doneDir: d + '/no-plans',
      stateDir: d, logsDir: d + '/logs', hasPipeline: false, launchers: [] };
  };

  /** Gives the intro of a session, with the groups of the registry as they are now. */
  const intro = () => {
    const groups = new Map();
    for (const p of allProjects()) if (p.group) groups.set(p.group, [...(groups.get(p.group) || []), p.name]);
    return globalIntroText({ dashCmd, groups: [...groups].map(([group, projects]) => ({ group, projects: projects.sort() }))
      .sort((a, b) => a.group.localeCompare(b.group)) });
  };

  /**
   * Gives the start arguments of the chat's claude: `{ args, allow }`. Only the tool Bash, no MCP server of the settings, a
   * hook for every tool and one allow rule per read command. A hook that cannot start ends with exit code 2, which blocks
   * the tool; `disableAllHooks: false` keeps the hook on when a user setting turns the hooks off.
   */
  const startArgs = () => {
    const q = (x) => "'" + String(x).replace(/'/g, "'\\''") + "'";
    const hook = { type: 'command', command: [process.execPath, GUARD, dashCmd].map(q).join(' ') + ' || exit 2' };
    const settings = { disableAllHooks: false, hooks: { PreToolUse: [{ matcher: '*', hooks: [hook] }] } };
    return { args: ['--tools', 'Bash', '--strict-mcp-config', '--settings', JSON.stringify(settings)],
      allow: READ_COMMANDS.map((c) => 'Bash(' + dashCmd + ' ' + c + ':*)') };
  };

  /** Gives the state of the chat for the page: `{ live, busy, asks }`. A background task counts as busy, as for a conductor. */
  const state = () => {
    const c = ctx.chatNow().chats.get(GLOBAL_NAME + '/' + GLOBAL_SLUG);
    return { live: !!c, busy: !!(c && (c.busy || (c.bg && c.bg.size > 0))), asks: !!(c && c.waits.size > 0) };
  };

  return { routes: [], slug: GLOBAL_SLUG, proj, intro, startArgs, state };
}
