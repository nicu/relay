import type { AssistantTurn } from '../shared/assistant';
import type {
  Conversation,
  ConversationDetail,
  ConversationMessage,
  ConversationSummary,
} from '../shared/conversations';

// The Assistant's types aren't in `typemockr.json`'s generated builders:
// these are written by hand, each complete with sensible defaults.

const AT = Date.UTC(2026, 9, 5, 12);

export function MockConversation(
  overrides: Partial<Conversation> = {},
): Conversation {
  return {
    id: 'c1',
    title: 'A chat',
    tags: [],
    repos: [],
    context: [],
    origin: { kind: 'app' },
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  };
}

export function MockMessage(
  overrides: Partial<ConversationMessage> = {},
): ConversationMessage {
  return {
    id: 'm1',
    conversationId: 'c1',
    role: 'assistant',
    text: 'An answer',
    createdAt: AT,
    ...overrides,
  };
}

export function MockDetail(
  messages: ConversationMessage[] = [],
  conversation: Partial<Conversation> = {},
): ConversationDetail {
  return { conversation: MockConversation(conversation), messages };
}

export function MockChatSummary(
  overrides: Partial<Omit<ConversationSummary, 'conversation'>> & {
    conversation?: Partial<Conversation>;
  } = {},
): ConversationSummary {
  const { conversation, ...rest } = overrides;
  return {
    group: 'chats',
    hasDraft: false,
    ...rest,
    conversation: MockConversation(conversation),
  };
}

export function MockTurn(
  overrides: Partial<AssistantTurn> = {},
): AssistantTurn {
  return {
    id: 't1',
    conversationId: 'c1',
    drafts: false,
    origin: { kind: 'app' },
    state: 'running',
    queuedAt: AT,
    steps: [],
    ...overrides,
  };
}
