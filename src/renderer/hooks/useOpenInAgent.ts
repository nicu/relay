import { agentLabel } from '../../shared/agents';
import type { CommandParams } from '../../shared/commands';
import { menuOrigin } from './menuHost';
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';

type OpenParams = CommandParams<'agents.open'>;

/**
 * Starts a conversation in an outside AI app (`agents.open`); when several
 * repositories fit, a menu of them asks which, then it runs again with it.
 * `onLogged` has the chat its note went to.
 */
export function useOpenInAgent() {
  const openMenu = useContextMenu();
  return async function open(
    params: OpenParams,
    onLogged?: (conversationId: string) => void,
  ) {
    const result = await runCommand('agents.open', params);
    if (!result) return;
    if (result.status !== 'needsRepo') {
      if (result.conversationId) onLogged?.(result.conversationId);
      // Answered here, unseen elsewhere: the chat it's answered in comes forward.
      if (result.status === 'asked' && result.conversationId)
        void runCommand('assistant.open', { chat: result.conversationId });
      return;
    }
    openMenu(
      [
        { header: `Open in ${agentLabel(params.target)}: which repository?` },
        ...result.repos.map((repo) => ({
          label: repo.name,
          run: () => void open({ ...params, repoId: repo.id }, onLogged),
        })),
      ],
      menuOrigin(),
      { label: 'Which repository' },
    );
  };
}
