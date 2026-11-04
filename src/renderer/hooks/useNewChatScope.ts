import type { AgentSubject } from '../../shared/agents';
import { newChatScope, type NewChatAbout } from '../../shared/conversations';
import { createLocalStore, useLocalStore } from './localStore';
import { runCommand } from './useCommands';

/**
 * The Assistant page's new chat: what its box is about (My work, or an
 * issue or epic picked with #) and whether This week narrows it. Shared by
 * the box (main area) and the context column's scope summary; one per
 * window, back to My work once the chat starts.
 */
export interface NewChatScope {
  about: NewChatAbout;
  week: boolean;
}

export const DEFAULT_NEW_CHAT: NewChatScope = {
  about: { kind: 'myWork' },
  week: true,
};

const scope = createLocalStore<NewChatScope>(DEFAULT_NEW_CHAT);

function set(next: Partial<NewChatScope>) {
  scope.set({ ...scope.get(), ...next });
}

/** The new chat's scope, and a way to change it. */
export function useNewChatScope() {
  return [useLocalStore(scope), set] as const;
}

/** The new chat about `about` (an empty chat moved to the page). */
export function setNewChatAbout(about: NewChatAbout) {
  set({ about });
}

/** Back to My work, this week (a chat started). */
export function resetNewChatScope() {
  scope.set(DEFAULT_NEW_CHAT);
}

/** What the new chat is about, for an outside app: its issue, or its scope. */
export function newChatSubject(): AgentSubject {
  const { about, week } = scope.get();
  return about.kind === 'issue'
    ? { issueKey: about.key }
    : { scope: newChatScope(about, week) };
}

/**
 * Starts a general chat with the new chat's scope, asking `text` or
 * running `recipeId` (`assistant.startConversation`), and puts the scope
 * back to My work. Resolves to the new chat's id, once it exists.
 */
export async function startNewChat(ask: {
  text?: string;
  recipeId?: string;
}): Promise<string | undefined> {
  const { about, week } = scope.get();
  resetNewChatScope();
  const started = await runCommand('assistant.startConversation', {
    scope: newChatScope(about, week),
    ...ask,
  });
  return started?.conversationId;
}
