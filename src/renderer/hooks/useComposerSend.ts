import { useState } from 'react';
import { agentLabel, type AgentTarget } from '../../shared/agents';
import {
  isNewChat,
  pendingScope,
  placeSubject,
  type ConversationPlace,
} from '../../shared/conversation-place';
import type { MenuPoint } from '../primitives';
import { sendToEntries } from '../view-models/composer';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { newChatSubject, startNewChat } from './useNewChatScope';
import { useOpenInAgent } from './useOpenInAgent';
import { useStore } from './useStore';

/**
 * Where the ask box sends: the Assistant (a follow-up, or the chat it
 * starts), or an outside app with the chat's subject (`composerSendTo`,
 * docs/open-in-apps.md). Handles `assistant.openChatInAgent`.
 */
export function useComposerSend(
  place: ConversationPlace,
  onStarted: ((conversationId: string) => void) | undefined,
) {
  const id = place.detail?.conversation.id;
  const sendTo =
    useStore('app.preferences')?.composerSendTo ?? ('assistant' as const);
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = useContextMenu();
  const openInAgent = useOpenInAgent();

  const started = (made: string | undefined) => {
    if (made) onStarted?.(made);
  };
  const subject = () =>
    isNewChat(place) ? newChatSubject() : placeSubject(place);

  useCommandHandler('assistant.openChatInAgent', ({ target }) => {
    void openInAgent(
      { target, conversationId: id, ...subject() },
      id ? undefined : started,
    );
  });

  const pickSendTo = (at: MenuPoint) => {
    const choose = (value: AgentTarget | 'assistant') =>
      void runCommand('settings.set', { key: 'composerSendTo', value });
    setMenuOpen(true);
    void openMenu(sendToEntries(sendTo, choose), at, {
      label: 'Ask in',
    }).finally(() => setMenuOpen(false));
  };

  const send = (text: string) => {
    if (sendTo !== 'assistant') {
      void openInAgent(
        { target: sendTo, text, conversationId: id, ...subject() },
        id ? undefined : started,
      );
      return;
    }
    const scope = pendingScope(place);
    if (id) void runCommand('assistant.send', { conversationId: id, text });
    else if (place.issueKey) {
      void runCommand('assistant.startConversation', {
        issueKey: place.issueKey,
        text,
      }).then((made) => started(made?.conversationId));
    } else if (scope) {
      void runCommand('assistant.startConversation', { scope, text }).then(
        (made) => started(made?.conversationId),
      );
    } else void startNewChat({ text }).then(started);
  };

  const stop = () => {
    if (id) void runCommand('assistant.stop', { conversationId: id });
  };

  return {
    send,
    stop,
    sendToApp: sendTo === 'assistant' ? undefined : agentLabel(sendTo),
    menuOpen,
    pickSendTo,
  };
}
