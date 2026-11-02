import type { ReactNode } from 'react';
import { chatState } from '../../shared/assistant';
import type { ConversationSummary } from '../../shared/conversations';
import { useIssueField } from '../data/useIssueDetails';
import type { AssistantScope } from '../hooks/useAssistantSide';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useSidebarChat } from '../hooks/useSidebarChat';
import { useSidebarChatCommands } from '../hooks/useSidebarChatCommands';
import { useSidebarStarters } from '../hooks/useSidebarStarters';
import { useStore } from '../hooks/useStore';
import { AssistantSidebarLayout } from '../layouts/AssistantSidebarLayout';
import { AssistantChatMarkPresenter } from '../presenters/AssistantChatMarkPresenter';
import { AssistantSidebarHeaderPresenter } from '../presenters/AssistantSidebarHeaderPresenter';
import { AssistantToolbarPresenter } from '../presenters/AssistantToolbarPresenter';
import { chatsLabel } from '../view-models/assistantSidebar';
import { issueTypeView } from '../view-models/issueRow';
import { ConversationComposerContainer } from './ConversationComposerContainer';
import { ConversationContainer } from './ConversationContainer';

/**
 * The side panel's Assistant (reference/assistant-current §1, §6), scoped
 * to what the page has selected: the header (the switch only), the
 * toolbar row (`KEY · chat title`; New chat, History, Open in main area),
 * the chat (its starter cards while empty), and its composer. It shows the
 * chat picked for the issue (History, Move to sidebar, New chat), the same
 * in every view that selects it, else the issue's newest; a general chat
 * moved here shows until the selection changes (`useSidebarChat`). A rule
 * (the Rules page) has its own chats the same way: general ones scoped to
 * it, started by a question or one of `RULE_QUESTIONS`. The chat and its
 * box are the ones the Assistant page draws. Handles `assistant.history`,
 * `assistant.newSidebarChat`, `assistant.deleteSidebarChat`,
 * `assistant.openInMain` and, through
 * `useAssistantRecipes`, `assistant.recipes` (`/` in the box, ⌘K).
 */
export function AssistantSidebarContainer({
  scope,
  sideSwitch,
}: {
  scope: AssistantScope;
  /** The side panel's one switch, for this header's `tabs`. */
  sideSwitch: ReactNode;
}) {
  const { shortcutFor } = usePlatform();
  const chat = useSidebarChat(scope);
  const { key, issueKey, rule, conversation, fresh, subject, place } = chat;
  const starters = useSidebarStarters(scope, chat);

  // History: this issue's chats, each with its state; the pick shows here.
  const turns = useStore('assistant.turns');
  const markOf = (row: ConversationSummary) => {
    const state = chatState(turns, row.conversation.id, row.hasDraft);
    return state || row.handoff ? (
      <AssistantChatMarkPresenter state={state} />
    ) : undefined;
  };
  const history = useSidebarChatCommands(chat, markOf);

  // The toolbar's issue: its type leads the key.
  const toolbarKey = conversation ? conversation.issueKey : issueKey;
  const toolbarIssue = useIssueField(
    toolbarKey ?? '',
    (fields) => fields?.issue,
  ).data;
  const ruleName = subject && rule?.name;

  return (
    <AssistantSidebarLayout
      name={`assistant:${key}`}
      header={<AssistantSidebarHeaderPresenter sideSwitch={sideSwitch} />}
      toolbar={
        <AssistantToolbarPresenter
          issueKey={toolbarKey}
          type={issueTypeView(toolbarIssue?.type)}
          ruleName={ruleName}
          title={(!fresh && conversation?.title) || 'new chat'}
          newChatShortcut={shortcutFor('assistant.newSidebarChat')}
          onNewChat={() =>
            void runCommand('assistant.newSidebarChat', undefined)
          }
          historyRef={history.buttonRef}
          historyOpen={history.open}
          historyLabel={chatsLabel(toolbarKey, ruleName)}
          onHistory={() => void runCommand('assistant.history', undefined)}
          onDelete={
            conversation
              ? () => void runCommand('assistant.deleteSidebarChat', undefined)
              : undefined
          }
          openInMainShortcut={shortcutFor('assistant.openInMain')}
          onOpenInMain={
            conversation
              ? () => void runCommand('assistant.openInMain', undefined)
              : undefined
          }
        />
      }
      messages={<ConversationContainer {...place} {...starters} />}
      composer={
        <ConversationComposerContainer {...place} onStarted={chat.keepShown} />
      }
    />
  );
}
