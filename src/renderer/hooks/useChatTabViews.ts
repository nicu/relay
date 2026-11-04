import { useRules } from '../data/useRules';
import { chatTabViews } from '../view-models/assistantChat';
import { useStore } from './useStore';
import type { WindowChat } from './useWindowChat';

/** The chat's tabs as drawn: each named by its scope (`chatTabViews`). */
export function useChatTabViews(chat: WindowChat) {
  const projects = useStore('jira.projectList');
  const rules = useRules().data?.rules;
  return chatTabViews(chat.tabs, {
    projectName: (key) => projects?.find((p) => p.key === key)?.name,
    ruleName: (id) => rules?.find((entry) => entry.rule.id === id)?.rule.name,
    shownTitle: (!chat.fresh && chat.conversation?.title) || 'New chat',
  });
}
