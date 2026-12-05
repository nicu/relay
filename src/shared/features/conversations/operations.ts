// Assistant conversations (local only, undoable; docs/assistant.md): the
// Assistant page's list, one chat with its messages, and deleting them.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { mutation, oneOf, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import { repoChoice } from '../assistant/operations';
import type { Page } from '../../data/params';
import type {
  ContextPart,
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
  /** Only these conversations (the open one, by its id). */
  ids: z.array(z.string()).optional(),
  /** These conversations, and every one with a draft waiting (runs). */
  runs: z.array(z.string()).optional(),
});

export const CONVERSATION_MUTATIONS = {
  /**
   * Deletes conversations with their messages (a running turn is stopped).
   * `reopen`: the chat to open on the Assistant page when it's undone (the
   * page's own delete, so undo puts you back on it).
   */
  conversationDelete: mutation({
    access: 'setup',
    input: z.object({
      ids: z.array(z.string()),
      reopen: z.string().optional(),
    }),
  }),
  /** Renames, picks repositories, or changes the context chips. */
  conversationUpdate: mutation({
    access: windowOnly('setup', 'records'),
    input: z.object({
      id: z.string(),
      title: z.string().optional(),
      repos: repoChoice.optional(),
      context: typed<ContextPart[]>().optional(),
    }),
  }),
  /** Replaces a draft's text, or a plain answer's (Edit). */
  messageDraftEdit: mutation({
    access: windowOnly('local', 'records'),
    input: z.object({ id: z.string(), text: z.string() }),
  }),
  /** Removes an answer from its conversation (a plain answer's Discard). */
  messageDelete: mutation({
    access: windowOnly('setup', 'records'),
    input: z.object({ id: z.string() }),
  }),
  /** Discards a draft, or brings a discarded one back (`draft`). */
  messageDraftState: mutation({
    access: windowOnly('local', 'records'),
    input: z.object({ id: z.string(), state: z.enum(['draft', 'discarded']) }),
  }),
  /** Dismisses an answer's rule card, or brings a dismissed one back. */
  messageRuleState: mutation({
    access: windowOnly('local', 'records'),
    input: z.object({
      id: z.string(),
      state: z.enum(['proposed', 'dismissed']),
    }),
  }),
};

export const CONVERSATION_QUERIES = {
  /** Conversations, most recently updated first, filtered for the Assistant page. */
  conversations: query({
    worker: true,
    access: 'read',
    input: z.object({
      filter: filter.optional(),
      /**
       * The newest this many, and whether more follow: a menu of chats
       * reads more as it scrolls. None: all of them.
       */
      limit: z.number().int().positive().optional(),
    }),
    output: typed<Page<ConversationSummary>>(),
    reads: ['conversation_messages', 'conversations', 'error_log', 'rules'],
    topic: () => topics.conversations(),
  }),
  /** One conversation with its messages; null when it's gone. */
  conversation: query({
    worker: true,
    access: 'read',
    input: z.object({ id: z.string() }),
    output: typed<ConversationDetail | null>(),
    reads: ['conversations', 'conversation_messages'],
    topic: () => topics.conversations(),
  }),
};
