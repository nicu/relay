// Conversations with the Assistant (docs/plans/assistant-v2.md ›
// Conversations): one per issue on its Assistant tab, or general with a
// scope, listed on the Assistant page. Stored in the app's database (tables
// `conversations`, `conversation_messages`); live progress of a turn is the
// `assistant.turns` store.

import type { DraftBasis, RepoChoice, TurnOrigin } from './assistant';
import type { RecipeRead, RecipeTarget } from './recipes';

/** What a general conversation is about, instead of one issue. */
export type ConversationScope =
  | { kind: 'issues'; keys: string[] }
  | { kind: 'epic'; key: string }
  | { kind: 'myWork' }
  /** The open sprint (active, else next) of the user's issues; or one by name. */
  | { kind: 'sprint'; name?: string }
  | { kind: 'jql'; jql: string };

/** A scope's kind: what the New conversation dialog and a rule pick. */
export type ScopeKind = ConversationScope['kind'];

/** Each kind's name, in the pickers' order. */
export const SCOPE_KINDS: Record<ScopeKind, string> = {
  myWork: 'My work',
  sprint: 'Sprint',
  epic: 'Epic',
  issues: 'Issues',
  jql: 'JQL',
};

/** Issue keys typed in a field: `PAY-12, pay-14` → `PAY-12`, `PAY-14`. */
const keysIn = (text: string) => [
  ...new Set(text.toUpperCase().match(/[A-Z][A-Z0-9_]+-\d+/g) ?? []),
];

/** The scope a kind and its typed value describe; null while incomplete. */
export function scopeOf(
  kind: ScopeKind,
  value: string,
): ConversationScope | null {
  const text = value.trim();
  switch (kind) {
    case 'myWork':
      return { kind: 'myWork' };
    case 'sprint':
      return text ? { kind: 'sprint', name: text } : { kind: 'sprint' };
    case 'epic': {
      const key = keysIn(text)[0];
      return key ? { kind: 'epic', key } : null;
    }
    case 'issues': {
      const keys = keysIn(text);
      return keys.length > 0 ? { kind: 'issues', keys } : null;
    }
    case 'jql':
      return text ? { kind: 'jql', jql: text } : null;
  }
}

/** A context chip: what the conversation gives the model (removable, addable). */
export type ContextPart = RecipeRead | 'epic';

/** Every part, in chip order: the default context of an issue's conversation. */
export const CONTEXT_PARTS: ContextPart[] = [
  'issue',
  'comments',
  'fields',
  'epic',
  'code',
];

export interface Conversation {
  id: string;
  /** The issue it's about; absent for a general conversation. */
  issueKey?: string;
  /** A general conversation's scope. */
  scope?: ConversationScope;
  /** The first recipe's name, or the first words asked; editable. */
  title: string;
  /** The Repositories picker. */
  repos: RepoChoice;
  /** The context chips. */
  context: ContextPart[];
  /** Started by a rule or a schedule ("scheduled" on the Assistant page). */
  origin: TurnOrigin;
  createdAt: number;
  updatedAt: number;
}

/** A draft in a message: what it would post, where, and what became of it. */
export interface MessageDraft {
  target: RecipeTarget;
  /** Markdown; the user's edit replaces it. */
  text: string;
  state: 'draft' | 'posted' | 'saved' | 'discarded';
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  /**
   * `user`: asked in the app (or a recipe's request); `assistant`: the
   * model's answer; `tool`: a tool call and its result, kept for the next
   * turn's history (not drawn as a message).
   */
  role: 'user' | 'assistant' | 'tool';
  /** Markdown. A `tool` message: the result, trimmed. */
  text: string;
  /** The recipe a user message ran, or an answer answered. */
  recipeId?: string;
  /** On an answer whose recipe targets a comment, the description or a field. */
  draft?: MessageDraft;
  /** On an answer: what it read. */
  basis?: DraftBasis;
  /** On an answer: the steps it took, as shown while running. */
  steps?: string[];
  /** On a `tool` message: which tool and its input. */
  tool?: { name: string; input: unknown };
  /** On a failed answer: why, in words for the user. */
  error?: string;
  /** What would fix it: a model or a repository in Settings › Model. */
  reason?: 'no-model' | 'no-repo';
  createdAt: number;
}

/** A conversation as the Assistant page lists it. */
export interface ConversationSummary {
  conversation: Conversation;
  /** The issue's summary, for an issue's conversation the app holds. */
  issueSummary?: string;
  /** The newest user or assistant message, shortened. */
  last?: { role: 'user' | 'assistant'; text: string; at: number };
  /** An answer has a draft still waiting (state `draft`). */
  hasDraft: boolean;
}

/** Which conversations the Assistant page shows. */
export interface ConversationFilter {
  kind?: 'issue' | 'general' | 'scheduled';
  /** One issue's conversations. */
  issueKey?: string;
  /** Words in the title, the issue key or summary, or the messages. */
  text?: string;
}

/** One conversation in full, oldest message first. */
export interface ConversationDetail {
  conversation: Conversation;
  messages: ConversationMessage[];
}
