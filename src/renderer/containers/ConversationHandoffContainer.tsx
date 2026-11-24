import { useState } from 'react';
import { AGENT_TARGETS, agentLabel } from '../../shared/agents';
import { useConversation } from '../data/useConversations';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useOpenInAgent } from '../hooks/useOpenInAgent';
import { ConversationHandoffPresenter } from '../presenters/ConversationHandoffPresenter';
import { ProsePresenter } from '../presenters/ProsePresenter';
import { markdownBlocks } from '../view-models/prose';
import type { IconName } from '../primitives';

/**
 * A turn that went to an outside AI app (a `system` message with a
 * `handoff`, docs/open-in-apps.md): opening it again, copying the prompt
 * and reading it.
 */
export function ConversationHandoffContainer({
  conversationId,
  messageId,
  age,
}: {
  conversationId: string;
  messageId: string;
  age: string;
}) {
  const detail = useConversation(conversationId).data;
  const [shown, setShown] = useState(false);
  const open = useOpenInAgent();
  const linkFor = useIssueLinks();
  const handoff = detail?.messages.find((m) => m.id === messageId)?.handoff;
  if (!handoff) return null;

  const app = agentLabel(handoff.target);
  const info = AGENT_TARGETS.find((entry) => entry.target === handoff.target);
  const openUrl = (url: string) => void runCommand('app.openExternal', { url });
  const { text, tags } = handoff.params;
  return (
    <ConversationHandoffPresenter
      icon={(info?.icon ?? 'arrow-up-right') as IconName}
      label={
        handoff.status === 'opened'
          ? [app, handoff.folder].filter(Boolean).join(' · ')
          : `Prompt copied for ${app}`
      }
      time={age}
      ask={
        text ? (
          <ProsePresenter
            blocks={markdownBlocks(text)}
            linkFor={linkFor}
            onOpenUrl={openUrl}
          />
        ) : (
          (handoff.ask ?? tags?.join(', ') ?? 'This chat’s subject')
        )
      }
      prompt={
        shown && (
          <ProsePresenter
            blocks={markdownBlocks(handoff.prompt)}
            boxed
            linkFor={linkFor}
            onOpenUrl={openUrl}
          />
        )
      }
      onOpenAgain={() =>
        void open({
          ...handoff.params,
          target: handoff.target,
          conversationId,
        })
      }
      onCopy={() => {
        void runCommand('app.copyText', { text: handoff.prompt });
        void runCommand('app.toast', { message: 'Copied the prompt.' });
      }}
      onToggle={() => setShown(!shown)}
    />
  );
}
