// Assistant conversations (local only, undoable; docs/assistant.md): the
// Assistant page's list, one chat with its messages, and deleting them.

import { z } from 'zod';
import { mutation, oneOf, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type {
  ConversationDetail,
  ConversationGroup,
  ConversationSummary,
} from '../../conversations';

const GROUPS: Record<ConversationGroup, true> = {
  chats: true,
  scheduled: true,
};

/** Which conversations the Assistant page shows. */
const filter = z.object({
  /** The history group: the user's chats, or a rule's and a schedule's. */
  kind: oneOf(GROUPS).optional(),
  /** One rule's conversations (scope `rule`). */
  ruleId: z.string().optional(),
  /** One project's conversations (scope `project`). */
  projectKey: z.string().optional(),
  /** The conversations whose tags (`conversationTags`) include this key. */
  mentions: z.string().optional(),
  /** Words in the title, a tag or its summary, or the messages. */
  text: z.string().optional(),
});

export const CONVERSATION_MUTATIONS = {
  /**
   * Deletes conversations with their messages (a running turn is stopped).
   * `reopen`: the chat to open on the Assistant page when it's undone (the
   * page's own delete, so undo puts you back on it).
   */
  conversationDelete: mutation({
    input: z.object({
      ids: z.array(z.string()),
      reopen: z.string().optional(),
    }),
    touches: [topics.conversations()],
  }),
};

export const CONVERSATION_QUERIES = {
  /** Conversations, most recently updated first, filtered for the Assistant page. */
  conversations: query({
    input: z.object({ filter: filter.optional() }),
    output: typed<ConversationSummary[]>(),
    topic: () => topics.conversations(),
  }),
  /** One conversation with its messages; null when it's gone. */
  conversation: query({
    input: z.object({ id: z.string() }),
    output: typed<ConversationDetail | null>(),
    topic: () => topics.conversations(),
  }),
};
